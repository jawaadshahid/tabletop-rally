// The Nursery's three events, played on the phone itself: the race a room runs on the server (server/garage-race.ts) runs here, 120
// steps a second, with the campaign's rules over it. No drawing, so that a test can drive them.
import { aiDriver } from '../../server/ai-driver.ts'
import { trackRace } from '../../server/garage-race.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { nurseryHazards } from '../nursery/hazards.ts'
import { nursery } from '../nursery/nursery-course.ts'
import { nurseryRescue } from '../nursery/rescue.ts'
import { awakeBaby } from './awake-baby.ts'
import type { EventId } from './house.ts'
import { helpedStars } from './house.ts'

export const rules = {
  countdown: 3,
  /** Two laps, at about 70 s each. A lap of the Nursery is a long one, and this is played standing at a bus stop. */
  laps: 2,
  /** The rivals, by their place on the grid, and how quick each is: 1 never lifts (ai-driver.ts). */
  rivals: [{ name: 'Wobble', pace: .87 }, { name: 'Ace', pace: .95 }, { name: 'Pip', pace: .78 }],
  /** s to pop bubbles in; how many there are; and how many earn one, two and three stars. */
  clock: 80, bubbles: 16, stars: [10, 13, 16],
  /** How near the car's middle has to come to a bubble's, in units, and what popping one gives the boost meter. */
  pop: 34, popCharge: .25,
  /** The baby: this many grabs and no more, or `eased` once it has won three times running; and the most grabs for three stars and two. */
  grabs: 3, eased: 5, clean: [0, 1],
}

export type Bubble = { sample: number; off: number; x: number; y: number; z: number; popped: boolean }
export type Result = { stars: number; line: string }
export type Moment = 'pop' | 'grab' | 'go' | 'beep' | 'lap'

const course = nursery.track, wrap = (value: number, n: number) => ((value % n) + n) % n
const plural = (count: number, one: string) => count + ' ' + one + (count === 1 ? '' : 's')

/** The bubbles, all the way round the lap: each on one side of the road or the other, so that there is a line to find. */
export function layBubbles(pose: (sample: number) => { x: number; y: number; z: number; heading: number }, n: number, start: number): Bubble[] {
  return Array.from({ length: rules.bubbles }, (_, i) => {
    const sample = wrap(start + 45 + i * (n - 90) / (rules.bubbles - 1), n), off = [-56, 50, -24, 56, -50][i % 5], { x, y, z, heading } = pose(sample)
    return { sample, off, x: x - Math.sin(heading) * off, y: y + Math.cos(heading) * off, z, popped: false }
  })
}

