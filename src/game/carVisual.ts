import * as THREE from 'three'
import { CARS, type CarId, type Customization, type FinishId, type SpoilerId, type WheelId } from './config'

export type CarKind = 'player' | 'police' | 'traffic'

export type CarVisualState = {
  speed: number
  steer: number
  brake: boolean
  nitro: boolean
  grounded: boolean
}

type FinishSpec = { roughness: number; metalness: number; env: number; lighten: number }

const FINISH_LOOK: Record<FinishId, FinishSpec> = {
  gloss: { roughness: 0.28, metalness: 0.3, env: 1.25, lighten: 0 },
  matte: { roughness: 0.86, metalness: 0.05, env: 0.5, lighten: 0 },
  metallic: { roughness: 0.3, metalness: 0.88, env: 1.45, lighten: 0.04 },
  chrome: { roughness: 0.07, metalness: 1, env: 2.3, lighten: 0.28 },
  pearl: { roughness: 0.19, metalness: 0.55, env: 1.85, lighten: 0.14 },
}

let glowTexture: THREE.CanvasTexture | null = null
let decalTexture: THREE.CanvasTexture | null = null

function getGlowTexture(): THREE.CanvasTexture {
  if (glowTexture) return glowTexture
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.7)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  glowTexture = new THREE.CanvasTexture(c)
  return glowTexture
}

function getDecalTexture(): THREE.CanvasTexture {
  if (decalTexture) return decalTexture
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 160
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 512, 160)
  ctx.fillStyle = '#ffffff'
  ctx.font = '900 104px Arial, Helvetica, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('POLIZIA', 256, 82)
  decalTexture = new THREE.CanvasTexture(c)
  decalTexture.colorSpace = THREE.SRGBColorSpace
  return decalTexture
}

function mat(color: THREE.ColorRepresentation, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.3, ...opts })
}

function addBox(parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  m.position.set(x, y, z)
  m.castShadow = true
  parent.add(m)
  return m
}

type WheelParts = { group: THREE.Group; spin: THREE.Group; front: boolean; side: number }

function buildWheel(radius: number, width: number, style: WheelId, accent: THREE.Color, side: number, front: boolean): WheelParts {
  const group = new THREE.Group()
  const spin = new THREE.Group()
  group.add(spin)
  const tireMat = mat(0x101116, { roughness: 0.92, metalness: 0.05 })
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat)
  tire.rotation.z = Math.PI / 2
  tire.castShadow = true
  spin.add(tire)
  const isNeon = style === 'neon'
  const rimMat = isNeon
    ? mat(0x15161f, { roughness: 0.3, metalness: 0.85 })
    : mat(style === 'mesh' ? 0x2a2d38 : 0xdfe4f2, { roughness: 0.24, metalness: 0.92 })
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width * 1.04, 14), rimMat)
  hub.rotation.z = Math.PI / 2
  spin.add(hub)
  const spokeCount = style === 'classic' ? 5 : style === 'sport' ? 6 : style === 'turbine' ? 9 : style === 'neon' ? 5 : 10
  const spokeWidth = style === 'mesh' ? 0.035 : style === 'sport' ? 0.085 : 0.07
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, radius * 0.68, spokeWidth), rimMat)
    spoke.position.set(side * width * 0.47, Math.cos(angle) * radius * 0.34, Math.sin(angle) * radius * 0.34)
    spoke.rotation.x = angle + (style === 'turbine' ? 0.35 : 0)
    spin.add(spoke)
  }
  if (isNeon) {
    const ringMat = new THREE.MeshBasicMaterial({ color: accent.clone().multiplyScalar(2.4), toneMapped: false })
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.6, 0.028, 8, 28), ringMat)
    ring.rotation.y = Math.PI / 2
    ring.position.x = side * width * 0.5
    spin.add(ring)
  }
  // Rim lip disc to make each wheel style read clearly from the chase camera.
  const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, 0.035, 8, 24), rimMat)
  lip.rotation.y = Math.PI / 2
  lip.position.x = side * width * 0.5
  spin.add(lip)
  return { group, spin, front, side }
}

