import { describe, expect, it } from 'vitest'
import { ACCESSORIES, CARS, FINISHES, FREE_ITEMS, itemKey, SPOILERS, START_MONEY, WHEELS } from '../src/game/config'
import { allCarsOwned, defaultSave, ownsItem, parseSave, priceOf, SAVE_KEY, SaveStore } from '../src/engine/save'

describe('salvataggio locale', () => {
  it('crea i valori iniziali e mantiene la Pulce come auto gratuita', () => {
    const data = defaultSave()
    expect(data.version).toBe(2)
    expect(data.money).toBe(START_MONEY)
    expect(data.selectedCar).toBe('pulce')
    expect(data.cars.pulce.owned).toBe(true)
    expect(data.cars.viper.owned).toBe(false)
    expect(data.ownedItems).toEqual(FREE_ITEMS)
    expect(allCarsOwned(data)).toBe(false)
  })

  it('recupera JSON mancante, corrotto, array e versioni estranee', () => {
    for (const value of [null, '{no', '[]', '{"version":1,"money":900000}']) {
      expect(parseSave(value).money).toBe(START_MONEY)
    }
  })

  it('accetta salvataggi parziali, limita i valori e rifiuta personalizzazioni non valide', () => {
    const data = parseSave(JSON.stringify({
      version: 2, money: 123.9, quality: 'medium', musicVolume: 1.4, sfxVolume: -1,
      selectedCar: 'fulmine', cars: { fulmine: { owned: true, custom: {
        paint: 'rgb(1,2,3)', finish: 'invisibile', wheels: 'neon', spoiler: 'double',
        accessories: ['neon', 'neon', 'hacker'],
      } } }, ownedItems: ['finish:chrome', 'bad:item'], bestTime: -5, totalRuns: 2.8,
    }))
    expect(data.money).toBe(123)
    expect(data.quality).toBe('medium')
    expect(data.musicVolume).toBe(1)
    expect(data.sfxVolume).toBe(0)
    expect(data.selectedCar).toBe('fulmine')
    expect(data.cars.fulmine.custom.paint).toBe(CARS.fulmine.defaultPaint)
    expect(data.cars.fulmine.custom.finish).toBe('gloss')
    expect(data.cars.fulmine.custom.wheels).toBe('neon')
    expect(data.cars.fulmine.custom.accessories).toEqual(['neon'])
    expect(data.bestTime).toBe(0)
    expect(data.totalRuns).toBe(2)
    expect(data.ownedItems).toContain('finish:chrome')
    expect(data.ownedItems).toContain(itemKey('finish', 'gloss'))
    expect(parseSave(JSON.stringify({ version: 2, selectedCar: 'fulmine' })).selectedCar).toBe('pulce')
  })

  it('riconosce oggetti posseduti e prezzi effettivi del garage', () => {
    const data = defaultSave()
    expect(ownsItem(data, 'finish', 'gloss')).toBe(true)
    expect(ownsItem(data, 'wheel', 'classic')).toBe(true)
    expect(ownsItem(data, 'spoiler', 'none')).toBe(true)
    expect(ownsItem(data, 'finish', 'chrome')).toBe(false)
    expect(priceOf('finish', 'chrome')).toBe(FINISHES.find(x => x.id === 'chrome')?.price)
    expect(priceOf('wheel', 'neon')).toBe(WHEELS.find(x => x.id === 'neon')?.price)
    expect(priceOf('spoiler', 'double')).toBe(SPOILERS.find(x => x.id === 'double')?.price)
    expect(priceOf('acc', 'neon')).toBe(ACCESSORIES.find(x => x.id === 'neon')?.price)
    expect(priceOf('finish', 'missing')).toBe(0)
  })

  it('carica e persiste gli aggiornamenti del portafoglio', () => {
    const map = new Map<string, string>()
    const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => map.set(key, value) }
    const first = new SaveStore(storage as unknown as Storage)
    first.update({ money: 4321, totalRuns: 5 })
    expect(map.has(SAVE_KEY)).toBe(true)
    const second = new SaveStore(storage as unknown as Storage)
    expect(second.data.money).toBe(4321)
    expect(second.data.totalRuns).toBe(5)
  })
})
