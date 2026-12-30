import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { I18n as I18nType } from '../src/engine/i18n'
import itDictionary from '../src/i18n/it.json'

let I18n: typeof I18nType
let DICTIONARY_KEYS: string[]
let itJson: Record<string, string>
beforeAll(async () => {
  vi.stubGlobal('document', { documentElement: { lang: '' } })
  const mod = await import('../src/engine/i18n')
  I18n = mod.I18n
  DICTIONARY_KEYS = mod.DICTIONARY_KEYS
  itJson = itDictionary
})

describe('contenuti italiani', () => {
  it('dichiara locale italiana e tutte le stringhe del gioco', () => {
    expect(DICTIONARY_KEYS.length).toBeGreaterThan(150)
    expect(Object.keys(itJson)).toEqual(expect.arrayContaining(['menu.play', 'garage.title', 'hud.wanted', 'guide.title', 'results.busted']))
    expect(itJson['menu.play']).toMatch(/gioca/i)
    expect(itJson['garage.title']).toMatch(/garage/i)
    expect(itJson['title.controlsTouch']).toMatch(/Joystick/i)
    const i18n = new I18n()
    expect(i18n.locale).toBe('it')
    expect((globalThis as { document?: { documentElement: { lang: string } } }).document?.documentElement.lang).toBe('it')
  })

  it('non lascia chiavi, valori vuoti o placeholder irrisolti nella UI', () => {
    const i18n = new I18n()
    for (const [key, value] of Object.entries(itJson)) {
      expect(value.trim(), key).not.toBe('')
      expect(value, key).not.toBe(key)
      const args = Object.fromEntries(Array.from(value.matchAll(/\{(\w+)\}/g), ([, name]) => [name, 'OK']))
      expect(i18n.t(key, args), key).not.toMatch(/\{\w+\}/)
    }
  })

  it('sostituisce i placeholder e rende visibili le chiavi mancanti', () => {
    const i18n = new I18n()
    expect(i18n.t('popup.stunt', { bonus: 250, label: 'BIG AIR' })).toContain('250')
    expect(i18n.t('hud.nextStar', { seconds: 3 })).toBe('Prossima stella tra 3s')
    expect(i18n.t('not.a.key')).toBe('not.a.key')
  })
})
