import * as THREE from 'three'
import type { Renderer } from '../engine/renderer'
import type { Input } from '../engine/input'
import type { Audio } from '../engine/audio'
import { i18n } from '../engine/i18n'
import {
  ARREST_TIME, BLOCK_COORDS, CARS, CITY, CONFIG, HEAT_AT, type CarId, type Customization,
} from './config'
import {
  advanceRun, createRun, finishArrest, formatMoney, heatForTime, heatProgress, nearMissBonus, stuntBonus, updateArrest, type RunState,
} from './rules'
import { World, type BoostPad, type StuntPiece } from './world'
import { Effects } from './fx'
import { FollowCamera } from './camera'
import { Vehicle } from './vehicle'
import { CarVisual } from './carVisual'
import { instantiateCar, loadCarModel } from './assets'
import { Traffic } from './traffic'
import { Police } from './police'
import { Garage } from './garage'

export type GameMode = 'attract' | 'playing' | 'paused' | 'ended' | 'garage'

export type RunResult = {
  /** 'evaded' remains in the legacy type for saved/callback compatibility; Game never emits it. */
  reason: 'busted' | 'evaded' | 'quit'
  showResults: boolean
  elapsed: number
  heat: number
  earned: number
  stunts: number
  bestStunt: number
  nearMisses: number
  topSpeed: number
  distance: number
  carId: CarId
}

export type GameCallbacks = {
  onBank: (amount: number) => void
  onEnd: (result: RunResult) => void
  onBanner: (title: string, subtitle: string, tone: 'heat' | 'busted' | 'info') => void
  onPopup: (text: string, kind: 'money' | 'stunt' | 'near' | 'boost' | 'info', sub?: string) => void
  onStunt?: (labels: string[], bonus: number) => void
  onNearMiss?: (bonus: number) => void
  onHeatUp?: (heat: number) => void
  onImpact?: (strength: number) => void
  onReset?: () => void
}

export type HudInfo = {
  mode: GameMode
  speedKmh: number
  nitro: number
  nitroActive: boolean
  heat: number
  elapsed: number
  rate: number
  earned: number
  pending: number
  heatProgress: number
  nextStarIn: number
  nearestPolice: number
  policeCount: number
  arrestProgress: number
  pressure: number
  seen: boolean
  carName: string
  carId: CarId
  drift: number
  handbrake: boolean
  intro: boolean
}

export type MinimapData = {
  playerX: number
  playerZ: number
  yaw: number
  police: { x: number; z: number }[]
  pads: BoostPad[]
  stunts: StuntPiece[]
  roadCoords: readonly number[]
  blockCoords: readonly number[]
  bounds: number
  mode: GameMode
}

export class Game {
  readonly renderer: Renderer
  readonly input: Input
  readonly audio: Audio
  readonly world: World
  readonly fx: Effects
  readonly follow: FollowCamera
  readonly attractCam: THREE.PerspectiveCamera
  readonly garage: Garage
  readonly traffic: Traffic
  readonly police: Police
  readonly callbacks: GameCallbacks
  player: Vehicle
  playerVisual: CarVisual | null = null
  playerCarId: CarId = 'pulce'
  run: RunState = createRun()
  mode: GameMode = 'attract'
  time = 0
  reducedMotion = false
  private bankTimer = 0
  private trafficHitCooldown = 0
  private focus = new THREE.Vector3()

