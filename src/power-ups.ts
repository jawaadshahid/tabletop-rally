// Power-ups for room races. Toys hover over calm, flat stretches of the road, each showing what it gives and each in a place of its own on
// the track, the same every race, so that a driver can learn where to go for what. Driving over its ring takes it. Two work at once and
// help whoever took them. Three are carried until their driver presses for them: the oil, poured out behind the car as it drives, for the
// cars that follow; the jets, which throw the car tumbling through the air, across the map if need be; and the air horn, whose blast
// spins out every car close by. The room moves every car exactly as before; a power-up only changes what the car carries into that step.
import { boostedMost, clearDrift, fixedStep } from './driving.ts'
import { carBody, wheels } from './garage/garage-physics.ts'
import type { GarageCar } from './garage/garage-physics.ts'

/** What can stand on the road. */
export const powerUpKinds = ['catch', 'battery', 'slick', 'jets', 'horn'] as const
export type PowerUpKind = typeof powerUpKinds[number]
/** Those that wait for their driver's press, by the number the room tells them as. */
export const carriedKinds = [undefined, 'slick', 'jets', 'horn'] as const
export type CarriedKind = 'slick' | 'jets' | 'horn'
/** What a car carries, the newest first, as one number: two bits for each, the newest lowest. And back again. */
export const packLoads = (loads: readonly CarriedKind[]) => loads.reduce((bits, load, i) => bits | carriedKinds.indexOf(load) << 2 * i, 0)
export function unpackLoads(bits = 0): CarriedKind[] {
  const loads: CarriedKind[] = []
  for (let rest = bits; rest; rest >>= 2) loads.push(carriedKinds[rest & 3]!)
  return loads
}
/** What happened to a driver: a capsule taken, oil driven through, another's horn, or a fall the safety catch saved. */
export type PowerUpEvent = PowerUpKind | 'oiled' | 'honked' | 'saved'
/** What a room tells its drivers about the power-ups, with each picture of the race. */
export type PowerUpMotion = {
  /** Where the capsules stand, as samples of the track's road. */
  spots: number[]
  /** Bit i is set while the capsule at spot i is there to be taken. */
  ready: number
  /** What stands at each spot: its place in `powerUpKinds`. */
  holds: number[]
  /** Oil on the road, a streak each time some was poured: who poured it, the seconds it has left, and its middle line, x, y, z after x, y, z. */
  slicks?: Array<[slot: number, left: number, line: number[]]>
  /** By slot: 1 while a safety catch is armed, what waits for a press (see `packLoads`), and what is at work, added up: 1 while oil pours, 2 while the jets fire,
   *  4 while the boost is supercharged, 8 while the horn sounds. Then the seconds of that left, if any. */
  held?: Record<number, [caught: 0 | 1, loads: number, busy: number, supercharge?: number]>
  /** Since the last picture: who, and what. */
  events?: Array<[slot: number, what: PowerUpEvent]>
}

