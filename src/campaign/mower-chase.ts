// The mower chase, in rough: the first boss of the campaign to be tried, on mower-chase.html. A mower comes down the Garden's road behind
// the car, from the grid to the mouth of the ants' nest, where it cannot follow. This file is its rules, with no drawing in it, so that a
// test can drive them. Distances are game units along the middle of the road, measured from where the chase starts.
import { fixedStep, maxRoadSpeed } from '../driving.ts'

export const chaseTuning = {
  /** units: how far behind the grid the mower's front edge starts. */
  headStart: 760,
  /** s after the car first moves before the mower does: its engine has to catch. */
  wake: .9,
  /** units/s: what it does when the car is just as far ahead as it likes. A clean lap of the Garden averages about 400. */
  cruise: 390,
  /** units: the gap it tries to keep, so that it is always in the picture. Further ahead than this it speeds up, nearer it eases off. */
  keep: 400,
  /** units/s gained or lost for each unit the gap is off `keep`. */
  pull: .4,
  /** units/s: it never goes slower once it is moving, or faster than this. A car flat out does 435, and 540 on boost. */
  slowest: 345, fastest: 455,
  /** units/s²: how quickly it changes pace. */
  surge: 260,
  /** units: the front edge has the car when it is this close to the car's middle. A car is about 40 long. */
  bite: 26,
  /** units: nearer than this the driver hears it, and the picture starts to shake. */
  earshot: 900,
  /** After this many catches every further try is easier: a longer start, and a mower that much slower each time, down to `mercyFloor`
   *  of its pace. Nobody should be stuck here for good. */
  mercyAfter: 3, mercyStart: 1.45, mercyStep: .07, mercyFloor: .72,
}
export type ChaseTuning = typeof chaseTuning
export type ChasePhase = 'waiting' | 'running' | 'caught' | 'escaped'

/**
 * `length` is how far the car has to get, in units. `pace` scales the mower's speeds, for trying it harder or softer, and `from` is
 * how far along the car starts, to try one part of the road. Call `step` once for every step of the driving, with how far along the
 * car is and whether its driver has set off.
 */
export function mowerChase(length: number, { pace = 1, from = 0, tuning = chaseTuning }: { pace?: number; from?: number; tuning?: ChaseTuning } = {}) {
  /** `eased` is how many times it has been made easier: 0 for the first tries. */
  const chase = { phase: 'waiting' as ChasePhase, mower: 0, speed: 0, gap: 0, time: 0, catches: 0, eased: 0, best: undefined as number | undefined }
  let slower = 1
  function reset() {
    chase.eased = Math.max(0, chase.catches - tuning.mercyAfter + 1)
    slower = Math.max(tuning.mercyFloor, 1 - tuning.mercyStep * chase.eased)
    chase.phase = 'waiting'
    chase.mower = from - tuning.headStart * (chase.eased ? tuning.mercyStart : 1)
    chase.speed = chase.time = 0
    chase.gap = from - chase.mower
  }
  reset()

  function step(car: number, setOff: boolean) {
    if (chase.phase === 'waiting' && setOff) chase.phase = 'running'
    if (chase.phase !== 'running') return chase.phase
    chase.time += fixedStep
    if (chase.time > tuning.wake) {
      const rate = pace * slower
      const wanted = Math.max(tuning.slowest * rate, Math.min(tuning.fastest * rate, tuning.cruise * rate + tuning.pull * (chase.gap - tuning.keep)))
      chase.speed += Math.max(-tuning.surge * fixedStep, Math.min(tuning.surge * fixedStep, wanted - chase.speed))
      chase.mower += chase.speed * fixedStep
    }
    chase.gap = car - chase.mower
    if (car >= length) {
      chase.phase = 'escaped'
      chase.best = Math.min(chase.best ?? Infinity, chase.time)
    } else if (chase.gap <= tuning.bite) {
      chase.phase = 'caught'
      chase.catches++
    }
    return chase.phase
  }

  /** 0 when it is out of earshot, 1 when it has the car. */
  const danger = () => chase.phase === 'waiting' ? 0 : Math.max(0, Math.min(1, 1 - (chase.gap - tuning.bite) / (tuning.earshot - tuning.bite)))
  return { chase, step, reset, danger, length, from, tuning }
}

/** How long a car flat out would take over the same road with nothing in its way: the least the chase can last. */
export const flatOut = (length: number) => length / maxRoadSpeed
