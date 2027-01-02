// The Garage's robot vacuum with the car in its mouth: it sucks the car in under its front edge, chokes on it, and spits it out again a
// little further along the road. rules.ts says when, and vacuum-view.ts draws what this says of the vacuum and of how much of the car is left.
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar } from '../garage/garage-physics.ts'

export const swallowing = {
  /** s from being caught until it is inside, s it is in there, and s it takes to come out. */
  sucks: .6, chokes: .6, spits: .26,
  /** units further along the road than where it was caught that the car is put down: an inch is 14, and a car 38 long. */
  ahead: 30,
  /** s after going under that it is over, for a car that is not coming out again. */
  gone: .7,
}
type Spot = { x: number; y: number; z: number; heading: number }
/** How the vacuum is thrown about by it: units forward and up, and radians round and nose up. */
export type Judder = { ahead: number; up: number; turn: number; tip: number }
/** How much of the car's size is left, how far the vacuum bulges, and how fast its brush still turns, each 0 to 1. */
export type Swallow = { car: number; bulge: number; brush: number }
export const unswallowed: Swallow = { car: 1, bulge: 0, brush: 1 }

const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }
/** Something that is struck and rings on: 0 before it, and dying away after. */
const ringing = (since: number, fast: number, dies: number) => since < 0 ? 0 : Math.sin(since * fast) * Math.exp(-since * dies)

/** `mouth` is the middle of the vacuum on the ground, and the way it faces. `putDown` puts the car back on the road in front of it, as the game's
 *  own recovery does, or not, for one that stays in there. */
export function swallow(car: GarageCar, mouth: Spot, last: boolean, putDown: () => void, moment: (name: 'gulp' | 'spit') => void) {
  const { sucks, chokes, spits, gone } = swallowing, from = { x: car.x, y: car.y, z: car.z, heading: car.heading, pitch: car.pitch, roll: car.roll }, out = sucks + chokes
  let clock = 0, back: GarageCar | undefined
  clearDrift(car)
  const hold = (pose: Spot & { pitch: number; roll?: number }) => Object.assign(car, { roll: 0, ...pose, vx: 0, vy: 0, vz: 0, turn: 0, lift: 0, phase: 'jump', airborneFor: 0, pitchAtTakeoff: 0, peak: pose.z, launchKind: 'floor', wreck: undefined, doomed: undefined, foretold: undefined, tipped: undefined })
  function place() {
    if (clock < out) {
      // It goes slowly at first and then all at once, tail or nose up according to which end is pulled in, shaken from side to side as the brush has hold of it.
      const part = Math.min(1, clock / sucks), pull = part ** 2.6, along = Math.cos(from.heading - mouth.heading) < 0 ? -1 : 1
      hold({ x: from.x + (mouth.x - from.x) * pull, y: from.y + (mouth.y - from.y) * pull, z: from.z + (mouth.z + 6 - from.z) * smooth(part * 2), heading: from.heading + .2 * Math.sin(clock * 46) * Math.sin(Math.PI * part),
        pitch: from.pitch * (1 - part) + along * .55 * smooth(part / .7), roll: from.roll * (1 - part) })
    } else if (back) {
      const part = Math.min(1, (clock - out) / spits), go = 1 - (1 - part) ** 2
      hold({ x: mouth.x + (back.x - mouth.x) * go, y: mouth.y + (back.y - mouth.y) * go, z: mouth.z + (back.z - mouth.z) * go + 1 + 11 * Math.sin(Math.PI * part), heading: back.heading, pitch: .3 * (1 - part) })
    }
  }
  place()
  return {
    /** Says when it is over: the car is on the road again, or it is not coming out. */
    step() {
      const was = clock
      clock += fixedStep
      if (was < sucks && clock >= sucks) moment('gulp')
      if (last) { place(); return clock >= sucks + gone }
      if (!back && clock >= out) { putDown(); back = { ...car }; moment('spit') }
      if (back && clock >= out + spits) { Object.assign(car, back); return true }
      place()
      return false
    },
    judder(): Judder {
      const gulped = clock - sucks, spat = last ? -1 : clock - out, choking = gulped > 0 && spat < 0 ? 1 : 0
      return {
        ahead: 15 * ringing(gulped, 15, 7) - 13 * ringing(spat, 13, 7),
        up: 9 * Math.abs(ringing(gulped, 17, 6)) + 1.6 * choking * Math.abs(Math.sin(clock * 41)),
        turn: .15 * ringing(gulped, 38, 5) + .022 * choking * Math.sin(clock * 67),
        tip: -.05 * ringing(gulped, 17, 6) + .05 * ringing(spat, 12, 7),
      }
    },
    look(): Swallow {
      const part = clock / sucks, gulped = clock - sucks, spat = clock - out
      return { car: clock < sucks ? 1 - .99 * smooth((part - .62) / .38) : back ? .25 + .75 * smooth(spat / (spits * .8)) : .01,
        bulge: gulped < 0 ? 0 : back ? Math.max(0, 1 - spat / .12) * .5 : Math.exp(-gulped * 5) + .22 * Math.abs(Math.sin(gulped * 21)),
        // The brush jams on the car, and turns by fits and starts until it is rid of it.
        brush: gulped < 0 ? 1 : back ? smooth(spat / .3) : Math.sin(gulped * 29) > .45 ? .5 : 0 }
    },
  }
}
/** While the vacuum has the car nothing that is pressed moves it. */
export const noHands: Controls = { left: false, right: false, gas: false, brake: false }
