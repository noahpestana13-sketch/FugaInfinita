import * as THREE from 'three'
import { CARS, CITY, type CarId, defaultCustom } from './config'
import { instantiateCar } from './assets'
import { CarVisual } from './carVisual'
import type { Vehicle } from './vehicle'

const DIRS: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]] // +Z, +X, -Z, -X
const COLORS = ['#f2c14e', '#3fb8c9', '#e86fa8', '#5ac98b', '#ff8a1f', '#8b6cff', '#f4f6ff', '#ff5a5a', '#49a6ff', '#ffd23f']
const CAR_POOL: CarId[] = ['viper', 'pulce', 'pulce', 'viper', 'stallion', 'viper', 'pulce']

type TrafficCar = {
  visual: CarVisual
  x: number
  z: number
  yaw: number
  speed: number
  baseSpeed: number
  nodeIx: number
  nodeIz: number
  dirIdx: number
  targetIx: number
  targetIz: number
  stopTimer: number
  hitCooldown: number
  nearMissCooldown: number
  radius: number
  color: string
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
function lerpAngle(a: number, b: number, t: number): number {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

export class Traffic {
  readonly cars: TrafficCar[] = []
  readonly group = new THREE.Group()
  private worldSize = CITY.ROAD_COORDS.length
  private rand: () => number

  constructor(count = 14) {
    let seed = 9137
    this.rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    for (let i = 0; i < count; i++) this.cars.push(this.makeCar(i))
  }

  private roadX(ix: number): number { return CITY.ROAD_COORDS[ix] }
  private roadZ(iz: number): number { return CITY.ROAD_COORDS[iz] }

  private lanePoint(ix: number, iz: number, dirIdx: number): { x: number; z: number } {
    const [dx, dz] = DIRS[dirIdx]
    // Right vector for travel direction (dx, dz) in our coordinate convention is (-dz, dx).
    const rx = -dz, rz = dx
    return { x: this.roadX(ix) + rx * 3.4, z: this.roadZ(iz) + rz * 3.4 }
  }

  private makeCar(i: number): TrafficCar {
    const carId = CAR_POOL[i % CAR_POOL.length]
    const color = COLORS[i % COLORS.length]
    const src = instantiateCar(carId)
    const visual = new CarVisual(carId, { ...defaultCustom(carId), paint: color }, 'traffic', src, color)
    visual.root.rotation.order = 'YXZ'
    this.group.add(visual.root)
    const nodeIx = Math.floor(this.rand() * this.worldSize)
    const nodeIz = Math.floor(this.rand() * this.worldSize)
    const dirIdx = Math.floor(this.rand() * 4)
    const [dx, dz] = DIRS[dirIdx]
    const targetIx = clamp(nodeIx + dx, 0, this.worldSize - 1)
    const targetIz = clamp(nodeIz + dz, 0, this.worldSize - 1)
    const p = this.lanePoint(nodeIx, nodeIz, dirIdx)
    return {
      visual, x: p.x, z: p.z, yaw: Math.atan2(dx, dz), speed: 0,
      baseSpeed: 8 + this.rand() * 5, nodeIx, nodeIz, dirIdx, targetIx, targetIz,
      stopTimer: 0, hitCooldown: 0, nearMissCooldown: 0, radius: CARS[carId].width * 0.5, color,
    }
  }

  reset(playerX: number, playerZ: number): void {
    for (const car of this.cars) {
      for (let tries = 0; tries < 20; tries++) {
        const ix = Math.floor(this.rand() * this.worldSize)
        const iz = Math.floor(this.rand() * this.worldSize)
        const dirIdx = Math.floor(this.rand() * 4)
        const p = this.lanePoint(ix, iz, dirIdx)
        if (Math.hypot(p.x - playerX, p.z - playerZ) < 35) continue
        const [dx, dz] = DIRS[dirIdx]
        car.nodeIx = ix; car.nodeIz = iz; car.dirIdx = dirIdx
        car.targetIx = clamp(ix + dx, 0, this.worldSize - 1)
        car.targetIz = clamp(iz + dz, 0, this.worldSize - 1)
        car.x = p.x; car.z = p.z
        car.yaw = Math.atan2(dx, dz)
        car.speed = car.baseSpeed * 0.6
        car.stopTimer = 0; car.hitCooldown = 0; car.nearMissCooldown = 0
        break
      }
    }
  }

  private chooseDir(car: TrafficCar): number {
    const [dx, dz] = DIRS[car.dirIdx]
    const straight = car.dirIdx
    const left = (car.dirIdx + 3) % 4
    const right = (car.dirIdx + 1) % 4
    const options: number[] = []
    for (const d of [straight, left, right]) {
      const [ndx, ndz] = DIRS[d]
      const nx = car.nodeIx + ndx, nz = car.nodeIz + ndz
      if (nx >= 0 && nx < this.worldSize && nz >= 0 && nz < this.worldSize) options.push(d)
    }
    if (!options.length) return (car.dirIdx + 2) % 4
    const r = this.rand()
    if (options.length === 1) return options[0]
    // Prefer going straight, but turn often enough to keep the city alive.
    if (r < 0.56) return options.includes(straight) ? straight : options[0]
    return options[Math.floor(this.rand() * options.length)]
    void dx; void dz
  }

  update(dt: number, time: number, player: Vehicle | null): void {
    for (const car of this.cars) {
      car.hitCooldown = Math.max(0, car.hitCooldown - dt)
      car.nearMissCooldown = Math.max(0, car.nearMissCooldown - dt)
      car.stopTimer = Math.max(0, car.stopTimer - dt)
      const [dx, dz] = DIRS[car.dirIdx]
      const tp = this.lanePoint(car.targetIx, car.targetIz, car.dirIdx)
      const tx = tp.x, tz = tp.z
      let toX = tx - car.x, toZ = tz - car.z
      let dist = Math.hypot(toX, toZ)
      if (dist < 1.4) {
        // Arrived at the intersection: pick the next road.
        car.nodeIx = car.targetIx
        car.nodeIz = car.targetIz
        const oldDir = car.dirIdx
        car.dirIdx = this.chooseDir(car)
        const [ndx, ndz] = DIRS[car.dirIdx]
        car.targetIx = clamp(car.nodeIx + ndx, 0, this.worldSize - 1)
        car.targetIz = clamp(car.nodeIz + ndz, 0, this.worldSize - 1)
        if (car.dirIdx !== oldDir) {
          // Ease onto the new lane from the intersection centre.
          const np = this.lanePoint(car.nodeIx, car.nodeIz, car.dirIdx)
          car.x += (np.x - car.x) * 0.5
          car.z += (np.z - car.z) * 0.5
        }
        const nt = this.lanePoint(car.targetIx, car.targetIz, car.dirIdx)
        toX = nt.x - car.x; toZ = nt.z - car.z
        dist = Math.max(0.01, Math.hypot(toX, toZ))
      }
      const desiredYaw = Math.atan2(toX, toZ)
      car.yaw = lerpAngle(car.yaw, desiredYaw, Math.min(1, dt * 5.5))

      let targetSpeed = car.baseSpeed
      if (car.stopTimer > 0) targetSpeed = 0
      if (player) {
        const pdx = player.pos.x - car.x, pdz = player.pos.z - car.z
        const pd = Math.hypot(pdx, pdz)
        if (pd < 14 && Math.abs(player.pos.y - 0) < 2.5) {
          // Slow down if the player is in front of us.
          const ahead = pdx * dx + pdz * dz
          if (ahead > -2) targetSpeed = pd < 6.5 ? 0 : Math.min(targetSpeed, 3.5)
        }
      }
      // Slow for sharp turns at intersections.
      const turnDelta = Math.abs(((desiredYaw - car.yaw + Math.PI) % (Math.PI * 2)) - Math.PI)
      if (turnDelta > 0.5) targetSpeed = Math.min(targetSpeed, 5.5)
      car.speed += (targetSpeed - car.speed) * Math.min(1, dt * 2.4)
      const move = Math.min(dist, car.speed * dt)
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw)
      car.x += fx * move
      car.z += fz * move
      const y = 0
      car.visual.root.position.set(car.x, y, car.z)
      car.visual.root.rotation.set(0, car.yaw, 0)
      const steer = clamp((((desiredYaw - car.yaw + Math.PI) % (Math.PI * 2)) - Math.PI) * 1.8, -0.8, 0.8)
      car.visual.update(dt, { speed: car.speed, steer, brake: car.stopTimer > 0, nitro: false, grounded: true }, time + car.nodeIx)
    }
  }

  /** Resolve car-to-vehicle collisions. Returns the first traffic car hit, if any. */
  collide(vehicle: Vehicle, isPlayer: boolean): TrafficCar | null {
    if (Math.abs(vehicle.pos.y) > 2.2) return null
    let hit: TrafficCar | null = null
    for (const car of this.cars) {
      const dx = vehicle.pos.x - car.x, dz = vehicle.pos.z - car.z
      const d = Math.hypot(dx, dz)
      const minD = car.radius + vehicle.radius + 0.25
      if (d >= minD || d < 1e-4) continue
      const nx = dx / d, nz = dz / d
      const pen = minD - d
      vehicle.pos.x += nx * pen * 0.75
      vehicle.pos.z += nz * pen * 0.75
      const relSpeed = Math.abs(vehicle.speed)
      const impulse = isPlayer ? 2.5 + Math.min(5, relSpeed * 0.22) : 2
      vehicle.pushFrom(nx, nz, impulse)
      vehicle.vx *= 0.82
      vehicle.vz *= 0.82
      car.stopTimer = 1.1
      car.hitCooldown = 0.9
      if (!hit) hit = car
    }
    return hit
  }

  /** Award a near miss when the player passes close at speed. */
  checkNearMiss(vehicle: Vehicle): { x: number; z: number } | null {
    if (Math.abs(vehicle.speed) < 13) return null
    if (Math.abs(vehicle.pos.y) > 2.2) return null
    for (const car of this.cars) {
      if (car.nearMissCooldown > 0) continue
      const d = Math.hypot(vehicle.pos.x - car.x, vehicle.pos.z - car.z)
      if (d > 2.3 && d < 4.4) {
        car.nearMissCooldown = 4.5
        return { x: (vehicle.pos.x + car.x) / 2, z: (vehicle.pos.z + car.z) / 2 }
      }
    }
    return null
  }

  dispose(): void {
    for (const car of this.cars) car.visual.dispose()
  }
}
