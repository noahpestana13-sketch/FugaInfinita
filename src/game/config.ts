/** Gameplay data and tuning for Fuga Infinita. All distances are metres, times seconds. */

export type CarId = 'pulce' | 'viper' | 'stallion' | 'fulmine'
export type FinishId = 'gloss' | 'matte' | 'metallic' | 'chrome' | 'pearl'
export type WheelId = 'classic' | 'sport' | 'turbine' | 'neon' | 'mesh'
export type SpoilerId = 'none' | 'lip' | 'gt' | 'double'
export type AccessoryId = 'neon' | 'exhaust' | 'scoop' | 'stripes' | 'roof'

export type Customization = {
  paint: string
  finish: FinishId
  wheels: WheelId
  spoiler: SpoilerId
  accessories: AccessoryId[]
}

export type CarPhysics = {
  maxSpeed: number
  accel: number
  brake: number
  steer: number
  grip: number
  nitroPower: number
  mass: number
}

export type CarDef = {
  id: CarId
  name: string
  className: string
  tagline: string
  price: number
  length: number
  width: number
  height: number
  wheelBase: number
  wheelRadius: number
  stats: { speed: number; accel: number; handling: number; nitro: number }
  physics: CarPhysics
  defaultPaint: string
  brightness: number
}

export const CARS: Record<CarId, CarDef> = {
  pulce: {
    id: 'pulce', name: 'Pulce', className: 'Utilitaria', tagline: 'Piccola, agile, instancabile.',
    price: 0, length: 4.05, width: 1.86, height: 1.5, wheelBase: 2.55, wheelRadius: 0.34,
    stats: { speed: 2, accel: 3, handling: 4, nitro: 2 },
    physics: { maxSpeed: 36, accel: 16.5, brake: 24, steer: 1.95, grip: 8.4, nitroPower: 1.2, mass: 1 },
    defaultPaint: '#20d6ff', brightness: 1.55,
  },
  viper: {
    id: 'viper', name: 'Viper GT', className: 'Sportiva', tagline: 'Linee affilate e scatto felino.',
    price: 15000, length: 4.5, width: 2.05, height: 1.24, wheelBase: 2.85, wheelRadius: 0.37,
    stats: { speed: 4, accel: 4, handling: 4, nitro: 4 },
    physics: { maxSpeed: 44, accel: 21, brake: 27, steer: 1.82, grip: 8.9, nitroPower: 1.25, mass: 1.05 },
    defaultPaint: '#ff2f87', brightness: 1.05,
  },
  stallion: {
    id: 'stallion', name: 'Stallion', className: 'Muscle car', tagline: 'Un tuono di potenza e derapate.',
    price: 32000, length: 4.9, width: 2.08, height: 1.42, wheelBase: 3.05, wheelRadius: 0.4,
    stats: { speed: 5, accel: 4, handling: 3, nitro: 4 },
    physics: { maxSpeed: 46, accel: 22.5, brake: 25, steer: 1.62, grip: 7.7, nitroPower: 1.28, mass: 1.15 },
    defaultPaint: '#ff8a1f', brightness: 1.06,
  },
  fulmine: {
    id: 'fulmine', name: 'Fulmine X', className: 'Hypercar', tagline: 'Velocità pura. Nessun compromesso.',
    price: 70000, length: 4.65, width: 2.12, height: 1.14, wheelBase: 2.95, wheelRadius: 0.38,
    stats: { speed: 5, accel: 5, handling: 5, nitro: 5 },
    physics: { maxSpeed: 53, accel: 27, brake: 29, steer: 1.92, grip: 9.8, nitroPower: 1.32, mass: 1.0 },
    defaultPaint: '#c6ff33', brightness: 1.55,
  },
}

export const CAR_IDS: CarId[] = ['pulce', 'viper', 'stallion', 'fulmine']

export type PaintDef = { id: string; name: string }
export const PAINTS: PaintDef[] = [
  { id: '#ff2f87', name: 'Rosa Neon' }, { id: '#20d6ff', name: 'Azzurro Turbo' },
  { id: '#c6ff33', name: 'Lime Flash' }, { id: '#ff8a1f', name: 'Arancio Sunset' },
  { id: '#ff3b3b', name: 'Rosso Corsa' }, { id: '#ffd23f', name: 'Giallo Taxi' },
  { id: '#8b5cff', name: 'Viola Elettrico' }, { id: '#18e0a3', name: 'Verde Menta' },
  { id: '#f4f6ff', name: 'Bianco Perla' }, { id: '#161a2e', name: 'Nero Notte' },
  { id: '#ff7ab8', name: 'Bubblegum' }, { id: '#00a8e8', name: 'Blu Oceano' },
]

