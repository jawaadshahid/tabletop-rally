// What gets in the way in the Supermarket. art/supermarket/build-supermarket.mjs places it all. Everything runs off one clock that
// repeats every `shopCycle` seconds; only which freezer lid slides open next is chance, and that stands in the same `clock`, two plain
// numbers, so that a room's server can decide it for everyone.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { fixedStep } from '../driving.ts'
import { knockOff } from '../garage/gym.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld, LooseProp, Support } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number; z: number }
type Patch = Spot & { halfX: number; halfY: number }
export type SupermarketHazards = {
  /** It rolls along y between y0 and y1, facing the way in. Its wheels are `halfLong` and `halfWide` from its middle, and whatever is
   *  lower than `high` passes under its basket. */
  trolley: { x: number; y0: number; y1: number; halfLong: number; halfWide: number; wheel: number; sway: number; high: number }
  /** Each orange drops from `from` high at x0 and rolls to x1 along one of `lanes`, which are y's. */
  oranges: { x0: number; x1: number; z: number; from: number; radius: number; lanes: number[] }
  /** Two rows of `bays` lids, each `long` by `deep`, the first with its corner at (x, y); `rail` is the bar between the rows. A lid
   *  slides `slide` along x to open, and what is under it is `floor` high. */
  lids: { x: number; y: number; z: number; long: number; deep: number; rail: number; bays: number; slide: number; floor: number }
  /** `items` ride the belt: `at` is how far along each starts and `side` how far to a driver's left of the middle. */
  belt: Patch & { speed: number; items: { at: number; side: number; radius: number }[] }
  scanner: Patch
  lamp: Spot
  milk: Patch
  jam: Patch
  /** The sprays over the fruit, and the `floor` that they wet. */
  mist: Patch & { floor: Patch }
  /** Along the foot of the freezers' doors. */
  cold: { x0: number; x1: number; y: number; z: number }
}
/** Which lid is having its turn, and which had the turn before: -1 for none. */
export type SupermarketClock = { time: number; lids: [now: number, was: number] }

/** Everything on the clock fits into this many seconds a whole number of times. */
export const shopCycle = 24
const part = (time: number, every: number, late = 0) => ((time - late) % every + every) % every
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
/** 0 before `from`, then up to 1 at `to`. */
const rise = (t: number, from: number, to: number) => clamp((t - from) / (to - from))

// ---------------------------------------------------------------- where everything is at a moment
export const trolleyEvery = 12
/** The runaway trolley: where its middle is, which way it faces and how fast it goes. It rolls down the floor's fall to the front
 *  of the shop, bumps the kerb there, and is drawn back up again, one wheel wobbling all the way. */
export function trolleyAt(spec: SupermarketHazards['trolley'], time: number) {
  const t = part(time, trolleyEvery) / trolleyEvery, turn = 2 * Math.PI * t, long = spec.y1 - spec.y0
  const y = spec.y0 + long * (.5 - .5 * Math.cos(turn)), vy = long * .5 * Math.sin(turn) * 2 * Math.PI / trolleyEvery
  const wobble = 2 * Math.PI * 4 * t, x = spec.x + spec.sway * Math.sin(wobble), vx = spec.sway * Math.cos(wobble) * 2 * Math.PI * 4 / trolleyEvery
  return { x, y, vx, vy, heading: Math.PI / 2 + .07 * Math.sin(wobble + 1), wheel: .5 * Math.sin(wobble * 3) }
}
/** Its four wheels, where they touch the floor. */
export function trolleyWheels(spec: SupermarketHazards['trolley'], at: ReturnType<typeof trolleyAt>) {
  const cos = Math.cos(at.heading), sin = Math.sin(at.heading)
  return [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => ({ x: at.x + a * spec.halfLong * cos - b * spec.halfWide * sin, y: at.y + a * spec.halfLong * sin + b * spec.halfWide * cos, vx: at.vx, vy: at.vy, radius: spec.wheel }))
}
export const orangeEvery = 6
const orangeWarns = 1, orangeGap = .5, orangeFalls = .28, orangeRolls = 2.3, orangeComes = .45
/** Which lane each orange of a volley takes: a different order every volley, the same for everyone. */
const orders = [[0, 2, 1, 3], [3, 1, 2, 0], [1, 3, 0, 2], [2, 0, 3, 1]]
/** The oranges' turn: the pile shakes (`warn`, 0 to 1), then one after another they drop off the rack and roll across the road. Each
 *  is given where it is, or nothing while it waits on the pile or has gone. */
