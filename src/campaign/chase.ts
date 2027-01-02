// What comes after the car: the big wave, the runaway trolley, the robot vacuum, the bees and the mower are all this, with
// other clothes on (rules.ts, thing-view.ts). It follows the road. Distances are units along the middle of it from where the player started.
import { fixedStep } from '../driving.ts'

export type ChaseTuning = typeof chaseTuning
export const chaseTuning = {
  /** units behind the car it starts, and s after "go" before it moves. */
  headStart: 420, wake: 1,
  /** Its speeds as shares of what a quick driver averages on this track. `cruise` is for when the car is `keep` units ahead, and `pull` units/s
   *  are added or taken off for each unit more or less: it hangs back when it is close and hurries when it has been left behind, so that it
   *  is always about to arrive. */
  cruise: .92, slowest: .64, fastest: 1.32, keep: 215, pull: .8,
  /** units/s² it changes speed by. */
  surge: 300,
  /** units: it has the car when its front is this close to the car's middle. */
  bite: 34,
  /** Having had the car it falls back this far, units. */
  falls: 560,
  /** units: it comes no nearer than this to a car that has crashed, or in the first `mercy` s after one is back on the road. */
  waits: 230, mercy: 1.2,
  /** A car that came off the boards and is put back on them (on-boards.ts) has it at least this far behind, units. If it has had the car down
   *  there already, no more than `lately` s ago, the car gets `dusted` s more than that mercy to be off: one fall is not to cost two lives. */
  behind: 90, lately: 1.5, dusted: 1,
  /** What its speed is multiplied by for somebody who has lost three times running. */
  eased: .9,
}

/** `quick` is what a quick driver averages here, in units/s. */
export function chaser(quick: number, { ease = false, tuning = {} as Partial<ChaseTuning> } = {}) {
  const rules = { ...chaseTuning, ...tuning }, rate = quick * (ease ? rules.eased : 1)
  const chase = { front: -rules.headStart, speed: 0, gap: rules.headStart, time: 0, stopped: false }
  let since = rules.mercy, had = Infinity
  /** `at` is how far along the car is, and `helpless` whether it has crashed. Says when it has caught the car. */
  function step(at: number, helpless: boolean) {
    chase.time += fixedStep
    had += fixedStep
    since = helpless ? Math.min(0, since) : since + fixedStep
    if (!chase.stopped && chase.time >= rules.wake) {
      const wanted = Math.max(rules.slowest * rate, Math.min(rules.fastest * rate, rules.cruise * rate + rules.pull * (at - chase.front - rules.keep)))
      chase.speed += Math.max(-rules.surge * fixedStep, Math.min(rules.surge * fixedStep, wanted - chase.speed))
      const next = chase.front + chase.speed * fixedStep
      // A car that is being put back cannot get away from it, so it waits.
      chase.front = since < rules.mercy ? Math.max(chase.front, Math.min(next, at - rules.waits)) : next
    }
    chase.gap = at - chase.front
    if (chase.stopped || chase.gap > rules.bite || since < rules.mercy) return false
    fallBack(rules.falls)
    had = 0
    return true
  }
  function fallBack(units: number) {
    chase.gap += units
    chase.front -= units
    chase.speed = Math.min(chase.speed, rules.slowest * rate)
  }
  /** The car has just been put back on the road, `at` along it. */
  function putBack(at: number) {
    chase.front = Math.min(chase.front, at - rules.behind)
    if (had < rules.lately) since = -rules.dusted
  }
  return { chase, step, fallBack, putBack }
}
