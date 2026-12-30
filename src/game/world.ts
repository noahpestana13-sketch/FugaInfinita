import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BLOCK_COORDS, CITY, type CarId } from './config'
import { instantiateCar } from './assets'
import { CarVisual, type CarVisualState } from './carVisual'

export type Collider = { minX: number; maxX: number; minZ: number; maxZ: number; top: number; platform?: boolean; label?: string }
export type StuntPiece = { x: number; z: number; dir: number; w: number; d: number; base: number; rise: number; kind: 'ramp' | 'platform' }
export type BoostPad = { x: number; z: number; dir: number; w: number; d: number; cooldown?: number }
export type HideZone = { name: string; x: number; z: number; r: number; kind: 'park' | 'parking' | 'alley' }
export type StuntInfo = { x: number; z: number; w: number; d: number; top: number }

const HALF_BLOCK = CITY.BLOCK / 2
const ROAD_COORDS = CITY.ROAD_COORDS

function hash(a: number, b: number, c = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
  return s - Math.floor(s)
}

/** Uniform per-vertex tint so heterogeneous primitives can be merged into one draw call. */
function tintGeo(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const col = new THREE.Color(hex)
  const n = geo.attributes.position.count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r
    arr[i * 3 + 1] = col.g
    arr[i * 3 + 2] = col.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return geo
}

