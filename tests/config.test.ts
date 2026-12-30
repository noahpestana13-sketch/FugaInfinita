import { describe, expect, it } from 'vitest'
import { ACCESSORIES, BLOCK_COORDS, CARS, CAR_IDS, CITY, DEFAULT_CONFIG, FINISHES, FREE_ITEMS, itemKey, PAINTS, SPOILERS, START_MONEY, WHEELS } from '../src/game/config'
import { defaultSave, priceOf } from '../src/engine/save'

describe('configurazione del gioco', () => {
  it('definisce quattro vetture con progressione economica e prestazioni crescenti', () => {
    expect(CAR_IDS).toEqual(['pulce', 'viper', 'stallion', 'fulmine'])
    expect(CAR_IDS.map(id => CARS[id].price)).toEqual([0, 15000, 32000, 70000])
    expect(CARS.fulmine.physics.maxSpeed).toBeGreaterThan(CARS.pulce.physics.maxSpeed)
    expect(CARS.fulmine.stats.nitro).toBe(5)
    expect(CITY.GRID).toBe(7)
    expect(BLOCK_COORDS).toHaveLength(7)
    expect(START_MONEY).toBeGreaterThan(0)
  })

  it('fornisce opzioni di vernice, finiture e componenti con prezzi validi', () => {
    for (const entries of [PAINTS, FINISHES, WHEELS, SPOILERS, ACCESSORIES]) {
      expect(entries.length).toBeGreaterThan(0)
      for (const entry of entries) expect(entry.name.length).toBeGreaterThan(0)
    }
    for (const item of [...FINISHES, ...WHEELS, ...SPOILERS, ...ACCESSORIES]) {
      expect(priceOf(item === undefined ? 'finish' : FINISHES.includes(item as never) ? 'finish' : WHEELS.includes(item as never) ? 'wheel' : SPOILERS.includes(item as never) ? 'spoiler' : 'acc', item.id)).toBeGreaterThanOrEqual(0)
    }
    expect(FREE_ITEMS).toEqual(['finish:gloss', 'wheel:classic', 'spoiler:none'])
    expect(itemKey('acc', 'neon')).toBe('acc:neon')
    expect(defaultSave().cars.pulce.custom).toMatchObject({ paint: CARS.pulce.defaultPaint, finish: 'gloss', wheels: 'classic', spoiler: 'none' })
  })

  it('espone parametri di gioco coerenti con i valori predefiniti', () => {
    expect(DEFAULT_CONFIG).toMatchObject({
      camera: { fov: 62, distance: 6.9 },
      player: { steerScale: 1, gripScale: 1 },
      police: { speedScale: 1 }, run: { heatTimeScale: 1 },
    })
  })
})
