import * as THREE from 'three'
import { CARS, CITY, CONFIG, type CarId, type CarPhysics } from './config'
import type { World } from './world'
import type { CarVisual } from './carVisual'

export type VehicleInput = { throttle: number; steer: number; handbrake: boolean; nitro: boolean }
export type LandEvent = { airTime: number; distance: number; maxHeight: number; spinDeg: number; hard: boolean; x: number; z: number; onPlatform: boolean }
export type ImpactEvent = { speed: number; x: number; z: number }
export type JumpEvent = { speed: number; vy: number }
export type VehicleEvents = {
  onJump?: (e: JumpEvent) => void
  onLand?: (e: LandEvent) => void
  onImpact?: (e: ImpactEvent) => void
  onPad?: () => void
  onReset?: () => void
  onNitroStart?: () => void
}
export type VehicleOptions = {
  carId: CarId
  physics?: CarPhysics
  speedScale?: number
  isPlayer?: boolean
  events?: VehicleEvents
  maxSpeedCap?: number
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export class Vehicle {
  readonly pos = new THREE.Vector3()
  yaw = 0
  vx = 0
  vy = 0
  vz = 0
  speed = 0
  steer = 0
  yawRate = 0
  grounded = true
  nitro = 100
  nitroActive = false
  drift = 0
  handbrake = false
  throttle = 0
  airTime = 0
  airStartX = 0
  airStartZ = 0
  maxY = 0
  airYawDelta = 0
  lastLanding: LandEvent | null = null
  readonly carId: CarId
  readonly spec: CarPhysics
  readonly length: number
  readonly width: number
  readonly height: number
  readonly wheelBase: number
  readonly radius: number
  readonly isPlayer: boolean
  private speedScale: number
  private events: VehicleEvents
  private invuln = 0
  private impactCooldown = 0
  private stuckTime = 0
  private groundVy = 0
  private visualPitch = 0
  private visualRoll = 0
  private accelVisual = 0
  private lastImpactTime = 0
  resetCount = 0

  constructor(opts: VehicleOptions) {
    const def = CARS[opts.carId]
    this.carId = opts.carId
    this.spec = opts.physics ?? def.physics
    this.speedScale = opts.speedScale ?? 1
    this.length = def.length
    this.width = def.width
    this.height = def.height
    this.wheelBase = def.wheelBase
    this.radius = def.width * 0.47
    this.isPlayer = opts.isPlayer ?? false
    this.events = opts.events ?? {}
  }

  forwardX(): number { return Math.sin(this.yaw) }
  forwardZ(): number { return Math.cos(this.yaw) }
  get speedKmh(): number { return Math.abs(this.speed) * 3.6 }
  get maxSpeed(): number { return this.spec.maxSpeed * this.speedScale * (this.nitroActive ? this.spec.nitroPower : 1) }

  placeAt(x: number, z: number, yaw: number, world: World): void {
    this.pos.set(x, world.groundAt(x, z), z)
    this.yaw = yaw
    this.vx = this.vy = this.vz = 0
    this.speed = 0
    this.steer = 0
    this.yawRate = 0
    this.grounded = true
    this.airTime = 0
    this.airYawDelta = 0
    this.groundVy = 0
    this.stuckTime = 0
    this.visualPitch = 0
    this.visualRoll = 0
  }

  resetToRoad(world: World, silent = false): void {
    const p = world.nearestRoadPoint(this.pos.x, this.pos.z, this.yaw)
    this.placeAt(p.x, p.z, p.yaw, world)
    this.nitro = Math.max(this.nitro, 35)
    this.invuln = 1.2
    this.resetCount++
    if (!silent) this.events.onReset?.()
  }

  private applyWallResponse(nx: number, nz: number, restitution: number, impactRef: { speed: number }): void {
    const vn = this.vx * nx + this.vz * nz
    if (vn < 0) {
      this.vx -= (1 + restitution) * vn * nx
      this.vz -= (1 + restitution) * vn * nz
      const hitSpeed = -vn
      if (hitSpeed > impactRef.speed) impactRef.speed = hitSpeed
    }
  }

  private resolveColliders(world: World): number {
    const fx = this.forwardX(), fz = this.forwardZ()
    const r = this.radius
    const offsets = [-this.length * 0.28, 0, this.length * 0.28]
    const impact = { speed: 0 }
    for (let pass = 0; pass < 2; pass++) {
      for (const off of offsets) {
        const cx = this.pos.x + fx * off, cz = this.pos.z + fz * off
        for (const c of world.colliders) {
          if (c.platform && this.pos.y >= c.top - 1.5) continue
          if (c.top < this.pos.y - 0.1) continue
          const px = clamp(cx, c.minX, c.maxX)
          const pz = clamp(cz, c.minZ, c.maxZ)
          let dx = cx - px, dz = cz - pz
          const d2 = dx * dx + dz * dz
          if (d2 >= r * r) continue
          let nx: number, nz: number, pen: number
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2)
            nx = dx / d; nz = dz / d
            pen = r - d
          } else {
            // Circle center is inside the box: push out through the nearest face.
            const left = cx - c.minX, right = c.maxX - cx, top = cz - c.minZ, bottom = c.maxZ - cz
            const m = Math.min(left, right, top, bottom)
            if (m === left) { nx = -1; nz = 0; pen = left + r }
            else if (m === right) { nx = 1; nz = 0; pen = right + r }
            else if (m === top) { nx = 0; nz = -1; pen = top + r }
            else { nx = 0; nz = 1; pen = bottom + r }
          }
          this.pos.x += nx * pen
          this.pos.z += nz * pen
          this.applyWallResponse(nx, nz, 0.18, impact)
        }
      }
    }
    // World boundary.
    const bound = CITY.BOUND - 1.5
    if (this.pos.x > bound) { this.pos.x = bound; this.applyWallResponse(-1, 0, 0.15, impact) }
    if (this.pos.x < -bound) { this.pos.x = -bound; this.applyWallResponse(1, 0, 0.15, impact) }
    if (this.pos.z > bound) { this.pos.z = bound; this.applyWallResponse(0, -1, 0.15, impact) }
    if (this.pos.z < -bound) { this.pos.z = -bound; this.applyWallResponse(0, 1, 0.15, impact) }
    return impact.speed
  }

  update(dtRaw: number, input: VehicleInput, world: World, time = 0): void {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw))
    this.invuln = Math.max(0, this.invuln - dt)
    this.impactCooldown = Math.max(0, this.impactCooldown - dt)
    const throttle = clamp(input.throttle, -1, 1)
    const steerInput = clamp(input.steer, -1, 1)
    this.throttle = throttle
    this.handbrake = input.handbrake
    const steerRate = this.grounded ? 9 : 5
    this.steer += (steerInput - this.steer) * Math.min(1, dt * steerRate)

    const fx0 = this.forwardX(), fz0 = this.forwardZ()
    const rx0 = -fz0, rz0 = fx0 // right vector
    let vF = this.vx * fx0 + this.vz * fz0
    let vR = this.vx * rx0 + this.vz * rz0

    // Nitro availability and refill.
    const wantNitro = this.isPlayer && input.nitro && this.nitro > 0.5 && vF > 1.5
    const wasNitro = this.nitroActive
    this.nitroActive = wantNitro && this.grounded
    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - 25 * dt)
      if (!wasNitro) this.events.onNitroStart?.()
    } else {
      this.nitro = Math.min(100, this.nitro + 5.5 * dt)
    }

    let yawRate = 0
    if (this.grounded) {
      const nitroMul = this.nitroActive ? this.spec.nitroPower : 1
      const maxF = this.spec.maxSpeed * this.speedScale * nitroMul
      const accel = this.spec.accel * (this.nitroActive ? 1.28 : 1)
      let aF = 0
      if (throttle > 0.03) {
        if (vF < -1.0) aF += this.spec.brake * throttle
        else aF += accel * throttle * Math.max(0.16, 1 - 0.55 * clamp(vF / maxF, 0, 1))
      } else if (throttle < -0.03) {
        if (vF > 1.0) aF += this.spec.brake * throttle
        else aF += this.spec.accel * 0.62 * throttle * Math.max(0, 1 + vF / 13)
      }
      // Coasting drag and aero drag.
      aF -= vF * 0.22
      if (Math.abs(throttle) < 0.03) aF -= Math.sign(vF) * Math.min(Math.abs(vF) / dt, 1.4)
      if (this.handbrake) aF -= vF * 0.9
      if (!world.isRoad(this.pos.x, this.pos.z)) aF -= vF * 0.5
      vF += aF * dt
      if (vF > maxF) vF -= (vF - maxF) * Math.min(1, dt * 1.8)
      if (vF < -13) vF = -13

      // Lateral grip: strong normally, loose under handbrake for drifts.
      let grip = this.spec.grip * (this.isPlayer ? CONFIG.player.gripScale : 1)
      if (this.handbrake) grip = 1.55
      if (!world.isRoad(this.pos.x, this.pos.z)) grip *= 0.86
      vR *= Math.exp(-grip * dt)
      if (this.handbrake && Math.abs(vF) > 6) {
        // Convert a bit of forward speed into slide while turning.
        vR -= this.steer * Math.abs(vF) * 0.55 * dt * Math.sign(vF)
      }

      const speedFactor = clamp(Math.abs(vF) / 6.5, 0, 1) * (1 - 0.4 * clamp(Math.abs(vF) / Math.max(1, this.spec.maxSpeed), 0, 1))
      const dir = vF >= 0 ? 1 : -1
      const steerScale = this.isPlayer ? CONFIG.player.steerScale : 1
      yawRate = this.steer * this.spec.steer * steerScale * speedFactor * dir * (this.handbrake ? 1.32 : 1)
      this.yaw += yawRate * dt

      const fx = this.forwardX(), fz = this.forwardZ()
      const rx = -fz, rz = fx
      this.vx = fx * vF + rx * vR
      this.vz = fz * vF + rz * vR
    } else {
      // Airborne: keep momentum, allow a little yaw control for spins.
      const airYawRate = steerInput * 2.35
      this.yaw += airYawRate * dt
      this.airYawDelta += airYawRate * dt
      this.vx *= Math.exp(-0.03 * dt)
      this.vz *= Math.exp(-0.03 * dt)
      vF = this.vx * this.forwardX() + this.vz * this.forwardZ()
      vR = 0
    }
    this.yawRate = yawRate
    this.speed = this.vx * this.forwardX() + this.vz * this.forwardZ()
    this.drift = this.grounded ? clamp(Math.abs(vR) / 9, 0, 1) : 0

    const oldX = this.pos.x, oldZ = this.pos.z
    this.pos.x += this.vx * dt
    this.pos.z += this.vz * dt

    const wallImpact = this.resolveColliders(world)
    if (wallImpact > 2.5 && this.impactCooldown <= 0) {
      this.impactCooldown = 0.22
      this.lastImpactTime = time
      if (this.invuln <= 0) this.events.onImpact?.({ speed: wallImpact, x: this.pos.x, z: this.pos.z })
    }

    const ground = world.groundAt(this.pos.x, this.pos.z)
    if (this.grounded) {
      const prevY = this.pos.y
      const dy = ground - prevY
      const stepUp = 0.95 + Math.abs(this.speed) * dt * 0.45
      const dropOff = 0.42 + Math.abs(this.speed) * dt * 0.38
      if (dy > stepUp) {
        // Abrupt step (ramp side or platform edge): treat as a wall instead of teleporting up.
        this.pos.x = oldX
        this.pos.z = oldZ
        this.vx *= 0.25
        this.vz *= 0.25
        this.pos.y = prevY
        this.groundVy = 0
        if (this.impactCooldown <= 0) {
          this.impactCooldown = 0.25
          this.events.onImpact?.({ speed: Math.max(6, Math.hypot(this.vx, this.vz)), x: this.pos.x, z: this.pos.z })
        }
      } else if (dy < -dropOff) {
        // Left a ledge or ramp lip: become airborne with the ramp's vertical speed.
        this.grounded = false
        this.vy = Math.max(0, this.groundVy)
        this.airTime = 0
        this.airStartX = this.pos.x
        this.airStartZ = this.pos.z
        this.maxY = this.pos.y
        this.airYawDelta = 0
        this.events.onJump?.({ speed: Math.hypot(this.vx, this.vz), vy: this.vy })
      } else {
        this.groundVy = clamp(dy / dt, -25, 25)
        this.pos.y = ground
        this.vy = 0
      }
    }
    if (!this.grounded) {
      this.vy -= 26 * dt
      this.pos.y += this.vy * dt
      this.airTime += dt
      if (this.pos.y > this.maxY) this.maxY = this.pos.y
      const g = world.groundAt(this.pos.x, this.pos.z)
      if (this.pos.y <= g) {
        if (g - this.pos.y > 1.15) {
          // Slammed into the side of a ramp/platform while airborne: bounce off.
          this.pos.x = oldX
          this.pos.z = oldZ
          this.vx *= -0.2
          this.vz *= -0.2
          this.pos.y = Math.max(this.pos.y, world.groundAt(this.pos.x, this.pos.z))
        } else {
          const landing = this.vy
          this.pos.y = g
          this.vy = 0
          this.grounded = true
          this.groundVy = 0
          const ev: LandEvent = {
            airTime: this.airTime,
            distance: Math.hypot(this.pos.x - this.airStartX, this.pos.z - this.airStartZ),
            maxHeight: Math.max(0, this.maxY - g),
            spinDeg: Math.abs(this.airYawDelta) * 180 / Math.PI,
            hard: landing < -8.5,
            x: this.pos.x,
            z: this.pos.z,
            onPlatform: g > 1.5,
          }
          this.lastLanding = ev
          this.events.onLand?.(ev)
          this.airTime = 0
          this.airYawDelta = 0
        }
      }
    }

    // Boost pads (player only).
    if (this.isPlayer && this.grounded) {
      for (const pad of world.pads) {
        if ((pad.cooldown ?? 0) > 0) continue
        const dx = this.pos.x - pad.x, dz = this.pos.z - pad.z
        const cos = Math.cos(pad.dir), sin = Math.sin(pad.dir)
        const lx = dx * cos - dz * sin
        const lz = dx * sin + dz * cos
        if (Math.abs(lx) <= pad.w / 2 && Math.abs(lz) <= pad.d / 2) {
          pad.cooldown = 1.5
          this.nitro = Math.min(100, this.nitro + 45)
          const fx = this.forwardX(), fz = this.forwardZ()
          const maxF = this.spec.maxSpeed * this.speedScale
          const cur = this.vx * fx + this.vz * fz
          const add = clamp(cur + 8, cur, maxF * 1.08) - cur
          this.vx += fx * add
          this.vz += fz * add
          this.events.onPad?.()
        }
      }
    }

    // Stuck detection and automatic recovery for the player.
    if (this.isPlayer && this.grounded && Math.abs(this.speed) < 1.0 && Math.abs(throttle) > 0.4 && !this.handbrake) {
      this.stuckTime += dt
      if (this.stuckTime > 3.5) {
        this.stuckTime = 0
        this.resetToRoad(world)
      }
    } else this.stuckTime = 0

    // Visual body lean and slope alignment.
    let targetPitch: number
    if (this.grounded) {
      const fx = this.forwardX(), fz = this.forwardZ()
      const frontH = world.groundAt(this.pos.x + fx * this.wheelBase * 0.9, this.pos.z + fz * this.wheelBase * 0.9)
      const rearH = world.groundAt(this.pos.x - fx * this.wheelBase * 0.9, this.pos.z - fz * this.wheelBase * 0.9)
      targetPitch = -Math.atan2(frontH - rearH, this.wheelBase * 1.8)
      const accel = (vF - (this.lastSpeedForAccel ?? vF)) / dt
      this.lastSpeedForAccel = vF
      this.accelVisual += (clamp(accel, -30, 30) - this.accelVisual) * Math.min(1, dt * 5)
      targetPitch -= clamp(this.accelVisual * 0.004, -0.055, 0.055)
    } else {
      targetPitch = -clamp(this.vy * 0.024, -0.42, 0.42)
    }
    const targetRoll = this.grounded
      ? clamp(yawRate * Math.max(0, this.speed) * 0.011 + (this.handbrake ? vR * 0.012 : 0), -0.15, 0.15)
      : clamp(-vR * 0.008, -0.08, 0.08)
    const smooth = Math.min(1, dt * (this.grounded ? 10 : 4))
    this.visualPitch += (targetPitch - this.visualPitch) * smooth
    this.visualRoll += (targetRoll - this.visualRoll) * smooth
  }
  private lastSpeedForAccel?: number

  /** Sync the visual root transform and animate wheels/lights. */
  applyVisual(dt: number, visual: CarVisual, time: number): void {
    visual.root.position.copy(this.pos)
    visual.root.rotation.order = 'YXZ'
    visual.root.rotation.set(this.visualPitch, this.yaw, this.visualRoll)
    visual.update(dt, {
      speed: this.speed,
      steer: this.steer,
      brake: this.throttle < -0.1 && this.speed > 0.5 || (this.handbrake && Math.abs(this.speed) > 2),
      nitro: this.nitroActive,
      grounded: this.grounded,
    }, time)
  }

  /** Push the car from an external collision (police/traffic). */
  pushFrom(nx: number, nz: number, impulse: number): void {
    this.vx += nx * impulse
    this.vz += nz * impulse
    this.pos.x += nx * 0.15
    this.pos.z += nz * 0.15
  }

  get invulnerable(): boolean { return this.invuln > 0 }
  get lastImpact(): number { return this.lastImpactTime }
}