/** One try. Call `step` 120 times a second. `help` is for a driver who has lost three times running. */
export function nurseryEvent(event: EventId, { seed = 1, help = false } = {}) {
  let hazards!: ReturnType<typeof nurseryHazards>, props!: LooseProp[]
  /** The side of the crib the car gets to next, and in how long. */
  const coming = () => {
    const { car, sample } = race.driver(0), speed = Math.max(180, Math.hypot(car.vx, car.vy)), per = race.course.length / n
    return sides.map(({ side, sample: there }) => ({ side, eta: wrap(there - sample, n) * per / speed })).reduce((a, b) => a.eta < b.eta ? a : b)
  }
  const awake = event === 'boss' ? awakeBaby(nursery.hazards.baby, () => coming()) : undefined
  const race = trackRace(course, ({ world, props: loose }) => {
    props = loose
    hazards = nurseryHazards(nursery.hazards, seed, world, awake && (clock => awake(clock.lulls)))
    return { step: cars => hazards.step(cars), driver: session => nurseryRescue(session, sample => nursery.edges[sample]), clear: () => true, moving: true, state: () => ({}) }
  }, sample => nursery.edges[sample])
  const { n, finishSample } = race.course
  const sides = [...new Set(nursery.hazards.baby.spots.map(spot => spot.side))].map(side => {
    const here = nursery.hazards.baby.spots.filter(spot => spot.side === side), { grab } = here[Math.floor(here.length / 2)]
    return { side, sample: race.course.locate(grab.x, grab.y, grab.z).sample }
  })
  const rivals = event === 'race' ? rules.rivals.map((rival, i) => ({ ...rival, slot: i + 1, mind: aiDriver(race.course, seed * 10 + i, rival.pace), home: 0 })) : []
  // The player starts at the back, with everyone to pass.
  if (event === 'race') { for (const { slot } of rivals) race.join(slot, undefined, slot - 1); race.join(0, undefined, 3) } else race.join(0)
  const me = race.driver(0), bubbles = event === 'task' ? layBubbles(race.course.pose, n, finishSample) : []
  const run = {
    phase: 'countdown' as 'countdown' | 'running' | 'done', left: rules.countdown, time: 0, popped: 0, grabs: 0,
    /** The most grabs there may be. */
    allowed: help ? rules.eased : rules.grabs, result: undefined as Result | undefined,
    /** What has happened since they were last read, for the sounds. */
    moments: [] as Moment[],
  }
  let riding: string | undefined, laps = 0

  /** How far a car has come, in laps. The grid is behind the line. */
  function far(slot: number) {
    const { laps, gate, sample } = race.driver(slot), ahead = wrap(sample - finishSample, n) / n
    return laps + (gate === 0 && ahead > .5 ? ahead - 1 : ahead)
  }
  const position = () => 1 + rivals.filter(({ slot, home }) => home || far(slot) > far(0)).length

  function finish(stars: number, line: string) {
    run.phase = 'done'
    run.result = { stars: help ? Math.min(helpedStars, stars) : stars, line }
  }
  function judge() {
    if (event === 'race') {
      if (me.laps < rules.laps) return
      const [wobble, ace] = rivals, place = position()
      finish(1 + Number(!wobble.home) + Number(!ace.home), !wobble.home && !ace.home ? 'You beat Wobble and Ace!' : !wobble.home ? 'You beat Wobble. Ace got away.'
        : !ace.home ? 'You beat Ace, but not Wobble.' : 'You came ' + (place === 3 ? 'third' : 'last') + '. Wobble is still ahead of you.')
    } else if (event === 'task') {
      if (run.popped < rules.bubbles && run.time < rules.clock) return
      const stars = rules.stars.filter(least => run.popped >= least).length
      finish(stars, stars === 3 ? 'Every bubble, with ' + (rules.clock - run.time).toFixed(1) + ' s to spare!' : stars ? plural(run.popped, 'bubble') + ' popped.' : plural(run.popped, 'bubble') + '. You need ' + rules.stars[0] + '.')
    } else if (run.grabs > run.allowed) finish(0, 'The baby has decided to keep you.')
    else if (me.laps >= rules.laps) finish(3 - rules.clean.filter(most => run.grabs > most).length, run.grabs ? 'You got past the baby. ' + plural(run.grabs, 'grab') + '.' : 'Never touched! The baby is baffled.')
  }

  function step(controls: Controls) {
    if (run.phase === 'done') return
    if (run.phase === 'countdown') {
      const before = Math.ceil(run.left)
      run.left -= fixedStep
      if (run.left > 0) { if (Math.ceil(run.left) < before) run.moments.push('beep'); return }
      run.phase = 'running'
      run.moments.push('go')
    }
    run.time += fixedStep
    const racing = rivals.filter(rival => !rival.home), cars = [0, ...racing.map(({ slot }) => slot)].map(slot => race.driver(slot).car)
    race.step([{ slot: 0, controls }, ...racing.map(({ slot, mind }) => ({ slot, controls: mind.drive(race.driver(slot), cars.filter(car => car !== race.driver(slot).car)) }))], true, true)
    for (const rival of racing) if (race.driver(rival.slot).laps >= rules.laps && me.laps < rules.laps) rival.home = run.time
    if (me.laps > laps) { laps = me.laps; run.moments.push('lap') }

    const { car } = me, by = hazards.carried(car)?.by
    if (by && by !== riding) {
      if (by === 'hand') { run.grabs++; run.moments.push('grab') }
    }
    riding = by
    for (const bubble of bubbles) {
      if (bubble.popped || car.phase === 'crashed' || Math.abs(car.z - bubble.z) > 45 || Math.hypot(car.x - bubble.x, car.y - bubble.y) > rules.pop) continue
      bubble.popped = true
      run.popped++
      car.charge = Math.min(1, (car.charge ?? 1) + rules.popCharge)
      run.moments.push('pop')
    }
    judge()
  }
  /** Every car still on the track, by slot. */
  const cars = (): (GarageCar | undefined)[] => [me.car, ...[1, 2, 3].map(slot => rivals.find(rival => rival.slot === slot && !rival.home) && race.driver(slot).car)]
  return { event, run, race, hazards, props, bubbles, rivals, me, step, cars, position, far }
}
export type NurseryEvent = ReturnType<typeof nurseryEvent>
