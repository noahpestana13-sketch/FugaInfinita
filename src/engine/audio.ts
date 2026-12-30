/**
 * Web Audio mixer for Fuga Infinita. Generated SFX and the looping soundtrack are decoded from
 * files loaded through the asset table; engine, tire and siren loops are continuous beds whose
 * gain and pitch follow gameplay. Browsers require a user gesture, so call `unlock()` on the
 * first click/tap (the UI does this for every menu button).
 */
export type SfxName =
  | 'ui_click' | 'ui_buy' | 'countdown' | 'jump_whoosh' | 'land_thud' | 'stunt_chime'
  | 'crash' | 'near_miss' | 'wanted_up' | 'busted' | 'evade' | 'nitro'

export type LoopName = 'engine_loop' | 'tire_screech_loop' | 'siren_loop'

type LoopState = { src: AudioBufferSourceNode; gain: GainNode }

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private musicBus: GainNode
  private sfxBus: GainNode
  private buffers = new Map<string, AudioBuffer>()
  private musicSource: AudioBufferSourceNode | null = null
  private musicOn = false
  private loops = new Map<LoopName, LoopState>()
  private loopTargets: Record<LoopName, number> = { engine_loop: 0, tire_screech_loop: 0, siren_loop: 0 }
  private lastCrash = 0
  private volume = { music: 0.55, sfx: 0.8, muted: false }

  constructor() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new Ctor()
    this.master = this.ctx.createGain()
    this.musicBus = this.ctx.createGain()
    this.sfxBus = this.ctx.createGain()
    this.musicBus.connect(this.master)
    this.sfxBus.connect(this.master)
    this.master.connect(this.ctx.destination)
    this.setVolumes(this.volume.music, this.volume.sfx, false)
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined)
  }

  setVolumes(music: number, sfx: number, muted = false): void {
    this.volume = { music, sfx, muted }
    const t = this.ctx.currentTime
    this.musicBus.gain.setTargetAtTime(muted ? 0 : music * 0.62, t, 0.05)
    this.sfxBus.gain.setTargetAtTime(muted ? 0 : sfx * 0.85, t, 0.05)
  }

  async load(name: string, url: string): Promise<void> {
    if (this.buffers.has(name)) return
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Audio ${name}: HTTP ${res.status}`)
    const data = await res.arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(name, buffer)
  }

  has(name: string): boolean { return this.buffers.has(name) }

  private playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx', loop = false): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.connect(bus === 'music' ? this.musicBus : this.sfxBus)
    src.start()
    return src
  }

  play(name: SfxName, volume = 1, rate = 1): void {
    if (this.ctx.state !== 'running') return
    if (name === 'crash') {
      const now = performance.now()
      if (now - this.lastCrash < 140) return
      this.lastCrash = now
    }
    const buffer = this.buffers.get(name)
    if (!buffer) return
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = Math.max(0.5, Math.min(2, rate))
    const g = this.ctx.createGain()
    g.gain.value = Math.max(0, Math.min(1.5, volume))
    src.connect(g).connect(this.sfxBus)
    src.start()
  }

  /** Start the single looping BGM source when none is playing. */
  startMusic(): void {
    this.unlock()
    if (this.musicOn) return
    const buffer = this.buffers.get('bgm_chase')
    if (!buffer) return
    this.musicOn = true
    this.musicSource = this.playBuffer(buffer, 'music', true)
    this.musicSource.onended = () => { this.musicSource = null; this.musicOn = false }
  }

  stopMusic(): void {
    this.musicOn = false
    try { this.musicSource?.stop() } catch { /* already stopped */ }
    this.musicSource = null
  }

  private ensureLoop(name: LoopName): LoopState | null {
    const existing = this.loops.get(name)
    if (existing) return existing
    const buffer = this.buffers.get(name)
    if (!buffer) return null
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    const gain = this.ctx.createGain()
    gain.gain.value = 0
    src.connect(gain).connect(this.sfxBus)
    src.start()
    const state = { src, gain }
    this.loops.set(name, state)
    return state
  }

  /** Update the continuous driving beds. Call every rendered frame. */
  setDrive(engine: number, rpm: number, tire: number, siren: number): void {
    this.loopTargets.engine_loop = Math.max(0, Math.min(0.5, engine))
    this.loopTargets.tire_screech_loop = Math.max(0, Math.min(0.42, tire))
    this.loopTargets.siren_loop = Math.max(0, Math.min(0.32, siren))
    const t = this.ctx.currentTime
    const engineLoop = this.ensureLoop('engine_loop')
    if (engineLoop) {
      engineLoop.gain.gain.setTargetAtTime(this.loopTargets.engine_loop, t, 0.06)
      engineLoop.src.playbackRate.setTargetAtTime(0.62 + rpm * 1.15, t, 0.08)
    }
    const tireLoop = this.ensureLoop('tire_screech_loop')
    if (tireLoop) {
      tireLoop.gain.gain.setTargetAtTime(this.loopTargets.tire_screech_loop, t, 0.05)
      tireLoop.src.playbackRate.setTargetAtTime(0.9 + rpm * 0.35, t, 0.08)
    }
    const sirenLoop = this.ensureLoop('siren_loop')
    if (sirenLoop) sirenLoop.gain.gain.setTargetAtTime(this.loopTargets.siren_loop, t, 0.12)
  }

  silenceDrive(): void {
    this.setDrive(0, 0, 0, 0)
  }
}
