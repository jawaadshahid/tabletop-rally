import type { Controls } from './driving.ts'

type Drag = { slider: HTMLButtonElement; horizontal: boolean; origin: number; travel: number; amount: number }

export function bindDrivingButtons() {
  const sliders = document.querySelectorAll<HTMLButtonElement>('[data-drive-slider]')
  const held = new Map<number, Drag>()
  let steeringTap = 0

  function reset(slider: HTMLButtonElement) {
    delete slider.dataset.held
    slider.style.removeProperty('--slider-offset')
  }

  function release(event: PointerEvent) {
    const drag = held.get(event.pointerId)
    if (!drag) return
    held.delete(event.pointerId)
    if (drag.horizontal && event.type !== 'pointerup') steeringTap = 0
    reset(drag.slider)
  }

  for (const slider of sliders) {
    const horizontal = slider.dataset.driveSlider === 'steering'
    slider.addEventListener('pointerdown', event => {
      if (event.button !== 0 || [...held.values()].some(drag => drag.slider === slider)) return
      const travel = horizontal ? slider.clientWidth * 65 / 304 : slider.clientHeight * 65 / 281
      if (!travel) return
      event.preventDefault()
      if (horizontal) steeringTap = 0
      held.set(event.pointerId, {
        slider, horizontal, travel,
        origin: horizontal ? event.clientX : event.clientY,
        amount: 0,
      })
      slider.dataset.held = ''
      try {
        slider.setPointerCapture(event.pointerId)
      } catch {
        // Window listeners still handle releases if capture is unavailable.
      }
    })
    slider.addEventListener('lostpointercapture', release)
    for (const type of ['selectstart', 'contextmenu', 'dragstart']) {
      slider.addEventListener(type, event => event.preventDefault())
    }
  }
  window.addEventListener('pointerup', release, true)
  window.addEventListener('pointercancel', release, true)
  window.addEventListener('pointermove', event => {
    const drag = held.get(event.pointerId)
    if (!drag) return
    const delta = (drag.horizontal ? event.clientX : event.clientY) - drag.origin
    const distance = Math.max(-1, Math.min(1, delta / drag.travel))
    drag.slider.style.setProperty('--slider-offset', String(distance))
    const strength = Math.max(0, (Math.abs(distance) - .07) / .93)
    drag.amount = Math.sign(distance) * Math.round(strength * 20) / 20
    if (drag.horizontal) steeringTap = drag.amount
  }, true)

  const surface = document.querySelector('main')
  for (const type of ['gesturestart', 'gesturechange']) {
    window.addEventListener(type, event => {
      if (surface?.matches('.driving:not(:has(dialog[open]))')) event.preventDefault()
    }, { capture: true, passive: false })
  }

  function clear() {
    const pointers = [...held]
    held.clear()
    steeringTap = 0
    for (const [id, { slider }] of pointers) {
      if (slider.hasPointerCapture(id)) slider.releasePointerCapture(id)
      reset(slider)
    }
  }

  window.addEventListener('blur', clear)
  window.addEventListener('pagehide', clear)
  window.addEventListener('resize', clear)
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear() })
  document.addEventListener('fullscreenchange', clear)

  return {
    clear,
    apply(controls: Controls, enabled = true) {
      if (enabled) {
        let steering = steeringTap
        let pedal = 0
        for (const drag of held.values()) {
          if (drag.horizontal) steering = drag.amount
          else pedal = drag.amount
        }
        if (steering && !controls.left && !controls.right) {
          controls.left = steering < 0
          controls.right = steering > 0
          controls.steering = steering
        }
        if (pedal && !controls.gas && !controls.brake) {
          controls.gas = pedal < 0
          controls.brake = pedal > 0
          controls.pedal = Math.abs(pedal)
        }
      }
      steeringTap = 0
    },
  }
}