  constructor(renderer: Renderer, input: Input, audio: Audio, callbacks: GameCallbacks, carId: CarId = 'pulce') {
    this.renderer = renderer
    this.input = input
    this.audio = audio
    this.callbacks = callbacks
    const aspect = window.innerWidth / Math.max(1, window.innerHeight)
    this.world = new World()
    this.world.scene.environment = renderer.envMap
    this.world.scene.environmentIntensity = 0.42
    this.fx = new Effects()
    this.world.scene.add(this.fx.group)
    this.follow = new FollowCamera(aspect)
    this.attractCam = new THREE.PerspectiveCamera(56, aspect, 0.1, 1700)
    this.garage = new Garage(aspect)
    this.garage.scene.environment = renderer.envMap
    this.garage.scene.environmentIntensity = 0.6
    this.traffic = new Traffic(14)
    this.world.scene.add(this.traffic.group)
    this.police = new Police(this.world, {
      onRam: (speed, x, z) => {
        this.audio.play('crash', Math.min(0.85, 0.35 + speed * 0.025))
        this.follow.addShake(Math.min(0.8, 0.25 + speed * 0.02))
        this.fx.sparks(x, 0.5, z, 12, 0xffd28a, 8)
      },
    })
    this.world.scene.add(this.police.group)
    this.player = new Vehicle({
      carId, isPlayer: true,
      events: {
        onJump: (e) => {
          if (e.speed > 6) this.audio.play('jump_whoosh', Math.min(0.7, 0.35 + e.speed * 0.01), 0.9 + Math.min(0.3, e.speed * 0.006))
        },
        onLand: (e) => this.handleLanding(e),
        onImpact: (e) => {
          this.audio.play('crash', Math.min(0.95, 0.35 + e.speed * 0.035))
          this.follow.addShake(Math.min(1.1, 0.25 + e.speed * 0.04))
          const fx = this.player.forwardX(), fz = this.player.forwardZ()
          this.fx.sparks(this.player.pos.x + fx * this.player.length * 0.4, this.player.pos.y + 0.2, this.player.pos.z + fz * this.player.length * 0.4, 18, 0xffc45a, 10)
          this.callbacks.onImpact?.(e.speed)
        },
        onPad: () => {
          this.audio.play('nitro', 0.65)
          const fx = this.player.forwardX(), fz = this.player.forwardZ()
          this.fx.boost(this.player.pos.x, this.player.pos.y, this.player.pos.z, fx, fz)
          this.fx.ring(this.player.pos.x, this.player.pos.y, this.player.pos.z, 0x36e6ff, 0.6, 3.2, 0.45)
          this.callbacks.onPopup(i18n.t('hud.boost'), 'boost')
        },
        onReset: () => {
          this.audio.play('ui_click', 0.6)
          this.callbacks.onReset?.()
          this.callbacks.onPopup(i18n.t('popup.reset'), 'info')
        },
        onNitroStart: () => {
          this.audio.play('nitro', 0.5)
          this.follow.addShake(0.18)
        },
      },
    })
    this.world.update(0.016, this.focus)
  }

  private handleLanding(e: { airTime: number; distance: number; maxHeight: number; spinDeg: number; hard: boolean; x: number; z: number; onPlatform: boolean }): void {
    const v = this.player
    this.audio.play('land_thud', Math.min(0.8, 0.25 + e.airTime * 0.3))
    this.fx.dust(e.x, v.pos.y, e.z, e.hard ? 18 : 9)
    if (e.hard) {
      this.follow.addShake(Math.min(0.9, 0.3 + e.airTime * 0.25))
      this.fx.ring(e.x, v.pos.y, e.z, 0xffd9a0, 0.7, 4.2, 0.5)
    }
    const result = stuntBonus({ airTime: e.airTime, distance: e.distance, maxHeight: e.maxHeight, spinDeg: e.spinDeg })
    if (!result) return
    const run = this.run
    if (run.phase !== 'playing') return
    run.stunts += 1
    run.bestStunt = Math.max(run.bestStunt, result.bonus)
    run.earned += result.bonus
    run.pending += result.bonus
    this.audio.play('stunt_chime', 0.8)
    this.fx.confetti(e.x, v.pos.y, e.z)
    this.fx.ring(e.x, v.pos.y + 0.05, e.z, 0xff3fa4, 0.8, 5.5, 0.7)
    this.callbacks.onStunt?.(result.labels, result.bonus)
    this.callbacks.onPopup(i18n.t('popup.stunt', { bonus: result.bonus, label: result.labels[0] }), 'stunt', result.labels.slice(1).join(' • '))
  }

  private ensurePlayerVisual(carId: CarId, custom: Customization): void {
    if (this.playerVisual) {
      this.world.scene.remove(this.playerVisual.root)
      this.playerVisual.dispose()
      this.playerVisual = null
    }
    this.playerCarId = carId
    const visual = new CarVisual(carId, custom, 'player', instantiateCar(carId))
    visual.root.visible = false
    this.world.scene.add(visual.root)
    this.playerVisual = visual
  }