export const capsules = 6             // spots looked for round a lap. Five are used: see `ownPlaces`
export const capsuleHover = 9         // units above the road
// A capsule wants a calm stretch: so many units of road either side over which it turns no more than so many radians and climbs no
// more than so many units. Where a sixth of the lap has none that calm, the second, looser measure is tried.
const stretches = [{ either: 220, turn: .2, climb: 5 }, { either: 140, turn: .42, climb: 8 }]
const gridBehind = 190, gridAhead = 70 // units of road round the line kept clear: the grid stands there
export const pickRing = 42            // units from its middle to the edge of the ring drawn round it. Any part of a car on that takes it
const comesBack = 10                  // s until a taken capsule is there again
const slickFor = 15                   // s the oil lies there once it has all been poured
export const slickBehind = 24         // units from a car's middle to where its oil comes out
export const slickLength = 620        // units of road one load covers, about ten cars long...
const pourFor = 4                     // ...if it is poured out within so many seconds: a car that stops wastes the rest
const slickStep = 30                  // units between the points told of its line
export const slickBreak = 75          // units: points further apart than this are not joined. The car was in the air between them
export const slickReach = 20          // units from its line to a car's middle: half its width, and most of half a car's
// The jets throw the car forwards and up over whatever is in the way, turning it right over once, and set it down gently.
export const jetHigh = 175            // units above the road: over barriers, props and cars, and under most tables
export const jetSpeed = 480           // units/s along the ground: a little more than a car does flat out. One that was already faster stays so
const jetsFor = .95                   // s
const jetThrust = 5200                // units/s²: how hard they push it along...
const jetPush = 5200                  // ...and up at most, gravity included
const jetTurn = 1.5                   // rad/s: how fast the driver can still turn it up there
const jetGap = 34                     // units kept clear between the car's wheels and the top of whatever it is flying beneath
const jetSlows = 900                  // units/s²: how fast a supercharged car slows to the usual boost once they are spent
const jetFall = 460                   // units/s: no faster than this does it come down, from however high
export const tumbleFor = 1.25         // s it takes to go right over
/** How far over it is, 0 to 1, so long after it took off: slowly at first and last. */
export const tumbled = (time: number) => { const t = Math.max(0, Math.min(1, time / tumbleFor)); return t * t * (3 - 2 * t) }
/** About how far one leap goes over level ground. */
export const leapLength = 720         // units
// Oil spins a car right round, once, while it slides on the way it was going. It then has oily tyres until it has rolled them clean.
export const spinFor = 1.1            // s
const spinSlows = .8                  // what is left of the car's speed as it starts to spin
const spinDrag = .55                  // 1/s of speed lost as it spins: it leaves the oil with a bit under half of what it had
const spinSteer = .5                  // rad/s: how fast a driver can bend its way meanwhile
const spinRest = 2.5                  // s after a spin in which nothing spins it again
const ownOil = 1.5                    // s after the last of it is out before a driver's own oil works on them too
// The air horn spins out every other car this near on the same level, whichever side it is on.
export const hornReach = 200          // units, about five cars long
const hornHigh = 45                   // units above or below. A car up on its jets is out of it
const hornFor = .5                    // s it is seen and heard
export const superFor = 6             // s of supercharged boost in a battery, twice a full charge, used only while boosting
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

/** `use` is what its driver is pressing for: one kind it carries, or true for the newest. And `steer` how far they steer, -1 to 1. `over` says how high the nearest thing above a height is, for the jets. */
type Driver = { slot: number; car: GarageCar; use?: boolean | CarriedKind; boost?: boolean; steer?: number; over?(z: number): number | undefined; recover(): void }

const ahead = 1300 // units of road after a spot that say what would be useful there, about three seconds' driving

/** Which power-up stands where: one of each a lap, each in a place of its own, the same in every race on a track, so that drivers learn
 *  where to go for what. Each stands before the road it helps with most: the safety catch before a high stretch, the battery before
 *  a straight, the jets where it neither climbs far nor turns hard, and the oil where the road is low and winding, to be hard to steer
 *  round. The horn is good anywhere and takes what they leave. Any other spot is left empty. */
export function ownPlaces(road: Road, spots: readonly CapsuleSpot[]): (PowerUpKind | undefined)[] {
  const measures = spots.map(({ sample }) => {
    let long = 0, turn = 0, high = 0, count = 0
    for (let i = sample, here = road.pose(i); long < ahead && count < road.n; i++, count++) {
      const next = road.pose(i + 1)
      long += Math.hypot(next.x - here.x, next.y - here.y)
      turn += Math.abs(turned(next.heading - here.heading))
      high += Math.max(0, here.z)
      here = next
    }
    return { turn, high: high / Math.max(1, count) }
  })
  // From 0 to 1 over the spots there are.
  const scaled = (of: 'turn' | 'high') => {
    const values = measures.map(m => m[of]), low = Math.min(...values), range = Math.max(...values) - low
    return values.map(v => range > 1e-6 ? (v - low) / range : 0)
  }
  const bends = scaled('turn'), high = scaled('high')
  const suits: Record<PowerUpKind, (i: number) => number> = {
    catch: i => 1.5 * high[i], battery: i => 1 - bends[i], slick: i => .5 * (1 - high[i]) + .3 * bends[i],
    jets: i => .4 * (1 - high[i]) + .5 * (1 - bends[i]), horn: i => .1 * bends[i],
  }
  // Every way of handing them out is tried: six spots and five kinds make 720.
  let best: number[] = [], most = -Infinity
  const hand = (given: number[], sum: number) => {
    if (given.length === Math.min(powerUpKinds.length, spots.length)) {
      if (sum > most + 1e-9) [best, most] = [given, sum]
      return
    }
    for (let i = 0; i < spots.length; i++) if (!given.includes(i)) hand([...given, i], sum + suits[powerUpKinds[given.length]](i))
  }
  hand([], 0)
  return spots.map((_, i) => powerUpKinds[best.indexOf(i)])
}

