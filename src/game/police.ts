import * as THREE from 'three'
import { CONFIG, POLICE_COUNT, POLICE_SPEED, defaultCustom } from './config'
import { instantiateCar } from './assets'
import { CarVisual } from './carVisual'
import { Vehicle, type VehicleInput } from './vehicle'
import type { World } from './world'

export type PoliceEvents = {
  onRam?: (speed: number, x: number, z: number) => void
  onSpawn?: () => void
}

export type PoliceUnit = {
  vehicle: Vehicle
  visual: CarVisual
  path: { ix: number; iz: number }[]
  pathIdx: number
  repathTimer: number
  reverseTimer: number
  reverseSteer: number
  stuckTime: number
  ramCooldown: number
  farTimer: number
  input: VehicleInput
  lastGoalIx: number
  lastGoalIz: number
  id: number
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
function wrapAngle(a: number): number {
  let d = ((a + Math.PI) % (Math.PI * 2)) - Math.PI
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

export class Police {
  readonly units: PoliceUnit[] = []
  readonly group = new THREE.Group()
  nearestDist = Infinity
  nearestUnit: PoliceUnit | null = null
  seen = false
  pressure = 0
  sirenLevel = 0
  private world: World
  private events: PoliceEvents
  private nextId = 1
  private heat = 1

  constructor(world: World, events: PoliceEvents = {}) {
    this.world = world
    this.events = events
  }

  get count(): number { return this.units.length }

  private makeSpec(heat: number) {
    const extra = POLICE_SPEED[Math.max(1, Math.min(5, heat))]
    const scale = CONFIG.police.speedScale
    return {
      maxSpeed: (30 + extra) * scale,
      accel: (17.5 + heat * 0.85) * (0.75 + 0.25 * scale),
      brake: 26,
      steer: 1.78,
      grip: 8.4,
      nitroPower: 1,
      mass: 1.1,
    }
  }

  private spawnUnit(player: Vehicle): PoliceUnit {
    const spec = this.makeSpec(this.heat)
    const vehicle = new Vehicle({ carId: 'stallion', physics: spec, isPlayer: false })
    const src = instantiateCar('stallion')
    const visual = new CarVisual('stallion', defaultCustom('stallion'), 'police', src)
    this.group.add(visual.root)
    let p: { x: number; z: number; yaw: number }
    if (this.units.length === 0) {
      // The first patrol car starts on the same road just behind the player, lights flashing.
      const back = 40
      const fwdX = Math.sin(player.yaw), fwdZ = Math.cos(player.yaw)
      const rp = this.world.nearestRoadPoint(player.pos.x - fwdX * back, player.pos.z - fwdZ * back, player.yaw)
      p = { x: rp.x, z: rp.z, yaw: player.yaw }
    } else {
      p = this.world.spawnPointAway(player.pos.x, player.pos.z, 62, 112)
      if (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 40) {
        p = this.world.spawnPointAway(player.pos.x, player.pos.z, 55, 150)
      }
    }
    vehicle.placeAt(p.x, p.z, p.yaw, this.world)
    const unit: PoliceUnit = {
      vehicle, visual, path: [], pathIdx: 0, repathTimer: Math.random() * 0.4,
      reverseTimer: 0, reverseSteer: 1, stuckTime: 0, ramCooldown: 0, farTimer: 0,
      input: { throttle: 0, steer: 0, handbrake: false, nitro: false },
      lastGoalIx: -1, lastGoalIz: -1, id: this.nextId++,
    }
    this.units.push(unit)
    this.events.onSpawn?.()
    return unit
  }

  private removeUnit(unit: PoliceUnit): void {
    this.group.remove(unit.visual.root)
    unit.visual.dispose()
    const i = this.units.indexOf(unit)
    if (i >= 0) this.units.splice(i, 1)
  }

  /** Match the active police count to the wanted level. */
  setHeat(heat: number, player: Vehicle): void {
    this.heat = clamp(Math.round(heat), 1, 5)
    const desired = POLICE_COUNT[this.heat]
    while (this.units.length < desired) this.spawnUnit(player)
    while (this.units.length > desired) {
      const unit = this.units[this.units.length - 1]
      if (unit) this.removeUnit(unit)
    }
  }

  reset(_player: Vehicle): void {
    while (this.units.length) this.removeUnit(this.units[0])
    this.nearestDist = Infinity
    this.nearestUnit = null
    this.seen = false
    this.pressure = 0
    this.sirenLevel = 0
  }

  private respawnAway(unit: PoliceUnit, player: Vehicle, minD = 55, maxD = 95): void {
    let p = this.world.spawnPointAway(player.pos.x, player.pos.z, minD, maxD)
    if (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 32) p = this.world.spawnPointAway(player.pos.x, player.pos.z, minD, 130)
    unit.vehicle.placeAt(p.x, p.z, p.yaw, this.world)
    unit.path = []
    unit.pathIdx = 0
    unit.repathTimer = 0
    unit.stuckTime = 0
    unit.reverseTimer = 0
    unit.farTimer = 0
    unit.ramCooldown = 1
  }

  private nearestNodeIndex(x: number, z: number): number {
    const n = this.world.nearestNode(x, z)
    return n.iz * this.world.roadGraphSize + n.ix
  }

  private findPath(sx: number, sz: number, gx: number, gz: number): { ix: number; iz: number }[] {
    const N = this.world.roadGraphSize
    const start = this.nearestNodeIndex(sx, sz)
    const goal = this.nearestNodeIndex(gx, gz)
    if (start === goal) return []
    const gScore = new Float32Array(N * N).fill(Infinity)
    const fScore = new Float32Array(N * N).fill(Infinity)
    const came = new Int32Array(N * N).fill(-1)
    const closed = new Uint8Array(N * N)
    const open: number[] = [start]
    gScore[start] = 0
    const h = (idx: number) => {
      const ix = idx % N, iz = Math.floor(idx / N)
      const gix = goal % N, giz = Math.floor(goal / N)
      return Math.abs(ix - gix) + Math.abs(iz - giz)
    }
    fScore[start] = h(start)
    while (open.length) {
      let bestI = 0
      for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bestI]]) bestI = i
      const cur = open.splice(bestI, 1)[0]
      if (cur === goal) {
        const out: { ix: number; iz: number }[] = []
        let c: number = cur
        while (c !== -1) {
          out.push({ ix: c % N, iz: Math.floor(c / N) })
          c = came[c]
        }
        out.reverse()
        return out
      }
      closed[cur] = 1
      const ix = cur % N, iz = Math.floor(cur / N)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
        const nx = ix + dx, nz = iz + dz
        if (nx < 0 || nx >= N || nz < 0 || nz >= N) continue
        const ni = nz * N + nx
        if (closed[ni]) continue
        const tentative = gScore[cur] + 1
        if (tentative < gScore[ni]) {
          came[ni] = cur
          gScore[ni] = tentative
          fScore[ni] = tentative + h(ni)
          if (!open.includes(ni)) open.push(ni)
        }
      }
    }
    return []
  }

  private drive(unit: PoliceUnit, dt: number, player: Vehicle, time: number): void {
    const v = unit.vehicle
    const dxP = player.pos.x - v.pos.x, dzP = player.pos.z - v.pos.z
    const distP = Math.hypot(dxP, dzP)
    const los = !this.world.lineBlocked(v.pos.x, v.pos.z, player.pos.x, player.pos.z)
    const sameCorridorX = Math.abs(dxP) < 9
    const sameCorridorZ = Math.abs(dzP) < 9

    unit.repathTimer -= dt
    const goalNode = this.world.nearestNode(player.pos.x, player.pos.z)
    const goalChanged = goalNode.ix !== unit.lastGoalIx || goalNode.iz !== unit.lastGoalIz
    if (unit.repathTimer <= 0 || goalChanged) {
      unit.repathTimer = 0.55 + Math.random() * 0.25
      unit.lastGoalIx = goalNode.ix
      unit.lastGoalIz = goalNode.iz
      unit.path = this.findPath(v.pos.x, v.pos.z, player.pos.x, player.pos.z)
      unit.pathIdx = unit.path.length > 1 ? 1 : 0
    }

    const direct = (los && distP < 60) || (los && (sameCorridorX || sameCorridorZ) && distP < 120) || distP < 13
    let tx = player.pos.x, tz = player.pos.z
    if (direct) {
      const lead = clamp(distP / 40, 0, 0.7)
      tx += player.vx * lead
      tz += player.vz * lead
    } else if (unit.path.length && unit.pathIdx < unit.path.length) {
      let node = unit.path[unit.pathIdx]
      let nx = this.world.nodeX(node.ix), nz = this.world.nodeZ(node.iz)
      if (Math.hypot(nx - v.pos.x, nz - v.pos.z) < 5.5 && unit.pathIdx < unit.path.length - 1) {
        unit.pathIdx++
        node = unit.path[unit.pathIdx]
        nx = this.world.nodeX(node.ix); nz = this.world.nodeZ(node.iz)
      }
      // Offset toward the right lane so police look like they follow traffic rules.
      const wdx = nx - v.pos.x, wdz = nz - v.pos.z
      const wd = Math.max(0.01, Math.hypot(wdx, wdz))
      const fdx = wdx / wd, fdz = wdz / wd
      tx = nx + (-fdz) * 2.2
      tz = nz + fdx * 2.2
    }

    const targetYaw = Math.atan2(tx - v.pos.x, tz - v.pos.z)
    const diff = wrapAngle(targetYaw - v.yaw)
    let steer = clamp(diff * 2.1, -1, 1)
    let throttle = 1
    let handbrake = false
    const speed = Math.abs(v.speed)

    if (Math.abs(diff) > 0.95 && speed > 15) throttle = 0.35
    if (Math.abs(diff) > 1.45 && speed > 18) handbrake = true
    if (Math.abs(diff) > 2.35 && speed < 5) {
      throttle = -1
      steer = -Math.sign(diff) || 1
    }

    if (unit.reverseTimer > 0) {
      unit.reverseTimer -= dt
      throttle = -1
      steer = unit.reverseSteer
      handbrake = false
    }

    // Stuck recovery: reverse briefly, then respawn off-screen if still trapped.
    if (speed < 1.4 && Math.abs(throttle) > 0.3 && unit.reverseTimer <= 0) unit.stuckTime += dt
    else unit.stuckTime = Math.max(0, unit.stuckTime - dt * 2)
    if (unit.stuckTime > 1.7) {
      unit.stuckTime = 0
      unit.reverseTimer = 1.0
      unit.reverseSteer = -Math.sign(diff) || (Math.random() > 0.5 ? 1 : -1)
    }
    if (unit.reverseTimer > 0 && unit.reverseTimer <= dt + 0.001) {
      // finished reversing; give it a fresh path
      unit.repathTimer = 0
    }
    // If hopelessly far away for a while, recycle the unit closer to the action.
    if (distP > 140) unit.farTimer += dt
    else unit.farTimer = 0
    if (distP > 175) {
      unit.stuckTime += dt
      if (unit.stuckTime > 5) { unit.stuckTime = 0; unit.farTimer = 0; this.respawnAway(unit, player, 70, 105) }
    }
    if (unit.farTimer > 2.2) this.respawnAway(unit, player, 65, 95)

    unit.input.throttle = throttle
    unit.input.steer = steer
    unit.input.handbrake = handbrake
    unit.input.nitro = false
    v.update(dt, unit.input, this.world, time)
    v.applyVisual(dt, unit.visual, time)
  }

  update(dt: number, time: number, player: Vehicle, _hideActive: boolean): void {
    const spec = this.makeSpec(this.heat)
    let nearest = Infinity
    let nearestUnit: PoliceUnit | null = null
    let seen = false
    let nearCount = 0

    for (const unit of this.units) {
      const v = unit.vehicle
      v.spec.maxSpeed = spec.maxSpeed
      v.spec.accel = spec.accel
      unit.ramCooldown = Math.max(0, unit.ramCooldown - dt)
      this.drive(unit, dt, player, time)
      const d = Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z)
      if (d < nearest) { nearest = d; nearestUnit = unit }
      if (d < 6.5) nearCount++
      if (d < 115 && !this.world.lineBlocked(v.pos.x, v.pos.z, player.pos.x, player.pos.z)) seen = true

      // Car-to-car contact with the player.
      const dx = player.pos.x - v.pos.x, dz = player.pos.z - v.pos.z
      const dist = Math.hypot(dx, dz)
      const minD = player.radius + v.radius + 0.25
      if (dist < minD && dist > 1e-4 && Math.abs(player.pos.y - v.pos.y) < 1.7) {
        const nx = dx / dist, nz = dz / dist
        const pen = minD - dist
        player.pos.x += nx * pen * 0.65
        player.pos.z += nz * pen * 0.65
        v.pos.x -= nx * pen * 0.35
        v.pos.z -= nz * pen * 0.35
        const rel = Math.max(0, v.speed) + Math.max(0, player.speed)
        player.pushFrom(nx, nz, 1.8 + rel * 0.1)
        v.vx -= nx * 2.2
        v.vz -= nz * 2.2
        if (unit.ramCooldown <= 0) {
          unit.ramCooldown = 0.65
          this.events.onRam?.(rel, (player.pos.x + v.pos.x) / 2, (player.pos.z + v.pos.z) / 2)
        }
      }
    }

    // Evasion pressure: police must be close and the player must be slow.
    let pressure = 0
    const playerSlow = Math.abs(player.speed) < 4.4
    if (nearestUnit && nearest < 6.6 && playerSlow && player.grounded) {
      pressure = 0.85 + 0.55 * (1 - nearest / 6.6) + 0.12 * Math.max(0, nearCount - 1)
      if (nearest < 4.2) pressure += 0.2
    } else if (nearestUnit && nearest < 8.2 && Math.abs(player.speed) < 1.8 && player.grounded) {
      pressure = 0.8 + 0.4 * (1 - nearest / 8.2)
    }
    this.pressure = pressure
    this.nearestDist = nearest
    this.nearestUnit = nearestUnit
    this.seen = seen
    const sirenTarget = nearestUnit ? clamp(1 - nearest / 95, 0, 1) : 0
    this.sirenLevel += (sirenTarget - this.sirenLevel) * Math.min(1, dt * 3)
  }

  /** Whether the player can currently be considered hidden (inside a zone and not closely followed). */
  get hidden(): boolean {
    return this.nearestDist > 12
  }
}
