// Solo drive: is this driver lost, or stuck where nothing will put the car back for them? Then the game offers Recover.
// It only watches. Cars that are jammed or shut in are put back by office/unstick.ts on every track but the Garage Shed.
import { fixedStep } from './driving.ts'
import type { Controls } from './driving.ts'
import type { garageSession } from './garage/garage-physics.ts'

const jammed = { room: 34, tries: 2, speed: 60 }   // units the car has moved, and s on the pedals. A car that a treadmill holds back is still driving
const freed = 115                       // ...and once asked, how far it has to get before the question goes: no flicker as it scrapes along
const beyond = 42                       // units past the edge of the road, about two cars, before a car is off it
const aside = 75                        // units from the middle of a shortcut that still count as taking it
const progress = 10                     // points of the route further on: a driver out there who gets on is not lost
const wayOut = 12                       // s off the road in all: getting on alongside it, on the wrong side of a fence, is not getting back
const lostAfter = 5                     // s off the road without getting any further
const lostAfterHelp = 6.5               // ...where unstick.ts gets the first go at a car that is shut in

export function stuckHint({ state, course }: Pick<ReturnType<typeof garageSession>, 'state' | 'course'>, widthAt: (sample: number) => number, helped: boolean, shortcut: number[][] = []) {
  const { car } = state, { n } = course
  let x = car.x, y = car.y, trying = 0, away = 0, out = 0, furthest = state.sample, recoveries = state.recoveries
  const onShortcut = () => shortcut.some(([bx, by], i) => {
    if (!i) return false
    const [ax, ay] = shortcut[i - 1], ex = bx - ax, ey = by - ay
    const t = Math.max(0, Math.min(1, ((car.x - ax) * ex + (car.y - ay) * ey) / (ex * ex + ey * ey || 1)))
    return Math.hypot(car.x - ax - ex * t, car.y - ay - ey * t) < aside
  })
  function step(controls: Controls) {
    if (recoveries !== state.recoveries || car.phase === 'crashed') {
      recoveries = state.recoveries
      trying = away = out = 0
      furthest = state.sample
      x = car.x
      y = car.y
      return
    }
    if (Math.hypot(car.x - x, car.y - y) > (trying >= jammed.tries ? freed : jammed.room)) {
      x = car.x
      y = car.y
      trying = 0
    } else if ((controls.gas || controls.brake || controls.boost) && Math.hypot(car.vx, car.vy) < jammed.speed) trying += fixedStep
    if (car.phase === 'jump' || car.phase === 'fall') return
    const { sample, score } = course.locate(car.x, car.y, car.z), on = ((state.sample - furthest) % n + n) % n
    const back = score <= widthAt(Math.floor(sample)) + beyond || onShortcut()
    out = back ? 0 : out + fixedStep
    if (back || on >= progress && on < n / 2) {
      away = 0
      furthest = state.sample
    } else away += fixedStep
  }
  return { step, get onShortcut() { return onShortcut() }, get on() { return !helped && trying >= jammed.tries || away >= (helped ? lostAfterHelp : lostAfter) || out >= wayOut } }
}
