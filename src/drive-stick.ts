// Touch steering: a ring the driver pushes, or taps, on the side they want the car to go on screen.
// It becomes the same steering as the bar's (driving-buttons.ts), so handling is untouched. In a room the driver sees
// their own car late, and steering by a late heading would weave, so the server works the steering out from the aim.
import { groundScale } from './isometric.ts'
import type { Controls } from './driving.ts'

export type Steering = 'bar' | 'stick'
const stored = 'rally-steering'

/** The driver's choice, kept in this browser. The stick unless they picked the bar. */
export function savedSteering(): Steering {
  try {
    return localStorage.getItem(stored) === 'bar' ? 'bar' : 'stick'
  } catch {
    return 'stick' // Private browsing.
  }
}

export function saveSteering(choice: Steering) {
  try {
    localStorage.setItem(stored, choice)
  } catch { /* Lasts until the page is left. */ }
}

const turned = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** The heading on the track that a push on the screen points along. The camera never turns (isometric.ts),
 *  so this holds anywhere on any track; the chase camera's turn is added on (chase-camera.ts). `down` is towards the bottom of the screen. */
export function aimHeading(right: number, down: number) {
  const away = down / groundScale
  return Math.atan2(away - right, away + right)
}

// Full lock until the car is within about 22 degrees of the aim, then easing in: the rule the tests' drivers lap by.
const gain = 2.6
const backing = 12   // slower than this backwards still counts as going forwards
const behind = 1.9   // radians off the nose: past this a reversing car backs towards the aim, nearer it swings its nose round

/** Steering, -1 to 1, that turns the car to face `aim`. */
export function stickSteering(aim: number, car: { heading: number; vx: number; vy: number }) {
  const forward = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
  const reversing = forward < -backing
  let error = turned(aim - car.heading)
  if (reversing && Math.abs(error) > behind) error = turned(aim + Math.PI - car.heading)
  // Wheels turn a reversing car the other way (driving.ts).
  const steering = Math.max(-1, Math.min(1, error * gain)) * (reversing ? -1 : 1)
  return Math.round(steering * 20) / 20 || 0
}

// The ring is drawn 132 across. A thumb in the middle fifth steers nowhere.
const size = 132, rest = .2
const hint = (turn: number) => `<path class="sign" transform="rotate(${turn} 66 66)" d="M59 22L66 15L73 22"/>`

function renderStick(pad: HTMLElement) {
  pad.innerHTML = `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle class="plate" cx="66" cy="66" r="65"/>${[0, 90, 180, 270].map(hint).join('')}
  </svg><span class="drive-stick-knob" aria-hidden="true"></span>`
}

type Car = Parameters<typeof stickSteering>[1]

export function bindDriveStick(pad: HTMLElement) {
  // Where the thumb is from the middle of the ring: 1 is its rim.
  let thumb: { id: number; right: number; down: number } | undefined
  // A tap that came and went between two pictures still steers for one.
  let tap: { right: number; down: number } | undefined
  renderStick(pad)

  function place(event: PointerEvent) {
    const bounds = pad.getBoundingClientRect(), reach = bounds.height / 2
    const right = (event.clientX - bounds.left - bounds.width / 2) / reach
    const down = (event.clientY - bounds.top - bounds.height / 2) / reach
    // The button stays inside the ring however far out the thumb is.
    const far = Math.max(1, Math.hypot(right, down))
    pad.style.setProperty('--stick-x', String(right / far))
    pad.style.setProperty('--stick-y', String(down / far))
    return { right, down }
  }

  // The thumb has lifted. A tap not yet steered by is kept for the next picture.
  function lift() {
    const id = thumb?.id
    thumb = undefined
    delete pad.dataset.held
    pad.style.removeProperty('--stick-x')
    pad.style.removeProperty('--stick-y')
    if (id !== undefined && pad.hasPointerCapture(id)) pad.releasePointerCapture(id)
  }

  function release(event: PointerEvent) {
    if (thumb?.id === event.pointerId) lift()
  }

  function clear() {
    lift()
    tap = undefined
  }

  pad.addEventListener('pointerdown', event => {
    if (event.button !== 0 || thumb) return
    event.preventDefault()
    tap = place(event)
    thumb = { id: event.pointerId, ...tap }
    pad.dataset.held = ''
    try {
      pad.setPointerCapture(event.pointerId)
    } catch {
      // Window listeners still handle releases if capture is unavailable.
    }
  })
  pad.addEventListener('lostpointercapture', release)
  window.addEventListener('pointerup', release, true)
  window.addEventListener('pointercancel', event => { if (thumb?.id === event.pointerId) clear() }, true)
  window.addEventListener('pointermove', event => {
    if (thumb?.id !== event.pointerId) return
    if (event.buttons === 0) release(event)
    else Object.assign(thumb, place(event))
  }, true)
  window.addEventListener('resize', clear)
  // Cancel native tap-and-hold gestures on the ring, as the bar and pedals do.
  for (const type of ['touchstart', 'dblclick', 'selectstart', 'contextmenu', 'dragstart']) {
    pad.addEventListener(type, event => { if (event.cancelable) event.preventDefault() }, { passive: false })
  }
  // A final touch ending can recover a missed pointer release on mobile.
  for (const type of ['touchend', 'touchcancel'] as const) {
    document.addEventListener(type, event => {
      if (event.touches?.length === 0 && thumb) clear()
    }, true)
  }

  /** The heading the thumb points along, if it is on the ring and clear of the middle. Uses up a waiting tap. */
  function aim() {
    const push = thumb ?? tap
    tap = undefined
    if (push && Math.hypot(push.right, push.down) >= rest) return aimHeading(push.right, push.down)
  }

  return {
    clear,
    /** For a room, once for every picture: sends the aim for the server to steer by. A steering key comes first. */
    point(controls: Controls, enabled = true) {
      const heading = aim()
      if (!enabled || heading === undefined || controls.left || controls.right) return
      controls.aim = Math.round(heading * 100) / 100
    },
    /** Call once for every picture, with the car as it stands. A steering key that is held comes first.
     *  `orbit` is how far the view has turned from the usual one. */
    apply(controls: Controls, car: Car | undefined, enabled = true, orbit = 0) {
      const heading = aim()
      if (!enabled || heading === undefined || !car || controls.left || controls.right) return
      const steering = stickSteering(heading + orbit, car)
      if (!steering) return
      controls.left = steering < 0
      controls.right = steering > 0
      controls.steering = steering
    },
  }
}
