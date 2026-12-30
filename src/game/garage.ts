import * as THREE from 'three'
import { type CarId, type Customization } from './config'
import { CarVisual } from './carVisual'

/** Neon showroom rendered in the same WebGL renderer while the garage screen is open. */
export class Garage {
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  private visual: CarVisual | null = null
  private carId: CarId = 'pulce'
  private rotation = Math.PI * 0.82
  private targetRotation = Math.PI * 0.82
  private dragging = false
  private idleTime = 0
  private neonMats: THREE.MeshBasicMaterial[] = []
  private pinkMat: THREE.MeshBasicMaterial
  private cyanMat: THREE.MeshBasicMaterial
  private ringMat: THREE.MeshBasicMaterial
  private pillars = new THREE.Group()
  private time = 0

  constructor(aspect: number) {
    this.scene.background = new THREE.Color('#293944')
    this.scene.fog = new THREE.Fog(0x293944, 28, 62)
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 120)

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(40, 48),
      new THREE.MeshStandardMaterial({ color: 0x18232b, roughness: 0.32, metalness: 0.62, envMapIntensity: 0.72 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.36
    floor.receiveShadow = true
    this.scene.add(floor)

    // Turntable.
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(4.55, 4.75, 0.36, 56),
      new THREE.MeshStandardMaterial({ color: 0x29353b, roughness: 0.3, metalness: 0.7, envMapIntensity: 0.9 }),
    )
    base.position.y = -0.18
    base.receiveShadow = true
    this.scene.add(base)
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(4.25, 4.25, 0.05, 56),
      new THREE.MeshStandardMaterial({ color: 0x36464a, roughness: 0.34, metalness: 0.68, envMapIntensity: 0.88 }),
    )
    disc.position.y = 0.0
    disc.receiveShadow = true
    this.scene.add(disc)

