import { describe, expect, it } from 'vitest'
import {
  advanceRun, createRun, earnRate, finishArrest, formatClock, formatMoney, heatForTime, heatProgress,
  nearMissBonus, policeTarget, stuntBonus, updateArrest,
} from '../src/game/rules'
import { ARREST_TIME, HEAT_AT, HEAT_RATE, NEAR_MISS_BONUS, POLICE_COUNT } from '../src/game/config'

describe('regole della fuga', () => {
  it('aumenta il ricercato sulle soglie previste e non oltre cinque stelle', () => {
    expect(HEAT_AT.map(heatForTime)).toEqual([1, 2, 3, 4, 5])
    expect(heatForTime(21.99)).toBe(1)
    expect(heatForTime(22)).toBe(2)
    expect(heatForTime(10_000)).toBe(5)
    expect([1, 2, 3, 4, 5].map(earnRate)).toEqual(HEAT_RATE.slice(1))
    expect([1, 2, 3, 4, 5].map(policeTarget)).toEqual(POLICE_COUNT.slice(1))
    expect(earnRate(0)).toBe(HEAT_RATE[1])
    expect(policeTarget(99)).toBe(POLICE_COUNT[5])
  })

  it('calcola il progresso verso la prossima stella e la soglia massima', () => {
    expect(heatProgress(0)).toEqual({ heat: 1, nextAt: 22, progress: 0, remaining: 22 })
    expect(heatProgress(11)).toEqual({ heat: 1, nextAt: 22, progress: 0.5, remaining: 11 })
    expect(heatProgress(124)).toEqual({ heat: 5, nextAt: null, progress: 1, remaining: 0 })
  })

  it('accredita il tasso della stella corrente e non avanza run concluse', () => {
    const run = createRun()
    expect(advanceRun(run, 0.5)).toEqual({ heatUp: false, earnedNow: 19 })
    expect(run.elapsed).toBe(0.5)
    expect(run.pending).toBe(19)
    run.elapsed = 21.99
    const crossed = advanceRun(run, 0.02)
    expect(crossed.heatUp).toBe(true)
    expect(run.heat).toBe(2)
    expect(run.rate).toBe(68)
    expect(crossed.earnedNow).toBeCloseTo(1.36)
    run.phase = 'busted'
    expect(advanceRun(run, 1)).toEqual({ heatUp: false, earnedNow: 0 })
  })

  it('premia salti, distanze e rotazioni e ignora micro-salti', () => {
    expect(stuntBonus({ airTime: 0.2, distance: 2, maxHeight: 0.4, spinDeg: 0 })).toBeNull()
    const result = stuntBonus({ airTime: 1, distance: 20, maxHeight: 4.5, spinDeg: 360 })
    expect(result?.labels).toEqual(['SALTO LUNGO', 'BIG AIR', 'GIRO 360°'])
    expect(result?.bonus).toBeGreaterThan(500)
    expect(stuntBonus({ airTime: 0.3, distance: 6, maxHeight: 1.3, spinDeg: 0 })?.bonus).toBeGreaterThanOrEqual(60)
    expect(nearMissBonus()).toBe(NEAR_MISS_BONUS)
  })

  it('distanza e nascondigli non concludono la fuga né pagano bonus evasione', () => {
    const run = createRun()
    run.earned = 125
    run.pending = 125
    // Distance and hide-zone state are deliberately not inputs to police run-ending rules.
    expect(run).not.toHaveProperty('evade')
    expect(run).not.toHaveProperty('evading')
    expect(run).not.toHaveProperty('hiding')
    expect(updateArrest(run, 3.2, 0)).toBe(false)
    expect(run.phase).toBe('playing')
    expect(run.earned).toBe(125)
    expect(run.pending).toBe(125)
  })

  it('conclude solo con arresto e accredita il bottino non ancora versato', () => {
    const run = createRun()
    run.earned = 340
    run.pending = 340
    expect(updateArrest(run, 0.5, 1)).toBe(false)
    expect(run.arrest).toBe(0.5)
    updateArrest(run, 0.2, 0)
    expect(run.arrest).toBeCloseTo(0.27)
    expect(updateArrest(run, ARREST_TIME, 1)).toBe(true)
    expect(finishArrest(run)).toBe(340)
    expect(run.phase).toBe('busted')
    expect(run.endReason).toBe('busted')
    expect(run.pending).toBe(0)
    expect(run.earned).toBe(340)
  })

  it('formatta timer e denaro in modo leggibile in italiano', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(65.9)).toBe('01:05')
    expect(formatMoney(1500).startsWith('$')).toBe(true)
    expect(formatMoney(1500).replace(/\D/g, '')).toBe('1500')
    expect(formatMoney(-2)).toBe('$-2')
  })
})