export function orangesAt(spec: SupermarketHazards['oranges'], time: number) {
  const t = part(time, orangeEvery), volley = Math.floor(part(time, shopCycle) / orangeEvery), order = orders[volley % orders.length]
  const rolling = spec.lanes.map((_, i) => {
    const since = t - orangeWarns - i * orangeGap, lane = spec.lanes[order[i % order.length]]
    if (since < 0 || since > orangeFalls + orangeRolls) return
    const fall = clamp(since / orangeFalls), roll = clamp((since - orangeFalls) / orangeRolls), speed = (spec.x1 - spec.x0 - 20) / orangeRolls
    // Off the rack's lip and down, then away across the floor, slowing; it shrinks to nothing where the next shopper's foot would find it.
    const eased = 1 - (1 - roll) * (1 - roll) * .45 - roll * .55 * (1 - roll)
    return { x: spec.x0 + 20 * fall + (spec.x1 - spec.x0 - 20) * roll * (1.45 - .45 * roll), y: lane, z: spec.z + spec.from * (1 - fall * fall), vx: speed * (1.45 - .9 * roll), vy: 0,
      turned: (20 * fall + (spec.x1 - spec.x0 - 20) * roll * (1.45 - .45 * roll)) / spec.radius, left: 1 - smooth((roll - .86) / .14), eased }
  })
  // While it is still on the rack it can only be seen: it comes over the front of the tray from the fruit behind.
  const coming = spec.lanes.map((_, i) => {
    const near = clamp(1 + (t - orangeWarns - i * orangeGap) / orangeComes)
    return near > 0 && near < 1 ? { x: spec.x0 - 70 * (1 - near) ** 1.4, y: spec.lanes[order[i % order.length]], z: spec.z + spec.from + 34 * (1 - near) + 12 * Math.sin(Math.PI * near), turned: -70 * (1 - near) / spec.radius } : undefined
  })
  // The stripes stay until the last has gone by.
  const last = orangeWarns + (spec.lanes.length - 1) * orangeGap + orangeFalls + orangeRolls * .5
  return { warn: Math.min(rise(t, 0, orangeWarns * .7), 1 - rise(t, last, last + .4)), rolling, coming }
}
export const lidEvery = 4
const lidWarns = 1.1, lidSlides = .45, lidShuts = 3.3
/** A lid's turn: it rattles and lets out cold (`warn`, 0 to 1), slides open (`open`, 0 to 1), and shuts again before the next one's. */
export function lidAt(time: number) {
  const t = part(time, lidEvery)
  return { warn: rise(t, 0, lidWarns), open: Math.min(smooth((t - lidWarns) / lidSlides), 1 - smooth((t - lidShuts) / lidSlides)), since: t }
}
/** Where a lid lies shut: lids count along the back row and then along the front one. */
export function lidPlace({ x, y, z, long, deep, rail, bays }: SupermarketHazards['lids'], which: number) {
  const bay = which % bays, row = Math.floor(which / bays)
  return { x: x + (bay + .5) * long, y: y + deep / 2 + row * (deep + rail), z, halfX: long / 2, halfY: deep / 2, way: bay === bays - 1 ? -1 : 1 }
}
/** Is this spot over the hole that an open lid has left? */
export function overHole(spec: SupermarketHazards['lids'], which: number, open: number, x: number, y: number) {
  if (which < 0 || open <= 0) return false
  const lid = lidPlace(spec, which), moved = lid.way * spec.slide * open
  if (Math.abs(y - lid.y) > lid.halfY || Math.abs(x - lid.x) > lid.halfX) return false
  return Math.abs(x - lid.x - moved) > lid.halfX
}
/** The next lid to open: any but the last, so that nobody can tell. */
export function nextLid(spec: SupermarketHazards['lids'], now: number, random = Math.random) {
  const all = 2 * spec.bays, pick = Math.floor(random() * (all - 1))
  return now < 0 ? Math.floor(random() * all) : pick >= now ? pick + 1 : pick
}
/** How fast the belt runs: as near to its `speed` as brings its shopping round a whole number of times in a cycle, so nothing jumps. */
export const beltSpeed = ({ halfX, speed }: SupermarketHazards['belt']) => Math.max(1, Math.round(speed * shopCycle / (2 * halfX))) * 2 * halfX / shopCycle
/** The shopping on the belt: where each thing is. At the till's end it is scanned and gone, and the next comes on at the other. */
export function beltAt(spec: SupermarketHazards['belt'], time: number) {
  const long = 2 * spec.halfX, speed = beltSpeed(spec), moved = part(time, shopCycle) * speed
  return { speed, moved, items: spec.items.map(item => {
    const along = (item.at + moved) % long
    return { x: spec.x - spec.halfX + along, y: spec.y - item.side, z: spec.z, vx: speed, vy: 0, radius: item.radius, along: along / long, beeps: along / long > .93 }
  }) }
}
export const mistEvery = 8
const mistFrom = 5, mistTo = 7.4, dries = 2.2
/** The sprays over the fruit: they hiss for a moment (`warn`), spray (`on`, 0 to 1), and the floor in front stays `wet`, 1 to 0, a while after. */
export function mistAt(time: number) {
  const t = part(time, mistEvery), late = part(time, mistEvery, mistTo)
  return { warn: rise(t, mistFrom - .7, mistFrom) * (t < mistFrom ? 1 : 0), on: Math.min(rise(t, mistFrom, mistFrom + .3), 1 - rise(t, mistTo - .3, mistTo)),
    wet: t >= mistFrom + .4 && t < mistTo ? 1 : late < dries ? 1 - late / dries : 0 }
}
export const restingClock = (): SupermarketClock => ({ time: 0, lids: [0, -1] })

