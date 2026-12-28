// Solo drive: a new driver is told, one short line at a time, what the controls do not show: that a steering bar can be had instead of
// the ring, and how to boost. A line goes for good once the driver has done the thing, and is given up on after a few showings.
// The driver sees an arrow at the control itself (hint-cues.css); the words are for a screen reader.
// It only watches the car and the controls; handling is untouched.
import type { Controls } from './driving.ts'
import type { Steering } from './drive-stick.ts'

export type Hint = 'steering' | 'boost'
/** How often each line has been shown, kept in this browser. A line that has been learnt counts as shown `showings` times. */
export type Shown = Partial<Record<Hint, number>>
type Car = { vx: number; vy: number; phase?: string; charge?: number }

const stored = 'rally-hints'
const order: Hint[] = ['steering', 'boost']
const showings = 3                    // times a line is shown before it is given up on. The steering line is shown once
const readFor = 7                     // s a line stays up
const settle = 4                      // s of driving before the first line: let them find the pedals
const between = 20                    // s of driving after a line that was not acted on, before the next
const after = 6                       // ...and after one that was
const moving = 60                     // units/s: slower than this is not driving
const boosted = .4                    // s of boosting that count as having done it

export function savedHints(): Shown {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(stored) ?? '{}')
    return saved && typeof saved === 'object' ? saved as Shown : {}
  } catch {
    return {} // Private browsing, or something else kept under this name.
  }
}

function saveHints(shown: Shown) {
  try {
    localStorage.setItem(stored, JSON.stringify(shown))
  } catch { /* Lasts until the page is left. */ }
}

const words: Record<Hint, { touch: string; keys: string }> = {
  steering: { touch: 'Prefer a steering bar? Pause, open Settings, then Controls.', keys: '' },
  boost: { touch: 'Boost: press the top of the Gas pedal, or double tap Gas and hold.', keys: 'Boost: hold Left Shift.' },
}

/** `touch`: is the driver on the touch controls? `steering`: the ring or the bar. `shown` and `save` are this browser's unless given. */
export function firstDriveHints(touch: () => boolean, steering: () => Steering, shown = savedHints(), save = saveHints) {
  const count = (hint: Hint) => Number.isFinite(shown[hint]) ? shown[hint]! : 0
  const over = (hint: Hint) => count(hint) >= showings
  let up: Hint | undefined, upFor = 0
  let wait = settle, boosting = 0

  function retire(hint: Hint, pause: number) {
    if (over(hint)) return
    shown[hint] = showings
    save(shown)
    if (up === hint) {
      up = undefined
      wait = pause
    }
  }

  /** Ready to be shown now? The steering line is for the ring alone. */
  const ready = (hint: Hint) => hint !== 'steering' || touch() && steering() === 'stick'

  /** One picture of the game: `seconds` since the last, 0 while paused. `free` is false while the status line has something more
   *  pressing to say. Returns the line to show, if any. */
  function step(car: Car, controls: Controls, seconds: number, free = true) {
    const speed = Math.hypot(car.vx, car.vy)
    const driving = speed > moving && car.phase !== 'crashed' && car.phase !== 'jump' && car.phase !== 'fall'
    // Whatever the driver finds out unprompted never needs saying.
    boosting = driving && controls.boost && !controls.brake && (car.charge ?? 1) > 0 ? boosting + seconds : 0
    if (boosting >= boosted) retire('boost', after)
    if (up === 'steering' && !ready(up)) retire(up, after) // They have just found the bar for themselves.

    if (up) {
      if (free) upFor += seconds
      if (upFor >= readFor) {
        // The steering line is a one-off: nothing the driver does on the track answers it.
        shown[up] = up === 'steering' ? showings : count(up) + 1
        save(shown)
        up = undefined
        wait = between
      }
    } else if (driving) {
      wait -= seconds
      const next = order.find(hint => !over(hint) && (hint !== 'steering' || touch()))
      if (wait <= 0 && free && next && ready(next)) {
        up = next
        upFor = 0
      } else if (next === 'steering' && !ready(next)) retire(next, 0) // They already steer with the bar.
    }
    return up && free ? words[up][touch() ? 'touch' : 'keys'] : undefined
  }

  return { step, get showing() { return up } }
}
