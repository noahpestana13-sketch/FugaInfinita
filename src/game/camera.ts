import * as THREE from 'three'
import { CONFIG } from './config'
import type { Vehicle } from './vehicle'
import type { World } from './world'

export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera
  private orbitYaw = 0
  private orbitPitch = 0
  private orbitHold = 0
  private shake = 0
  private fov = CONFIG.camera.fov
  private lookTarget = new THREE.Vector3()
  private initialized = false
  private baseFovOverride: number | null = null

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, aspect, 0.1, 1600)
    this.camera.position.set(0, 12, 20)
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
  }

  addShake(amount: number): void {
    this.shake = Math.min(1.4, this.shake + amount)
  }

  orbit(dx: number, dy: number): void {
    this.orbitYaw -= dx
    this.orbitPitch = Math.max(-0.35, Math.min(0.55, this.orbitPitch + dy))
    this.orbitHold = 1.4
  }

  snap(vehicle: Vehicle): void {
    this.initialized = false
    this.orbitYaw = 0
    this.orbitPitch = 0
    this.update(0.016, vehicle, { nitro: false, reducedMotion: true, world: null })
    this.initialized = true
  }

  update(dt: number, vehicle: Vehicle, opts: { nitro: boolean; reducedMotion: boolean; world: World | null }): void {
    const aspect = this.camera.aspect
    const baseFov = this.baseFovOverride ?? CONFIG.camera.fov
    const portraitBoost = aspect < 1 ? Math.min(28, (1 / Math.max(0.3, aspect) - 1) * 24) : 0
    const speedNorm = Math.min(1, Math.abs(vehicle.speed) / Math.max(1, vehicle.spec.maxSpeed))
    const targetFov = Math.min(108, baseFov + portraitBoost + speedNorm * 5 + (opts.nitro ? 5.5 : 0))
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 4.5)
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov
      this.camera.updateProjectionMatrix()
    }

    if (this.orbitHold > 0) this.orbitHold -= dt
    else {
      this.orbitYaw += (0 - this.orbitYaw) * Math.min(1, dt * 3.2)
      this.orbitPitch += (0 - this.orbitPitch) * Math.min(1, dt * 3.2)
    }

    const dist = CONFIG.camera.distance + speedNorm * 0.9 + (opts.nitro ? 0.7 : 0)
    const height = 2.95 + speedNorm * 0.35 + this.orbitPitch * 4.5
    const angle = vehicle.yaw + Math.PI + this.orbitYaw
    const desired = new THREE.Vector3(
      vehicle.pos.x + Math.sin(angle) * dist,
      vehicle.pos.y + height,
      vehicle.pos.z + Math.cos(angle) * dist,
    )
    if (opts.world) {
      const ground = opts.world.groundAt(desired.x, desired.z) + 0.9
      if (desired.y < ground) desired.y = ground
    }
    const lookAt = new THREE.Vector3(
      vehicle.pos.x + vehicle.forwardX() * (2.6 + speedNorm * 3.0),
      vehicle.pos.y + 1.35,
      vehicle.pos.z + vehicle.forwardZ() * (3.2 + speedNorm * 3.2),
    )

    if (!this.initialized) {
      this.camera.position.copy(desired)
      this.lookTarget.copy(lookAt)
      this.initialized = true
    } else {
      const follow = 1 - Math.exp(-dt * (5.5 + speedNorm * 2.5))
      this.camera.position.lerp(desired, follow)
      this.lookTarget.lerp(lookAt, 1 - Math.exp(-dt * 9))
    }

    this.shake *= Math.exp(-dt * 5.5)
    if (this.shake > 0.002) {
      const amp = this.shake * (opts.reducedMotion ? 0.15 : 0.32)
      this.camera.position.x += (Math.random() - 0.5) * amp
      this.camera.position.y += (Math.random() - 0.5) * amp
      this.camera.position.z += (Math.random() - 0.5) * amp
    }
    this.camera.lookAt(this.lookTarget)
    // Subtle roll from lateral steering for arcade energy (disabled in reduced motion).
    if (!opts.reducedMotion) {
      this.camera.rotateZ(-vehicle.steer * Math.min(1, Math.abs(vehicle.speed) / 25) * 0.018)
    }
  }
}
