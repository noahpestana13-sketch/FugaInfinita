import type { Input } from '../engine/input'

export function isTouchDevice(): boolean {
  return (navigator.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window || window.matchMedia('(pointer: coarse)').matches
}

/**
 * Touch controls for driving: a floating joystick appears only while a finger is held on the
 * left half of the screen, dragging on the right half orbits the camera, and DRIFT / NITRO
 * buttons feed the same Input actions as the keyboard.
 */
export class TouchControls {
  private stickZone: HTMLElement
  private lookZone: HTMLElement
  private base: HTMLElement
  private knob: HTMLElement
  private stickPointer: number | null = null
  private lookPointer: number | null = null
  private originX = 0
  private originY = 0
  private lastLookX = 0
  private lastLookY = 0
  private readonly radius = 52
  private listeners: Array<() => void> = []

  constructor(private readonly input: Input, root: ParentNode = document) {
    this.stickZone = root.querySelector<HTMLElement>('#stick-zone')!
    this.lookZone = root.querySelector<HTMLElement>('#look-zone')!
    this.base = root.querySelector<HTMLElement>('#stick-base')!
    this.knob = root.querySelector<HTMLElement>('#stick-knob')!
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts)
      this.listeners.push(() => el.removeEventListener(type, fn as EventListener, opts))
    }

    on(this.stickZone, 'pointerdown', e => {
      if (this.stickPointer !== null) return
      e.preventDefault()
      this.stickPointer = e.pointerId
      this.originX = e.clientX
      this.originY = e.clientY
      this.stickZone.setPointerCapture(e.pointerId)
      this.base.style.left = `${e.clientX}px`
      this.base.style.top = `${e.clientY}px`
      this.base.classList.add('active')
      this.knob.style.transform = 'translate(-50%, -50%)'
      this.input.setTouchMove(0, 0)
    })
    on(this.stickZone, 'pointermove', e => {
      if (e.pointerId !== this.stickPointer) return
      e.preventDefault()
      let dx = e.clientX - this.originX
      let dy = e.clientY - this.originY
      const len = Math.hypot(dx, dy)
      if (len > this.radius) {
        dx = (dx / len) * this.radius
        dy = (dy / len) * this.radius
      }
      this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
      this.input.setTouchMove(dx / this.radius, -dy / this.radius)
    })
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return
      this.stickPointer = null
      this.base.classList.remove('active')
      this.input.setTouchMove(0, 0)
    }
    on(this.stickZone, 'pointerup', endStick)
    on(this.stickZone, 'pointercancel', endStick)
    on(this.stickZone, 'lostpointercapture', endStick)

    on(this.lookZone, 'pointerdown', e => {
      if (this.lookPointer !== null) return
      e.preventDefault()
      this.lookPointer = e.pointerId
      this.lastLookX = e.clientX
      this.lastLookY = e.clientY
      this.lookZone.setPointerCapture(e.pointerId)
    })
    on(this.lookZone, 'pointermove', e => {
      if (e.pointerId !== this.lookPointer) return
      const dx = e.clientX - this.lastLookX
      const dy = e.clientY - this.lastLookY
      this.lastLookX = e.clientX
      this.lastLookY = e.clientY
      this.input.addTouchLook(dx, dy)
    })
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointer) this.lookPointer = null
    }
    on(this.lookZone, 'pointerup', endLook)
    on(this.lookZone, 'pointercancel', endLook)
    on(this.lookZone, 'lostpointercapture', endLook)

    root.querySelectorAll<HTMLElement>('[data-touch]').forEach(btn => {
      const action = btn.dataset.touch as 'handbrake' | 'nitro'
      const press = (e: PointerEvent) => {
        e.preventDefault()
        btn.setPointerCapture(e.pointerId)
        btn.classList.add('pressed')
        this.input.setTouchButton(action, true)
      }
      const release = (e: PointerEvent) => {
        if (!btn.classList.contains('pressed')) return
        e.preventDefault()
        btn.classList.remove('pressed')
        this.input.setTouchButton(action, false)
      }
      on(btn, 'pointerdown', press)
      on(btn, 'pointerup', release)
      on(btn, 'pointercancel', release)
      on(btn, 'lostpointercapture', release)
      on(btn, 'contextmenu', e => e.preventDefault())
    })

    const reset = () => {
      this.stickPointer = null
      this.lookPointer = null
      this.base.classList.remove('active')
      this.input.setTouchMove(0, 0)
      this.input.setTouchButton('handbrake', false)
      this.input.setTouchButton('nitro', false)
      root.querySelectorAll<HTMLElement>('[data-touch]').forEach(b => b.classList.remove('pressed'))
    }
    window.addEventListener('blur', reset)
    this.listeners.push(() => window.removeEventListener('blur', reset))
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners = []
  }
}
