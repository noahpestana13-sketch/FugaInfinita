import { HEAT_AT, HEAT_RATE, NEAR_MISS_BONUS, POLICE_COUNT } from './config'

export type RunPhase = 'playing' | 'busted'

export type StuntStats = {
  airTime: number
  distance: number
  maxHeight: number
  spinDeg: number
}

export type StuntResult = { bonus: number; labels: string[] }

export type RunState = {
  phase: RunPhase
  elapsed: number
  heat: number
  earned: number
  rate: number
  stunts: number
  bestStunt: number
  topSpeed: number
  distance: number
  nearMisses: number
  arrest: number
  endReason: string
  /** Money from this run that is not yet written to the wallet. */
  pending: number
}

export function createRun(): RunState {
  return {
    phase: 'playing', elapsed: 0, heat: 1, earned: 0, rate: HEAT_RATE[1], stunts: 0, bestStunt: 0,
    topSpeed: 0, distance: 0, nearMisses: 0, arrest: 0,
    endReason: '', pending: 0,
  }
}

/** Wanted level 1..5 for a survival time in seconds. */
export function heatForTime(seconds: number): number {
  let heat = 1
  for (let i = 1; i < HEAT_AT.length; i += 1) if (seconds >= HEAT_AT[i]) heat = i + 1
  return Math.min(5, heat)
}

export function earnRate(heat: number): number {
  return HEAT_RATE[Math.max(1, Math.min(5, heat))]
}

export function policeTarget(heat: number): number {
  return POLICE_COUNT[Math.max(1, Math.min(5, heat))]
}

/** Progress within the current wanted level: 0 at level start, 1 at the next star. */
export function heatProgress(seconds: number): { heat: number; nextAt: number | null; progress: number; remaining: number } {
  const heat = heatForTime(seconds)
  if (heat >= 5) return { heat: 5, nextAt: null, progress: 1, remaining: 0 }
  const start = HEAT_AT[heat - 1]
  const nextAt = HEAT_AT[heat]
  const progress = Math.min(1, Math.max(0, (seconds - start) / (nextAt - start)))
  return { heat, nextAt, progress, remaining: Math.max(0, nextAt - seconds) }
}

/** Decide whether a completed jump counts as a paid stunt and how much it is worth. */
export function stuntBonus(stats: StuntStats): StuntResult | null {
  const { airTime, distance, maxHeight, spinDeg } = stats
  if (airTime < 0.28 || (distance < 5 && maxHeight < 1.2)) return null
  const labels: string[] = []
  let bonus = Math.round(airTime * 130)
  if (distance >= 12) { bonus += Math.round(distance * 5); labels.push('SALTO LUNGO') }
  if (maxHeight >= 4) { bonus += Math.round(maxHeight * 18); labels.push('BIG AIR') }
  const spins = Math.floor((spinDeg + 40) / 360)
  if (spins >= 2) { bonus += spins * 260; labels.push(`GIRO ${spins * 360}°`) }
  else if (spins === 1) { bonus += 240; labels.push('GIRO 360°') }
  if (labels.length === 0) labels.push('SALTO')
  return { bonus: Math.max(60, bonus), labels }
}

export function nearMissBonus(): number {
  return NEAR_MISS_BONUS
}

/** Advance survival time, heat, and passive earnings. */
export function advanceRun(run: RunState, dt: number, heatTimeScale = 1): { heatUp: boolean; earnedNow: number } {
  if (run.phase !== 'playing') return { heatUp: false, earnedNow: 0 }
  run.elapsed += dt * heatTimeScale
  const nextHeat = heatForTime(run.elapsed)
  const heatUp = nextHeat > run.heat
  run.heat = nextHeat
  run.rate = earnRate(run.heat)
  const earnedNow = run.rate * dt
  run.earned += earnedNow
  run.pending += earnedNow
  return { heatUp, earnedNow }
}

export function updateArrest(run: RunState, dt: number, pressure: number): boolean {
  if (pressure > 0) run.arrest = Math.min(1.7, run.arrest + dt * pressure)
  else run.arrest = Math.max(0, run.arrest - dt * 1.15)
  return run.arrest >= 1.55
}

/** End a run on arrest and release any unbanked earnings to the caller. */
export function finishArrest(run: RunState): number {
  if (run.phase !== 'playing') return 0
  run.phase = 'busted'
  run.endReason = 'busted'
  const pending = run.pending
  if (pending <= 0.0001) return 0
  run.pending = 0
  return pending
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function formatMoney(value: number): string {
  return `$${Math.floor(value).toLocaleString('it-IT')}`
}