export type ItemDef<T extends string> = { id: T; name: string; price: number; desc: string }
export const FINISHES: ItemDef<FinishId>[] = [
  { id: 'gloss', name: 'Lucida', price: 0, desc: 'Brillante, riflessi netti' },
  { id: 'matte', name: 'Opaca', price: 600, desc: 'Look da pista, zero riflessi' },
  { id: 'metallic', name: 'Metallizzata', price: 1200, desc: 'Riflessi profondi e cangianti' },
  { id: 'chrome', name: 'Cromata', price: 2600, desc: 'Specchio totale, puro spettacolo' },
  { id: 'pearl', name: 'Perlata', price: 4200, desc: 'Bagliore morbido da hypercar' },
]
export const WHEELS: ItemDef<WheelId>[] = [
  { id: 'classic', name: 'Serie', price: 0, desc: 'Cerchi originali' },
  { id: 'sport', name: 'Sport', price: 900, desc: 'Cinque razze aperte' },
  { id: 'turbine', name: 'Turbina', price: 1800, desc: 'Razze a vortice' },
  { id: 'neon', name: 'Neon', price: 2800, desc: 'Anello luminoso' },
  { id: 'mesh', name: 'Razze', price: 3600, desc: 'Design racing fitto' },
]
export const SPOILERS: ItemDef<SpoilerId>[] = [
  { id: 'none', name: 'Nessuno', price: 0, desc: 'Linea pulita' },
  { id: 'lip', name: 'Labbro', price: 700, desc: 'Accenno sportivo' },
  { id: 'gt', name: 'Ala GT', price: 1600, desc: 'Alettone a supporto singolo' },
  { id: 'double', name: 'Ala Doppia', price: 2900, desc: 'Doppio profilo da corsa' },
]
export const ACCESSORIES: ItemDef<AccessoryId>[] = [
  { id: 'neon', name: 'Neon sottoscocca', price: 1200, desc: 'Luce al plasma sotto l’auto' },
  { id: 'exhaust', name: 'Scarichi sportivi', price: 800, desc: 'Doppio terminale cromato' },
  { id: 'scoop', name: 'Presa sul cofano', price: 900, desc: 'Presa d’aria racing' },
  { id: 'stripes', name: 'Strisce racing', price: 600, desc: 'Bande sportive sul corpo' },
  { id: 'roof', name: 'Tetto a contrasto', price: 700, desc: 'Tetto bicolore lucido' },
]

export function itemKey(kind: 'finish' | 'wheel' | 'spoiler' | 'acc', id: string): string {
  return `${kind}:${id}`
}

export function defaultCustom(car: CarId): Customization {
  const def = CARS[car]
  return { paint: def.defaultPaint, finish: 'gloss', wheels: 'classic', spoiler: 'none', accessories: [] }
}

export const FREE_ITEMS = [
  itemKey('finish', 'gloss'), itemKey('wheel', 'classic'), itemKey('spoiler', 'none'),
]

/** Wanted level thresholds: star 1 at 0 s, then one more star at each listed second. */
export const HEAT_AT = [0, 22, 48, 82, 124]
/** Money earned per second at 1..5 stars. */
export const HEAT_RATE = [0, 38, 68, 112, 170, 255]
/** Number of police cars actively hunting the player at 1..5 stars. */
export const POLICE_COUNT = [0, 1, 2, 4, 6, 8]
/** Extra top speed given to police at 1..5 stars. */
export const POLICE_SPEED = [0, 0, 1.5, 3, 4.5, 6]
export const ARREST_TIME = 1.55
export const EVADE_TIME = 3.2
export const NEAR_MISS_BONUS = 60

export const CITY = {
  GRID: 7,
  CELL: 76,
  BLOCK: 58,
  ROAD: 18,
  BOUND: 276,
  BLOCK_COORDS: [-228, -152, -76, 0, 76, 152, 228],
  ROAD_COORDS: [-266, -190, -114, -38, 38, 114, 190, 266],
  SPAWN: { x: -38, z: 152, yaw: Math.PI },
  STUNT_PARK: { x: 0, z: 0 },
  PARKING: [{ x: 152, z: -152 }, { x: -152, z: 152 }],
  PARKS: [{ x: -152, z: -152 }, { x: 152, z: 152 }],
} as const

export const BLOCK_COORDS: readonly number[] = CITY.BLOCK_COORDS
export const START_MONEY = 1500

/** Preview Tweak source defaults. Gameplay reads the mutable CONFIG below. */
export const DEFAULT_CONFIG = {
  camera: { fov: 62, distance: 6.9 },
  player: { steerScale: 1, gripScale: 1 },
  police: { speedScale: 1 },
  run: { heatTimeScale: 1 },
} as const

type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