export class CarVisual {
  readonly root = new THREE.Group()
  readonly body = new THREE.Group()
  readonly carId: CarId
  readonly kind: CarKind
  private readonly spec = CARS['pulce']
  private wheels: WheelParts[] = []
  private frontWheels: WheelParts[] = []
  private spinAngle = 0
  private steerAngle = 0
  private brakeMat: THREE.MeshBasicMaterial | null = null
  private flames: THREE.Mesh[] = []
  private flameCore: THREE.Mesh[] = []
  private underglow: THREE.Mesh | null = null
  private underglowMat: THREE.MeshBasicMaterial | null = null
  private sirenRed: THREE.MeshBasicMaterial | null = null
  private sirenBlue: THREE.MeshBasicMaterial | null = null
  private sirenRedMesh: THREE.Mesh | null = null
  private sirenBlueMesh: THREE.Mesh | null = null
  private paintMats: THREE.MeshStandardMaterial[] = []
  private accent = new THREE.Color('#d98369')
  private glowPulse = 0
  readonly length: number
  readonly width: number
  readonly height: number

  constructor(carId: CarId, custom: Customization, kind: CarKind = 'player', sourceRoot: THREE.Group | null = null, trafficColor?: string) {
    this.carId = carId
    this.kind = kind
    this.spec = CARS[carId]
    this.length = this.spec.length
    this.width = this.spec.width
    this.height = this.spec.height
    this.root.name = `visual-${kind}-${carId}`
    this.root.add(this.body)

    const lookCustom: Customization = kind === 'player' ? custom : {
      paint: kind === 'police' ? '#10264d' : trafficColor ?? '#ff3b3b',
      finish: kind === 'police' ? 'gloss' : 'gloss',
      wheels: kind === 'police' ? 'sport' : 'classic',
      spoiler: 'none',
      accessories: kind === 'police' ? ['exhaust'] : [],
    }
    this.accent.set(lookCustom.paint)
    if (lookCustom.paint.toLowerCase() === '#161a2e') this.accent.set('#d98369')

    // Paint and finish on the generated body mesh.
    const finish = FINISH_LOOK[lookCustom.finish]
    const baseColor = new THREE.Color(lookCustom.paint)
    const brightness = kind === 'player' ? this.spec.brightness : kind === 'police' ? 1.0 : 1.12
    if (sourceRoot) {
      const model = sourceRoot.clone(true)
      model.traverse(obj => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        const originals = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        const cloned = originals.map(original => {
          const m = (original as THREE.MeshStandardMaterial).clone()
          m.color.copy(baseColor).multiplyScalar(brightness + finish.lighten)
          m.roughness = finish.roughness
          m.metalness = finish.metalness
          m.envMapIntensity = finish.env
          if (m.map) m.map.anisotropy = 4
          this.paintMats.push(m)
          return m
        })
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
        mesh.castShadow = true
        mesh.receiveShadow = true
      })
      this.body.add(model)
    } else {
      // Procedural stand-in used while a showroom model streams in.
      const m = mat(baseColor.clone().multiplyScalar(brightness), {
        roughness: finish.roughness, metalness: finish.metalness, envMapIntensity: finish.env,
      })
      this.paintMats.push(m)
      addBox(this.body, this.width * 0.92, this.height * 0.5, this.length * 0.94, m, 0, this.height * 0.36, 0)
      addBox(this.body, this.width * 0.78, this.height * 0.4, this.length * 0.48, m, 0, this.height * 0.72, -this.length * 0.04)
    }

    // Wheels. The generated bodies have baked wheels; overlays sit just outside the arches
    // so every rim style, steering angle and spin remains clearly visible.
    const wheelStyle: WheelId = lookCustom.wheels
    const wheelWidth = 0.18
    const halfTrack = this.width / 2 - 0.17
    for (const front of [true, false]) {
      for (const side of [1, -1]) {
        const wheel = buildWheel(this.spec.wheelRadius * 1.0, wheelWidth, wheelStyle, this.accent, side, front)
        wheel.group.position.set(side * halfTrack, this.spec.wheelRadius, front ? this.spec.wheelBase / 2 : -this.spec.wheelBase / 2)
        this.root.add(wheel.group)
        this.wheels.push(wheel)
        if (front) this.frontWheels.push(wheel)
      }
    }

