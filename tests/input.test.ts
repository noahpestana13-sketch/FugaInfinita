import { afterEach, describe, expect, it } from 'vitest'
import { Input } from '../src/engine/input'

class KeyboardEventStub extends Event {
  code: string
  repeat: boolean
  constructor(type: string, code: string, repeat = false) {
    super(type, { cancelable: true })
    this.code = code
    this.repeat = repeat
  }
}

const fakeWindow = new EventTarget()
const fakeNavigator = { getGamepads: () => [] }
Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow })
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: fakeNavigator })

function key(type: 'keydown' | 'keyup', code: string): void {
  fakeWindow.dispatchEvent(new KeyboardEventStub(type, code) as KeyboardEvent)
}

describe('input unificato', () => {
  let input: Input
  afterEach(() => { input?.dispose(); key('keyup', 'KeyW'); key('keyup', 'KeyD'); key('keyup', 'Space') })

  it('traduce WASD e frecce, e consuma una sola volta le azioni premute', () => {
    input = new Input({} as HTMLCanvasElement)
    key('keydown', 'KeyW'); key('keydown', 'KeyD'); key('keydown', 'Space')
    input.update()
    expect(input.move).toMatchObject({ x: 1 / Math.sqrt(2), y: 1 / Math.sqrt(2) })
    expect(input.held('handbrake')).toBe(true)
    expect(input.pressed('handbrake')).toBe(true)
    expect(input.consume('handbrake')).toBe(true)
    expect(input.consume('handbrake')).toBe(false)
    input.endFrame()
    expect(input.pressed('handbrake')).toBe(false)
  })

  it('fonde joystick, pulsanti e camera touch nello stesso stato input', () => {
    input = new Input({} as HTMLCanvasElement)
    input.setTouchMove(0.3, 0.4)
    input.setTouchButton('nitro', true)
    input.addTouchLook(30, -10)
    input.update()
    expect(input.method).toBe('touch')
    expect(input.move).toMatchObject({ x: 0.3, y: 0.4 })
    expect(input.held('nitro')).toBe(true)
    expect(input.pressed('nitro')).toBe(true)
    expect(input.takeLook()).toEqual({ x: 0.18, y: -0.06 })
    expect(input.takeLook()).toEqual({ x: 0, y: 0 })
    input.setTouchMove(0, 0)
    input.setTouchButton('nitro', false)
    input.update()
    expect(input.held('nitro')).toBe(false)
    expect(input.move).toMatchObject({ x: 0, y: 0 })
  })
})