function makeTextTexture(text: string, opts: { fg?: string; bg?: string; w?: number; h?: number; font?: number; stroke?: string } = {}): THREE.CanvasTexture {
  const w = opts.w ?? 1024
  const h = opts.h ?? 256
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  if (opts.bg) {
    ctx.fillStyle = opts.bg
    ctx.fillRect(0, 0, w, h)
  } else ctx.clearRect(0, 0, w, h)
  ctx.font = `900 ${opts.font ?? Math.floor(h * 0.62)}px "Arial Black", Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (opts.stroke) {
    ctx.lineWidth = Math.max(6, h * 0.05)
    ctx.strokeStyle = opts.stroke
    ctx.strokeText(text, w / 2, h / 2 + 4)
  }
  ctx.fillStyle = opts.fg ?? '#ffffff'
  ctx.fillText(text, w / 2, h / 2 + 4)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const SIGN_VARIANTS: { text: string; fg: string; bg: string }[] = [
  { text: 'CAFFÈ', fg: '#ffd9a0', bg: '#22303c' },
  { text: 'ALIMENTARI', fg: '#c9f0d8', bg: '#1e3a2f' },
  { text: 'PIZZERIA', fg: '#ffcf6a', bg: '#3a1e14' },
  { text: 'HOTEL', fg: '#bfe3ff', bg: '#14263c' },
  { text: 'FARMACIA', fg: '#d8ffe8', bg: '#14532d' },
  { text: 'BAR', fg: '#ffc9de', bg: '#3c1428' },
]

function makeSignTexture(v: { text: string; fg: string; bg: string }): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = v.bg
  ctx.fillRect(0, 0, 512, 128)
  ctx.strokeStyle = v.fg
  ctx.lineWidth = 6
  ctx.strokeRect(8, 8, 496, 112)
  ctx.font = '900 62px "Arial Black", Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = v.fg
  ctx.shadowBlur = 18
  ctx.fillStyle = v.fg
  ctx.fillText(v.text, 256, 70)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeWindowTextures(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const size = 512
  const cols = 5
  const rows = 4
  const cw = size / cols
  const ch = size / rows
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#969ea8'
  ctx.fillRect(0, 0, size, size)
  const e = document.createElement('canvas')
  e.width = e.height = size
  const ectx = e.getContext('2d')!
  ectx.fillStyle = '#000000'
  ectx.fillRect(0, 0, size, size)
  for (let row = 0; row < rows; row++) {
    // Floor slab band between storeys.
    ctx.fillStyle = 'rgba(52,58,68,0.55)'
    ctx.fillRect(0, row * ch + ch - 12, size, 12)
    ctx.fillStyle = 'rgba(255,255,255,0.14)'
    ctx.fillRect(0, row * ch + ch - 13, size, 2)
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 16
      const y = row * ch + 12
      const w = cw - 32
      const h = ch - 34
      const lit = hash(col + 3, row + 7, 11) > 0.58
      // Recessed frame
      ctx.fillStyle = 'rgba(38,44,54,0.85)'
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6)
      const g = ctx.createLinearGradient(x, y, x + w, y + h)
      if (lit) {
        g.addColorStop(0, '#f2d9a8')
        g.addColorStop(1, '#c9a86e')
      } else {
        g.addColorStop(0, '#39516a')
        g.addColorStop(0.55, '#24374a')
        g.addColorStop(1, '#18273a')
      }
      ctx.fillStyle = g
      ctx.fillRect(x, y, w, h)
      // Sky reflection streak
      ctx.fillStyle = lit ? 'rgba(255,255,255,0.22)' : 'rgba(160,200,235,0.16)'
      ctx.beginPath()
      ctx.moveTo(x, y + h)
      ctx.lineTo(x + w * 0.45, y)
      ctx.lineTo(x + w * 0.7, y)
      ctx.lineTo(x + w * 0.18, y + h)
      ctx.closePath()
      ctx.fill()
      // Mullion + sill
      ctx.fillStyle = 'rgba(30,36,46,0.9)'
      ctx.fillRect(x + w / 2 - 2, y, 4, h)
      ctx.fillStyle = 'rgba(210,214,222,0.55)'
      ctx.fillRect(x - 4, y + h + 3, w + 8, 5)
      if (lit) {
        const warm = hash(col, row, 3) > 0.45
        const grad = ectx.createLinearGradient(x, y, x, y + h)
        if (warm) {
          grad.addColorStop(0, '#ffc477')
          grad.addColorStop(1, '#c77f3a')
        } else {
          grad.addColorStop(0, '#a8ded9')
          grad.addColorStop(1, '#5d9a94')
        }
        ectx.fillStyle = grad
        ectx.fillRect(x + 2, y + 2, w - 4, h - 4)
        ectx.fillStyle = 'rgba(0,0,0,0.3)'
        ectx.fillRect(x + w / 2 - 2, y, 4, h)
      }
    }
  }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 8
  const emissive = new THREE.CanvasTexture(e)
  emissive.colorSpace = THREE.SRGBColorSpace
  emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping
  emissive.anisotropy = 4
  return { map, emissive }
}

function makeAsphaltTextures(): { map: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const size = 256
  const colorCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  colorCanvas.width = colorCanvas.height = roughCanvas.width = roughCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')!
  const roughCtx = roughCanvas.getContext('2d')!
  colorCtx.fillStyle = '#262c38'
  colorCtx.fillRect(0, 0, size, size)
  roughCtx.fillStyle = '#d0d0d0'
  roughCtx.fillRect(0, 0, size, size)
  // Wear patches: subtle tonal variation like repaved sections.
  for (let i = 0; i < 7; i++) {
    const x = hash(i, 5, 31) * size
    const y = hash(i, 9, 37) * size
    const w = 24 + hash(i, 13, 41) * 60
    const h = 18 + hash(i, 17, 43) * 46
    colorCtx.fillStyle = `rgba(${40 + Math.round(hash(i, 19, 47) * 14)},${44 + Math.round(hash(i, 19, 47) * 12)},${56 + Math.round(hash(i, 19, 47) * 12)},0.35)`
    colorCtx.fillRect(x, y, w, h)
  }
  // Fine aggregate grain, shared tile used by every road surface.
  for (let i = 0; i < 1500; i++) {
    const x = hash(i, 17, 2) * size
    const y = hash(i, 43, 7) * size
    const shade = Math.round(32 + hash(i, 71, 9) * 26)
    const r = 0.5 + hash(i, 101, 4) * 1.1
    colorCtx.fillStyle = `rgb(${shade},${shade + 3},${shade + 9})`
    colorCtx.fillRect(x, y, r, r)
    const rough = Math.round(110 + hash(i, 89, 5) * 130)
    roughCtx.fillStyle = `rgb(${rough},${rough},${rough})`
    roughCtx.fillRect(x, y, r, r)
  }
  // Hairline cracks.
  colorCtx.strokeStyle = 'rgba(12,14,20,0.5)'
  colorCtx.lineWidth = 1.2
  for (let i = 0; i < 5; i++) {
    let x = hash(i, 3, 51) * size
    let y = hash(i, 7, 53) * size
    colorCtx.beginPath()
    colorCtx.moveTo(x, y)
    for (let k = 0; k < 6; k++) {
      x += (hash(i, k, 57) - 0.5) * 42
      y += (hash(i, k, 59) - 0.5) * 42
      colorCtx.lineTo(x, y)
    }
    colorCtx.stroke()
  }
  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(48, 48)
  map.anisotropy = 8
  const roughness = new THREE.CanvasTexture(roughCanvas)
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping
  roughness.repeat.copy(map.repeat)
  roughness.anisotropy = 4
  return { map, roughness }
}

function makeSidewalkTextures(): { map: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const size = 256
  const tiles = 8
  const cell = size / tiles
  const colorCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  colorCanvas.width = colorCanvas.height = roughCanvas.width = roughCanvas.height = size
  const ctx = colorCanvas.getContext('2d')!
  const roughCtx = roughCanvas.getContext('2d')!
  ctx.fillStyle = '#a6aaae'
  ctx.fillRect(0, 0, size, size)
  roughCtx.fillStyle = '#c8c8c8'
  roughCtx.fillRect(0, 0, size, size)
  // Per-slab tone variation.
  for (let j = 0; j < tiles; j++) {
    for (let i = 0; i < tiles; i++) {
      const v = hash(i, j, 61)
      ctx.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.12})` : `rgba(40,44,50,${(0.5 - v) * 0.14})`
      ctx.fillRect(i * cell, j * cell, cell, cell)
    }
  }
  // Joints between slabs.
  ctx.strokeStyle = 'rgba(62,66,72,0.6)'
  ctx.lineWidth = 2
  for (let i = 0; i <= tiles; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke()
  }
  // Aggregate speckle.
  for (let i = 0; i < 800; i++) {
    const x = hash(i, 23, 63) * size
    const y = hash(i, 29, 67) * size
    const light = hash(i, 31, 69) > 0.5
    ctx.fillStyle = light ? 'rgba(235,238,240,0.35)' : 'rgba(55,60,66,0.35)'
    const r = 0.5 + hash(i, 37, 71) * 1.0
    ctx.fillRect(x, y, r, r)
  }
  // Light cracks and stains.
  ctx.strokeStyle = 'rgba(58,62,68,0.4)'
  ctx.lineWidth = 1
  for (let i = 0; i < 3; i++) {
    let x = hash(i, 11, 73) * size
    let y = hash(i, 13, 79) * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let k = 0; k < 5; k++) {
      x += (hash(i, k, 83) - 0.35) * 34
      y += (hash(i, k, 89) - 0.5) * 30
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  for (let i = 0; i < 4; i++) {
    const x = hash(i, 41, 91) * size
    const y = hash(i, 47, 97) * size
    const r = 10 + hash(i, 53, 99) * 22
    const g = ctx.createRadialGradient(x, y, 1, x, y, r)
    g.addColorStop(0, 'rgba(70,66,58,0.14)')
    g.addColorStop(1, 'rgba(70,66,58,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 8
  const roughness = new THREE.CanvasTexture(roughCanvas)
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping
  roughness.anisotropy = 4
  return { map, roughness }
}

function scaleBoxUV(geo: THREE.BoxGeometry, w: number, h: number, d: number): void {
  const uv = geo.attributes.uv
  const tile = 7.2
  const setFace = (face: number, su: number, sv: number) => {
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  }
  setFace(0, d / tile, h / tile)
  setFace(1, d / tile, h / tile)
  setFace(2, w / 8, d / 8)
  setFace(3, w / 8, d / 8)
  setFace(4, w / tile, h / tile)
  setFace(5, w / tile, h / tile)
  uv.needsUpdate = true
}

/** Tile the walkable top face of a sidewalk slab (sides are hidden by the curb ring). */
function scaleSlabTopUV(geo: THREE.BoxGeometry, w: number, d: number): void {
  const uv = geo.attributes.uv
  const tile = 5.8
  const su = w / tile
  const sv = d / tile
  for (let i = 8; i < 16; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  uv.needsUpdate = true
}

function makeWedgeGeometry(w: number, d: number, rise: number): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2
  const bottom = Math.min(0, rise)
  const topBack = 0
  const topFront = rise
  const p = [
    -hw, bottom, -hd, hw, bottom, -hd, hw, bottom, hd, -hw, bottom, hd,
    -hw, topBack, -hd, hw, topBack, -hd, hw, topFront, hd, -hw, topFront, hd,
  ]
  const idx = [
    4, 6, 5, 4, 7, 6,
    0, 1, 2, 0, 2, 3,
    0, 4, 5, 0, 5, 1,
    3, 2, 6, 3, 6, 7,
    0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2,
  ]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geo.setIndex(idx)
  const colors: number[] = []
  const cLow = new THREE.Color('#354b50')
  const cHigh = new THREE.Color('#c59a5d')
  for (let i = 0; i < 8; i++) {
    const y = p[i * 3 + 1]
    const t = rise === 0 ? 0 : Math.max(0, Math.min(1, (y - bottom) / Math.abs(rise)))
    const col = cLow.clone().lerp(cHigh, t)
    colors.push(col.r, col.g, col.b)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

type BuildingSpec = { x: number; z: number; w: number; d: number; h: number; color: number; seed: number }
type Spot2 = { x: number; z: number; rot: number }
type FlowerSpot = { x: number; z: number; y: number; c: number }
type BushSpot = { x: number; z: number; s: number }

const FLOWER_COLORS = [0xe86fa8, 0xf2c14e, 0xeceadf, 0xd9553f, 0x9b5de5, 0xff8a5c]
const DOOR_COLORS = [0x2b3a4a, 0x4a2e22, 0x33424e, 0x503a2a, 0x274238, 0x3a2c4a]
const AWNING_COLORS = [0xb04a3c, 0x2f6b5e, 0x3c5a8a, 0x8a6a2f, 0x6a3c5e, 0x39505e]

export class World {
  readonly scene = new THREE.Scene()
  readonly colliders: Collider[] = []
  readonly stunts: StuntPiece[] = []
  readonly platforms: StuntInfo[] = []
  readonly pads: BoostPad[] = []
  readonly hideZones: HideZone[] = []
  readonly roadCoords = ROAD_COORDS
  readonly roadGraphSize = ROAD_COORDS.length
  readonly sun: THREE.DirectionalLight
  private sunOffset = new THREE.Vector3(85, 125, 55)
  private hideRings: THREE.Mesh[] = []
  private padMeshes: THREE.Group[] = []
  private windowTex: { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture }
  private buildingSpecs: BuildingSpec[] = []
  private trafficVisuals: CarVisual[] = []
  private benchSpots: Spot2[] = []
  private flowerSpots: FlowerSpot[] = []
  private bushSpots: BushSpot[] = []
  private dumpsterSpots: Spot2[] = []
  private time = 0

  constructor() {
    this.scene.background = new THREE.Color('#a9c6d8')
    this.scene.fog = new THREE.Fog(0xa9bdc8, 285, 900)
    this.windowTex = makeWindowTextures()
    this.buildSkyAndLights()
    this.buildGround()
    this.buildBlocks()
    this.buildRoadMarkings()
    this.buildRoadDetails()
    this.buildStuntPark()
    this.buildStreetProps()
    this.buildStreetFurniture()
    this.buildHideZonesVisuals()
    this.buildBoundary()
    this.sun = this.scene.children.find(c => (c as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight
  }

  private buildSkyAndLights(): void {
    const skyGeo = new THREE.SphereGeometry(950, 32, 16)
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#315c80') },
        midColor: { value: new THREE.Color('#91b7ce') },
        bottomColor: { value: new THREE.Color('#e5d9c5') },
      },
      vertexShader: `varying vec3 vWorldPosition; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorldPosition = wp.xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 topColor; uniform vec3 midColor; uniform vec3 bottomColor; varying vec3 vWorldPosition;
        void main(){ float h = normalize(vWorldPosition).y; vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.18, h)); col = mix(col, topColor, smoothstep(0.15, 0.62, h)); gl_FragColor = vec4(col, 1.0); }`,
    })
    const sky = new THREE.Mesh(skyGeo, skyMat)
    sky.renderOrder = -10
    this.scene.add(sky)
    this.scene.fog = new THREE.Fog(0xa9bdc8, 285, 900)

    const hemi = new THREE.HemisphereLight(0xd8e9f2, 0x53634f, 1.08)
    this.scene.add(hemi)
    const sun = new THREE.DirectionalLight(0xffe8c8, 1.72)
    sun.position.set(85, 125, 55)
    sun.castShadow = true
    sun.shadow.mapSize.set(3072, 3072)
    sun.shadow.camera.left = -95
    sun.shadow.camera.right = 95
    sun.shadow.camera.top = 95
    sun.shadow.camera.bottom = -95
    sun.shadow.camera.near = 10
    sun.shadow.camera.far = 380
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.035
    this.scene.add(sun)
    this.scene.add(sun.target)

    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff5df, fog: false }))
    sunDisc.position.set(380, 205, 290)
    this.scene.add(sunDisc)
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,242,218,0.48)')
    g.addColorStop(0.4, 'rgba(221,213,190,0.16)')
    g.addColorStop(1, 'rgba(233,160,112,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    const glowTex = new THREE.CanvasTexture(c)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }))
    glow.scale.set(118, 118, 1)
    glow.material.opacity = 0.42
    glow.position.copy(sunDisc.position)
    this.scene.add(glow)
  }

  private buildGround(): void {
    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(640, 640),
      new THREE.MeshStandardMaterial({ color: 0xffffff, ...makeAsphaltTextures(), roughness: 0.93, metalness: 0.03, envMapIntensity: 0.25 }),
    )
    asphalt.rotation.x = -Math.PI / 2
    asphalt.receiveShadow = true
    this.scene.add(asphalt)

    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(2200, 2200),
      new THREE.MeshStandardMaterial({ color: 0x315662, roughness: 0.34, metalness: 0.28, envMapIntensity: 0.6 }),
    )
    water.rotation.x = -Math.PI / 2
    water.position.y = -0.9
    water.receiveShadow = true
    this.scene.add(water)

    const slabGeos: THREE.BufferGeometry[] = []
    for (const bx of BLOCK_COORDS) {
      for (const bz of BLOCK_COORDS) {
        const g = new THREE.BoxGeometry(CITY.BLOCK, 0.14, CITY.BLOCK)
        scaleSlabTopUV(g, CITY.BLOCK, CITY.BLOCK)
        g.translate(bx, 0.07, bz)
        slabGeos.push(g)
      }
    }
    const merged = mergeGeometries(slabGeos, false)!
    for (const g of slabGeos) g.dispose()
    const walk = makeSidewalkTextures()
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: walk.map, roughnessMap: walk.roughness, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.28 })
    const sidewalk = new THREE.Mesh(merged, sidewalkMat)
    sidewalk.receiveShadow = true
    this.scene.add(sidewalk)

    // Curb ring framing every block: reads as a real kerb from street level.
    const curbGeos: THREE.BufferGeometry[] = []
    const half = CITY.BLOCK / 2
    for (const bx of BLOCK_COORDS) {
      for (const bz of BLOCK_COORDS) {
        const gN = new THREE.BoxGeometry(CITY.BLOCK + 0.5, 0.19, 0.5)
        gN.translate(bx, 0.095, bz + half - 0.25)
        curbGeos.push(gN)
        const gS = new THREE.BoxGeometry(CITY.BLOCK + 0.5, 0.19, 0.5)
        gS.translate(bx, 0.095, bz - half + 0.25)
        curbGeos.push(gS)
        const gE = new THREE.BoxGeometry(0.5, 0.19, CITY.BLOCK - 0.5)
        gE.translate(bx + half - 0.25, 0.095, bz)
        curbGeos.push(gE)
        const gW = new THREE.BoxGeometry(0.5, 0.19, CITY.BLOCK - 0.5)
        gW.translate(bx - half + 0.25, 0.095, bz)
        curbGeos.push(gW)
      }
    }
    const curbMerged = mergeGeometries(curbGeos, false)!
    for (const g of curbGeos) g.dispose()
    const curb = new THREE.Mesh(curbMerged, new THREE.MeshStandardMaterial({ color: 0x8f959c, roughness: 0.82, metalness: 0.04, envMapIntensity: 0.3 }))
    curb.receiveShadow = true
    curb.castShadow = false
    this.scene.add(curb)
  }

  private buildBlocks(): void {
    const palettes = [0x4a6b74, 0x9a6256, 0xa18455, 0x4e6177, 0x526d76, 0xaaa08d, 0x795d69, 0x496b5c]
    const geosByColor = new Map<number, THREE.BufferGeometry[]>()
    const roofGeos: THREE.BufferGeometry[] = []
    const baseGeos: THREE.BufferGeometry[] = []
    const neonGeos: Record<number, THREE.BufferGeometry[]> = { 0xc87963: [], 0x70aeb0: [], 0xd0a65e: [] }
    const neonColors = [0xc87963, 0x70aeb0, 0xd0a65e]
    const alleyNames = ['Vicolo dei Neon', 'Vicolo del Mercato', 'Vicolo Segreto', 'Vicolo dei Murales', 'Vicolo dell’Eco']
    let alleyIndex = 0

    const addBuilding = (cx: number, cz: number, w: number, d: number, h: number, color: number, seed: number) => {
      const box = new THREE.BoxGeometry(w, h, d)
      scaleBoxUV(box, w, h, d)
      box.translate(cx, 0.14 + h / 2, cz)
      const arr = geosByColor.get(color) ?? []
      arr.push(box)
      geosByColor.set(color, arr)
      const roof = new THREE.BoxGeometry(w + 0.5, 0.35, d + 0.5)
      roof.translate(cx, 0.14 + h + 0.15, cz)
      roofGeos.push(roof)
      const unit = new THREE.BoxGeometry(w * 0.28, 1.1, d * 0.24)
      unit.translate(cx + (hash(seed, 2) - 0.5) * w * 0.4, 0.14 + h + 0.85, cz + (hash(seed, 3) - 0.5) * d * 0.4)
      roofGeos.push(unit)
      const base = new THREE.BoxGeometry(w + 0.28, 3.3, d + 0.28)
      base.translate(cx, 0.14 + 1.65, cz)
      baseGeos.push(base)
      const neonColor = neonColors[Math.floor(hash(seed, 5) * neonColors.length) % neonColors.length]
      const stripH = 0.22
      const y = 0.14 + 3.35
      for (const [sx, sz, lw, ld] of [
        [cx, cz + d / 2 + 0.19, w + 0.36, 0.08], [cx, cz - d / 2 - 0.19, w + 0.36, 0.08],
        [cx + w / 2 + 0.19, cz, 0.08, d + 0.36], [cx - w / 2 - 0.19, cz, 0.08, d + 0.36],
      ] as [number, number, number, number][]) {
        const strip = new THREE.BoxGeometry(lw, stripH, ld)
        strip.translate(sx, y, sz)
        neonGeos[neonColor].push(strip)
      }
      this.buildingSpecs.push({ x: cx, z: cz, w, d, h, color, seed })
      this.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, top: 0.14 + h, label: 'building' })
    }

    for (let j = 0; j < 7; j++) {
      for (let i = 0; i < 7; i++) {
        const bx = BLOCK_COORDS[i], bz = BLOCK_COORDS[j]
        if (bx === 0 && bz === 0) continue
        const isParking = CITY.PARKING.some(p => p.x === bx && p.z === bz)
        const isPark = CITY.PARKS.some(p => p.x === bx && p.z === bz)
        if (isParking) { this.buildParkingLot(bx, bz); continue }
        if (isPark) { this.buildPark(bx, bz); continue }

        const seed = i * 13 + j * 31
        const dist = Math.hypot(bx, bz) / 260
        const baseH = 11 + hash(i, j, 1) * 20 + (1 - Math.min(1, dist)) * 16
        const color = palettes[Math.floor(hash(i, j, 2) * palettes.length) % palettes.length]
        const roll = hash(i, j, 3)
        if (roll < 0.42) {
          const h1 = baseH + hash(i, j, 4) * 12
          const h2 = baseH * 0.75 + hash(i, j, 5) * 10
          const h3 = baseH * 0.9 + hash(i, j, 6) * 8
          const h4 = baseH * 0.65 + hash(i, j, 7) * 12
          addBuilding(bx - 14, bz - 14, 22, 22, h1, color, seed + 1)
          addBuilding(bx + 14, bz - 14, 22, 22, h2, palettes[(Math.floor(hash(i, j, 8) * 8)) % 8], seed + 2)
          addBuilding(bx - 14, bz + 14, 22, 22, h3, palettes[(Math.floor(hash(i, j, 9) * 8)) % 8], seed + 3)
          addBuilding(bx + 14, bz + 14, 22, 22, h4, color, seed + 4)
          if (alleyIndex < alleyNames.length) {
            this.hideZones.push({ name: alleyNames[alleyIndex++], x: bx, z: bz, r: 8.2, kind: 'alley' })
          }
          this.dumpsterSpots.push({ x: bx - 1.6, z: bz - 1.2, rot: Math.PI / 2 + hash(i, j, 51) * 0.4 })
          this.dumpsterSpots.push({ x: bx + 1.5, z: bz + 1.6, rot: -Math.PI / 2 + hash(j, i, 52) * 0.4 })
        } else if (roll < 0.74) {
          const h1 = baseH + hash(i, j, 10) * 10
          const h2 = baseH * 0.8 + hash(i, j, 11) * 12
          if (hash(i, j, 12) > 0.5) {
            addBuilding(bx - 14, bz, 22, 50, h1, color, seed + 5)
            addBuilding(bx + 14, bz, 22, 50, h2, palettes[(Math.floor(hash(i, j, 13) * 8)) % 8], seed + 6)
          } else {
            addBuilding(bx, bz - 14, 50, 22, h1, color, seed + 5)
            addBuilding(bx, bz + 14, 50, 22, h2, palettes[(Math.floor(hash(i, j, 13) * 8)) % 8], seed + 6)
          }
          if (alleyIndex < alleyNames.length && hash(i, j, 14) > 0.25) {
            this.hideZones.push({ name: alleyNames[alleyIndex++], x: bx, z: bz, r: 8.2, kind: 'alley' })
          }
        } else {
          const w = 36 + hash(i, j, 15) * 6
          const d = 36 + hash(i, j, 16) * 6
          addBuilding(bx, bz, w, d, baseH + 12, color, seed + 7)
        }
      }
    }

    for (const [color, geos] of geosByColor) {
      const merged = mergeGeometries(geos, false)!
      for (const g of geos) g.dispose()
      const material = new THREE.MeshStandardMaterial({
        color, map: this.windowTex.map, emissiveMap: this.windowTex.emissive,
        emissive: 0xffd39a, emissiveIntensity: 0.36, roughness: 0.74, metalness: 0.05, envMapIntensity: 0.45,
      })
      const mesh = new THREE.Mesh(merged, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.scene.add(mesh)
    }
    const addMerged = (geos: THREE.BufferGeometry[], material: THREE.Material, shadows = true) => {
      if (!geos.length) return
      const merged = mergeGeometries(geos, false)!
      for (const g of geos) g.dispose()
      const mesh = new THREE.Mesh(merged, material)
      mesh.castShadow = shadows
      mesh.receiveShadow = shadows
      this.scene.add(mesh)
    }
    addMerged(roofGeos, new THREE.MeshStandardMaterial({ color: 0x262a3e, roughness: 0.75, metalness: 0.25, envMapIntensity: 0.4 }))
    addMerged(baseGeos, new THREE.MeshStandardMaterial({ color: 0x15182a, roughness: 0.45, metalness: 0.45, envMapIntensity: 0.5 }))
    for (const [hex, geos] of Object.entries(neonGeos)) {
      addMerged(geos, new THREE.MeshStandardMaterial({ color: Number(hex), emissive: Number(hex), emissiveIntensity: 0.32, roughness: 0.58, metalness: 0.15 }), false)
    }
    this.buildFacadeDetails()
  }

  /** Street-level and rooftop detailing for every building: doors, awnings, shop signs, balconies, AC units, roof clutter. */
  private buildFacadeDetails(): void {
    const doorGeos: THREE.BufferGeometry[] = []
    const awningGeos: THREE.BufferGeometry[] = []
    const balconyGeos: THREE.BufferGeometry[] = []
    const acGeos: THREE.BufferGeometry[] = []
    const roofPropGeos: THREE.BufferGeometry[] = []
    const signGeos = SIGN_VARIANTS.map(() => [] as THREE.BufferGeometry[])

    for (const b of this.buildingSpecs) {
      const { x: cx, z: cz, w, d, h, seed } = b
      // Pick the street-facing side: nearest road axis wins.
      let nxR: number = ROAD_COORDS[0]
      for (const rc of ROAD_COORDS) if (Math.abs(rc - cx) < Math.abs(nxR - cx)) nxR = rc
      let nzR: number = ROAD_COORDS[0]
      for (const rc of ROAD_COORDS) if (Math.abs(rc - cz) < Math.abs(nzR - cz)) nzR = rc
      let faceAxis: 'x' | 'z' = Math.abs(cx - nxR) <= Math.abs(cz - nzR) ? 'x' : 'z'
      let faceSign = faceAxis === 'x' ? Math.sign(nxR - cx) : Math.sign(nzR - cz)
      if (faceSign === 0) {
        faceAxis = hash(seed, 21) > 0.5 ? 'x' : 'z'
        faceSign = hash(seed, 22) > 0.5 ? 1 : -1
      }

      const doorColor = DOOR_COLORS[Math.floor(hash(seed, 23) * DOOR_COLORS.length) % DOOR_COLORS.length]
      const jA = (hash(seed, 24) - 0.5) * w * 0.4
      const jB = (hash(seed, 25) - 0.5) * d * 0.4
      if (faceAxis === 'z') {
        const door = new THREE.BoxGeometry(0.14, 2.5, 1.6)
        door.translate(cx + (w > 26 ? 0 : jA), 0.14 + 1.25, cz + faceSign * (d / 2 + 0.18))
        doorGeos.push(tintGeo(door, doorColor))
        if (hash(seed, 26) > 0.45) {
          const awning = new THREE.BoxGeometry(2.5, 0.07, 0.95)
          awning.rotateX(faceSign > 0 ? 0.25 : -0.25)
          awning.translate(cx + (w > 26 ? 0 : jA), 2.68, cz + faceSign * (d / 2 + 0.14 + 0.42))
          awningGeos.push(tintGeo(awning, AWNING_COLORS[Math.floor(hash(seed, 27) * AWNING_COLORS.length) % AWNING_COLORS.length]))
        }
        const vIdx = Math.floor(hash(seed, 28) * SIGN_VARIANTS.length) % SIGN_VARIANTS.length
        const sign = new THREE.PlaneGeometry(3.4, 1.0)
        sign.rotateY(faceSign > 0 ? 0 : Math.PI)
        sign.translate(cx + (w > 26 ? 0 : jA), 4.05, cz + faceSign * (d / 2 + 0.06))
        signGeos[vIdx].push(sign)
      } else {
        const door = new THREE.BoxGeometry(1.6, 2.5, 0.14)
        door.translate(cx + faceSign * (w / 2 + 0.18), 0.14 + 1.25, cz + (d > 26 ? 0 : jB))
        doorGeos.push(tintGeo(door, doorColor))
        if (hash(seed, 26) > 0.45) {
          const awning = new THREE.BoxGeometry(0.95, 0.07, 2.5)
          awning.rotateZ(faceSign > 0 ? -0.25 : 0.25)
          awning.translate(cx + faceSign * (w / 2 + 0.14 + 0.42), 2.68, cz + (d > 26 ? 0 : jB))
          awningGeos.push(tintGeo(awning, AWNING_COLORS[Math.floor(hash(seed, 27) * AWNING_COLORS.length) % AWNING_COLORS.length]))
        }
        const vIdx = Math.floor(hash(seed, 28) * SIGN_VARIANTS.length) % SIGN_VARIANTS.length
        const sign = new THREE.PlaneGeometry(3.4, 1.0)
        sign.rotateY(faceSign > 0 ? Math.PI / 2 : -Math.PI / 2)
        sign.translate(cx + faceSign * (w / 2 + 0.06), 4.05, cz + (d > 26 ? 0 : jB))
        signGeos[vIdx].push(sign)
      }

      // Balconies on upper floors of the street-facing side.
      if (h > 17) {
        const floors = Math.min(5, Math.floor((h - 8) / 3.6))
        for (let f = 0; f < floors; f++) {
          if (hash(seed, 30 + f) < 0.5) continue
          const y = 6.2 + f * 3.6
          const bw = (faceAxis === 'z' ? w : d) * 0.5
          const out = (faceAxis === 'z' ? d : w) / 2 + 0.14
          if (faceAxis === 'z') {
            const slab = new THREE.BoxGeometry(bw, 0.14, 1.05)
            slab.translate(cx, y, cz + faceSign * (out + 0.5))
            balconyGeos.push(tintGeo(slab, 0xc9c4b8))
            const rail = new THREE.BoxGeometry(bw, 0.62, 0.07)
            rail.translate(cx, y + 0.38, cz + faceSign * (out + 1.0))
            balconyGeos.push(tintGeo(rail, 0x39414c))
            for (const s of [-1, 1]) {
              const side = new THREE.BoxGeometry(0.07, 0.62, 1.05)
              side.translate(cx + s * (bw / 2 - 0.03), y + 0.38, cz + faceSign * (out + 0.5))
              balconyGeos.push(tintGeo(side, 0x39414c))
            }
          } else {
            const bd = d * 0.5
            const slab = new THREE.BoxGeometry(1.05, 0.14, bd)
            slab.translate(cx + faceSign * (out + 0.5), y, cz)
            balconyGeos.push(tintGeo(slab, 0xc9c4b8))
            const rail = new THREE.BoxGeometry(0.07, 0.62, bd)
            rail.translate(cx + faceSign * (out + 1.0), y + 0.38, cz)
            balconyGeos.push(tintGeo(rail, 0x39414c))
            for (const s of [-1, 1]) {
              const side = new THREE.BoxGeometry(1.05, 0.62, 0.07)
              side.translate(cx + faceSign * (out + 0.5), y + 0.38, cz + s * (bd / 2 - 0.03))
              balconyGeos.push(tintGeo(side, 0x39414c))
            }
          }
        }
      }

      // Wall-mounted AC units.
      const acCount = 1 + Math.floor(hash(seed, 40) * 3)
      for (let k = 0; k < acCount; k++) {
        const axis = hash(seed, 41 + k) > 0.5 ? 'x' : 'z'
        const sgn = hash(seed, 44 + k) > 0.5 ? 1 : -1
        const y = 5.5 + hash(seed, 47 + k) * 7
        if (axis === 'z') {
          const ac = new THREE.BoxGeometry(0.85, 0.55, 0.42)
          ac.translate(cx + (hash(seed, 50 + k) - 0.5) * w * 0.7, y, cz + sgn * (d / 2 + 0.2))
          acGeos.push(tintGeo(ac, 0xb9bec4))
        } else {
          const ac = new THREE.BoxGeometry(0.42, 0.55, 0.85)
          ac.translate(cx + sgn * (w / 2 + 0.2), y, cz + (hash(seed, 53 + k) - 0.5) * d * 0.7)
          acGeos.push(tintGeo(ac, 0xb9bec4))
        }
      }

      // Rooftop clutter: antennas, water tanks, condensers, parapet railing.
      const roofY = 0.14 + h + 0.35
      if (hash(seed, 60) > 0.45) {
        const ah = 2.2 + hash(seed, 61) * 2.4
        const ant = new THREE.CylinderGeometry(0.05, 0.07, ah, 6)
        ant.translate(cx + (hash(seed, 62) - 0.5) * w * 0.5, roofY + ah / 2, cz + (hash(seed, 63) - 0.5) * d * 0.5)
        roofPropGeos.push(tintGeo(ant, 0x39404c))
      }
      if (hash(seed, 64) > 0.68) {
        const tank = new THREE.CylinderGeometry(1.25, 1.25, 1.9, 14)
        tank.translate(cx + (hash(seed, 65) - 0.5) * w * 0.4, roofY + 0.95, cz + (hash(seed, 66) - 0.5) * d * 0.4)
        roofPropGeos.push(tintGeo(tank, 0x5d6a74))
      }
      if (hash(seed, 67) > 0.4) {
        const cond = new THREE.BoxGeometry(1.15, 0.75, 0.95)
        cond.translate(cx + (hash(seed, 68) - 0.5) * w * 0.5, roofY + 0.38, cz + (hash(seed, 69) - 0.5) * d * 0.5)
        roofPropGeos.push(tintGeo(cond, 0x99a0a8))
      }
      if (h < 30 && hash(seed, 70) > 0.5) {
        const hw = w / 2, hd = d / 2
        for (const [ox, oz, lw, ld] of [
          [0, hd, w + 0.5, 0.08], [0, -hd, w + 0.5, 0.08], [hw, 0, 0.08, d + 0.5], [-hw, 0, 0.08, d + 0.5],
        ] as [number, number, number, number][]) {
          const rail = new THREE.BoxGeometry(lw, 0.55, ld)
          rail.translate(cx + ox, roofY + 0.28, cz + oz)
          roofPropGeos.push(tintGeo(rail, 0x4a525e))
        }
      }
    }

    const addTinted = (geos: THREE.BufferGeometry[], roughness: number, metalness: number, shadows = true) => {
      if (!geos.length) return
      const merged = mergeGeometries(geos, false)!
      for (const g of geos) g.dispose()
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, envMapIntensity: 0.42 }))
      mesh.castShadow = shadows
      mesh.receiveShadow = shadows
      this.scene.add(mesh)
    }
    addTinted(doorGeos, 0.6, 0.15)
    addTinted(awningGeos, 0.7, 0.1)
    addTinted(balconyGeos, 0.75, 0.2)
    addTinted(acGeos, 0.5, 0.45)
    addTinted(roofPropGeos, 0.55, 0.4)
    SIGN_VARIANTS.forEach((v, i) => {
      if (!signGeos[i].length) return
      const merged = mergeGeometries(signGeos[i], false)!
      for (const g of signGeos[i]) g.dispose()
      const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ map: makeSignTexture(v), transparent: true, toneMapped: false }))
      this.scene.add(mesh)
    })
  }

  private buildParkingLot(bx: number, bz: number): void {
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 56),
      new THREE.MeshStandardMaterial({ color: 0x343d47, roughness: 0.88, metalness: 0.05 }),
    )
    surface.rotation.x = -Math.PI / 2
    surface.position.set(bx, 0.146, bz)
    surface.receiveShadow = true
    this.scene.add(surface)
    const lines: THREE.BufferGeometry[] = []
    for (const side of [-1, 1]) {
      for (let k = -3; k <= 3; k++) {
        const g = new THREE.PlaneGeometry(0.22, 5.2)
        g.rotateX(-Math.PI / 2)
        g.translate(bx + k * 6.8, 0.155, bz + side * 23)
        lines.push(g)
        const g2 = new THREE.PlaneGeometry(5.2, 0.22)
        g2.rotateX(-Math.PI / 2)
        g2.translate(bx + side * 23, 0.155, bz + k * 6.8)
        lines.push(g2)
      }
    }
    const lineMesh = new THREE.Mesh(mergeGeometries(lines, false)!, new THREE.MeshBasicMaterial({ color: 0xdfe6ff, toneMapped: false }))
    for (const g of lines) g.dispose()
    this.scene.add(lineMesh)
    this.buildHedges(bx, bz, 27, 10)
    const carIds: CarId[] = ['pulce', 'viper', 'stallion', 'pulce']
    const colors = ['#f2c14e', '#3fb8c9', '#e86fa8', '#5ac98b']
    let idx = 0
    for (const side of [-1, 1]) {
      for (const k of [-2, 0, 2]) {
        const carId = carIds[(idx + (bx > 0 ? 0 : 2)) % carIds.length]
        const src = instantiateCar(carId)
        if (!src) { idx++; continue }
        const visual = new CarVisual(carId, { paint: colors[idx % colors.length], finish: 'gloss', wheels: 'classic', spoiler: 'none', accessories: [] }, 'traffic', src, colors[idx % colors.length])
        visual.root.position.set(bx + k * 6.8, 0.15, bz + side * 22)
        visual.root.rotation.y = side > 0 ? Math.PI : 0
        this.scene.add(visual.root)
        this.trafficVisuals.push(visual)
        idx++
      }
    }
    this.hideZones.push({ name: bx > 0 ? 'Parcheggio Nord' : 'Parcheggio Ovest', x: bx, z: bz, r: 20, kind: 'parking' })
  }

  private buildHedges(bx: number, bz: number, half: number, gapHalf: number): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0x2f8f62, roughness: 0.9 })
    const h = 1.35
    const segs: [number, number, number, number][] = []
    const segLen = half - gapHalf
    for (const s of [-1, 1]) {
      segs.push([bx - gapHalf - segLen / 2, bz + s * half, segLen, 1.2])
      segs.push([bx + gapHalf + segLen / 2, bz + s * half, segLen, 1.2])
      segs.push([bx + s * half, bz - gapHalf - segLen / 2, 1.2, segLen])
      segs.push([bx + s * half, bz + gapHalf + segLen / 2, 1.2, segLen])
    }
    const geos: THREE.BufferGeometry[] = []
    for (const [cx, cz, w, d] of segs) {
      const g = new THREE.BoxGeometry(w, h, d)
      g.translate(cx, 0.14 + h / 2, cz)
      geos.push(g)
      this.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, top: 0.14 + h, label: 'hedge' })
    }
    const merged = mergeGeometries(geos, false)!
    for (const g of geos) g.dispose()
    const mesh = new THREE.Mesh(merged, mat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)
  }

  private buildPark(bx: number, bz: number): void {
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 56),
      new THREE.MeshStandardMaterial({ color: 0x52785e, roughness: 0.96 }),
    )
    grass.rotation.x = -Math.PI / 2
    grass.position.set(bx, 0.148, bz)
    grass.receiveShadow = true
    this.scene.add(grass)
    const stone = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.7 })
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.9, 28), stone)
    basin.position.set(bx, 0.6, bz)
    basin.castShadow = true
    basin.receiveShadow = true
    this.scene.add(basin)
    const water = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.15, 28), new THREE.MeshStandardMaterial({ color: 0x55999a, roughness: 0.28, metalness: 0.25, emissive: 0x16484a, emissiveIntensity: 0.22 }))
    water.position.set(bx, 1.08, bz)
    this.scene.add(water)
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 2.6, 16), stone)
    pillar.position.set(bx, 2.2, bz)
    pillar.castShadow = true
    this.scene.add(pillar)
    const top = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), new THREE.MeshStandardMaterial({ color: 0x9fc7bd, roughness: 0.24, metalness: 0.35, emissive: 0x315b56, emissiveIntensity: 0.3 }))
    top.position.set(bx, 3.7, bz)
    this.scene.add(top)
    this.colliders.push({ minX: bx - 5.4, maxX: bx + 5.4, minZ: bz - 5.4, maxZ: bz + 5.4, top: 1.6, label: 'fountain' })
    this.buildHedges(bx, bz, 27, 11)

    // Stone paths from the fountain to each hedge gap.
    const pathGeos: THREE.BufferGeometry[] = []
    for (const [dx, dz, rot] of [
      [0, 16, 0], [0, -16, 0], [16, 0, Math.PI / 2], [-16, 0, Math.PI / 2],
    ] as [number, number, number][]) {
      const p = new THREE.PlaneGeometry(4.2, 20)
      p.rotateX(-Math.PI / 2)
      if (rot) p.rotateY(rot)
      p.translate(bx + dx, 0.155, bz + dz)
      pathGeos.push(tintGeo(p, 0xcfc8b8))
    }
    const paths = new THREE.Mesh(mergeGeometries(pathGeos, false)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 }))
    paths.receiveShadow = true
    this.scene.add(paths)

    // Flower ring around the fountain.
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2
      const r = 7.4 + (i % 3) * 1.1
      this.flowerSpots.push({ x: bx + Math.cos(a) * r, z: bz + Math.sin(a) * r, y: 0.24, c: FLOWER_COLORS[i % FLOWER_COLORS.length] })
    }
    // Benches facing the fountain + shrubs scattered on the lawn.
    for (const [px, pz] of [[14, 8], [-14, -8], [8, -14], [-8, 14]] as [number, number][]) {
      this.benchSpots.push({ x: bx + px, z: bz + pz, rot: Math.atan2(bx - (bx + px), bz - (bz + pz)) })
    }
    for (let k = 0; k < 9; k++) {
      const a = hash(k, bx, 81) * Math.PI * 2
      const r = 18 + hash(k, bz, 82) * 7
      this.bushSpots.push({ x: bx + Math.cos(a) * r, z: bz + Math.sin(a) * r, s: 0.8 + hash(k, 3, 83) * 0.7 })
    }
    this.hideZones.push({ name: bx > 0 ? 'Parco delle Lucciole' : 'Parco dei Giochi', x: bx, z: bz, r: 16, kind: 'park' })
  }

  private buildRoadMarkings(): void {
    const white: THREE.BufferGeometry[] = []
    const yellow: THREE.BufferGeometry[] = []
    const addRect = (arr: THREE.BufferGeometry[], x: number, z: number, w: number, d: number) => {
      const g = new THREE.PlaneGeometry(w, d)
      g.rotateX(-Math.PI / 2)
      g.translate(x, 0.018, z)
      arr.push(g)
    }
    const roadStart = ROAD_COORDS[0] - 9
    const roadEnd = ROAD_COORDS[ROAD_COORDS.length - 1] + 9
    for (const rc of ROAD_COORDS) {
      for (let t = roadStart + 4; t < roadEnd; t += 9) {
        addRect(white, rc - 4.4, t, 0.24, 3.4)
        addRect(white, rc + 4.4, t, 0.24, 3.4)
        addRect(white, t, rc - 4.4, 3.4, 0.24)
        addRect(white, t, rc + 4.4, 3.4, 0.24)
      }
      for (let t = roadStart; t < roadEnd; t += 6) {
        addRect(yellow, rc - 0.28, t + 2.4, 0.16, 4.2)
        addRect(yellow, rc + 0.28, t + 2.4, 0.16, 4.2)
        addRect(yellow, t + 2.4, rc - 0.28, 4.2, 0.16)
        addRect(yellow, t + 2.4, rc + 0.28, 4.2, 0.16)
      }
    }
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        for (const s of [-1, 1]) {
          for (let k = -3; k <= 3; k++) {
            addRect(white, rx + s * 11.5, rz + k * 2.3, 3.4, 1.05)
            addRect(white, rx + k * 2.3, rz + s * 11.5, 1.05, 3.4)
          }
        }
      }
    }
    const mk = (geos: THREE.BufferGeometry[], color: number) => {
      const merged = mergeGeometries(geos, false)!
      for (const g of geos) g.dispose()
      const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color, toneMapped: false }))
      mesh.renderOrder = 1
      this.scene.add(mesh)
    }
    mk(white, 0xd9deef)
    mk(yellow, 0xffcf4a)
  }

  /** Road-surface wear details: manholes, storm drains and stop lines before every crossing. */
  private buildRoadDetails(): void {
    const manholeGeos: THREE.BufferGeometry[] = []
    const rimGeos: THREE.BufferGeometry[] = []
    const grateGeos: THREE.BufferGeometry[] = []
    const barGeos: THREE.BufferGeometry[] = []
    const stopGeos: THREE.BufferGeometry[] = []

    const nearIntersection = (t: number): boolean => {
      for (const rc of ROAD_COORDS) if (Math.abs(t - rc) < 17) return true
      return false
    }
    let lineIdx = 0
    for (const rc of ROAD_COORDS) {
      for (let t = -256; t <= 256; t += 44) {
        if (nearIntersection(t)) continue
        // Manhole in the travel lane.
        const lane = (Math.floor(t / 44) + lineIdx) % 2 === 0 ? 4.6 : -4.6
        const m = new THREE.CircleGeometry(0.55, 20)
        m.rotateX(-Math.PI / 2)
        m.translate(rc + lane, 0.021, t)
        manholeGeos.push(tintGeo(m, 0x1d2127))
        const rim = new THREE.RingGeometry(0.5, 0.6, 20)
        rim.rotateX(-Math.PI / 2)
        rim.translate(rc + lane, 0.022, t)
        rimGeos.push(tintGeo(rim, 0x3a4048))
        // Storm grate at the gutter, alternating sides.
        const side = (Math.floor(t / 44) + lineIdx) % 2 === 0 ? 8.35 : -8.35
        const gg = new THREE.BoxGeometry(0.55, 0.018, 1.3)
        gg.translate(rc + side, 0.02, t)
        grateGeos.push(tintGeo(gg, 0x23272e))
        for (let k = -1; k <= 1; k++) {
          const bar = new THREE.BoxGeometry(0.4, 0.022, 0.14)
          bar.translate(rc + side, 0.024, t + k * 0.42)
          barGeos.push(tintGeo(bar, 0x565e68))
        }
      }
      lineIdx++
      for (let t = -256; t <= 256; t += 44) {
        if (nearIntersection(t)) continue
        const lane = (Math.floor(t / 44) + lineIdx) % 2 === 0 ? 4.6 : -4.6
        const m = new THREE.CircleGeometry(0.55, 20)
        m.rotateX(-Math.PI / 2)
        m.translate(t, 0.021, rc + lane)
        manholeGeos.push(tintGeo(m, 0x1d2127))
        const rim = new THREE.RingGeometry(0.5, 0.6, 20)
        rim.rotateX(-Math.PI / 2)
        rim.translate(t, 0.022, rc + lane)
        rimGeos.push(tintGeo(rim, 0x3a4048))
        const side = (Math.floor(t / 44) + lineIdx) % 2 === 0 ? 8.35 : -8.35
        const gg = new THREE.BoxGeometry(1.3, 0.018, 0.55)
        gg.translate(t, 0.02, rc + side)
        grateGeos.push(tintGeo(gg, 0x23272e))
        for (let k = -1; k <= 1; k++) {
          const bar = new THREE.BoxGeometry(0.14, 0.022, 0.4)
          bar.translate(t + k * 0.42, 0.024, rc + side)
          barGeos.push(tintGeo(bar, 0x565e68))
        }
      }
      lineIdx++
    }
    // Stop lines ahead of every crosswalk, both approaches.
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        for (const s of [-1, 1]) {
          const b1 = new THREE.PlaneGeometry(0.35, 7.4)
          b1.rotateX(-Math.PI / 2)
          b1.translate(rx + s * 15.2, 0.019, rz + s * 4.9)
          stopGeos.push(b1)
          const b2 = new THREE.PlaneGeometry(7.4, 0.35)
          b2.rotateX(-Math.PI / 2)
          b2.translate(rx + s * 4.9, 0.019, rz + s * 15.2)
          stopGeos.push(b2)
        }
      }
    }
    const addFlat = (geos: THREE.BufferGeometry[], roughness: number, metalness: number) => {
      if (!geos.length) return
      const merged = mergeGeometries(geos, false)!
      for (const g of geos) g.dispose()
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness }))
      this.scene.add(mesh)
    }
    addFlat(manholeGeos, 0.55, 0.5)
    addFlat(rimGeos, 0.5, 0.6)
    addFlat(grateGeos, 0.55, 0.5)
    addFlat(barGeos, 0.45, 0.6)
    const stopMerged = mergeGeometries(stopGeos, false)!
    for (const g of stopGeos) g.dispose()
    const stopMesh = new THREE.Mesh(stopMerged, new THREE.MeshBasicMaterial({ color: 0xd9deef, toneMapped: false }))
    stopMesh.renderOrder = 1
    this.scene.add(stopMesh)
  }

  private buildStuntPark(): void {
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(56.5, 56.5),
      new THREE.MeshStandardMaterial({ color: 0x34444d, roughness: 0.72, metalness: 0.22 }),
    )
    surface.rotation.x = -Math.PI / 2
    surface.position.set(0, 0.147, 0)
    surface.receiveShadow = true
    this.scene.add(surface)

    const addPiece = (p: StuntPiece) => { this.stunts.push(p) }
    addPiece({ x: 0, z: -20, dir: 0, w: 10, d: 14, base: 0.14, rise: 4.0, kind: 'ramp' })
    addPiece({ x: 0, z: -7, dir: 0, w: 12, d: 12, base: 4.14, rise: 0, kind: 'platform' })
    addPiece({ x: 0, z: -2.75, dir: 0, w: 10, d: 4.5, base: 4.14, rise: 0.7, kind: 'ramp' })
    addPiece({ x: 0, z: 19, dir: 0, w: 12, d: 32, base: 4.14, rise: 0, kind: 'platform' })
    addPiece({ x: 0, z: 40, dir: 0, w: 10, d: 12, base: 4.14, rise: -4.0, kind: 'ramp' })
    addPiece({ x: -19, z: -12, dir: 0, w: 9, d: 12, base: 0.14, rise: 2.8, kind: 'ramp' })
    addPiece({ x: 19, z: 12, dir: Math.PI, w: 9, d: 12, base: 0.14, rise: 2.8, kind: 'ramp' })
    addPiece({ x: 136, z: -140, dir: 0, w: 10, d: 14, base: 0.14, rise: 3.0, kind: 'ramp' })
    addPiece({ x: -136, z: 140, dir: Math.PI, w: 10, d: 14, base: 0.14, rise: 3.0, kind: 'ramp' })

    const wedgeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.25, envMapIntensity: 0.72 })
    const platformMat = new THREE.MeshStandardMaterial({ color: 0x293943, roughness: 0.55, metalness: 0.38, envMapIntensity: 0.8 })
    const neonMat = new THREE.MeshStandardMaterial({ color: 0x6daeb0, emissive: 0x376c6b, emissiveIntensity: 0.55, roughness: 0.42, metalness: 0.28 })
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xd59b5d, emissive: 0x76512d, emissiveIntensity: 0.48, roughness: 0.45, metalness: 0.25 })

    for (const p of this.stunts) {
      const group = new THREE.Group()
      group.position.set(p.x, 0, p.z)
      group.rotation.y = p.dir
      if (p.kind === 'ramp') {
        const geo = makeWedgeGeometry(p.w, p.d, p.rise)
        const mesh = new THREE.Mesh(geo, wedgeMat)
        mesh.position.y = p.base
        mesh.castShadow = true
        mesh.receiveShadow = true
        group.add(mesh)
        const slopeLen = Math.hypot(p.d, p.rise)
        const angle = -Math.atan2(p.rise, p.d)
        for (const sx of [-1, 1]) {
          const edge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, slopeLen + 0.3), sx > 0 ? pinkMat : neonMat)
          edge.position.set(sx * (p.w / 2 + 0.02), p.base + p.rise / 2 + 0.12, 0)
          edge.rotation.x = angle
          group.add(edge)
        }
        if (p.rise > 0) {
          const back = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.3, 0.18, 0.2), neonMat)
          back.position.set(0, p.base + p.rise - 0.02, p.d / 2 + 0.04)
          group.add(back)
        } else if (p.rise < 0) {
          const lip = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.3, 0.18, 0.2), neonMat)
          lip.position.set(0, p.base - 0.02, -p.d / 2 - 0.04)
          group.add(lip)
        }
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.base, p.d), platformMat)
        box.position.y = p.base / 2
        box.castShadow = true
        box.receiveShadow = true
        group.add(box)
        const top = new THREE.Mesh(new THREE.PlaneGeometry(p.w - 0.5, p.d - 0.5), new THREE.MeshStandardMaterial({ color: 0x1c1a45, roughness: 0.5, metalness: 0.5 }))
        top.rotation.x = -Math.PI / 2
        top.position.y = p.base + 0.012
        top.receiveShadow = true
        group.add(top)
        const border = 0.2
        for (const [x, z, w, d, m] of [
          [0, -p.d / 2 + border / 2, p.w, border, neonMat], [0, p.d / 2 - border / 2, p.w, border, neonMat],
          [-p.w / 2 + border / 2, 0, border, p.d, pinkMat], [p.w / 2 - border / 2, 0, border, p.d, pinkMat],
        ] as [number, number, number, number, THREE.Material][]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), m)
          strip.position.set(x, p.base + 0.05, z)
          group.add(strip)
        }
        this.platforms.push({ x: p.x, z: p.z, w: p.w, d: p.d, top: p.base })
        const cos = Math.cos(p.dir), sin = Math.sin(p.dir)
        const hw = p.w / 2, hd = p.d / 2
        const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => ({ x: p.x + lx * cos + lz * sin, z: p.z - lx * sin + lz * cos }))
        const xs = corners.map(c => c.x), zs = corners.map(c => c.z)
        this.colliders.push({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), top: p.base, platform: true, label: 'platform' })
      }
      this.scene.add(group)
    }

    const padDefs: BoostPad[] = [
      { x: 0, z: -35, dir: 0, w: 4.4, d: 7 },
      { x: 0, z: 35, dir: Math.PI, w: 4.4, d: 7 },
      { x: -19, z: -24, dir: 0, w: 3.6, d: 5.5 },
      { x: 19, z: 24, dir: Math.PI, w: 3.6, d: 5.5 },
      { x: 136, z: -158, dir: 0, w: 3.8, d: 6 },
      { x: -136, z: 158, dir: Math.PI, w: 3.8, d: 6 },
    ]
    for (const pad of padDefs) {
      pad.cooldown = 0
      this.pads.push(pad)
      const g = new THREE.Group()
      g.position.set(pad.x, 0.03, pad.z)
      g.rotation.y = pad.dir
      const base = new THREE.Mesh(new THREE.PlaneGeometry(pad.w, pad.d), new THREE.MeshBasicMaterial({ color: 0x18343c, transparent: true, opacity: 0.92 }))
      base.rotation.x = -Math.PI / 2
      g.add(base)
      const mat = new THREE.MeshBasicMaterial({ color: 0x78c9c6, toneMapped: true, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
      for (let k = 0; k < 3; k++) {
        const chev = new THREE.Mesh(new THREE.PlaneGeometry(pad.w * 0.72, 0.5), mat)
        chev.rotation.x = -Math.PI / 2
        chev.position.set(0, 0.015, -pad.d * 0.28 + k * pad.d * 0.28)
        g.add(chev)
      }
      this.scene.add(g)
      this.padMeshes.push(g)
    }

    const archMat = new THREE.MeshStandardMaterial({ color: 0x1c1d36, roughness: 0.35, metalness: 0.7 })
    for (const z of [-28.6, 28.6]) {
      const arch = new THREE.Group()
      arch.position.set(0, 0, z)
      for (const sx of [-11.5, 11.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, 7.6, 0.8), archMat)
        post.position.set(sx, 3.8, 0)
        post.castShadow = true
        arch.add(post)
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 7.2, 0.9), pinkMat)
        glow.position.set(sx, 3.8, 0)
        arch.add(glow)
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(24, 0.8, 0.8), archMat)
      beam.position.set(0, 7.6, 0)
      arch.add(beam)
      const tex = makeTextTexture('STUNT PARK', { fg: '#d8bd87', stroke: '#354b50', w: 1024, h: 192, font: 120 })
      for (const s of [-1, 1]) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.FrontSide }))
        sign.position.set(0, 6.2, s * 0.45)
        sign.rotation.y = s > 0 ? 0 : Math.PI
        arch.add(sign)
      }
      this.scene.add(arch)
    }
    const garageTex = makeTextTexture('GARAGE', { fg: '#d8bd87', stroke: '#354b50', w: 512, h: 160, font: 100 })
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.8), new THREE.MeshBasicMaterial({ map: garageTex, transparent: true, toneMapped: false, side: THREE.DoubleSide }))
    sign.position.set(-44.2, 6.4, 152)
    sign.rotation.y = Math.PI / 2
    this.scene.add(sign)
  }

  private buildStreetProps(): void {
    const treePositions: { x: number; z: number; s: number; kind: number }[] = []
    for (let j = 0; j < 7; j++) {
      for (let i = 0; i < 7; i++) {
        const bx = BLOCK_COORDS[i], bz = BLOCK_COORDS[j]
        const isPark = CITY.PARKS.some(p => p.x === bx && p.z === bz)
        const isParking = CITY.PARKING.some(p => p.x === bx && p.z === bz)
        if (isPark) {
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2 + 0.4
            const r = 12 + hash(k, i + j * 7, 21) * 9
            treePositions.push({ x: bx + Math.cos(a) * r, z: bz + Math.sin(a) * r, s: 0.9 + hash(k, i, 22) * 0.5, kind: k % 2 })
          }
        } else if (!isParking && !(bx === 0 && bz === 0)) {
          treePositions.push({ x: bx + 26.8, z: bz + 26.8, s: 0.78, kind: 0 })
          treePositions.push({ x: bx - 26.8, z: bz - 26.8, s: 0.85, kind: 1 })
          if (hash(i, j, 33) > 0.45) treePositions.push({ x: bx - 26.8, z: bz + 26.8, s: 0.8, kind: 0 })
        }
      }
    }
    treePositions.push({ x: 26.5, z: 26.5, s: 0.9, kind: 1 }, { x: -26.5, z: -26.5, s: 0.9, kind: 0 })
    treePositions.push({ x: 179, z: -179, s: 0.85, kind: 0 }, { x: -179, z: 179, s: 0.85, kind: 1 })

    // Natural deciduous canopy: an irregular cluster of overlapping rounded crowns.
    // Shared geometry + instancing keeps the visual upgrade inexpensive at runtime.
    const crownParts: THREE.BufferGeometry[] = []
    const crownBlobs = [
      { x: 0, y: 4.45, z: 0, r: 1.72, sx: 1.08, sy: 0.92, sz: 1.02 },
      { x: -1.02, y: 4.15, z: 0.12, r: 1.28, sx: 1.0, sy: 0.92, sz: 0.96 },
      { x: 0.92, y: 4.35, z: -0.18, r: 1.38, sx: 1.0, sy: 0.98, sz: 1.05 },
      { x: 0.18, y: 5.28, z: 0.16, r: 1.22, sx: 1.08, sy: 0.95, sz: 1.0 },
      { x: -0.58, y: 3.62, z: -0.38, r: 1.05, sx: 1.05, sy: 0.92, sz: 1.0 },
      { x: 0.78, y: 3.78, z: 0.48, r: 1.12, sx: 1.0, sy: 0.92, sz: 1.08 },
      { x: 0.12, y: 4.42, z: 0.92, r: 1.0, sx: 1.0, sy: 0.94, sz: 0.9 },
      { x: -1.48, y: 4.82, z: -0.52, r: 0.78, sx: 1.0, sy: 0.95, sz: 1.0 },
      { x: 1.48, y: 4.78, z: 0.54, r: 0.82, sx: 1.0, sy: 0.92, sz: 1.0 },
    ]
    for (const b of crownBlobs) {
      // Smooth, subtly irregular leaf masses instead of faceted low-poly crowns.
      const g = new THREE.SphereGeometry(b.r, 16, 12)
      const p = g.attributes.position
      for (let v = 0; v < p.count; v++) {
        const x = p.getX(v), y = p.getY(v), z = p.getZ(v)
        const n = 1 + 0.035 * Math.sin(x * 8.1 + z * 5.7) * Math.cos(y * 7.3 - x * 3.2)
        p.setXYZ(v, x * n * b.sx, y * n * b.sy, z * n * b.sz)
      }
      p.needsUpdate = true
      g.computeVertexNormals()
      g.translate(b.x, b.y, b.z)
      crownParts.push(g)
    }
    const leafGeo = mergeGeometries(crownParts, false)!
    crownParts.forEach(g => g.dispose())
    const trunkParts: THREE.BufferGeometry[] = []
    const trunk = new THREE.CylinderGeometry(0.22, 0.34, 3.0, 10, 3)
    trunk.translate(0, 1.5, 0)
    trunkParts.push(trunk)
    // Visible tapered limbs connect the trunk to the canopy.
    for (const [start, end, radius] of [
      [new THREE.Vector3(0, 1.9, 0), new THREE.Vector3(-1.05, 3.9, 0.15), 0.15],
      [new THREE.Vector3(0, 2.1, 0), new THREE.Vector3(0.95, 4.0, -0.2), 0.14],
      [new THREE.Vector3(0, 2.0, 0), new THREE.Vector3(0.1, 4.45, 0.9), 0.12],
      [new THREE.Vector3(0, 2.15, 0), new THREE.Vector3(-0.55, 4.35, -0.8), 0.12],
    ] as [THREE.Vector3, THREE.Vector3, number][]) {
      const delta = end.clone().sub(start)
      const limb = new THREE.CylinderGeometry(radius * 0.55, radius, delta.length(), 7)
      limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize()))
      limb.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2)
      trunkParts.push(limb)
    }
    const trunkGeo = mergeGeometries(trunkParts, false)!
    trunkParts.forEach(g => g.dispose())
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4630, roughness: 0.9 }), treePositions.length)
    const leafColors = [0x496f3d, 0x587b43, 0x66834a, 0x3f6539, 0x718653, 0x526b3b]
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.0 }), treePositions.length)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3()
    const leafColor = new THREE.Color()
    treePositions.forEach((t, i) => {
      pos.set(t.x, 0.14, t.z)
      sc.set(t.s, t.s, t.s)
      m.compose(pos, q, sc)
      trunks.setMatrixAt(i, m)
      leafColor.setHex(leafColors[Math.floor(hash(t.x, t.z, 5) * leafColors.length) % leafColors.length])
      leaves.setMatrixAt(i, m)
      leaves.setColorAt(i, leafColor)
    })
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true
    trunks.castShadow = true
    leaves.castShadow = true
    this.scene.add(trunks, leaves)

    const lampPositions: { x: number; z: number; rot: number }[] = []
    for (const bx of BLOCK_COORDS) {
      for (const bz of BLOCK_COORDS) {
        if (bx === 0 && bz === 0) continue
        lampPositions.push({ x: bx + 27.5, z: bz - 27.5, rot: -Math.PI / 4 })
        lampPositions.push({ x: bx - 27.5, z: bz + 27.5, rot: Math.PI * 0.75 })
      }
    }
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.17, 6.6, 8)
    poleGeo.translate(0, 3.3, 0)
    const armGeo = new THREE.BoxGeometry(1.8, 0.12, 0.12)
    armGeo.translate(0.9, 6.5, 0)
    const headGeo = new THREE.BoxGeometry(0.75, 0.16, 0.38)
    headGeo.translate(1.65, 6.42, 0)
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2a2d3e, roughness: 0.5, metalness: 0.7 }), lampPositions.length)
    const arms = new THREE.InstancedMesh(armGeo, new THREE.MeshStandardMaterial({ color: 0x2a2d3e, roughness: 0.5, metalness: 0.7 }), lampPositions.length)
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe6ad).multiplyScalar(1.7), toneMapped: false }), lampPositions.length)
    const e = new THREE.Euler()
    lampPositions.forEach((l, i) => {
      e.set(0, l.rot, 0)
      q.setFromEuler(e)
      pos.set(l.x, 0.14, l.z)
      sc.set(1, 1, 1)
      m.compose(pos, q, sc)
      poles.setMatrixAt(i, m)
      arms.setMatrixAt(i, m)
      heads.setMatrixAt(i, m)
    })
    poles.castShadow = true
    this.scene.add(poles, arms, heads)
  }

  /**
   * Street furniture: benches, bins, hydrants, mailboxes, utility cabinets, planters,
   * bushes, dumpsters, bus stops, traffic lights and road signs — all merged or
   * instanced, and strictly visual (no colliders) so gameplay is untouched.
   */
  private buildStreetFurniture(): void {
    const propGeos: THREE.BufferGeometry[] = []      // painted / metal props
    const concreteGeos: THREE.BufferGeometry[] = []  // stone-like props
    const accentGeos: THREE.BufferGeometry[] = []    // emissive trim (unlit bright)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const sc = new THREE.Vector3()
    const pos = new THREE.Vector3()
    const busSignGeos: THREE.BufferGeometry[] = []
    const addProp = (geo: THREE.BufferGeometry, color: number) => propGeos.push(tintGeo(geo, color))
    const addConcrete = (geo: THREE.BufferGeometry, color: number) => concreteGeos.push(tintGeo(geo, color))
    const addAccent = (geo: THREE.BufferGeometry, color: number) => accentGeos.push(tintGeo(geo, color))

    const benchAt = (x: number, z: number, rot: number) => {
      const seat = new THREE.BoxGeometry(1.9, 0.08, 0.5)
      seat.rotateY(rot)
      seat.translate(x, 0.14 + 0.42, z)
      addProp(seat, 0x8a6a48)
      const back = new THREE.BoxGeometry(1.9, 0.45, 0.07)
      back.rotateY(rot)
      const bx2 = -Math.cos(rot) * 0.24
      const bz2 = Math.sin(rot) * 0.24
      back.translate(x + bx2, 0.14 + 0.7, z + bz2)
      addProp(back, 0x8a6a48)
      for (const s of [-1, 1]) {
        const leg = new THREE.BoxGeometry(0.07, 0.44, 0.46)
        leg.rotateY(rot)
        leg.translate(x + Math.sin(rot) * s * 0.75, 0.14 + 0.22, z + Math.cos(rot) * s * 0.75)
        addProp(leg, 0x2c313c)
      }
    }
    const binAt = (x: number, z: number) => {
      const body = new THREE.CylinderGeometry(0.3, 0.26, 0.85, 10)
      body.translate(x, 0.14 + 0.43, z)
      addProp(body, 0x3f5a46)
      const lid = new THREE.CylinderGeometry(0.33, 0.33, 0.09, 10)
      lid.translate(x, 0.14 + 0.9, z)
      addProp(lid, 0x2e4236)
    }
    const hydrantAt = (x: number, z: number) => {
      const body = new THREE.CylinderGeometry(0.14, 0.18, 0.52, 10)
      body.translate(x, 0.14 + 0.26, z)
      addProp(body, 0xc4453a)
      const cap = new THREE.SphereGeometry(0.15, 10, 8)
      cap.translate(x, 0.14 + 0.56, z)
      addProp(cap, 0xc4453a)
      for (const s of [-1, 1]) {
        const noz = new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8)
        noz.rotateZ(Math.PI / 2)
        noz.translate(x + s * 0.17, 0.14 + 0.34, z)
        addProp(noz, 0xa93a30)
      }
    }
    const mailboxAt = (x: number, z: number, rot: number) => {
      const boxM = new THREE.BoxGeometry(0.85, 0.95, 0.65)
      boxM.rotateY(rot)
      boxM.translate(x, 0.14 + 0.75, z)
      addProp(boxM, 0x2f5fa8)
      for (const s of [-1, 1]) {
        const leg = new THREE.BoxGeometry(0.08, 0.24, 0.08)
        leg.translate(x + s * 0.28, 0.14 + 0.12, z)
        addProp(leg, 0x242a34)
      }
    }
    const cabinetAt = (x: number, z: number, rot: number) => {
      const cab = new THREE.BoxGeometry(1.5, 1.7, 0.8)
      cab.rotateY(rot)
      cab.translate(x, 0.14 + 0.85, z)
      addProp(cab, 0x7d8a7a)
      const doorLine = new THREE.BoxGeometry(1.54, 1.2, 0.06)
      doorLine.rotateY(rot)
      doorLine.translate(x + Math.sin(rot) * 0.4, 0.14 + 0.85, z + Math.cos(rot) * 0.4)
      addProp(doorLine, 0x6a766a)
    }
    const dumpsterAt = (x: number, z: number, rot: number) => {
      const body = new THREE.BoxGeometry(2.0, 1.1, 1.1)
      body.rotateY(rot)
      body.translate(x, 0.14 + 0.55, z)
      addProp(body, 0x3d6b4f)
      const lid = new THREE.BoxGeometry(2.06, 0.08, 1.16)
      lid.rotateX(-0.14)
      lid.rotateY(rot)
      lid.translate(x, 0.14 + 1.16, z)
      addProp(lid, 0x2e523c)
    }
    const planterAt = (x: number, z: number, rot: number, seed: number) => {
      const boxP = new THREE.BoxGeometry(1.7, 0.52, 0.72)
      boxP.rotateY(rot)
      boxP.translate(x, 0.14 + 0.26, z)
      addConcrete(boxP, 0xb6aa96)
      const soil = new THREE.BoxGeometry(1.5, 0.08, 0.52)
      soil.rotateY(rot)
      soil.translate(x, 0.14 + 0.54, z)
      addConcrete(soil, 0x3a2f26)
      for (let k = 0; k < 5; k++) {
        const ox = (hash(seed, k, 1) - 0.5) * 1.2
        const oz = (hash(seed, k, 2) - 0.5) * 0.4
        const wx = x + Math.cos(rot) * ox + Math.sin(rot) * oz
        const wz = z - Math.sin(rot) * ox + Math.cos(rot) * oz
        this.flowerSpots.push({ x: wx, z: wz, y: 0.72, c: FLOWER_COLORS[Math.floor(hash(seed, k, 3) * FLOWER_COLORS.length) % FLOWER_COLORS.length] })
      }
    }
    const bushAt = (x: number, z: number, s: number) => {
      this.bushSpots.push({ x, z, s })
    }
    const signAt = (x: number, z: number, rot: number, kind: number) => {
      const pole = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6)
      pole.translate(x, 0.14 + 1.3, z)
      addProp(pole, 0x5a616c)
      if (kind === 0) {
        // Stop: red octagon with white ring.
        const plate = new THREE.CylinderGeometry(0.45, 0.45, 0.06, 8)
        plate.rotateX(Math.PI / 2)
        plate.rotateY(rot)
        plate.translate(x, 2.35, z)
        addProp(plate, 0xd03a2e)
        const ring = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 8)
        ring.rotateX(Math.PI / 2)
        ring.rotateY(rot)
        ring.translate(x, 2.35, z)
        addProp(ring, 0xf2f4f8)
      } else if (kind === 1) {
        // Speed limit: white disc, red rim.
        const plate = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 16)
        plate.rotateX(Math.PI / 2)
        plate.rotateY(rot)
        plate.translate(x, 2.35, z)
        addProp(plate, 0xf2f4f8)
        const ring = new THREE.CylinderGeometry(0.32, 0.32, 0.07, 16)
        ring.rotateX(Math.PI / 2)
        ring.rotateY(rot)
        ring.translate(x, 2.35, z)
        addProp(ring, 0xd03a2e)
      } else {
        // Blue information square.
        const plate = new THREE.BoxGeometry(0.62, 0.62, 0.06)
        plate.rotateY(rot)
        plate.translate(x, 2.35, z)
        addProp(plate, 0x2f66b0)
        const border = new THREE.BoxGeometry(0.7, 0.7, 0.045)
        border.rotateY(rot)
        border.translate(x, 2.35, z)
        addProp(border, 0xf2f4f8)
      }
    }
    const busStopAt = (x: number, z: number, rot: number) => {
      const place = (geo: THREE.BufferGeometry) => {
        geo.rotateY(rot)
        geo.translate(x, 0, z)
        return geo
      }
      for (const s of [-1, 1]) {
        const pole = new THREE.CylinderGeometry(0.06, 0.07, 2.7, 8)
        pole.translate(s * 2.1, 0.14 + 1.35, 0)
        addProp(place(pole), 0x39424e)
      }
      const roof = new THREE.BoxGeometry(5.2, 0.12, 1.9)
      roof.translate(0, 2.9, 0.1)
      addProp(place(roof), 0x2e3a48)
      const trim = new THREE.BoxGeometry(5.0, 0.07, 0.07)
      trim.translate(0, 2.8, 1.02)
      addAccent(place(trim), 0x67c9c4)
      const panel = new THREE.BoxGeometry(4.6, 1.25, 0.07)
      panel.translate(0, 1.55, -0.62)
      addProp(place(panel), 0x27333f)
      const seat = new THREE.BoxGeometry(3.2, 0.08, 0.45)
      seat.translate(0, 0.14 + 0.5, -0.35)
      addProp(place(seat), 0x8a6a48)
      const signPole = new THREE.CylinderGeometry(0.04, 0.04, 3.0, 6)
      signPole.translate(2.9, 0.14 + 1.5, 0.3)
      addProp(place(signPole), 0x5a616c)
      const sign = new THREE.PlaneGeometry(0.95, 0.5)
      sign.translate(2.9, 2.6, 0.33)
      busSignGeos.push(place(sign))
    }

    // Distributed street furniture along the building-block edges.
    const edges: [string, number, number, number][] = [
      ['S', 0, 1, 0], ['N', 0, -1, Math.PI], ['E', 1, 0, Math.PI / 2], ['W', -1, 0, -Math.PI / 2],
    ]
    const isSpecial = (bx: number, bz: number): boolean =>
      (bx === 0 && bz === 0) || CITY.PARKS.some(p => p.x === bx && p.z === bz) || CITY.PARKING.some(p => p.x === bx && p.z === bz)
    for (let j = 0; j < 7; j++) {
      for (let i = 0; i < 7; i++) {
        const bx = BLOCK_COORDS[i], bz = BLOCK_COORDS[j]
        if (isSpecial(bx, bz)) continue
        for (let eIdx = 0; eIdx < 4; eIdx++) {
          const [label, ex, ez, rot] = edges[eIdx]
          const roll = hash(bx * 4 + eIdx, bz, 40)
          const fx = bx + ex * 27.4
          const fz = bz + ez * 27.4
          const slot = (t: number): [number, number] =>
            label === 'S' || label === 'N' ? [bx + t, fz] : [fx, bz + t]
          if (roll < 0.13) {
            busStopAt(slot(0)[0], slot(0)[1], rot)
            binAt(...slot(13))
          } else if (roll < 0.3) {
            benchAt(slot(-13)[0], slot(-13)[1], rot)
            binAt(slot(2)[0], slot(2)[1])
            hydrantAt(slot(14)[0], slot(14)[1])
          } else if (roll < 0.46) {
            planterAt(slot(-12)[0], slot(-12)[1], rot, bx + eIdx * 7 + 1)
            planterAt(slot(12)[0], slot(12)[1], rot, bx + eIdx * 7 + 2)
            binAt(slot(0)[0], slot(0)[1])
          } else if (roll < 0.58) {
            signAt(slot(-12)[0], slot(-12)[1], rot + Math.PI, Math.floor(hash(bx, bz, 41 + eIdx) * 3))
            signAt(slot(12)[0], slot(12)[1], rot + Math.PI, Math.floor(hash(bz, bx, 43 + eIdx) * 3))
            mailboxAt(slot(0)[0], slot(0)[1], rot + Math.PI)
          } else if (roll < 0.7) {
            cabinetAt(slot(-12)[0], slot(-12)[1], rot + Math.PI)
            binAt(slot(4)[0], slot(4)[1])
            binAt(slot(14)[0], slot(14)[1])
          } else if (roll < 0.85) {
            bushAt(slot(-15)[0], slot(-15)[1], 0.9 + hash(bx, eIdx, 45) * 0.5)
            bushAt(slot(-4)[0], slot(-4)[1], 0.8 + hash(bz, eIdx, 46) * 0.5)
            bushAt(slot(13)[0], slot(13)[1], 1.0 + hash(bx, bz, 47) * 0.4)
            binAt(slot(6)[0], slot(6)[1])
          } else {
            benchAt(slot(12)[0], slot(12)[1], rot)
            planterAt(slot(-12)[0], slot(-12)[1], rot, bx + eIdx * 7 + 3)
            hydrantAt(slot(0)[0], slot(0)[1])
          }
        }
      }
    }
    // Alley dumpsters collected during block generation.
    for (const d of this.dumpsterSpots) dumpsterAt(d.x, d.z, d.rot)

    // Traffic lights at every intersection: two mast arms + two pole-mounted signals.
    const tlPoleGeo = new THREE.CylinderGeometry(0.09, 0.13, 5.9, 8)
    tlPoleGeo.translate(0, 2.95, 0)
    const tlArmGeo = new THREE.BoxGeometry(0.14, 0.14, 1)
    tlArmGeo.translate(0, 0, 0.5)
    type TL = { x: number; z: number; hx: number; hz: number; hasArm: boolean; theta: number; len: number }
    const tls: TL[] = []
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        for (const [s, t] of [[1, 1], [-1, -1], [1, -1], [-1, 1]] as [number, number][]) {
          const hasArm = s === t
          const px = rx + s * (hasArm ? 14.2 : 12.5)
          const pz = rz + t * (hasArm ? 14.2 : 12.5)
          const dLen = hasArm ? 5.4 : 0.5
          const theta = Math.atan2(-s, -t)
          tls.push({ x: px, z: pz, hx: px - s * 0.25 * (hasArm ? 0 : 1) + (hasArm ? -s * 0.7071 * (dLen - 0.4) : -s * 0.2), hz: pz + (hasArm ? -t * 0.7071 * (dLen - 0.4) : -t * 0.2), hasArm, theta, len: dLen })
        }
      }
    }
    const tlPoles = new THREE.InstancedMesh(tlPoleGeo, new THREE.MeshStandardMaterial({ color: 0x22262f, roughness: 0.45, metalness: 0.65 }), tls.length)
    const tlArms = new THREE.InstancedMesh(tlArmGeo, new THREE.MeshStandardMaterial({ color: 0x22262f, roughness: 0.45, metalness: 0.65 }), tls.filter(t => t.hasArm).length)
    const tlHouseGeo = new THREE.BoxGeometry(0.28, 0.85, 0.22)
    const tlHouses = new THREE.InstancedMesh(tlHouseGeo, new THREE.MeshStandardMaterial({ color: 0x191d26, roughness: 0.5, metalness: 0.4 }), tls.length)
    const tlRedGeo = new THREE.SphereGeometry(0.1, 8, 6)
    const tlGreenGeo = new THREE.SphereGeometry(0.1, 8, 6)
    const tlReds = new THREE.InstancedMesh(tlRedGeo, new THREE.MeshBasicMaterial({ color: 0xff5040, toneMapped: false }), tls.length)
    const tlGreens = new THREE.InstancedMesh(tlGreenGeo, new THREE.MeshBasicMaterial({ color: 0x46ff8a, toneMapped: false }), tls.length)
    const tq = new THREE.Quaternion()
    const yAxis = new THREE.Vector3(0, 1, 0)
    let armI = 0
    tls.forEach((tl, i) => {
      pos.set(tl.x, 0.14, tl.z)
      sc.set(1, 1, 1)
      tq.setFromAxisAngle(yAxis, 0)
      m.compose(pos, tq, sc)
      tlPoles.setMatrixAt(i, m)
      tq.setFromAxisAngle(yAxis, tl.theta)
      if (tl.hasArm) {
        pos.set(tl.x, 0.14 + 5.48, tl.z)
        sc.set(1, 1, tl.len)
        m.compose(pos, tq, sc)
        tlArms.setMatrixAt(armI++, m)
      }
      pos.set(tl.hx, 0.14 + 5.0, tl.hz)
      sc.set(1, 1, 1)
      m.compose(pos, tq, sc)
      tlHouses.setMatrixAt(i, m)
      pos.set(tl.hx, 0.14 + 5.18, tl.hz)
      m.compose(pos, tq, sc)
      tlReds.setMatrixAt(i, m)
      pos.set(tl.hx, 0.14 + 4.88, tl.hz)
      m.compose(pos, tq, sc)
      tlGreens.setMatrixAt(i, m)
    })
    tlPoles.castShadow = true
    this.scene.add(tlPoles, tlArms, tlHouses, tlReds, tlGreens)

    const addTintedMesh = (geos: THREE.BufferGeometry[], roughness: number, metalness: number, shadows = true) => {
      if (!geos.length) return
      const merged = mergeGeometries(geos, false)!
      for (const g of geos) g.dispose()
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, envMapIntensity: 0.42 }))
      mesh.castShadow = shadows
      mesh.receiveShadow = shadows
      this.scene.add(mesh)
    }
    addTintedMesh(propGeos, 0.55, 0.3)
    addTintedMesh(concreteGeos, 0.88, 0.02)

    // Flowers: one instanced mesh, per-instance colors.
    q.identity()
    if (this.flowerSpots.length) {
      const flowerGeo = new THREE.SphereGeometry(0.11, 6, 5)
      const flowers = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), this.flowerSpots.length)
      const col = new THREE.Color()
      this.flowerSpots.forEach((f, i) => {
        pos.set(f.x, f.y, f.z)
        sc.set(1, 1, 1)
        m.compose(pos, q, sc)
        flowers.setMatrixAt(i, m)
        col.setHex(f.c)
        flowers.setColorAt(i, col)
      })
      if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true
      this.scene.add(flowers)
    }
    // Bushes: instanced, tinted per instance.
    if (this.bushSpots.length) {
      const bushGeo = new THREE.IcosahedronGeometry(0.55, 1)
      const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), this.bushSpots.length)
      const col = new THREE.Color()
      const greens = [0x2f7a52, 0x3c8f5e, 0x557a3f, 0x2d6b4e]
      this.bushSpots.forEach((b, i) => {
        pos.set(b.x, 0.14 + 0.32 * b.s, b.z)
        sc.set(b.s, b.s * 0.85, b.s)
        m.compose(pos, q, sc)
        bushes.setMatrixAt(i, m)
        col.setHex(greens[i % greens.length])
        bushes.setColorAt(i, col)
      })
      if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true
      bushes.castShadow = true
      this.scene.add(bushes)
    }
    // Bus stop signs share one texture.
    if (busSignGeos.length) {
      const merged = mergeGeometries(busSignGeos, false)!
      for (const g of busSignGeos) g.dispose()
      const tex = makeTextTexture('BUS', { fg: '#0f1c2a', bg: '#ffcf4a', w: 256, h: 128, font: 72 })
      const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide }))
      this.scene.add(mesh)
    }
    // Emissive trims last (unlit bright accents).
    if (accentGeos.length) {
      const merged = mergeGeometries(accentGeos, false)!
      for (const g of accentGeos) g.dispose()
      const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
      this.scene.add(mesh)
    }
  }

  private buildHideZonesVisuals(): void {
    for (const zone of this.hideZones) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(zone.r - 0.35, zone.r, 48),
        new THREE.MeshBasicMaterial({ color: 0x67b5b1, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, blending: THREE.NormalBlending, toneMapped: true }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.set(zone.x, 0.19, zone.z)
      this.scene.add(ring)
      this.hideRings.push(ring)
    }
  }

  private buildBoundary(): void {
    const geos: THREE.BufferGeometry[] = []
    const b = CITY.BOUND + 2.2
    for (let t = -b; t <= b; t += 24) {
      for (const s of [-1, 1]) {
        const g1 = new THREE.BoxGeometry(1.4, 2.4, 1.4)
        g1.translate(t, 1.2, s * b)
        geos.push(g1)
        const g2 = new THREE.BoxGeometry(1.4, 2.4, 1.4)
        g2.translate(s * b, 1.2, t)
        geos.push(g2)
      }
    }
    const merged = mergeGeometries(geos, false)!
    for (const g of geos) g.dispose()
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: 0x273741, roughness: 0.62, metalness: 0.35, emissive: 0x142e35, emissiveIntensity: 0.3 }))
    this.scene.add(mesh)
  }

  groundAt(x: number, z: number): number {
    let h = 0
    const bi = Math.round((x - BLOCK_COORDS[0]) / CITY.CELL)
    const bj = Math.round((z - BLOCK_COORDS[0]) / CITY.CELL)
    if (bi >= 0 && bi < 7 && bj >= 0 && bj < 7) {
      if (Math.abs(x - BLOCK_COORDS[bi]) <= HALF_BLOCK && Math.abs(z - BLOCK_COORDS[bj]) <= HALF_BLOCK) h = 0.14
    }
    for (const p of this.stunts) {
      const dx = x - p.x, dz = z - p.z
      const cos = Math.cos(p.dir), sin = Math.sin(p.dir)
      const lx = dx * cos - dz * sin
      const lz = dx * sin + dz * cos
      if (Math.abs(lx) > p.w / 2 || Math.abs(lz) > p.d / 2) continue
      let top: number
      if (p.kind === 'platform') top = p.base
      else top = p.base + p.rise * ((lz + p.d / 2) / p.d)
      if (top > h) h = top
    }
    return h
  }

  isRoad(x: number, z: number): boolean {
    const bi = Math.round((x - BLOCK_COORDS[0]) / CITY.CELL)
    const bj = Math.round((z - BLOCK_COORDS[0]) / CITY.CELL)
    if (bi >= 0 && bi < 7 && bj >= 0 && bj < 7) {
      if (Math.abs(x - BLOCK_COORDS[bi]) <= HALF_BLOCK && Math.abs(z - BLOCK_COORDS[bj]) <= HALF_BLOCK) {
        // The stunt park is a paved lot: full grip and no off-road drag.
        if (BLOCK_COORDS[bi] === 0 && BLOCK_COORDS[bj] === 0) return true
        return false
      }
    }
    return true
  }

  hideZoneAt(x: number, z: number): HideZone | null {
    let best: HideZone | null = null
    let bestD = Infinity
    for (const zone of this.hideZones) {
      const d = Math.hypot(x - zone.x, z - zone.z)
      if (d <= zone.r && d < bestD) { best = zone; bestD = d }
    }
    return best
  }

  nodeX(ix: number): number { return ROAD_COORDS[ix] }
  nodeZ(iz: number): number { return ROAD_COORDS[iz] }
  nearestNode(x: number, z: number): { ix: number; iz: number } {
    let ix = 0, iz = 0, bd = Infinity
    for (let i = 0; i < ROAD_COORDS.length; i++) {
      const dx = x - ROAD_COORDS[i]
      if (Math.abs(dx) < bd) { bd = Math.abs(dx); ix = i }
    }
    bd = Infinity
    for (let j = 0; j < ROAD_COORDS.length; j++) {
      const dz = z - ROAD_COORDS[j]
      if (Math.abs(dz) < bd) { bd = Math.abs(dz); iz = j }
    }
    return { ix, iz }
  }

  lineBlocked(ax: number, az: number, bx: number, bz: number, pad = 0.5): boolean {
    const dx = bx - ax, dz = bz - az
    for (const c of this.colliders) {
      if (c.platform) continue
      if (c.label === 'hedge' || c.label === 'fountain') continue
      const minX = c.minX - pad, maxX = c.maxX + pad, minZ = c.minZ - pad, maxZ = c.maxZ + pad
      let tmin = 0, tmax = 1
      let ok = true
      for (const [a, d, mn, mx] of [[ax, dx, minX, maxX], [az, dz, minZ, maxZ]] as [number, number, number, number][]) {
        if (Math.abs(d) < 1e-6) {
          if (a < mn || a > mx) { ok = false; break }
        } else {
          let t1 = (mn - a) / d, t2 = (mx - a) / d
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp }
          tmin = Math.max(tmin, t1)
          tmax = Math.min(tmax, t2)
          if (tmin > tmax) { ok = false; break }
        }
      }
      if (ok) return true
    }
    return false
  }

  nearestRoadPoint(x: number, z: number, yawHint = 0): { x: number; z: number; yaw: number } {
    const { ix, iz } = this.nearestNode(x, z)
    const verticalDist = Math.abs(x - ROAD_COORDS[ix])
    const horizontalDist = Math.abs(z - ROAD_COORDS[iz])
    if (verticalDist <= horizontalDist) {
      const yaw = Math.cos(yawHint) >= 0 ? 0 : Math.PI
      return { x: ROAD_COORDS[ix], z: Math.max(-CITY.BOUND + 20, Math.min(CITY.BOUND - 20, z)), yaw }
    }
    const yaw = Math.sin(yawHint) >= 0 ? Math.PI / 2 : -Math.PI / 2
    return { x: Math.max(-CITY.BOUND + 20, Math.min(CITY.BOUND - 20, x)), z: ROAD_COORDS[iz], yaw }
  }

  spawnPointAway(px: number, pz: number, minDist: number, maxDist: number, rand: () => number = Math.random): { x: number; z: number; yaw: number } {
    for (let attempt = 0; attempt < 30; attempt++) {
      const ix = Math.floor(rand() * ROAD_COORDS.length)
      const iz = Math.floor(rand() * ROAD_COORDS.length)
      const x = ROAD_COORDS[ix] + (rand() - 0.5) * 5
      const z = ROAD_COORDS[iz] + (rand() - 0.5) * 5
      const d = Math.hypot(x - px, z - pz)
      if (d >= minDist && d <= maxDist) {
        const yaw = Math.abs(x - ROAD_COORDS[ix]) < Math.abs(z - ROAD_COORDS[iz])
          ? (rand() > 0.5 ? 0 : Math.PI)
          : (rand() > 0.5 ? Math.PI / 2 : -Math.PI / 2)
        return { x, z, yaw }
      }
    }
    return this.nearestRoadPoint(px + minDist, pz + minDist, 0)
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.time += dt
    this.sun.position.set(focus.x + this.sunOffset.x, this.sunOffset.y, focus.z + this.sunOffset.z)
    this.sun.target.position.set(focus.x, 0, focus.z)
    this.sun.target.updateMatrixWorld()
    const pulse = 0.2 + Math.sin(this.time * 2.2) * 0.045
    for (const ring of this.hideRings) (ring.material as THREE.MeshBasicMaterial).opacity = pulse
    for (let i = 0; i < this.padMeshes.length; i++) {
      const g = this.padMeshes[i]
      const s = 0.92 + Math.sin(this.time * 6 + i) * 0.08
      g.scale.set(s, 1, 1)
    }
    for (const v of this.trafficVisuals) {
      v.update(dt, { speed: 0, steer: 0, brake: false, nitro: false, grounded: true } as CarVisualState, this.time)
    }
  }

  dispose(): void { /* shared resources live for the session */ }
}
