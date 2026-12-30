import it from '../i18n/it.json'

export type Dictionary = Record<string, string>
const DICTIONARY: Dictionary = it

/** Single-language game: all player-facing text is Italian and independent of browser or OS locale. */
export class I18n {
  readonly locale = 'it' as const
  private listeners = new Set<() => void>()

  constructor() {
    document.documentElement.lang = 'it'
  }

  /** Look up `key`, replacing `{name}` placeholders. Missing keys render the key so gaps are visible. */
  t(key: string, vars: Record<string, string | number> = {}): string {
    const text = DICTIONARY[key] ?? key
    return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`))
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
}

export const DICTIONARY_KEYS = Object.keys(it)
/** Shared instance used by the UI and by in-game banners. */
export const i18n = new I18n()
