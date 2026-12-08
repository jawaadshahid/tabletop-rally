import type { Controls } from './driving.ts'

export function bindDrivingButtons(attribute: 'data-drive' | 'data-control' = 'data-drive') {
  const buttons = document.querySelectorAll<HTMLButtonElement>(`[${attribute}]`)
  const held = new Map<number, HTMLButtonElement>()
  const steeringTaps = new Map<number, 'left' | 'right'>()
  const action = (button: HTMLButtonElement) => button.getAttribute(attribute) as keyof Controls

  function release(event: PointerEvent) {
    const button = held.get(event.pointerId)
    if (!button) return
    held.delete(event.pointerId)
    if (event.type !== 'pointerup') steeringTaps.delete(event.pointerId)
    if (![...held.values()].includes(button)) delete button.dataset.held
  }

  for (const button of buttons) {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      event.preventDefault()
      held.set(event.pointerId, button)
      const drive = action(button)
      if (drive === 'left' || drive === 'right') steeringTaps.set(event.pointerId, drive)
      button.dataset.held = ''
      try {
        button.setPointerCapture(event.pointerId)
      } catch {
        // Window listeners still handle releases if capture is unavailable.
      }
    })
    button.addEventListener('lostpointercapture', release)
    for (const eventName of ['selectstart', 'contextmenu', 'dragstart']) {
      button.addEventListener(eventName, event => event.preventDefault())
    }
  }
  window.addEventListener('pointerup', release, true)
  window.addEventListener('pointercancel', release, true)

  // Safari can dispatch a viewport gesture when two thumbs meet on different controls.
  const surface = document.querySelector('main')
  for (const type of ['gesturestart', 'gesturechange']) {
    window.addEventListener(type, event => {
      if (surface?.matches('.driving:not(:has(dialog[open]))')) event.preventDefault()
    }, { capture: true, passive: false })
  }

  function clear() {
    const pointers = [...held]
    held.clear()
    steeringTaps.clear()
    for (const [id, button] of pointers) {
      if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
      delete button.dataset.held
    }
  }

  window.addEventListener('blur', clear)
  window.addEventListener('pagehide', clear)
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear() })
  document.addEventListener('fullscreenchange', clear)

  return {
    clear,
    apply(controls: Controls, enabled = true) {
      if (enabled) {
        for (const button of held.values()) controls[action(button)] = true
        // Keep a quick tap that began and ended between input samples.
        if (!controls.left && !controls.right) {
          for (const direction of steeringTaps.values()) controls[direction] = true
        }
      }
      steeringTaps.clear()
    },
  }
}
