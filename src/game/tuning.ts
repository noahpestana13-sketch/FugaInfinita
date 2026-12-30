import { CONFIG, DEFAULT_CONFIG } from './config'

type Mode = 'LIVE' | 'NEXT_RUN'
type Boundary = 'run'
type Control = { id: string; type: 'number'; category: string; label: string; description: string; unit: string;
  default: number; min: number; max: number; step: number; applyMode: Mode; integrity: 'COSMETIC' | 'GAMEPLAY' }
type Binding = { control: Control; boundary?: Boundary; read(): number; write(value: number): void }

const bindings: Binding[] = []
function number<S extends keyof typeof CONFIG>(section: S, key: keyof typeof CONFIG[S] & string,
  label: string, min: number, max: number, step: number, unit: string, boundary?: Boundary, integrity: 'COSMETIC' | 'GAMEPLAY' = 'GAMEPLAY'): void {
  const values = CONFIG[section] as Record<string, number>
  const defaults = DEFAULT_CONFIG[section] as Record<string, number>
  bindings.push({ control: Object.freeze({ id: `${section}.${key}`, type: 'number',
    category: section === 'camera' ? 'Camera' : section === 'player' ? 'Guida' : section === 'police' ? 'Polizia' : 'Partita',
    label, description: boundary === 'run' ? 'Si applica all’inizio della prossima fuga.' : 'Aggiorna subito l’anteprima.',
    unit, default: defaults[key], min, max, step, applyMode: boundary === 'run' ? 'NEXT_RUN' : 'LIVE', integrity }), boundary,
    read: () => values[key], write: value => { values[key] = value } })
}
number('camera', 'fov', 'Campo visivo', 45, 95, 1, '°', undefined, 'COSMETIC')
number('camera', 'distance', 'Distanza camera', 4.5, 12, 0.1, 'm', undefined, 'COSMETIC')
number('player', 'steerScale', 'Reattività sterzo', 0.6, 1.6, 0.05, '×')
number('player', 'gripScale', 'Tenuta in curva', 0.6, 1.6, 0.05, '×')
number('police', 'speedScale', 'Velocità polizia', 0.7, 1.3, 0.05, '×')
number('run', 'heatTimeScale', 'Ritmo ricercato', 0.5, 2, 0.1, '×', 'run')

const byId = new Map(bindings.map(binding => [binding.control.id, binding]))
let requested = Object.fromEntries(bindings.map(({ control }) => [control.id, control.default]))
const valid = (values: Record<string, number>) => values['camera.distance'] >= 4.5 && values['camera.fov'] >= 45

let unranked = false
const gameplayModified = () => bindings.some(binding => binding.control.integrity === 'GAMEPLAY' && binding.read() !== binding.control.default)

export const tuning = {
  get unranked(): boolean { return unranked },
  controls: Object.freeze(bindings.map(binding => binding.control)),
  read() {
    return { requested: { ...requested }, active: Object.fromEntries(bindings.map(binding => [binding.control.id, binding.read()])) }
  },
  apply(patch: unknown): void {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid patch')
    const entries = Object.entries(patch)
    if (entries.length > bindings.length) throw new Error('Invalid patch')
    for (const [id, value] of entries) {
      const control = byId.get(id)?.control
      if (!control || typeof value !== 'number' || !Number.isFinite(value) || value < control.min || value > control.max) throw new Error('Invalid value')
      const steps = (value - control.min) / control.step
      if (value !== control.default && Math.abs(steps - Math.round(steps)) > 1e-7) throw new Error('Invalid increment')
    }
    const candidate = { ...requested, ...patch } as Record<string, number>
    const nextActive = this.read().active
    for (const [id, value] of entries) if (byId.get(id)!.control.applyMode === 'LIVE') nextActive[id] = value
    if (!valid(candidate) || !valid(nextActive)) throw new Error('Invalid configuration')
    requested = candidate
    for (const [id, value] of entries) {
      const binding = byId.get(id)!
      if (binding.control.applyMode === 'LIVE') binding.write(value)
    }
    unranked ||= gameplayModified()
  },
  activate(boundary: Boundary): void {
    for (const binding of bindings) if (binding.boundary === boundary) binding.write(requested[binding.control.id])
    unranked = boundary === 'run' ? gameplayModified() : unranked || gameplayModified()
  },
}
