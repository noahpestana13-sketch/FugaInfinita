import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../src/game/config'
import { tuning } from '../src/game/tuning'

describe('catalogo Tuning in anteprima', () => {
  it('espone parametri, vincoli, applicazione live e confine della fuga', () => {
    expect(tuning.controls.map(control => control.id)).toEqual([
      'camera.fov', 'camera.distance', 'player.steerScale', 'player.gripScale', 'police.speedScale', 'run.heatTimeScale',
    ])
    expect(tuning.read().active).toMatchObject({
      'camera.fov': DEFAULT_CONFIG.camera.fov,
      'camera.distance': DEFAULT_CONFIG.camera.distance,
      'player.steerScale': DEFAULT_CONFIG.player.steerScale,
      'run.heatTimeScale': DEFAULT_CONFIG.run.heatTimeScale,
    })
    tuning.apply({ 'camera.fov': 70, 'run.heatTimeScale': 1.5 })
    expect(tuning.read().active['camera.fov']).toBe(70)
    expect(tuning.read().requested['run.heatTimeScale']).toBe(1.5)
    expect(tuning.read().active['run.heatTimeScale']).toBe(1)
    tuning.activate('run')
    expect(tuning.read().active['run.heatTimeScale']).toBe(1.5)
    expect(tuning.unranked).toBe(true)
    expect(() => tuning.apply({ 'camera.fov': 100 })).toThrow('Invalid value')
    expect(() => tuning.apply({ unknown: 1 })).toThrow('Invalid value')
    expect(() => tuning.apply({ 'camera.fov': 70.5 })).toThrow('Invalid increment')
    expect(() => tuning.apply({ 'camera.distance': 4.5, 'camera.fov': 45 })).not.toThrow()
  })
})