    if (kind === 'player') this.buildPlayerCustom(lookCustom, finish)
    if (kind === 'police') this.buildPoliceExtras()
    this.buildTailLights()
    this.buildFlames()
  }

  private buildPlayerCustom(custom: Customization, finish: FinishSpec): void {
    const { width, height, length } = this
    if (custom.spoiler !== 'none') this.buildSpoiler(custom.spoiler)
    if (custom.accessories.includes('neon')) {
      const color = this.accent.clone().lerp(new THREE.Color('#73bdb8'), 0.28).multiplyScalar(1.35)
      this.underglowMat = new THREE.MeshBasicMaterial({
        map: getGlowTexture(), color, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      })
      this.underglow = new THREE.Mesh(new THREE.PlaneGeometry(width * 2.7, length * 1.7), this.underglowMat)
      this.underglow.rotation.x = -Math.PI / 2
      this.underglow.position.y = 0.055
      this.underglow.renderOrder = 2
      this.root.add(this.underglow)
    }
    if (custom.accessories.includes('exhaust')) {
      const chrome = mat(0xe8edf7, { roughness: 0.12, metalness: 1, envMapIntensity: 2 })
      for (const side of [1, -1]) {
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.3, 14), chrome)
        tip.rotation.x = Math.PI / 2
        tip.position.set(side * width * 0.24, 0.24, -length / 2 - 0.05)
        tip.castShadow = true
        this.body.add(tip)
      }
    }
    if (custom.accessories.includes('scoop')) {
      const scoopMat = mat(this.accent.clone().multiplyScalar(0.28), { roughness: 0.3, metalness: 0.7 })
      const scoop = addBox(this.body, 0.52, 0.12, 0.66, scoopMat, 0, height * 0.63, length * 0.21)
      scoop.rotation.x = -0.05
      const intake = addBox(this.body, 0.4, 0.06, 0.04, mat(0x05060a, { roughness: 0.8, metalness: 0.2 }), 0, height * 0.64, length * 0.21 + 0.34)
      intake.rotation.x = -0.05
    }
    if (custom.accessories.includes('stripes')) {
      const hsl = { h: 0, s: 0, l: 0 }
      this.accent.getHSL(hsl)
      const stripeColor = hsl.l > 0.72 ? 0x151823 : 0xf7f9ff
      const stripeMat = mat(stripeColor, { roughness: finish.roughness, metalness: finish.metalness, envMapIntensity: finish.env })
      for (const sx of [-0.15, 0.15]) {
        const hood = new THREE.Mesh(new THREE.PlaneGeometry(0.14, length * 0.33), stripeMat)
        hood.rotation.x = -Math.PI / 2 + 0.07
        hood.position.set(sx, height * 0.66 + 0.035, length * 0.23)
        this.body.add(hood)
        const roof = new THREE.Mesh(new THREE.PlaneGeometry(0.14, length * 0.26), stripeMat)
        roof.rotation.x = -Math.PI / 2
        roof.position.set(sx, height + 0.025, -length * 0.03)
        this.body.add(roof)
        const trunk = new THREE.Mesh(new THREE.PlaneGeometry(0.14, length * 0.18), stripeMat)
        trunk.rotation.x = -Math.PI / 2 - 0.05
        trunk.position.set(sx, height * 0.74 + 0.03, -length * 0.33)
        this.body.add(trunk)
      }
    }
    if (custom.accessories.includes('roof')) {
      const roofMat = mat(0x0b0d16, { roughness: 0.22, metalness: 0.5, envMapIntensity: 1.5 })
      const roof = addBox(this.body, width * 0.68, 0.035, length * 0.27, roofMat, 0, height + 0.018, -length * 0.035)
      roof.castShadow = false
    }
  }

  private buildSpoiler(style: SpoilerId): void {
    const { width, height, length } = this
    const carbon = mat(0x14161f, { roughness: 0.32, metalness: 0.55, envMapIntensity: 1.2 })
    const accentMat = mat(this.accent.clone().multiplyScalar(0.75), { roughness: 0.3, metalness: 0.5 })
    const baseY = height * 0.74 + 0.02
    const rearZ = -length / 2 + 0.22
    if (style === 'lip') {
      const lip = addBox(this.body, width * 0.78, 0.055, 0.22, carbon, 0, baseY + 0.02, rearZ)
      lip.rotation.x = 0.14
      return
    }
    const supports = style === 'double' ? 2 : 2
    for (const sx of [-1, 1]) {
      addBox(this.body, 0.07, style === 'double' ? 0.42 : 0.3, 0.16, carbon, sx * width * 0.3, baseY + (style === 'double' ? 0.2 : 0.14), rearZ + 0.06)
    }
    const wingY = baseY + (style === 'double' ? 0.42 : 0.3)
    const wing = addBox(this.body, width * (style === 'double' ? 0.96 : 0.92), 0.06, 0.38, carbon, 0, wingY, rearZ - 0.02)
    wing.rotation.x = 0.1
    addBox(this.body, width * 0.94, 0.035, 0.4, accentMat, 0, wingY + 0.055, rearZ - 0.02).rotation.x = 0.1
    if (style === 'double') {
      const upper = addBox(this.body, width * 0.86, 0.05, 0.3, carbon, 0, wingY + 0.19, rearZ - 0.05)
      upper.rotation.x = 0.16
    }
    for (const sx of [-1, 1]) {
      addBox(this.body, 0.045, 0.24, 0.44, accentMat, sx * width * (style === 'double' ? 0.47 : 0.45), wingY + 0.02, rearZ - 0.02)
    }
    void supports
  }

  private buildPoliceExtras(): void {
    const { width, height, length } = this
    // White door panels with POLIZIA lettering.
    const panelMat = mat(0xf2f6ff, { roughness: 0.35, metalness: 0.15 })
    const decalMat = new THREE.MeshBasicMaterial({ map: getDecalTexture(), transparent: true, depthWrite: false, toneMapped: false, color: 0x1a2f66 })
    for (const side of [1, -1]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(length * 0.42, height * 0.34), panelMat)
      panel.rotation.y = side * Math.PI / 2
      panel.position.set(side * (width / 2 + 0.012), height * 0.5, -length * 0.01)
      this.body.add(panel)
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(length * 0.38, height * 0.2), decalMat)
      decal.rotation.y = side * Math.PI / 2
      decal.position.set(side * (width / 2 + 0.022), height * 0.52, -length * 0.01)
      this.body.add(decal)
    }
    // White hood panel to read as the classic black-and-white interceptor.
    const hood = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.74, length * 0.3), panelMat)
    hood.rotation.x = -Math.PI / 2 + 0.07
    hood.position.set(0, height * 0.665 + 0.03, length * 0.24)
    this.body.add(hood)

    // Lightbar.
    const base = addBox(this.body, width * 0.68, 0.07, 0.26, mat(0x0b0d14, { roughness: 0.4, metalness: 0.6 }), 0, height + 0.04, -length * 0.02)
    base.castShadow = false
    this.sirenRed = new THREE.MeshBasicMaterial({ color: 0x550505, toneMapped: false })
    this.sirenBlue = new THREE.MeshBasicMaterial({ color: 0x050555, toneMapped: false })
    this.sirenRedMesh = addBox(this.body, width * 0.25, 0.12, 0.2, this.sirenRed, -width * 0.16, height + 0.12, -length * 0.02)
    this.sirenBlueMesh = addBox(this.body, width * 0.25, 0.12, 0.2, this.sirenBlue, width * 0.16, height + 0.12, -length * 0.02)
    addBox(this.body, width * 0.1, 0.11, 0.18, new THREE.MeshBasicMaterial({ color: 0xe8eefc, toneMapped: false }), 0, height + 0.115, -length * 0.02)
    // Push bar.
    const steel = mat(0x1b1e28, { roughness: 0.35, metalness: 0.85 })
    addBox(this.body, width * 0.62, 0.07, 0.08, steel, 0, height * 0.35, length / 2 + 0.1)
    for (const sx of [-1, 1]) addBox(this.body, 0.07, 0.32, 0.08, steel, sx * width * 0.25, height * 0.35, length / 2 + 0.1)
  }

  private buildTailLights(): void {
    const { width, height, length } = this
    if (this.kind === 'traffic') return
    this.brakeMat = new THREE.MeshBasicMaterial({ color: 0x7a0b0b, toneMapped: false })
    for (const sx of [-1, 1]) {
      addBox(this.body, width * 0.24, 0.1, 0.04, this.brakeMat, sx * width * 0.3, height * 0.62, -length / 2 - 0.015).castShadow = false
    }
  }

  private buildFlames(): void {
    if (this.kind === 'traffic') return
    const { width, length } = this
    for (const sx of [-1, 1]) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.95, 10), new THREE.MeshBasicMaterial({
        color: 0x64c9c9, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true,
      }))
      outer.rotation.x = -Math.PI / 2
      outer.position.set(sx * width * 0.24, 0.24, -length / 2 - 0.46)
      outer.visible = false
      this.body.add(outer)
      this.flames.push(outer)
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.55, 8), new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }))
      core.rotation.x = -Math.PI / 2
      core.position.set(sx * width * 0.24, 0.24, -length / 2 - 0.3)
      core.visible = false
      this.body.add(core)
      this.flameCore.push(core)
    }
  }

  /** Apply body pose and animate wheels, lights, nitro and siren. */
  update(dt: number, state: CarVisualState, time = 0): void {
    const targetSteer = state.steer * 0.5
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 12)
    for (const wheel of this.wheels) {
      if (wheel.front) wheel.group.rotation.y = this.steerAngle
    }
    this.spinAngle += (state.speed * dt) / this.spec.wheelRadius
    for (const wheel of this.wheels) wheel.spin.rotation.x = this.spinAngle

    const speedAbs = Math.abs(state.speed)
    if (this.brakeMat) this.brakeMat.color.setHex(state.brake ? 0xff2a2a : 0x7a0b0b)
    for (const flame of this.flames) {
      flame.visible = state.nitro
      if (state.nitro) {
        const flicker = 0.85 + Math.sin(time * 42 + flame.position.x * 9) * 0.2
        flame.scale.set(1, flicker, 1)
      }
    }
    for (const core of this.flameCore) {
      core.visible = state.nitro
      if (state.nitro) core.scale.set(1, 0.85 + Math.sin(time * 55 + core.position.x * 5) * 0.25, 1)
    }
    if (this.underglowMat) {
      this.glowPulse += dt
      this.underglowMat.opacity = 0.42 + Math.sin(this.glowPulse * 4) * 0.06
    }
    if (this.sirenRed && this.sirenBlue) {
      const phase = (time * 5.2) % 2
      const redOn = phase < 1
      this.sirenRed.color.setRGB(redOn ? 2.6 : 0.22, redOn ? 0.08 : 0.01, redOn ? 0.08 : 0.02)
      this.sirenBlue.color.setRGB(redOn ? 0.04 : 0.1, redOn ? 0.06 : 0.25, redOn ? 0.2 : 2.8)
      if (this.sirenRedMesh) this.sirenRedMesh.scale.setScalar(redOn ? 1.08 : 0.96)
      if (this.sirenBlueMesh) this.sirenBlueMesh.scale.setScalar(redOn ? 0.96 : 1.08)
    }
    // Slight lift of the underglow when airborne keeps it attached to the car.
    if (this.underglow) this.underglow.position.y = state.grounded ? 0.055 : 0.12
    void speedAbs
  }

  dispose(): void {
    for (const material of this.paintMats) material.dispose()
    this.underglowMat?.dispose()
    this.brakeMat?.dispose()
    this.sirenRed?.dispose()
    this.sirenBlue?.dispose()
  }
}
