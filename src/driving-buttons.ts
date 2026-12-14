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

  function updateDrag(drag: Drag, position: number) {
    const distance = Math.max(-1, Math.min(1, (position - drag.origin) / drag.travel))
    drag.slider.style.setProperty('--slider-offset', String(distance))
    const strength = Math.max(0, (Math.abs(distance) - .07) / .93)
    drag.amount = Math.sign(distance) * Math.round(strength * 20) / 20
    if (drag.horizontal) steeringTap = drag.amount
  }

  for (const slider of sliders) {
    const horizontal = slider.dataset.driveSlider === 'steering'
    slider.addEventListener('pointerdown', event => {
      if (event.button !== 0 || [...held.values()].some(drag => drag.slider === slider)) return
      const travel = horizontal ? slider.clientWidth * 65 / 304 : slider.clientHeight * 65 / 281
      if (!travel) return
      event.preventDefault()
      if (horizontal) steeringTap = 0
      const position = horizontal ? event.clientX : event.clientY
      const drag = { slider, horizontal, travel, origin: position, amount: 0 }
      const bounds = slider.getBoundingClientRect()
      const rail = window.getComputedStyle(slider, '::before')
      const offsetX = event.clientX - (bounds.left + bounds.width / 2)
      const offsetY = event.clientY - (bounds.top + bounds.height / 2)
      // The visible rail takes positional input. The extra hit area still starts at neutral.
      if (Math.abs(offsetX) <= parseFloat(rail.width) / 2 && Math.abs(offsetY) <= parseFloat(rail.height) / 2) {
        const offset = horizontal ? offsetX : offsetY
        drag.origin -= Math.max(-travel, Math.min(travel, offset))
      }
      held.set(event.pointerId, drag)
      updateDrag(drag, position)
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
    updateDrag(drag, drag.horizontal ? event.clientX : event.clientY)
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