  async startRun(carId: CarId, custom: Customization): Promise<void> {
    try { await loadCarModel(carId) } catch { /* fall back to procedural body if a model is unavailable */ }
    this.ensurePlayerVisual(carId, custom)
    const def = CARS[carId]
    this.player = new Vehicle({
      carId, physics: def.physics, isPlayer: true,
      events: {
        onJump: (e) => { if (e.speed > 6) this.audio.play('jump_whoosh', Math.min(0.7, 0.35 + e.speed * 0.01), 0.9 + Math.min(0.3, e.speed * 0.006)) },
        onLand: (e) => this.handleLanding(e),
        onImpact: (e) => {
          this.audio.play('crash', Math.min(0.95, 0.35 + e.speed * 0.035))
          this.follow.addShake(Math.min(1.1, 0.25 + e.speed * 0.04))
          const fx = this.player.forwardX(), fz = this.player.forwardZ()
          this.fx.sparks(this.player.pos.x + fx * this.player.length * 0.4, this.player.pos.y + 0.2, this.player.pos.z + fz * this.player.length * 0.4, 18, 0xffc45a, 10)
          this.callbacks.onImpact?.(e.speed)
        },
        onPad: () => {
          this.audio.play('nitro', 0.65)
          const fx = this.player.forwardX(), fz = this.player.forwardZ()
          this.fx.boost(this.player.pos.x, this.player.pos.y, this.player.pos.z, fx, fz)
          this.fx.ring(this.player.pos.x, this.player.pos.y, this.player.pos.z, 0x36e6ff, 0.6, 3.2, 0.45)
          this.callbacks.onPopup(i18n.t('hud.boost'), 'boost')
        },
        onReset: () => {
          this.audio.play('ui_click', 0.6)
          this.callbacks.onReset?.()
          this.callbacks.onPopup(i18n.t('popup.reset'), 'info')
        },
        onNitroStart: () => { this.audio.play('nitro', 0.5); this.follow.addShake(0.18) },
      },
    })
    this.run = createRun()
    this.run.earned = 0
    this.run.pending = 0
    this.bankTimer = 0
    this.trafficHitCooldown = 0
    this.time = 0
    for (const pad of this.world.pads) pad.cooldown = 0
    this.player.placeAt(CITY.SPAWN.x, CITY.SPAWN.z, CITY.SPAWN.yaw, this.world)
    if (this.playerVisual) this.playerVisual.root.visible = true
    this.police.reset(this.player)
    this.police.setHeat(1, this.player)
    this.traffic.reset(this.player.pos.x, this.player.pos.z)
    this.follow.snap(this.player)
    this.mode = 'playing'
    this.audio.startMusic()
    this.audio.silenceDrive()
    this.audio.play('countdown', 0.75)
    this.callbacks.onHeatUp?.(1)
    this.callbacks.onBanner(i18n.t('hud.startBanner'), i18n.t('hud.startSub'), 'info')
  }

  pause(): boolean {
    if (this.mode !== 'playing') return false
    this.mode = 'paused'
    this.audio.silenceDrive()
    return true
  }

  resume(): boolean {
    if (this.mode !== 'paused') return false
    this.mode = 'playing'
    this.audio.startMusic()
    return true
  }

  private bankPending(): void {
    if (!this.run) return
    const amount = this.run.pending
    if (amount > 0.0001) {
      this.run.pending = 0
      this.callbacks.onBank(amount)
    }
  }

  private makeResult(reason: 'busted' | 'quit', showResults: boolean): RunResult {
    const run = this.run
    return {
      reason, showResults, elapsed: run.elapsed, heat: run.heat, earned: run.earned, stunts: run.stunts,
      bestStunt: run.bestStunt, nearMisses: run.nearMisses, topSpeed: run.topSpeed, distance: run.distance,
      carId: this.playerCarId,
    }
  }

  private finishRun(): void {
    if (this.run.phase !== 'playing') return
    const banked = finishArrest(this.run)
    if (banked > 0.0001) this.callbacks.onBank(banked)
    this.mode = 'ended'
    this.audio.silenceDrive()
    this.audio.play('busted', 0.9)
    const result = this.makeResult('busted', true)
    this.callbacks.onEnd(result)
  }

  /** Quit from pause: keep the money already earned, count the run, return to the title. */
  quitToTitle(): void {
    if (this.mode === 'playing' || this.mode === 'paused') {
      this.bankPending()
      if (this.run.phase === 'playing') {
        this.run.endReason = 'quit'
        this.callbacks.onEnd(this.makeResult('quit', false))
      }
    }
    this.toTitle()
  }

