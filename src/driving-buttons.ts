import type { Controls } from './driving.ts'

export function rockerSteering(x: number, left: number, width: number) {
  const position = (x - left) * 2 / width - 1
  const strength = Math.max(0, Math.min(1, (Math.abs(position) - .06) / .76))
  return Math.sign(position) * Math.round(strength ** 1.35 * 20) / 20
}

export function bindDrivingButtons(attribute: 'data-drive' | 'data-control' = 'data-drive') {
  const buttons = document.querySelectorAll<HTMLButtonElement>(`[${attribute}]`)
  const held = new Map<number, HTMLButtonElement>()
  const steering = new Map<number, number>()
  const steeringTaps = new Map<number, number>()
  const action = (button: HTMLButtonElement) => button.getAttribute(attribute) as keyof Controls

  function showHeld() {
    const active = new Set<keyof Controls>([...held.values()].map(action).filter(drive => drive === 'gas' || drive === 'brake'))
    for (const amount of steering.values()) {
      if (amount) active.add(amount < 0 ? 'left' : 'right')
    }
    for (const button of buttons) {
      if (active.has(action(button))) button.dataset.held = ''
      else delete button.dataset.held
    }
  }

  function setSteering(event: PointerEvent, button: HTMLButtonElement) {
    const direction = action(button)
    if (direction !== 'left' && direction !== 'right') return
    const rocker = event.pointerType === 'touch' && button.parentElement?.getBoundingClientRect()
    const amount = rocker && rocker.width ? rockerSteering(event.clientX, rocker.left, rocker.width)
      : direction === 'left' ? -1 : 1
    steering.set(event.pointerId, amount)
    if (amount && steeringTaps.has(event.pointerId)) steeringTaps.set(event.pointerId, amount)
  }

  function release(event: PointerEvent) {
    const button = held.get(event.pointerId)
    if (!button) return
    held.delete(event.pointerId)
    steering.delete(event.pointerId)
    if (event.type !== 'pointerup') steeringTaps.delete(event.pointerId)
    showHeld()
  }

  for (const button of buttons) {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      event.preventDefault()
      held.set(event.pointerId, button)
      const drive = action(button)
      if (drive === 'left' || drive === 'right') steeringTaps.set(event.pointerId, 0)
      setSteering(event, button)
      showHeld()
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
  window.addEventListener('pointermove', event => {
    const button = held.get(event.pointerId)
    if (button && steering.has(event.pointerId)) {
      setSteering(event, button)
      showHeld()
    }
  }, true)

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
    steering.clear()
    steeringTaps.clear()
    for (const [id, button] of pointers) {
      if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
    }
    showHeld()
  }

  window.addEventListener('blur', clear)
  window.addEventListener('pagehide', clear)
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear() })
  document.addEventListener('fullscreenchange', clear)

  return {
    clear,
    apply(controls: Controls, enabled = true) {
      if (enabled) {
        for (const button of held.values()) {
          const drive = action(button)
          if (drive === 'gas' || drive === 'brake') controls[drive] = true
        }
        if (!controls.left && !controls.right) {
          // Keep a quick tap that began and ended between input samples.
          const amounts = steering.size ? [...steering.values()] : [...steeringTaps.values()]
          if (amounts.length) {
            const amount = Math.max(0, ...amounts) + Math.min(0, ...amounts)
            controls.left = amount < 0
            controls.right = amount > 0
            if (amount && Math.abs(amount) < 1) controls.steering = amount
          }
        }
      }
      steeringTaps.clear()
    },
  }
}