// ---------------------------------------------------------------- what they do to cars
const wheelKeeps = .88                          // of a car's speed, each time one of the trolley's wheels meets it
const orangeKeeps = .8
const lidGrip = .25, wetGrip = .5               // frosted glass, for steering only (see `ice`), and the floor under the sprays
const stickyDrag = 3.2, stickyCrawl = 150       // 1/s, down to this speed: jam on the tyres
const shoppingKeeps = .9

const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: { x: number; y: number }, p: Patch, more = 0) => Math.abs(car.x - p.x) < p.halfX + more && Math.abs(car.y - p.y) < p.halfY + more
/** Slows a car towards a speed, never below it. */
function drag(car: GarageCar, rate: number, crawl: number) {
  const speed = Math.hypot(car.vx, car.vy)
  if (speed <= crawl) return
  const left = Math.max(crawl / speed, Math.exp(-rate * fixedStep))
  car.vx *= left
  car.vy *= left
}

/** Steps the hazards, once the cars and the loose things have been stepped. It makes the freezers' lids and the wet floor part of
 *  the `world` it is given: where a lid has slid away there is only what is in the freezer to land on. */
export function supermarketHazards(spec: SupermarketHazards, world: Pick<GarageWorld, 'support'> & Partial<Pick<GarageWorld, 'hits'>>, props: LooseProp[] = [], random = Math.random) {
  const clock = restingClock(), { trolley, oranges, lids, belt, scanner, mist } = spec
  const home = new Map(props.map(p => [p, { x: p.x, y: p.y, z0: p.z0, z1: p.z1, heading: p.heading, cos: p.cos, sin: p.sin }]))
  const alone = new Map<LooseProp, number>(), had = new WeakMap<GarageCar, Map<string, number>>()
  const hit = (name: string, speed: number, car: GarageCar) => { if (world.hits && speed > 0) noteHit({ hits: world.hits }, name, speed, car) }
  /** Has this car not had this within the last while? Notes it down if so. */
  function once(car: GarageCar, what: string, again: number) {
    const mine = had.get(car) ?? new Map<string, number>()
    had.set(car, mine)
    if ((mine.get(what) ?? 0) > 0) return false
    mine.set(what, again)
    return true
  }
  const ground = world.support
  world.support = (x: number, y: number, z: number, reach?: number): Support | undefined => {
    const under = ground(x, y, z, reach)
    if (under?.kind === 'lid') {
      const [now] = clock.lids
      if (overHole(lids, now, lidAt(clock.time).open, x, y)) return ground(x, y, lids.floor + 1, 0)
      return { ...under, grip: lidGrip, ice: true }
    }
    if (under?.kind === 'floor' && within({ x, y }, mist.floor)) {
      const { wet } = mistAt(clock.time)
      if (wet > 0) return { ...under, grip: 1 - (1 - wetGrip) * wet }
    }
    return under
  }
  /** Loose things go back to their places once nobody has been near them, or their places, for a while. */
  function tidy(cars: GarageCar[]) {
    for (const [item, place] of home) {
      const moved = item.fallen || Math.hypot(item.x - place.x, item.y - place.y) > 3
      const near = cars.some(car => Math.hypot(car.x - place.x, car.y - place.y) < 420 || !item.fallen && Math.hypot(car.x - item.x, car.y - item.y) < 420)
      const time = moved && !near ? (alone.get(item) ?? 0) + fixedStep : 0
      alone.set(item, time)
      if (time > 3) Object.assign(item, place, { vx: 0, vy: 0, vz: 0, spin: 0, fallen: false })
    }
  }

  function step(cars: GarageCar[]) {
    const before = clock.time, wasOpen = lidAt(before).open
    // On the exact step each time, so that a turn's end is never shown as the next one's start.
    clock.time = Math.round((before + fixedStep) / fixedStep) * fixedStep % shopCycle
    const { time } = clock
    if (Math.floor(time / lidEvery) !== Math.floor(before / lidEvery)) clock.lids = [nextLid(lids, clock.lids[0], random), clock.lids[0]]
    const cart = trolleyAt(trolley, time), wheels = trolleyWheels(trolley, cart), fruit = orangesAt(oranges, time).rolling, shopping = beltAt(belt, time)
    const lid = lidAt(time), sliding = lidPlace(lids, clock.lids[0]), slid = sliding.way * lids.slide * (lid.open - wasOpen)
    tidy(cars)
    for (const car of cars) {
      const mine = had.get(car)
      if (mine) for (const [what, left] of mine) mine.set(what, left - fixedStep)
      if (car.phase === 'crashed') continue
      // The trolley's wheels: a car between them goes free, under the basket.
      if (car.z < trolley.high) for (const wheel of wheels) {
        const met = knockOff(car, wheel)
        if (!met) continue
        car.x += met.nx * met.depth
        car.y += met.ny * met.depth
        if (met.knock > 40) {
          car.vx *= wheelKeeps
          car.vy *= wheelKeeps
        }
        hit('Trolley wheel', met.knock, car)
      }
      // An orange bowls a car aside and rolls on.
      for (const orange of fruit) {
        if (!orange || orange.left < .5 || orange.z > car.z + 30 || car.z > oranges.z + 30) continue
        const met = knockOff(car, { ...orange, radius: oranges.radius })
        if (!met) continue
        car.x += met.nx * met.depth
        car.y += met.ny * met.depth
        if (met.knock > 40 && once(car, 'orange', .4)) {
          car.vx *= orangeKeeps
          car.vy *= orangeKeeps
        }
        hit('Orange', met.knock, car)
      }
      // The shopping on the belt is shoved aside by nothing: a car goes round it.
      if (Math.abs(car.z - belt.z) < 30) for (const item of shopping.items) {
        const met = knockOff(car, item)
        if (!met) continue
        car.x += met.nx * met.depth
        car.y += met.ny * met.depth
        if (met.knock > 40) {
          car.vx *= shoppingKeeps
          car.vy *= shoppingKeeps
        }
        hit('Shopping', met.knock, car)
      }
      if (!onGround(car)) continue
      const under = world.support(car.x, car.y, car.z)
      // The belt takes a car along with the shopping.
      if (under?.kind === 'belt') car.x += shopping.speed * fixedStep
      // A lid that slides takes whoever is on it along.
      if (under?.kind === 'lid' && slid && Math.abs(car.y - sliding.y) <= sliding.halfY && Math.abs(car.x - sliding.x - sliding.way * lids.slide * wasOpen) <= sliding.halfX) car.x += slid
      if (under?.kind === 'sticky') drag(car, stickyDrag, stickyCrawl)
      if (within(car, scanner) && Math.abs(car.z - scanner.z) < 12 && once(car, 'scan', .8)) hit('Scanner', 60, car)
    }
  }
  /** As a new round finds it: nothing that cars have changed is left. The clock runs on. */
  function settle() {
    for (const [item, place] of home) Object.assign(item, place, { vx: 0, vy: 0, vz: 0, spin: 0, fallen: false })
  }
  return { clock, step, settle }
}

/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again. */
export function hazardFree({ trolley, oranges, lids, belt }: SupermarketHazards, car: Spot) {
  const by = 30, reach = carHalfLength + by
  if (car.z < trolley.high && Math.abs(car.x - trolley.x) < trolley.halfWide + trolley.sway + trolley.wheel + reach && car.y > trolley.y0 - trolley.halfLong - reach && car.y < trolley.y1 + trolley.halfLong + reach) return false
  if (Math.abs(car.z - oranges.z) < 40 && car.x > oranges.x0 - reach && car.x < oranges.x1 + reach && oranges.lanes.some(y => Math.abs(car.y - y) < oranges.radius + carHalfWidth + by)) return false
  if (Math.abs(car.z - lids.z) < 60 && car.x > lids.x - by && car.x < lids.x + lids.bays * lids.long + by && car.y > lids.y - by && car.y < lids.y + 2 * lids.deep + lids.rail + by) return false
  return !(Math.abs(car.z - belt.z) < 60 && Math.abs(car.x - belt.x) < belt.halfX + by && Math.abs(car.y - belt.y) < belt.halfY + by)
}