  toTitle(): void {
    this.mode = 'attract'
    this.audio.silenceDrive()
    if (this.playerVisual) this.playerVisual.root.visible = false
    this.police.reset(this.player)
  }

  openGarage(carId: CarId, custom: Customization): void {
    this.mode = 'garage'
    this.audio.silenceDrive()
    this.garage.setCar(carId, custom, instantiateCar(carId))
  }

  updateGarageCar(carId: CarId, custom: Customization): void {
    this.garage.setCar(carId, custom, instantiateCar(carId))
  }

  closeGarage(): void {
    this.mode = 'attract'
    if (this.playerVisual) this.playerVisual.root.visible = false
  }

  garageRotate(dx: number): void { this.garage.rotateBy(dx) }
  garageDragging(dragging: boolean): void { this.garage.setDragging(dragging) }

  setReducedMotion(value: boolean): void { this.reducedMotion = value }

  setAspect(aspect: number): void {
    this.follow.resize(aspect)
    this.garage.updateCamera(aspect)
    this.attractCam.aspect = aspect
    this.attractCam.updateProjectionMatrix()
  }

  applyShadowQuality(): void {
    const sun = this.world.sun
    const size = this.renderer.shadowMapSize
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
  }

  step(dt: number): void {
    this.time += dt
    for (const pad of this.world.pads) if ((pad.cooldown ?? 0) > 0) pad.cooldown = Math.max(0, (pad.cooldown ?? 0) - dt)
    if (this.mode === 'attract') {
      this.traffic.update(dt, this.time, null)
      return
    }
    if (this.mode === 'playing') this.stepPlaying(dt)
  }

  private stepPlaying(dt: number): void {
    const input = this.input
    if (input.consume('reset')) this.player.resetToRoad(this.world)
    const vInput = {
      throttle: input.move.y,
      steer: -input.move.x,
      handbrake: input.held('handbrake'),
      nitro: input.held('nitro'),
    }
    this.player.update(dt, vInput, this.world, this.time)
    const run = this.run
    if (run.phase !== 'playing') return

    // Near miss before moving traffic so it reflects the player's pass.
    const nm = this.traffic.checkNearMiss(this.player)
    if (nm) {
      const b = nearMissBonus()
      run.nearMisses += 1
      run.earned += b
      run.pending += b
      this.audio.play('near_miss', 0.75)
      this.fx.ring(nm.x, 0.05, nm.z, 0xffd447, 0.5, 2.8, 0.4)
      this.callbacks.onNearMiss?.(b)
      this.callbacks.onPopup(i18n.t('popup.nearMiss', { bonus: b }), 'near')
    }

    this.traffic.update(dt, this.time, this.player)
    this.trafficHitCooldown = Math.max(0, this.trafficHitCooldown - dt)
    const hit = this.traffic.collide(this.player, true)
    if (hit && this.trafficHitCooldown <= 0) {
      this.trafficHitCooldown = 0.45
      this.audio.play('crash', 0.7)
      this.follow.addShake(0.35)
      this.fx.sparks(this.player.pos.x, this.player.pos.y + 0.3, this.player.pos.z, 10, 0xffd28a, 7)
    }

    this.police.update(dt, this.time, this.player, false)
    for (const unit of this.police.units) this.traffic.collide(unit.vehicle, false)

    const adv = advanceRun(run, dt, CONFIG.run.heatTimeScale)
    if (adv.heatUp) {
      this.police.setHeat(run.heat, this.player)
      this.audio.play('wanted_up', 0.9)
      this.callbacks.onHeatUp?.(run.heat)
      this.callbacks.onBanner(i18n.t('hud.starsUp', { n: run.heat }), i18n.t('hud.starsUpText'), 'heat')
      this.fx.ring(this.player.pos.x, this.player.pos.y, this.player.pos.z, 0xff3fa4, 0.8, 5.2, 0.7)
    }

    run.topSpeed = Math.max(run.topSpeed, this.player.speedKmh)
    run.distance += Math.abs(this.player.speed) * dt

    if (updateArrest(run, dt, this.police.pressure)) {
      this.finishRun()
      return
    }

    this.bankTimer += dt
    if (this.bankTimer >= 0.5) {
      this.bankTimer = 0
      this.bankPending()
    }
  }

