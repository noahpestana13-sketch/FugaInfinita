import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Audio } from '../engine/audio'
import { CARS, type CarId } from './config'
import { AUDIO_URLS, CORE_CARS, MODEL_URLS } from './assetUrls'

const loader = new GLTFLoader()
const modelCache = new Map<CarId, Promise<THREE.Group>>()
const rawCache = new Map<CarId, THREE.Group>()

/**
 * Normalize a generated car GLB to gameplay space: front points +Z, centered on X/Z,
 * wheels rest on y=0, and dimensions match the car specification.
 */
export function normalizeCarModel(source: THREE.Object3D, carId: CarId): THREE.Group {
  const spec = CARS[carId]
  const inner = new THREE.Group()
  inner.add(source)
  // Generated cars face +X. Rotating -90 degrees around Y maps +X to +Z.
  inner.rotation.y = -Math.PI / 2
  inner.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(inner)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const sx = spec.width / Math.max(0.001, size.x)
  const sy = spec.height / Math.max(0.001, size.y)
  const sz = spec.length / Math.max(0.001, size.z)
  inner.scale.set(sx, sy, sz)
  inner.position.set(-center.x * sx, -box.min.y * sy, -center.z * sz)
  const root = new THREE.Group()
  root.name = `car-${carId}`
  root.add(inner)
  root.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  return root
}

/** Load a generated car model. Failures are evicted from the cache so Retry can work. */
export function loadCarModel(carId: CarId): Promise<THREE.Group> {
  const cached = modelCache.get(carId)
  if (cached) return cached
  const promise = loader.loadAsync(MODEL_URLS[carId]).then(gltf => {
    rawCache.set(carId, gltf.scene)
    return normalizeCarModel(gltf.scene, carId)
  }).catch(err => {
    modelCache.delete(carId)
    throw err
  })
  modelCache.set(carId, promise)
  return promise
}

export function isCarModelLoaded(carId: CarId): boolean {
  return rawCache.has(carId)
}

/** Return a fresh visual copy. Materials are cloned by the car visual builder. */
export function instantiateCar(carId: CarId): THREE.Group | null {
  const raw = rawCache.get(carId)
  if (!raw) return null
  return normalizeCarModel(raw.clone(true), carId)
}

export function getRawCarModel(carId: CarId): THREE.Group | null {
  return rawCache.get(carId) ?? null
}

export type BootProgress = (loaded: number, total: number, label: string) => void

/**
 * Load everything the first drive needs: starter, police and traffic bodies plus all audio.
 * The fourth player car is prefetched afterwards so the title appears sooner.
 */
export async function loadCoreAssets(audio: Audio, onProgress: BootProgress): Promise<void> {
  const audioNames = Object.keys(AUDIO_URLS)
  const total = CORE_CARS.length + audioNames.length
  let loaded = 0
  const report = (label: string) => onProgress(Math.min(total, loaded), total, label)
  const errors: string[] = []
  const tasks: Promise<void>[] = []
  report('Preparazione dei motori…')
  for (const id of CORE_CARS) {
    tasks.push(loadCarModel(id).then(() => { loaded++; report(`Auto: ${CARS[id].name}`) }).catch(err => { errors.push(`auto ${id}: ${String(err)}`) }))
  }
  for (const name of audioNames) {
    tasks.push(audio.load(name, AUDIO_URLS[name]).then(() => { loaded++; report('Audio del gioco…') }).catch(err => { errors.push(`audio ${name}: ${String(err)}`) }))
  }
  await Promise.all(tasks)
  if (errors.length) throw new Error(`Impossibile caricare le risorse (${errors.length}): ${errors[0]}`)
  report('Pronto per la fuga!')
}

/** Background prefetch of the remaining showroom car; never blocks gameplay. */
export function prefetchExtraCars(): void {
  for (const id of Object.keys(CARS) as CarId[]) {
    if (!modelCache.has(id)) void loadCarModel(id).catch(() => undefined)
  }
}