    this.cyanMat = new THREE.MeshBasicMaterial({ color: 0x6bb6b4, toneMapped: true })
    this.pinkMat = new THREE.MeshBasicMaterial({ color: 0xb87464, toneMapped: true })
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xd0a760, toneMapped: true })
    this.neonMats.push(this.cyanMat, this.pinkMat, this.ringMat)

    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(4.62, 0.055, 10, 96), this.cyanMat)
    ringOuter.rotation.x = Math.PI / 2
    ringOuter.position.y = 0.035
    this.scene.add(ringOuter)
    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(3.35, 0.04, 10, 96), this.pinkMat)
    ringInner.rotation.x = Math.PI / 2
    ringInner.position.y = 0.045
    this.scene.add(ringInner)
    const ringBase = new THREE.Mesh(new THREE.TorusGeometry(4.78, 0.07, 10, 96), this.pinkMat)
    ringBase.rotation.x = Math.PI / 2
    ringBase.position.y = -0.32
    this.scene.add(ringBase)

    // Overhead halo.
    const halo = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.08, 10, 96), this.ringMat)
    halo.rotation.x = Math.PI / 2
    halo.position.y = 6.2
    this.scene.add(halo)
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.05, 10, 96), this.cyanMat)
    halo2.rotation.x = Math.PI / 2
    halo2.position.y = 6.7
    this.scene.add(halo2)

    // Neon pillars around the showroom (scaled outward in portrait so they never block the car).
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x14162b, roughness: 0.4, metalness: 0.7 })
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2
      const r = 10.5
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9.5, 0.9), pillarMat)
      pillar.position.set(Math.cos(a) * r, 4.4, Math.sin(a) * r)
      this.pillars.add(pillar)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 8.2, 0.94), i % 2 === 0 ? this.cyanMat : this.pinkMat)
      strip.position.set(Math.cos(a) * (r - 0.46), 4.4, Math.sin(a) * (r - 0.46))
      strip.rotation.y = -a + Math.PI / 2
      this.pillars.add(strip)
    }
    this.scene.add(this.pillars)

    // Vertical neon frames behind the car.
    for (const [x, mat] of [[-5.8, this.pinkMat], [5.8, this.cyanMat]] as [number, THREE.Material][]) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.06, 8, 4), mat)
      frame.position.set(x, 3.4, -7.2)
      frame.rotation.z = Math.PI / 4
      frame.scale.set(1, 1.35, 1)
      this.scene.add(frame)
    }

    this.scene.add(new THREE.HemisphereLight(0xd2dce0, 0x39434a, 0.86))
    const key = new THREE.DirectionalLight(0xfff0dc, 2.15)
    key.position.set(5, 9, 7)
    this.scene.add(key)
    const rimPink = new THREE.PointLight(0xc4a58b, 7, 26, 1.8)
    rimPink.position.set(-6.5, 3.6, -4.5)
    this.scene.add(rimPink)
    const rimCyan = new THREE.PointLight(0x9bb8bd, 7, 26, 1.8)
    rimCyan.position.set(6.5, 3.2, -4)
    this.scene.add(rimCyan)
    const front = new THREE.PointLight(0xffe9d2, 10, 22, 1.8)
    front.position.set(0, 4.8, 7.5)
    this.scene.add(front)

    this.updateCamera(aspect)
  }

  setCar(carId: CarId, custom: Customization, sourceRoot: THREE.Group | null): void {
    if (this.visual) {
      this.scene.remove(this.visual.root)
      this.visual.dispose()
      this.visual = null
    }
    this.carId = carId
    const visual = new CarVisual(carId, custom, 'player', sourceRoot)
    visual.root.position.set(0, 0.03, 0)
    visual.root.rotation.y = this.rotation
    this.scene.add(visual.root)
    this.visual = visual
  }

  get currentCarId(): CarId { return this.carId }

  rotateBy(dx: number): void {
    this.targetRotation -= dx * 0.009
    this.idleTime = 0
  }

  setDragging(dragging: boolean): void {
    this.dragging = dragging
    if (!dragging) this.idleTime = 0
  }

  updateCamera(aspect: number): void {
    this.camera.aspect = aspect
    const portrait = aspect < 1
    const dist = portrait ? 9.2 * (1 + (1 / Math.max(0.35, aspect) - 1) * 0.5) : 9.4
    const height = portrait ? 3.7 : 3.0
    this.pillars.scale.setScalar(portrait ? (dist + 6.5) / 10.5 : 1)
    const angle = this.rotation
    this.camera.position.set(Math.sin(angle) * dist, height, Math.cos(angle) * dist)
    this.camera.lookAt(0, portrait ? 1.15 : 0.95, 0)
    this.camera.updateProjectionMatrix()
  }

  render(dt: number, reducedMotion: boolean): void {
    this.time += dt
    this.idleTime += dt
    if (!this.dragging && !reducedMotion) {
      // Gentle auto-rotate after a short pause.
      if (this.idleTime > 1.2) this.targetRotation += dt * 0.22
    }
    this.rotation += (this.targetRotation - this.rotation) * Math.min(1, dt * 7)
    if (this.visual) {
      this.visual.root.rotation.y = this.rotation
      const idle = reducedMotion ? 0 : Math.sin(this.time * 1.8) * 0.035
      this.visual.root.rotation.x = idle
      this.visual.update(dt, { speed: 0, steer: 0, brake: false, nitro: false, grounded: true }, this.time)
    }
    const pulse = 0.82 + Math.sin(this.time * 2.6) * 0.18
    this.cyanMat.color.setRGB(0.27 * pulse, 0.48 * pulse, 0.47 * pulse)
    this.pinkMat.color.setRGB(0.55 * pulse, 0.31 * pulse, 0.25 * pulse)
    this.ringMat.color.setRGB(0.7, 0.52, 0.3)
    this.updateCamera(this.camera.aspect)
  }

  dispose(): void {
    if (this.visual) {
      this.scene.remove(this.visual.root)
      this.visual.dispose()
      this.visual = null
    }
  }
}