  private updateDriveAudio(): void {
    if (this.mode !== 'playing') {
      if (this.mode === 'attract' || this.mode === 'garage') this.audio.silenceDrive()
      return
    }
    const v = this.player
    const speedNorm = Math.min(1, Math.abs(v.speed) / Math.max(1, v.spec.maxSpeed))
    const rpm = Math.min(1, speedNorm * 0.85 + (v.throttle > 0.1 ? 0.15 : 0))
    const engine = 0.15 + (v.throttle > 0.1 ? 0.12 * v.throttle : 0) + (v.nitroActive ? 0.06 : 0)
    const tire = Math.min(0.45, v.drift * 0.34 + (v.handbrake && Math.abs(v.speed) > 6 ? 0.2 : 0))
    const siren = this.police.sirenLevel * 0.3
    this.audio.setDrive(engine, rpm, tire, siren)
  }

  render(_alpha: number, frameDt: number): void {
    const dt = Math.min(0.05, frameDt)
    if (this.mode === 'garage') {
      this.garage.render(dt, this.reducedMotion)
      this.renderer.render(this.garage.scene, this.garage.camera)
      return
    }
    if (this.mode === 'attract') {
      const a = this.time * 0.075 + 0.7
      const radius = 44
      this.attractCam.position.set(Math.cos(a) * radius, 19 + Math.sin(a * 0.8) * 3.5, Math.sin(a) * radius)
      this.attractCam.lookAt(0, 5.5, 0)
      this.focus.set(0, 0, 0)
      this.world.update(dt, this.focus)
      this.fx.update(dt)
      this.updateDriveAudio()
      this.renderer.render(this.world.scene, this.attractCam)
      return
    }
    const playing = this.mode === 'playing'
    const animDt = playing ? dt : 0.0001
    if (this.playerVisual) this.player.applyVisual(animDt, this.playerVisual, this.time)
    this.fx.update(animDt)
    this.follow.update(animDt, this.player, { nitro: this.player.nitroActive && playing, reducedMotion: this.reducedMotion, world: this.world })
    this.world.update(dt, this.player.pos)
    this.updateDriveAudio()
    this.renderer.render(this.world.scene, this.follow.camera)
  }

  hudInfo(): HudInfo {
    const run = this.run
    const hp = heatProgress(run.elapsed)
    return {
      mode: this.mode,
      speedKmh: this.player.speedKmh,
      nitro: this.player.nitro,
      nitroActive: this.player.nitroActive,
      heat: run.heat,
      elapsed: run.elapsed,
      rate: run.rate,
      earned: run.earned,
      pending: run.pending,
      heatProgress: hp.progress,
      nextStarIn: hp.remaining,
      nearestPolice: this.police.nearestDist,
      policeCount: this.police.count,
      arrestProgress: Math.min(1, run.arrest / ARREST_TIME),
      pressure: this.police.pressure,
      seen: this.police.seen,
      carName: CARS[this.playerCarId].name,
      carId: this.playerCarId,
      drift: this.player.drift,
      handbrake: this.player.handbrake,
      intro: run.elapsed < 7 && this.mode === 'playing',
    }
  }

  minimapData(): MinimapData {
    return {
      playerX: this.player.pos.x,
      playerZ: this.player.pos.z,
      yaw: this.player.yaw,
      police: this.police.units.map(u => ({ x: u.vehicle.pos.x, z: u.vehicle.pos.z })),
      pads: this.world.pads,
      stunts: this.world.stunts,
      roadCoords: this.world.roadCoords,
      blockCoords: BLOCK_COORDS,
      bounds: CITY.BOUND,
      mode: this.mode,
    }
  }

  /** Test/debug helper: jump the survival clock to a given time and reinforce accordingly. */
  debugSetTime(seconds: number): void {
    if (!this.run || this.mode !== 'playing') return
    this.run.elapsed = Math.max(0, seconds)
    this.run.heat = heatForTime(this.run.elapsed)
    this.police.setHeat(this.run.heat, this.player)
    this.callbacks.onHeatUp?.(this.run.heat)
  }

  debugTeleport(x: number, z: number, yaw = this.player.yaw): void {
    this.player.placeAt(x, z, yaw, this.world)
    this.follow.snap(this.player)
  }

  debugTimeForHeat(heat: number): number {
    return HEAT_AT[Math.max(1, Math.min(5, heat)) - 1] + 0.1
  }

  debugFormatMoney(value: number): string { return formatMoney(value) }
}
