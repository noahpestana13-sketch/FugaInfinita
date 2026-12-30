import * as THREE from 'three'

type Particle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number; size: number; r: number; g: number; b: number; gravity: number; drag: number }

function makeDotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.75)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

class ParticlePool {
  readonly points: THREE.Points
  private particles: Particle[] = []
  private positions: Float32Array
  private colors: Float32Array
  private sizes: Float32Array
  private capacity: number

  constructor(capacity: number, blending: THREE.Blending, tex: THREE.Texture) {
    this.capacity = capacity
    this.positions = new Float32Array(capacity * 3)
    this.colors = new Float32Array(capacity * 3)
    this.sizes = new Float32Array(capacity)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3))
    geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1))
    geo.setDrawRange(0, 0)
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex } },
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vColor;
        void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * (260.0 / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vColor;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vColor, 0.78) * t; }`,
      transparent: true, depthWrite: false, blending, vertexColors: false,
    })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 5
  }

  emit(p: Particle): void {
    if (this.particles.length >= this.capacity) this.particles.shift()
    this.particles.push(p)
  }

  update(dt: number): void {
    let n = 0
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      if (p.life <= 0) { this.particles.splice(i, 1); continue }
      p.vy -= p.gravity * dt
      const d = Math.exp(-p.drag * dt)
      p.vx *= d; p.vy *= d; p.vz *= d
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
    }
    for (const p of this.particles) {
      const t = p.life / p.maxLife
      this.positions[n * 3] = p.x
      this.positions[n * 3 + 1] = p.y
      this.positions[n * 3 + 2] = p.z
      const fade = Math.min(1, t * 1.6)
      this.colors[n * 3] = p.r * fade
      this.colors[n * 3 + 1] = p.g * fade
      this.colors[n * 3 + 2] = p.b * fade
      this.sizes[n] = p.size * (0.4 + 0.6 * t)
      n++
    }
    const geo = this.points.geometry
    geo.setDrawRange(0, n)
    geo.attributes.position.needsUpdate = true
    geo.attributes.color.needsUpdate = true
    geo.attributes.size.needsUpdate = true
  }
}

type Ring = { mesh: THREE.Mesh; life: number; maxLife: number; from: number; to: number; opacity: number }

export class Effects {
  readonly group = new THREE.Group()
  private hot: ParticlePool
  private soft: ParticlePool
  private rings: Ring[] = []

  constructor() {
    const tex = makeDotTexture()
    this.hot = new ParticlePool(320, THREE.AdditiveBlending, tex)
    this.soft = new ParticlePool(240, THREE.NormalBlending, tex)
    this.group.add(this.soft.points, this.hot.points)
    const ringGeo = new THREE.RingGeometry(0.82, 1, 40)
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
      const mesh = new THREE.Mesh(ringGeo, mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.visible = false
      mesh.renderOrder = 3
      this.group.add(mesh)
      this.rings.push({ mesh, life: 0, maxLife: 0.6, from: 0.5, to: 3, opacity: 0.8 })
    }
  }

  private color(c: number): { r: number; g: number; b: number } {
    const col = new THREE.Color(c)
    return { r: col.r, g: col.g, b: col.b }
  }

  sparks(x: number, y: number, z: number, count = 16, color = 0xffc04a, speed = 9): void {
    const c = this.color(color)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const up = 0.3 + Math.random() * 1.2
      const sp = speed * (0.35 + Math.random() * 0.8)
      this.hot.emit({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: up * sp, vz: Math.sin(a) * sp,
        life: 0.25 + Math.random() * 0.35, maxLife: 0.6, size: 0.16 + Math.random() * 0.14,
        r: c.r * 1.45, g: c.g * 1.32, b: c.b * 1.18, gravity: 16, drag: 1.2 })
    }
  }

  dust(x: number, y: number, z: number, count = 12, color = 0xc8c2d8): void {
    const c = this.color(color)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 1.2 + Math.random() * 3
      this.soft.emit({ x: x + Math.cos(a) * 0.5, y: y + 0.15, z: z + Math.sin(a) * 0.5,
        vx: Math.cos(a) * sp, vy: 0.8 + Math.random() * 1.8, vz: Math.sin(a) * sp,
        life: 0.5 + Math.random() * 0.5, maxLife: 1.0, size: 0.7 + Math.random() * 0.8,
        r: c.r * 0.55, g: c.g * 0.55, b: c.b * 0.55, gravity: -0.6, drag: 1.6 })
    }
  }

  smoke(x: number, y: number, z: number, count = 4, color = 0x8a8fa8): void {
    const c = this.color(color)
    for (let i = 0; i < count; i++) {
      this.soft.emit({ x: x + (Math.random() - 0.5) * 0.6, y: y + Math.random() * 0.3, z: z + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 1.5, vy: 1.4 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 1.5,
        life: 0.4 + Math.random() * 0.5, maxLife: 0.9, size: 0.6 + Math.random() * 0.6,
        r: c.r * 0.55, g: c.g * 0.55, b: c.b * 0.55, gravity: -1.2, drag: 1.2 })
    }
  }

  confetti(x: number, y: number, z: number): void {
    const palette = [0xe28d65, 0x65b9b4, 0xe8bd6e, 0x9bbf9b, 0xfff0d2, 0xc87865]
    for (let i = 0; i < 32; i++) {
      const c = this.color(palette[i % palette.length])
      const a = Math.random() * Math.PI * 2
      const sp = 2.5 + Math.random() * 6.5
      this.hot.emit({ x, y: y + 0.8, z, vx: Math.cos(a) * sp, vy: 4 + Math.random() * 6.5, vz: Math.sin(a) * sp,
        life: 0.8 + Math.random() * 0.7, maxLife: 1.5, size: 0.22 + Math.random() * 0.2,
        r: c.r * 1.35, g: c.g * 1.35, b: c.b * 1.25, gravity: 9, drag: 0.7 })
    }
  }

  boost(x: number, y: number, z: number, fx: number, fz: number): void {
    const c = this.color(0x69c7c7)
    for (let i = 0; i < 3; i++) {
      this.hot.emit({ x: x - fx * 0.4 + (Math.random() - 0.5) * 0.5, y: y + 0.25, z: z - fz * 0.4 + (Math.random() - 0.5) * 0.5,
        vx: -fx * (4 + Math.random() * 3) + (Math.random() - 0.5) * 2, vy: 0.6 + Math.random(), vz: -fz * (4 + Math.random() * 3) + (Math.random() - 0.5) * 2,
        life: 0.25 + Math.random() * 0.25, maxLife: 0.5, size: 0.3 + Math.random() * 0.25,
        r: c.r * 1.4, g: c.g * 1.35, b: c.b * 1.35, gravity: -0.5, drag: 2.5 })
    }
  }

  ring(x: number, y: number, z: number, color = 0x66e6ff, from = 0.6, to = 3.6, duration = 0.55): void {
    const r = this.rings.find(k => k.life <= 0) ?? this.rings[0]
    r.mesh.position.set(x, y + 0.06, z)
    ;(r.mesh.material as THREE.MeshBasicMaterial).color.set(color)
    r.life = duration
    r.maxLife = duration
    r.from = from
    r.to = to
    r.opacity = 0.85
    r.mesh.visible = true
  }

  update(dt: number): void {
    this.hot.update(dt)
    this.soft.update(dt)
    for (const r of this.rings) {
      if (r.life <= 0) continue
      r.life -= dt
      const t = 1 - Math.max(0, r.life) / r.maxLife
      const s = r.from + (r.to - r.from) * t
      r.mesh.scale.set(s, s, s)
      const mat = r.mesh.material as THREE.MeshBasicMaterial
      mat.opacity = r.opacity * (1 - t) * (1 - t)
      if (r.life <= 0) r.mesh.visible = false
    }
  }
}
