import type { Controls } from './driving.ts'
import type { CarriedKind } from './power-ups.ts'
import { pedalAt, renderPedals, renderSteering, type Pedal } from './drive-pedals.ts'

// A quick press of gas, then another soon after, boosts for as long as the second is held.
// A press of the button for what is carried is told for this long, so that one shorter than the gap between two messages still arrives.
const usePress = 200, useRest = 150
const tapLength = 250, tapGap = 300

type Drag = {
  slider: HTMLElement; origin: number; travel: number; amount: number; since: number
  /** The pedal under the thumb, and what it does: gas boosts after a double tap. */
  pedal?: Pedal; action?: Pedal; doubleTap?: boolean
}

const carriedLabels: Record<CarriedKind, string> = {
  slick: 'Pour the oil behind you', jets: 'Fire the jets and jump', horn: 'Sound the horn and spin out cars close by',
}

export function bindDrivingButtons(pointer?: (direction: number, time: number) => void) {
  const sliders = document.querySelectorAll<HTMLElement>('[data-drive-slider]')
  const held = new Map<number, Drag>()
  let steeringTap = 0
  let gasTap = -Infinity
  let panel: HTMLElement | undefined
  let meter: HTMLElement | undefined
  let lastCharge = -1

  function reset(slider: HTMLElement) {
    delete slider.dataset.held
    slider.style.removeProperty('--slider-offset')
  }

  function release(event: PointerEvent) {
    const drag = held.get(event.pointerId)
    if (!drag) return
    held.delete(event.pointerId)
    if (drag.slider === panel) {
      const tapped = event.type === 'pointerup' && drag.pedal === 'gas' && event.timeStamp - drag.since < tapLength
      gasTap = tapped ? event.timeStamp : -Infinity
    }
    if (drag.slider !== panel && drag.amount) pointer?.(0, event.timeStamp)
    if (drag.slider !== panel && event.type !== 'pointerup') steeringTap = 0
    reset(drag.slider)
  }

  function update(drag: Drag, event: PointerEvent) {
    if (drag.slider === panel) {
      drag.pedal = pedalAt(panel.getBoundingClientRect(), event.clientX, event.clientY, drag.pedal)
      // Sliding to another pedal ends a double tap.
      if (drag.pedal !== 'gas') drag.doubleTap = false
      drag.action = drag.doubleTap ? 'boost' : drag.pedal
      if (drag.action) panel.dataset.held = drag.action
      else delete panel.dataset.held
      return
    }
    const distance = Math.max(-1, Math.min(1, (event.clientX - drag.origin) / drag.travel))
    drag.slider.style.setProperty('--slider-offset', String(distance))
    const strength = Math.max(0, (Math.abs(distance) - .07) / .93)
    const previous = Math.sign(drag.amount)
    drag.amount = Math.sign(distance) * Math.round(strength * 20) / 20
    if (previous !== Math.sign(drag.amount)) pointer?.(Math.sign(drag.amount), event.timeStamp)
    steeringTap = drag.amount
    drag.slider.dataset.held = ''
  }

  for (const slider of sliders) {
    if (slider.dataset.driveSlider === 'pedals') {
      panel = slider
      renderPedals(panel)
      meter = document.createElement('div')
      meter.className = 'boost-meter'
      meter.textContent = 'Boost'
      meter.setAttribute('role', 'meter')
      meter.setAttribute('aria-label', 'Boost remaining')
      meter.setAttribute('aria-valuemin', '0')
      meter.setAttribute('aria-valuemax', '100')
      meter.setAttribute('aria-valuenow', '100')
      slider.parentElement!.after(meter)
    } else renderSteering(slider)
    slider.addEventListener('pointerdown', event => {
      if (event.button !== 0 || [...held.values()].some(drag => drag.slider === slider)) return
      const bounds = slider.getBoundingClientRect()
      // The square button runs from one end of the bar to the other.
      const travel = (bounds.width - bounds.height) / 2
      if (travel <= 0) return
      event.preventDefault()
      const offset = Math.max(-travel, Math.min(travel, event.clientX - bounds.left - bounds.width / 2))
      const drag: Drag = { slider, travel, origin: event.clientX - offset, amount: 0, since: event.timeStamp,
        doubleTap: slider === panel && event.timeStamp - gasTap < tapGap }
      update(drag, event)
      if (slider === panel && !drag.pedal) return
      held.set(event.pointerId, drag)
      try {
        slider.setPointerCapture(event.pointerId)
      } catch {
        // Window listeners still handle releases if capture is unavailable.
      }
    })
    slider.addEventListener('lostpointercapture', release)
  }
  // Only rooms have it (index.html). It answers on touch, not on release: a second or third finger makes no click.
  // One for each kind that can be carried, all of them there at once, so that a driver sees everything they have and can pick.
  const usePanel = document.querySelector<HTMLElement>('#use-buttons')
  const useButtons = new Map([...usePanel?.querySelectorAll<HTMLButtonElement>('[data-carried]') ?? []].map(button => [button.dataset.carried as CarriedKind, button]))
  let useUntil = -Infinity, using: CarriedKind | undefined, shown = ''
  function use(kind: CarriedKind) {
    const now = performance.now()
    // The others move up as one is used: a second tap in the same place was not meant for them.
    if (now < useUntil + useRest) return
    using = kind
    useUntil = now + usePress
  }
  for (const [kind, button] of useButtons) {
    button.setAttribute('aria-label', carriedLabels[kind])
    button.addEventListener('pointerdown', event => {
      event.preventDefault()
      use(kind)
    })
    button.addEventListener('click', event => { if (!event.detail) use(kind) })
  }
  window.addEventListener('pointerup', release, true)
  window.addEventListener('pointercancel', release, true)
  window.addEventListener('pointermove', event => {
    const drag = held.get(event.pointerId)
    if (!drag) return
    if (event.buttons === 0) release(event)
    else update(drag, event)
  }, true)

  // Cancel native tap-and-hold gestures only on the playfield and driving inputs.
  // Pointer events still handle each thumb. Keep dialogs and HUD buttons native.
  const capture = { capture: true, passive: false }
  for (const type of ['touchstart', 'dblclick', 'selectstart', 'contextmenu', 'dragstart']) {
    document.addEventListener(type, event => {
      const target = event.target as Element | null
      if (event.cancelable && target?.closest?.('[data-drive-slider], #game, main.driving canvas')) event.preventDefault()
    }, capture)
  }
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, event => event.preventDefault(), capture)
  }
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault()
  }, capture)

  function clear() {
    const pointers = [...held]
    held.clear()
    steeringTap = 0
    gasTap = -Infinity
    useUntil = -Infinity
    for (const [id, { slider }] of pointers) {
      reset(slider)
      if (slider.hasPointerCapture(id)) slider.releasePointerCapture(id)
    }
  }

  window.addEventListener('blur', clear)
  window.addEventListener('pagehide', clear)
  window.addEventListener('resize', clear)
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear() })
  document.addEventListener('fullscreenchange', clear)
  // A final touch ending can recover a missed pointer release on mobile.
  for (const type of ['touchend', 'touchcancel'] as const) {
    document.addEventListener(type, event => {
      if (event.touches?.length === 0 && held.size) clear()
    }, true)
  }

  return {
    clear,
    meter(charge = 1) {
      const percent = Math.round(charge * 100)
      if (percent === lastCharge) return
      lastCharge = percent
      panel?.style.setProperty('--charge', String(percent))
      if (panel) panel.dataset.charge = percent ? 'some' : 'none'
      meter?.setAttribute('aria-valuenow', String(percent))
      meter?.style.setProperty('--remaining', percent + '%')
    },
    /** Shows a button for each thing the car carries. `loads` has the newest first: that one is biggest, and nearest the thumb. */
    carried(loads: readonly CarriedKind[]) {
      if (!usePanel || shown === (shown = loads.join())) return
      usePanel.hidden = !loads.length
      for (const [kind, button] of useButtons) {
        const place = loads.indexOf(kind)
        button.hidden = place < 0
        button.classList.toggle('newest', !place)
        button.style.order = String(-place)
      }
    },
    apply(controls: Controls, enabled = true) {
      if (enabled) {
        if (performance.now() < useUntil) controls.use = using
        let steering = steeringTap
        for (const drag of held.values()) {
          if (drag.slider !== panel) steering = drag.amount
          else if (drag.action && !controls.gas && !controls.brake && !controls.boost) controls[drag.action] = true
        }
        if (steering && !controls.left && !controls.right) {
          controls.left = steering < 0
          controls.right = steering > 0
          controls.steering = steering
        }
        if (controls.boost) controls.gas = true
      }
      steeringTap = 0
    },
  }
}
