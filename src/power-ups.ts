// Power-ups for room races. Toy capsules hover over calm, flat stretches of the road. Driving through one takes it, and what was inside
// works at once: nothing to press. Three help whoever took it and one, the oil, is left on the road for the cars behind. The room
// moves every car exactly as before; a power-up only changes what the car carries into that step.
import { fixedStep } from './driving.ts'
import { wheels } from './garage/garage-physics.ts'
import type { GarageCar } from './garage/garage-physics.ts'

/** What a capsule can hold. */
export const powerUpKinds = ['sticky', 'catch', 'battery', 'slick'] as const
export type PowerUpKind = typeof powerUpKinds[number]
/** What happened to a driver: a capsule taken, oil driven through, or a fall the safety catch saved. */
export type PowerUpEvent = PowerUpKind | 'oiled' | 'saved'
/** What a room tells its drivers about the power-ups, with each picture of the race. */
export type PowerUpMotion = {
  /** Where the capsules stand, as samples of the track's road. */
  spots: number[]
  /** Bit i is set while the capsule at spot i is there to be taken. */
  ready: number
  /** Oil on the road: x, y, z and the seconds it has left. */
  slicks?: Array<[x: number, y: number, z: number, left: number]>
  /** By slot: seconds of sticky tyres left, and 1 while a safety catch is armed. */
  held?: Record<number, [sticky: number, caught: 0 | 1]>
  /** Since the last picture: who, and what. */
  events?: Array<[slot: number, what: PowerUpEvent]>
}

export const capsules = 6             // spots round a lap, at most
export const capsuleHover = 9         // units above the road
// A capsule wants a calm stretch: so many units of road either side over which it turns no more than so many radians and climbs no
// more than so many units. Where a sixth of the lap has none that calm, the second, looser measure is tried.
const stretches = [{ either: 220, turn: .2, climb: 5 }, { either: 140, turn: .42, climb: 8 }]
const gridBehind = 190, gridAhead = 70 // units of road round the line kept clear: the grid stands there
const reach = 26                      // units from a capsule's middle to a car's: about a car's width either side
const comesBack = 10                  // s until a taken capsule is there again
export const stickyFor = 10           // s of sticky tyres
const slickFor = 15, slickBehind = 34 // s the oil lies there, and units behind the car that dropped it
export const slickRadius = 24         // units
const oilOnTyres = .7, oilSlows = .8  // how thickly it coats the tyres, 0 to 1, and what is left of the car's speed
// How often each turns up, out of the total.
const chances: Record<PowerUpKind, number> = { battery: 30, sticky: 25, slick: 25, catch: 20 }

type Road = { n: number; pose(sample: number): { x: number; y: number; z: number; heading: number } }
export type CapsuleSpot = { x: number; y: number; z: number; sample: number }
const turned = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** Where capsules stand on a road: spread round the lap, each in the middle of a calm, flat stretch away from the grid, where `safe`
 *  says one may stand. A road with few such stretches has fewer capsules. */
export function capsuleSpots(road: Road, safe: (spot: CapsuleSpot) => boolean = () => true): CapsuleSpot[] {
  const { n } = road
  let length = 0
  for (let i = 0; i < n; i++) {
    const a = road.pose(i), b = road.pose(i + 1)
    length += Math.hypot(b.x - a.x, b.y - a.y)
  }
  const spacing = length / n
  const at = (sample: number): CapsuleSpot => {
    const { x, y, z } = road.pose(sample)
    return { x, y, z, sample }
  }
  const fits = (sample: number, { either, turn, climb }: typeof stretches[number]) => {
    if (sample > n - gridBehind / spacing || sample < gridAhead / spacing) return false
    const here = road.pose(sample), window = Math.ceil(either / spacing)
    for (let off = -window; off <= window; off++) {
      const there = road.pose(sample + off)
      if (Math.abs(turned(there.heading - here.heading)) > turn || Math.abs(there.z - here.z) > climb) return false
    }
    return safe(at(sample))
  }
  const spots: CapsuleSpot[] = []
  for (let k = 0; k < capsules; k++) {
    // The calm, safe sample nearest the middle of this sixth of the lap, and not past its ends.
    const middle = Math.round((k + .5) * n / capsules), most = Math.floor(n / capsules / 2)
    search: for (const stretch of stretches) {
      for (let off = 0; off <= most; off++) {
        const sample = [middle + off, middle - off].find(sample => fits(sample, stretch))
        if (sample === undefined) continue
        spots.push(at(sample))
        break search
      }
    }
  }
  return spots
}

