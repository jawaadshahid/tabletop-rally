// The campaign's opening, up to the moment it is cut short: the last half lap of last summer's final, in the Garden, driven as Nine. It is an
// ordinary race, on the server's own race code, with Ace on Nine's bumper. When Nine is back on level ground after the climb the mower comes, and
// the rest is last-straight.ts. No drawing here, so that a test can drive it.
import { aiDriver } from '../../server/ai-driver.ts'
import { trackRace } from '../../server/garage-race.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { garden } from '../garden/garden-course.ts'
import { gardenHazards } from '../garden/hazards.ts'
import { gardenUnstick } from '../garden/unstick.ts'

export const opening = {
  countdown: 3,
  /** Points of the road: where the cars start, on the lawn before the ants' nest, and where Nine is when the mower comes. */
  from: 400, mower: 962,
  /** Ace, and one more to fill the grid: a phone drives them all itself. */
  rivals: [{ name: 'Ace', pace: 1 }, { name: 'Domino', pace: .84 }],
}
export type OpeningMoment = 'beep' | 'go' | 'mower'

export function openingRace(seed = 9) {
  let hazards!: ReturnType<typeof gardenHazards>, props!: LooseProp[], world!: Parameters<typeof gardenHazards>[1]
  const race = trackRace(garden.track, scene => {
    props = scene.props
    world = scene.world
    hazards = gardenHazards(garden.hazards, scene.world, scene.course, garden.edges)
    return { step: cars => hazards.step(cars), driver: session => { hazards.settle(); return gardenUnstick(session) }, clear: () => true, moving: true, state: () => ({}) }
  }, sample => garden.edges[sample])
  const { course } = race, { n } = course, per = course.length / n, site = race.restartNear(opening.from, 3)
  const me = race.join(0, site, 0)
  const rivals = opening.rivals.map((rival, i) => ({ ...rival, slot: i + 1, mind: aiDriver(course, seed * 10 + i, rival.pace) }))
  for (const { slot } of rivals) race.join(slot, site, slot)
  /** How far past the place where the mower comes a point of the lap is, in units: less than nothing before it. */
  const along = (sample: number) => { const ahead = ((sample - opening.mower) % n + n) % n; return (ahead > n / 2 ? ahead - n : ahead) * per }
  const run = { phase: 'countdown' as 'countdown' | 'racing' | 'done', left: opening.countdown, time: 0, moments: [] as OpeningMoment[],
    heard: [] as NonNullable<ReturnType<typeof race.garageState>['hits']> }

  function step(controls: Controls) {
    if (run.phase === 'done') return
    if (run.phase === 'countdown') {
      const before = Math.ceil(run.left)
      run.left -= fixedStep
      if (run.left > 0) { if (Math.ceil(run.left) < before) run.moments.push('beep'); return }
      run.phase = 'racing'
      run.moments.push('go')
    }
    run.time += fixedStep
    const cars = [0, ...rivals.map(({ slot }) => slot)].map(slot => race.driver(slot).car)
    race.step([{ slot: 0, controls }, ...rivals.map(({ slot, mind }) => ({ slot, controls: mind.drive(race.driver(slot), cars.filter(other => other !== race.driver(slot).car)) }))], true, true)
    const { hits } = race.garageState()
    if (hits) run.heard = [...run.heard, ...hits].slice(-12)
    const at = along(me.sample)
    if (at >= 0 && at < 600) { run.phase = 'done'; run.moments.push('mower') }
  }
  const cars = (): GarageCar[] => [0, ...rivals.map(({ slot }) => slot)].map(slot => race.driver(slot).car)
  return { run, race, me, rivals, along, step, cars, props, hazards, world }
}
export type Opening = ReturnType<typeof openingRace>