/** One race's power-ups. `safe` says whether one may stand at a spot: the room knows what is in the way there. `arrange` says what stands
 *  at each spot. */
export function powerUps(road: Road, safe: (spot: CapsuleSpot) => boolean = () => true, arrange = ownPlaces) {
  // Seconds until something is there again: 0 is there now. The same thing comes back to the same place.
  const found = capsuleSpots(road, safe), kinds = arrange(road, found)
  const spots = found.flatMap((spot, i) => kinds[i] ? [{ ...spot, back: 0, kind: kinds[i] }] : [])
  type Slick = { line: number[]; left: number; owner: number; through: Set<number> }
  const slicks: Slick[] = []
  /** `loads` is what waits for a press, the newest first. `pouring` is the streak a car is laying: how much road it has still to cover, and
   *  for how long at most. `jets` is the leap it is on, from the road it left, and which way over it goes. */
  type Held = { car: GarageCar; caught: boolean; loads: CarriedKind[]; pressed: Driver['use']; jets?: { time: number; road: number; way: number }; spin?: { time: number; way: number; speed: number; askew: number; going: number }; rest: number; boosting: boolean; blast: number; pouring?: { slick: Slick; road: number; time: number; x: number; y: number } }
  const held = new Map<number, Held>()
  const nothing = (car: GarageCar, pressed: Driver['use']): Held => ({ car, caught: false, loads: [], pressed, rest: 0, boosting: false, blast: 0 })
  let events: NonNullable<PowerUpMotion['events']> = []

  function take({ slot, car, use }: Driver, kind: PowerUpKind) {
    const mine: Held = held.get(slot) ?? nothing(car, use)
    held.set(slot, mine)
    if (kind === 'battery') {
      car.charge = 1
      car.supercharge = superFor
    }
    else if (kind === 'catch') mine.caught = true
    else mine.loads = [kind, ...mine.loads.filter(load => load !== kind)]
    events.push([slot, kind])
  }

  /** Lays the oil a car is pouring. It comes out behind it, only while its wheels are on something. */
  function pour({ car }: Driver, mine: Held) {
    const { pouring } = mine
    if (!pouring) return
    const x = car.x - Math.cos(car.heading) * slickBehind, y = car.y - Math.sin(car.heading) * slickBehind
    const { line } = pouring.slick, moved = Math.hypot(x - pouring.x, y - pouring.y)
    pouring.slick.left = slickFor
    pouring.time -= fixedStep
    // Put back on the road, or fallen: the rest is lost.
    if (pouring.time <= 0 || pouring.road <= 0 || car.phase === 'crashed' || moved > slickBreak * 4) {
      mine.pouring = undefined
      return
    }
    if (car.phase !== 'surface' && car.phase !== 'landed' || line.length && moved < slickStep) return
    if (line.length) pouring.road -= moved
    line.push(Math.round(x), Math.round(y), Math.round(car.z))
    pouring.x = x
    pouring.y = y
  }

  function takeOff({ car, steer = 0 }: Driver, mine: Held) {
    mine.jets = { time: 0, road: car.z, way: (steer || car.turn) < 0 ? -1 : 1 }
    clearDrift(car)
    // From here it is a jump like any other to the physics. `leaping` lets it come down on a road further on: see garageSession.
    Object.assign(car, { phase: 'jump', vz: 260, airborneFor: 0, pitchAtTakeoff: car.pitch, peak: car.z, launchKind: 'jets', leaping: true, doomed: undefined, foretold: true })
  }

  /** Flies a car on its jets until it is down. */
  function fly(driver: Driver, mine: Held) {
    const { car, steer = 0 } = driver, { jets } = mine
    if (!jets) return
    jets.time += fixedStep
    if (car.phase !== 'jump') {
      mine.jets = undefined
      if (car.phase !== 'crashed') car.roll = 0
      return
    }
    const speed = Math.hypot(car.vx, car.vy), firing = jets.time < jetsFor
    if (firing) {
      // Under a table it stays under it.
      const roof = driver.over?.(jets.road + 8), high = Math.min(jetHigh, roof === undefined ? Infinity : Math.max(8, roof - jets.road - jetGap))
      const wanted = Math.max(-320, Math.min(680, (jets.road + high - car.z) * 9)), push = jetPush * fixedStep
      car.vz += Math.max(-push, Math.min(push, wanted - car.vz))
    } else car.vz = Math.max(car.vz, -jetFall)
    // However high it was, that is not a fall: the jets set it down.
    car.peak = Math.min(car.peak, car.z + 100)
    const faster = firing ? Math.min(Math.max(speed, jetSpeed), speed + jetThrust * fixedStep) : Math.max(Math.min(speed, boostedMost), speed - jetSlows * fixedStep)
    const going = (speed > 40 ? Math.atan2(car.vy, car.vx) : car.heading) + steer * jetTurn * fixedStep
    car.vx = Math.cos(going) * faster
    car.vy = Math.sin(going) * faster
    car.heading += turned(going - car.heading) * .12
    car.roll = turned(jets.way * 2 * Math.PI * tumbled(jets.time))
    car.pitch += .45 * Math.sin(2 * Math.PI * tumbled(jets.time))
  }

  /** Starts a car spinning, unless it has only just done so. */
  function loseGrip({ slot, car, steer, use }: Driver, why: 'oiled' | 'honked') {
    const mine = held.get(slot) ?? nothing(car, use)
    if (mine.rest) return
    held.set(slot, mine)
    clearDrift(car)
    car.vx *= spinSlows
    car.vy *= spinSlows
    const speed = Math.hypot(car.vx, car.vy), going = speed > 20 ? Math.atan2(car.vy, car.vx) : car.heading
    mine.spin = { time: spinFor, way: (steer || car.turn) < 0 ? -1 : 1, speed, going, askew: turned(car.heading - going) }
    mine.rest = spinFor + spinRest
    events.push([slot, why])
  }

  function honk({ slot, car }: Driver, mine: Held, drivers: readonly Driver[]) {
    mine.blast = hornFor
    for (const other of drivers) {
      const { phase, x, y, z } = other.car
      if (other.slot === slot || phase !== 'surface' && phase !== 'landed') continue
      if (Math.abs(z - car.z) < hornHigh && Math.hypot(x - car.x, y - car.y) < hornReach) loseGrip(other, 'honked')
    }
  }

  /** Turns a car that has lost its grip round once, quickly at first. Its tyres hold nothing meanwhile, so it slides on, its driver able to bend its
   *  way only a little, and comes out facing the way it is going. */
  function spinOut({ car, steer = 0 }: Driver, mine: Held) {
    mine.rest = Math.max(0, mine.rest - fixedStep)
    const { spin } = mine
    if (!spin) return
    if (car.phase !== 'surface' && car.phase !== 'landed') {
      mine.spin = undefined
      return
    }
    spin.time = Math.max(0, spin.time - fixedStep)
    const left = spin.time / spinFor
    car.tyres = wheels.map(() => ({ kind: 'oil' as const, amount: 1 }))
    // A car going round loses speed to its own drag and steering. It keeps most here, unless it has hit something.
    const speed = Math.hypot(car.vx, car.vy)
    if (speed > 20 && spin.speed - speed < 30) {
      const kept = Math.min(spin.speed, Math.max(speed, spin.speed * Math.exp(-spinDrag * fixedStep))) / speed
      car.vx *= kept
      car.vy *= kept
    }
    spin.speed = Math.hypot(car.vx, car.vy)
    if (spin.speed > 20) spin.going = Math.atan2(car.vy, car.vx)
    const bend = steer * spinSteer * fixedStep, cos = Math.cos(bend), sin = Math.sin(bend)
    ;[car.vx, car.vy] = [car.vx * cos - car.vy * sin, car.vx * sin + car.vy * cos]
    car.heading = spin.going + spin.askew * left + spin.way * 2 * Math.PI * (1 - left ** 1.7)
    car.slide = 1 // Black marks, smoke and a squeal.
    if (!spin.time) mine.spin = undefined
  }

  const on = ({ line }: Slick, { x, y, z }: GarageCar) => {
    for (let i = 0; i < line.length; i += 3) {
      const ax = line[i], ay = line[i + 1], az = line[i + 2]
      if (Math.abs(z - az) > 10) continue
      const dx = i + 3 < line.length ? line[i + 3] - ax : 0, dy = i + 3 < line.length ? line[i + 4] - ay : 0, long = Math.hypot(dx, dy)
      const t = long && long <= slickBreak ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long ** 2)) : 0
      if (Math.hypot(x - ax - dx * t, y - ay - dy * t) <= slickReach) return true
    }
    return false
  }

  /** Is any part of the car on the ring round a spot? */
  function touches(car: GarageCar, spot: CapsuleSpot) {
    const dx = spot.x - car.x, dy = spot.y - car.y
    if (Math.hypot(dx, dy) > pickRing + 40) return false
    const { halfX, halfY } = carBody(car), cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - halfY)) <= pickRing
  }

  /** After every car has moved in a step of the race. */
  function step(drivers: readonly Driver[]) {
    for (const spot of spots) if (spot.back > 0) spot.back = Math.max(0, spot.back - fixedStep)
    for (let i = slicks.length - 1; i >= 0; i--) if ((slicks[i].left -= fixedStep) <= 0) slicks.splice(i, 1)
    for (const driver of drivers) {
      const { slot, car } = driver, mine = held.get(slot)
      if (mine) {
        // One press uses one load: the one asked for, or the newest. A button held down since before it was taken does nothing.
        const wants = driver.use === true ? mine.loads[0] : driver.use
        const next = wants && driver.use !== mine.pressed && (car.phase === 'surface' || car.phase === 'landed') && mine.loads.includes(wants) ? wants : undefined
        if (next) mine.loads = mine.loads.filter(load => load !== next)
        // Whatever it is, using it shakes off what has hold of the car: the Beach's jellyfish.
        if (next && car.caught) car.fends = true
        if (next === 'jets') takeOff(driver, mine)
        else if (next === 'horn') honk(driver, mine, drivers)
        else if (next === 'slick') {
          const slick: Slick = { line: [], left: slickFor, owner: slot, through: new Set() }
          slicks.push(slick)
          mine.pouring = { slick, road: slickLength, time: pourFor, x: car.x - Math.cos(car.heading) * slickBehind, y: car.y - Math.sin(car.heading) * slickBehind }
        }
        mine.pressed = driver.use
        fly(driver, mine)
        pour(driver, mine)
        spinOut(driver, mine)
        if (!next) mine.blast = Math.max(0, mine.blast - fixedStep)
        mine.boosting = !!driver.boost && !!car.supercharge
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
        if (spot.back || Math.abs(car.z - spot.z) > 14 || !touches(car, spot)) continue
        spot.back = comesBack
        take(driver, spot.kind)
      }
      for (const slick of slicks) {
        // A driver's own oil lets them drive clear of it first.
        if (slick.through.has(slot) || held.get(slot)?.rest || slick.owner === slot && slick.left > slickFor - ownOil) continue
        if (!on(slick, car)) continue
        slick.through.add(slot)
        loseGrip(driver, 'oiled')
      }
    }
  }

  /** For the next picture of the race. Events are told once. */
  function motion(): PowerUpMotion {
    const told = events
    events = []
    const carried = [...held].filter(([, { caught, loads, pouring, jets, boosting, blast, car }]) => caught || loads.length || pouring || jets || boosting || blast || car.supercharge)
    return {
      spots: spots.map(spot => spot.sample),
      ready: spots.reduce((bits, spot, i) => spot.back ? bits : bits | 1 << i, 0),
      holds: spots.map(spot => powerUpKinds.indexOf(spot.kind)),
      ...(slicks.length && { slicks: slicks.map(({ owner, left, line }) => [owner, Math.ceil(left), [...line]] as [number, number, number[]]) }),
      ...(carried.length && { held: Object.fromEntries(carried.map(([slot, { caught, loads, pouring, jets, boosting, blast, car }]) => [slot, [caught ? 1 : 0, packLoads(loads),
        (pouring ? 1 : 0) + (jets && jets.time < jetsFor ? 2 : 0) + (boosting ? 4 : 0) + (blast ? 8 : 0),
        ...(car.supercharge ? [Math.ceil(car.supercharge * 10) / 10] : [])] as [0 | 1, number, number, number?]])) }),
      ...(told.length && { events: told }),
    }
  }

  /** What waits for a driver's press, the newest first. */
  const carries = (slot: number): readonly CarriedKind[] => held.get(slot)?.loads ?? []
  return { step, motion, spots, carries }
}
