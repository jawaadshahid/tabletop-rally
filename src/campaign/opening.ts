// The campaign's opening: the last half lap of last summer's final, in the Garden, driven as Nine. It is an ordinary race, on the server's
// own race code, with Ace on Nine's bumper. Then, with the line almost in sight, the mower comes down the road behind everyone. It is over
// when Nine reaches the small car that has stalled short of the line, and what happens next is the comic's. It cannot be lost: the mower never
// quite arrives, and whoever hangs back is driven the last of the way. No drawing here, so that a test can drive it.
import { aiDriver } from '../../server/ai-driver.ts'
import { trackRace } from '../../server/garage-race.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { garden } from '../garden/garden-course.ts'
import { gardenHazards } from '../garden/hazards.ts'
import { gardenUnstick } from '../garden/unstick.ts'
import { chaseTuning, mowerChase } from './mower-chase.ts'

export const opening = {
  countdown: 3,
  /** Points of the road: where the cars start, on the lawn before the ants' nest; where Nine is when the mower starts, back on level
   *  ground after the climb; and where the small car has stalled, just short of the line. */
  from: 400, mower: 962, stalled: 1108,
  /** units to the right of the middle of the road that the small car stands, clear of the way through. */
  aside: 40,
  /** units short of it that Nine is when the comic takes over, so that it is still in the picture. */
  short: 190,
  /** Ace, and one more to fill the grid: a phone drives them all itself. */
  rivals: [{ name: 'Ace', pace: 1 }, { name: 'Domino', pace: .84 }],
  /** The mower goes easier on Nine than the boss does on the player: this is the first minute of the game. */
  tuning: { ...chaseTuning, wake: .15, headStart: 560, cruise: 385, keep: 330, slowest: 290, fastest: 450 },
  /** units: the mower comes no nearer than this. And s after which the game drives, for whoever has not got there. */
  spares: 150, patience: 16,
  /** s that the last moment is drawn out for, and how slowly time runs in it, before the picture is black. */
  ending: 2.3, slow: .3,
}
export type OpeningMoment = 'beep' | 'go' | 'mower' | 'end'

export function openingRace(seed = 9) {
  let hazards!: ReturnType<typeof gardenHazards>, props!: LooseProp[], world!: Parameters<typeof gardenHazards>[1]
  const race = trackRace(garden.track, scene => {
    props = scene.props
    world = scene.world
    hazards = gardenHazards(garden.hazards, scene.world, scene.course, garden.edges)
    return { step: cars => hazards.step(cars), driver: session => { hazards.settle(); return gardenUnstick(session) }, clear: () => true, moving: true, state: () => ({}) }
  }, sample => garden.edges[sample])
  const { course } = race, { n } = course, per = course.length / n, site = race.restartNear(opening.from, 4)
  const me = race.join(0, site, 0)
  const rivals = opening.rivals.map((rival, i) => ({ ...rival, slot: i + 1, mind: aiDriver(course, seed * 10 + i, rival.pace), gone: false }))
  for (const { slot } of rivals) race.join(slot, site, slot)
  /** How far along the mower's stretch of road a point of the lap is, in units: less than nothing before it. */
  const along = (sample: number) => { const ahead = ((sample - opening.mower) % n + n) % n; return (ahead > n / 2 ? ahead - n : ahead) * per }
  const place = (units: number) => course.pose((opening.mower + units / per + n) % n)
  const rules = mowerChase(along(opening.stalled) - opening.short, { tuning: opening.tuning }), { chase } = rules
  const spot = place(rules.length + opening.short)
  /** The small new car that will not start. Nobody has noticed it yet. */
  const stalled = { x: spot.x - Math.sin(spot.heading) * opening.aside, y: spot.y + Math.cos(spot.heading) * opening.aside, z: spot.z, heading: spot.heading + .35 }
  const guide = aiDriver(course, 4, .9)
  const run = { phase: 'countdown' as 'countdown' | 'racing' | 'chased' | 'ending' | 'done', left: opening.countdown, time: 0, ended: 0, chased: 0, moments: [] as OpeningMoment[],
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
    if (run.phase === 'ending' && (run.ended += fixedStep / opening.slow) >= opening.ending) { run.phase = 'done'; return }
    if (run.phase === 'chased' && (run.chased += fixedStep) > opening.patience) controls = guide.drive(me)
    const racing = rivals.filter(rival => !rival.gone), cars = [0, ...racing.map(({ slot }) => slot)].map(slot => race.driver(slot).car)
    race.step([{ slot: 0, controls }, ...racing.map(({ slot, name, mind }) => {
      const { car, sample } = race.driver(slot), own = mind.drive(race.driver(slot), cars.filter(other => other !== car))
      // Ace always has enough in hand to stay out of the mower's reach, and does not look back.
      if (name === 'Ace' && run.phase !== 'racing' && along(sample) - chase.mower < 420) { car.charge = 1; if (own.gas) own.boost = true }
      return { slot, controls: own }
    })], true, true)
    const { hits } = race.garageState()
    if (hits) run.heard = [...run.heard, ...hits].slice(-12)
    const at = along(me.sample)
    if (run.phase === 'racing' && at >= 0 && at < 600) { run.phase = 'chased'; run.moments.push('mower') }
    if (run.phase !== 'chased') return
    const now = rules.step(at, true)
    chase.mower = Math.min(chase.mower, at - opening.spares)
    // Whoever is still behind when the mower comes is swept up. Nobody sees where they go.
    for (const rival of racing) if (rival.name !== 'Ace' && along(race.driver(rival.slot).sample) < chase.mower + 60) rival.gone = true
    if (now === 'escaped') { run.phase = 'ending'; run.moments.push('end') }
  }
  const cars = (): (GarageCar | undefined)[] => [0, ...rivals.map(({ slot }) => slot)].map(slot => rivals.some(rival => rival.slot === slot && rival.gone) ? undefined : race.driver(slot).car)
  return { run, race, me, rivals, rules, along, place, stalled, step, cars, props, hazards, world }
}
export type Opening = ReturnType<typeof openingRace>
