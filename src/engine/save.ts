import {
  ACCESSORIES, CARS, CAR_IDS, FINISHES, FREE_ITEMS, SPOILERS, START_MONEY, WHEELS,
  defaultCustom, itemKey, type AccessoryId, type CarId, type Customization, type FinishId, type SpoilerId, type WheelId,
} from '../game/config'

export type Quality = 'low' | 'medium' | 'high'
export type CarSave = { owned: boolean; custom: Customization }

export type SaveData = {
  version: 2
  musicVolume: number
  sfxVolume: number
  muted: boolean
  quality: Quality
  reducedMotion: boolean
  money: number
  selectedCar: CarId
  cars: Record<CarId, CarSave>
  ownedItems: string[]
  bestTime: number
  bestEarned: number
  totalRuns: number
  totalStunts: number
  totalDistance: number
  totalEvaded: number
}

export const SAVE_KEY = 'fugainfinita.save.v2'

export function defaultSave(): SaveData {
  const cars = {} as Record<CarId, CarSave>
  for (const id of CAR_IDS) cars[id] = { owned: id === 'pulce', custom: defaultCustom(id) }
  return {
    version: 2,
    musicVolume: 0.55,
    sfxVolume: 0.8,
    muted: false,
    quality: 'high',
    reducedMotion: false,
    money: START_MONEY,
    selectedCar: 'pulce',
    cars,
    ownedItems: [...FREE_ITEMS],
    bestTime: 0,
    bestEarned: 0,
    totalRuns: 0,
    totalStunts: 0,
    totalDistance: 0,
    totalEvaded: 0,
  }
}

const clamp01 = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)
const nonNeg = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback)
const isCar = (v: unknown): v is CarId => typeof v === 'string' && (CAR_IDS as string[]).includes(v)
const HEX = /^#[0-9a-fA-F]{6}$/

function parseCustom(raw: unknown, car: CarId): Customization {
  const base = defaultCustom(car)
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, unknown>
  const finish = FINISHES.some(f => f.id === r.finish) ? (r.finish as FinishId) : base.finish
  const wheels = WHEELS.some(w => w.id === r.wheels) ? (r.wheels as WheelId) : base.wheels
  const spoiler = SPOILERS.some(s => s.id === r.spoiler) ? (r.spoiler as SpoilerId) : base.spoiler
  const acc = Array.isArray(r.accessories)
    ? r.accessories.filter((a): a is AccessoryId => ACCESSORIES.some(x => x.id === a))
    : []
  return {
    paint: typeof r.paint === 'string' && HEX.test(r.paint) ? r.paint : base.paint,
    finish, wheels, spoiler, accessories: [...new Set(acc)],
  }
}

/** Parse untrusted stored JSON into valid SaveData (pure). Corrupt or foreign data falls back safely. */
export function parseSave(raw: string | null): SaveData {
  const base = defaultSave()
  if (!raw) return base
  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
    data = parsed as Record<string, unknown>
  } catch {
    return base
  }
  if (data.version !== 2) return base
  const cars = {} as Record<CarId, CarSave>
  const savedCars = data.cars && typeof data.cars === 'object' ? (data.cars as Record<string, unknown>) : {}
  for (const id of CAR_IDS) {
    const entry = savedCars[id] as Record<string, unknown> | undefined
    cars[id] = {
      owned: id === 'pulce' ? true : entry?.owned === true,
      custom: parseCustom(entry?.custom, id),
    }
  }
  const owned = new Set<string>(FREE_ITEMS)
  if (Array.isArray(data.ownedItems)) for (const k of data.ownedItems) if (typeof k === 'string') owned.add(k)
  const selected = isCar(data.selectedCar) && cars[data.selectedCar].owned ? data.selectedCar : 'pulce'
  return {
    version: 2,
    musicVolume: clamp01(data.musicVolume, base.musicVolume),
    sfxVolume: clamp01(data.sfxVolume, base.sfxVolume),
    muted: data.muted === true,
    quality: data.quality === 'low' || data.quality === 'medium' || data.quality === 'high' ? data.quality : base.quality,
    reducedMotion: data.reducedMotion === true,
    money: Math.floor(nonNeg(data.money, base.money)),
    selectedCar: selected,
    cars,
    ownedItems: [...owned],
    bestTime: nonNeg(data.bestTime),
    bestEarned: Math.floor(nonNeg(data.bestEarned)),
    totalRuns: Math.floor(nonNeg(data.totalRuns)),
    totalStunts: Math.floor(nonNeg(data.totalStunts)),
    totalDistance: nonNeg(data.totalDistance),
    totalEvaded: Math.floor(nonNeg(data.totalEvaded)),
  }
}

export function ownsItem(data: SaveData, kind: 'finish' | 'wheel' | 'spoiler' | 'acc', id: string): boolean {
  return data.ownedItems.includes(itemKey(kind, id))
}

export function priceOf(kind: 'finish' | 'wheel' | 'spoiler' | 'acc', id: string): number {
  const list: { id: string; price: number }[] = kind === 'finish' ? FINISHES : kind === 'wheel' ? WHEELS : kind === 'spoiler' ? SPOILERS : ACCESSORIES
  return list.find(i => i.id === id)?.price ?? 0
}

export function allCarsOwned(data: SaveData): boolean {
  return CAR_IDS.every(id => data.cars[id].owned)
}

export class SaveStore {
  data: SaveData

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage) {
    let raw: string | null = null
    try {
      raw = this.storage?.getItem(SAVE_KEY) ?? null
    } catch {
      raw = null
    }
    this.data = parseSave(raw)
  }

  update(patch: Partial<SaveData>): void {
    this.data = { ...this.data, ...patch }
    this.flush()
  }

  flush(): void {
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      // Private browsing or quota: the game keeps working with in-memory progress.
    }
  }
}

export { CARS }