type Driver = { slot: number; car: GarageCar; recover(): void }

/** One race's power-ups. `safe` says whether a capsule may stand at a spot: the room knows what is in the way there. `seed` decides
 *  what each capsule holds, the same every time for the same seed. */
export function powerUps(road: Road, seed: number, safe: (spot: CapsuleSpot) => boolean = () => true) {
  let state = (seed * 7919 + 13) >>> 0
  const random = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296
  // Seconds until each capsule is there: 0 is there now.
  const spots = capsuleSpots(road, safe).map(spot => ({ ...spot, back: 0 }))
  const slicks: Array<{ x: number; y: number; z: number; left: number; owner: number; through: Set<number> }> = []
  const held = new Map<number, { sticky: number; caught: boolean }>()
  let events: NonNullable<PowerUpMotion['events']> = []
  const total = powerUpKinds.reduce((sum, kind) => sum + chances[kind], 0)

  function open(): PowerUpKind {
    let draw = random() * total
    for (const kind of powerUpKinds) if ((draw -= chances[kind]) < 0) return kind
    return 'battery'
  }

  function take({ slot, car }: Driver) {
    const kind = open(), mine = held.get(slot) ?? { sticky: 0, caught: false }
    held.set(slot, mine)
    if (kind === 'battery') car.charge = 1
    else if (kind === 'catch') mine.caught = true
    else if (kind === 'sticky') {
      mine.sticky = stickyFor
      car.sticky = true
      car.tyres = undefined // Whatever was on them is wiped off.
    } else {
      slicks.push({ x: car.x - Math.cos(car.heading) * slickBehind, y: car.y - Math.sin(car.heading) * slickBehind, z: car.z, left: slickFor,
        owner: slot, through: new Set() })
    }
    events.push([slot, kind])
  }

  /** After every car has moved in a step of the race. */
  function step(drivers: readonly Driver[]) {
    for (const spot of spots) if (spot.back > 0) spot.back = Math.max(0, spot.back - fixedStep)
    for (let i = slicks.length - 1; i >= 0; i--) if ((slicks[i].left -= fixedStep) <= 0) slicks.splice(i, 1)
    for (const driver of drivers) {
      const { slot, car } = driver, mine = held.get(slot)
      if (mine?.sticky) {
        mine.sticky = Math.max(0, mine.sticky - fixedStep)
        if (!mine.sticky) car.sticky = false
      }
      // The safety catch: a fall that would have wrecked the car puts it back on the road at once, the one time.
      if (mine?.caught && car.phase === 'crashed') {
        mine.caught = false
        driver.recover()
        events.push([slot, 'saved'])
        continue
      }
      if (car.phase !== 'surface' && car.phase !== 'landed') continue
      for (const spot of spots) {
        if (spot.back || Math.abs(car.z - spot.z) > 14 || Math.hypot(car.x - spot.x, car.y - spot.y) > reach) continue
        spot.back = comesBack
        take(driver)
      }
      for (const slick of slicks) {
        // Whoever dropped it knows where it is. Sticky tyres roll straight over it.
        if (slick.owner === slot || slick.through.has(slot) || car.sticky) continue
        if (Math.abs(car.z - slick.z) > 10 || Math.hypot(car.x - slick.x, car.y - slick.y) > slickRadius) continue
        slick.through.add(slot)
        // The physics already knows oil on tyres: the car slides until it has rolled it off.
        car.tyres = wheels.map(() => ({ kind: 'oil' as const, amount: oilOnTyres }))
        car.vx *= oilSlows
        car.vy *= oilSlows
        events.push([slot, 'oiled'])
      }
    }
  }

  /** For the next picture of the race. Events are told once. */
  function motion(): PowerUpMotion {
    const told = events
    events = []
    const carried = [...held].filter(([, { sticky, caught }]) => sticky > 0 || caught)
    return {
      spots: spots.map(spot => spot.sample),
      ready: spots.reduce((bits, spot, i) => spot.back ? bits : bits | 1 << i, 0),
      ...(slicks.length && { slicks: slicks.map(({ x, y, z, left }) => [Math.round(x), Math.round(y), Math.round(z), Math.ceil(left)] as [number, number, number, number]) }),
      ...(carried.length && { held: Object.fromEntries(carried.map(([slot, { sticky, caught }]) => [slot, [Math.ceil(sticky), caught ? 1 : 0] as [number, 0 | 1]])) }),
      ...(told.length && { events: told }),
    }
  }

  return { step, motion, spots }
}
