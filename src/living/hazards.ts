// What gets in the way in the Living Room. art/living/build-living.mjs places it all. Everything runs off one clock that repeats
// every `livingCycle` seconds; only where the next ember and the next book land is chance, and those stand in the same `clock`, a few
// plain numbers, so that a room's server can decide them for everyone.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { knockOff } from '../garage/gym.ts'
import { boxOverlap, carBody, noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld, LooseProp } from '../garage/garage-physics.ts'
import { planTumble, restingLift } from '../garage/tumble.ts'

type Spot = { x: number; y: number; z: number }
type Patch = Spot & { halfX: number; halfY: number }
export type LivingHazards = {
  /** Its round is `path`, corner to corner, each corner rounded by `turn`. */
  vacuum: { path: [number, number][]; radius: number; high: number; turn: number }
  /** `from` is the fire, `spots` everywhere an ember may land. */
  embers: { from: Spot; radius: number; spots: Spot[] }
  /** Each book lands flat at its spot, having come off the shelf that is `from` high; `shelf` is where the bookcase's front is. */
  books: { halfX: number; halfY: number; high: number; shelf: number; spots: (Spot & { from: number })[] }
  /** `aim` is where on the plank to the sofa it throws a car, `way` the heading it sets it down with, `hinge` the x of the chair's front, and `nose` the y where its
   *  sloping edge begins. */
  footrest: Patch & { aim: Spot; way: number; hinge: number; nose: number }
  /** White keys from x on, each `key` wide. */
  piano: { x: number; y0: number; y1: number; z: number; key: number; keys: number }
  speaker: Patch
  record: Spot & { radius: number; arm: Spot; needle: Spot }
  clock: Spot
}
/** Which of its spots the ember is at in this turn and where it was in the one before, and the same for the book: -1 for nowhere.
 *  `rest` is how many seconds ago a car set off the footrest, and `restReady` when it lies ready for the next. */
export type LivingClock = { time: number; embers: [now: number, was: number]; books: [now: number, was: number]; rest: number
  /** The vacuum is off, and out of the way: only in the campaign. */
  parked?: boolean }

/** Everything on the clock fits into this many seconds a whole number of times. */
export const livingCycle = 24
const gravity = 1250
const part = (time: number, every: number, late = 0) => ((time - late) % every + every) % every
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
/** 0 before `from`, then up to 1 at `to`. */
const rise = (t: number, from: number, to: number) => clamp((t - from) / (to - from))

// ---------------------------------------------------------------- where everything is at a moment
/** The vacuum's round as straight runs and quarter turns, and how long it is. */
function roundOf({ path, turn }: LivingHazards['vacuum']) {
  const n = path.length, legs: { x: number; y: number; ux: number; uy: number; long: number; arc?: { cx: number; cy: number; from: number; by: number } }[] = []
  for (let i = 0; i < n; i++) {
    const a = path[i], b = path[(i + 1) % n], c = path[(i + 2) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l
    const m = Math.hypot(c[0] - b[0], c[1] - b[1]), vx = (c[0] - b[0]) / m, vy = (c[1] - b[1]) / m, by = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    legs.push({ x: a[0] + ux * turn, y: a[1] + uy * turn, ux, uy, long: l - 2 * turn })
    // The turn at b: its middle lies beside both runs.
    const side = Math.sign(by), sx = b[0] - ux * turn, sy = b[1] - uy * turn, cx = sx - uy * side * turn, cy = sy + ux * side * turn
    legs.push({ x: sx, y: sy, ux, uy, long: Math.abs(by) * turn, arc: { cx, cy, from: Math.atan2(sy - cy, sx - cx), by } })
  }
  return { legs, long: legs.reduce((sum, leg) => sum + leg.long, 0) }
}
const rounds = new WeakMap<LivingHazards['vacuum'], ReturnType<typeof roundOf>>()
/** The robot vacuum: where it is, which way it faces and how fast it goes. It never stops, and never changes its round. */
export function vacuumAt(spec: LivingHazards['vacuum'], time: number, parked = false) {
  // Off for once, clear of the road, for the campaign's tune.
  if (parked) return { x: (spec.path[0][0] + spec.path[3][0]) / 2, y: spec.path[0][1], heading: Math.PI, vx: 0, vy: 0 }
  const round = rounds.get(spec) ?? roundOf(spec)
  rounds.set(spec, round)
  const speed = round.long / livingCycle
  let left = part(time, livingCycle) * speed
  for (const leg of round.legs) {
    if (left > leg.long) { left -= leg.long; continue }
    if (!leg.arc) return { x: leg.x + leg.ux * left, y: leg.y + leg.uy * left, heading: Math.atan2(leg.uy, leg.ux), vx: leg.ux * speed, vy: leg.uy * speed }
    const { cx, cy, from, by } = leg.arc, a = from + by * left / leg.long, heading = Math.atan2(leg.uy, leg.ux) + by * left / leg.long
    return { x: cx + spec.turn * Math.cos(a), y: cy + spec.turn * Math.sin(a), heading, vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed }
  }
  const [first] = round.legs
  return { x: first.x, y: first.y, heading: Math.atan2(first.uy, first.ux), vx: first.ux * speed, vy: first.uy * speed }
}
export const emberEvery = 3
const emberFlares = .8, emberFlies = .45, emberGlows = 1.45
/** The fire's turn: it flares, spits an ember, and that glows on the hearth for a while. `flare` and `glow` are 0 to 1; `fly` is how
 *  far the ember is on its way, or 1 once it has landed; `since` is how many seconds ago that was (before it, less than 0); `hot` says
 *  whether it still burns whoever touches it. */
export function emberAt(time: number) {
  const t = part(time, emberEvery), landed = emberFlares + emberFlies
  return { flare: Math.min(rise(t, 0, emberFlares * .8), 1 - rise(t, landed, landed + .5)), fly: rise(t, emberFlares, landed), out: t >= emberFlares, since: t - landed,
    hot: t >= landed && t < landed + emberGlows, glow: t < landed ? 0 : 1 - smooth((t - landed - emberGlows * .6) / (emberEvery - landed - emberGlows * .6)) }
}
/** Where an ember is on its way from the fire to its spot: a low arc. */
export function emberWay({ from }: LivingHazards['embers'], to: Spot, fly: number) {
  return { x: from.x + (to.x - from.x) * fly, y: from.y + (to.y - from.y) * fly, z: from.z + (to.z - from.z) * fly + 4 * fly * (1 - fly) * 70 }
}
export const bookEvery = 4
const bookSlides = 1.3, bookFalls = .32
/** A book's turn: it works its way out of its shelf (`out`, 0 to 1), drops (`fall`, 0 to 1) and lies in the road until the next one's
 *  turn. `landing` is the moment it comes down; `lies` says whether it is in the way. */
export function bookAt(time: number) {
  const t = part(time, bookEvery)
  return { out: smooth(t / bookSlides), fall: rise(t, bookSlides, bookSlides + bookFalls), lies: t >= bookSlides + bookFalls, since: t - bookSlides - bookFalls }
}
/** Where a book is in the air: out over the shelf's edge, then down, turning over once. */
export function bookWay({ shelf, high }: LivingHazards['books'], to: Spot & { from: number }, { out, fall }: { out: number; fall: number }) {
  const drop = fall * fall
  return { x: to.x, y: shelf + 30 * out + (to.y - shelf - 30) * fall, z: to.from + (to.z - to.from) * drop, turn: fall * Math.PI, high }
}
const apartBy = 230
/** Where the next ember or book lands: anywhere but near the last one, so that nobody can tell. */
export function nextSpot(spots: Spot[], now: number, random = Math.random) {
  const from = spots[now] ?? spots[0], far = spots.flatMap((s, i) => i === now || Math.hypot(s.x - from.x, s.y - from.y) < apartBy ? [] : [i])
  return far[Math.floor(random() * far.length)] ?? (now + 1) % spots.length
}
export const restGoes = .5, restReady = 1.8
/** The footrest, so long after a car drove on to it: it gives under the weight and its catch goes (`give`, 0 to 1), and half a second later
 *  its spring. `up` is how far it has swung up off the rug, 1 at the top of its kick. Then it folds down again, ready for the next. */
export function footrestAt(rest: number) {
  const since = rest - restGoes
  return { give: since < 0 ? rise(rest, 0, .12) : 0, up: since < 0 ? 0 : Math.min(rise(since, 0, .09), 1 - smooth((since - .35) / .6)) }
}
export const bassEvery = 8, beat = .5
const bassFrom = 2, bassTo = 6
/** The speaker: its lights climb for a second, then the bass thumps twice a second for four. `thump` is 1 at each and dies away. */
export function bassAt(time: number) {
  const t = part(time, bassEvery), on = t >= bassFrom && t < bassTo
  return { lights: on ? 1 : rise(t, bassFrom - 1, bassFrom), on, thump: on ? Math.exp(-part(t - bassFrom, beat) * 9) : 0, count: on ? Math.floor((t - bassFrom) / beat) : -1 }
}
/** How fast the record turns, in radians a second: a whole number of turns in a cycle, so that it never jumps. Seen from above it turns
 *  the way that carries a car on a driver's left onwards. */
export const recordTurns = 2 * Math.PI * 7 / livingCycle
/** The grandfather clock's pendulum: its angle, one swing a second. */
export const pendulumAt = (time: number) => .11 * Math.sin(Math.PI * time)
export const restingClock = (): LivingClock => ({ time: 0, embers: [0, -1], books: [0, -1], rest: restReady })

// ---------------------------------------------------------------- what they do to cars
const vacuumKeeps = .9                          // of a car's speed, each time the vacuum's bumper meets it
const emberHop = 150, emberCrawl = 110          // units/s: how high a burnt tyre makes a car jump, and what is left of its speed
const cushionDrag = 1.5, cushionCrawl = 250     // 1/s, down to this speed: a seat cushion gives under the wheels
const restDrag = 7, restCrawl = 90              // 1/s, down to this speed: the pad is soft, and holds a car until the spring goes
const restHigh = 150                            // how far over the plank the footrest throws a car
const settles = 230                             // units/s: what a thrown car lands with, towards the sofa
const drops = 60                                // the last of its fall is straight down on the plank
const across = .2                              // and the same for how far along it the car stood: the plank is narrow
const spread = .6                               // of how far a car stood from the middle of the footrest, it lands from the middle of the aim
const bassHop = 85, bassAside = 46              // units/s, up and across, at every thump
const carries = .45                             // how much of the record's turning the tyres take on
// Popcorn and wool give: a car keeps this share of the speed that hitting one would have cost it.
const gives: Record<string, number> = { Popcorn: .94, Wool: .82 }
/** What a car may be thrown off: slopes that are solid from above. */
const slopes = ['ramp', 'pillow', 'sleeve']

const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: Spot, p: Patch, more = 0) => Math.abs(car.z - p.z) < 8 && Math.abs(car.x - p.x) < p.halfX + more && Math.abs(car.y - p.y) < p.halfY + more
/** How far something round is from a car's body. */
function apart(car: GarageCar, x: number, y: number) {
  const dx = x - car.x, dy = y - car.y, cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - carHalfLength), Math.max(0, Math.abs(dy * cos - dx * sin) - carHalfWidth))
}
function hop(car: GarageCar, speed: number, kind: string) {
  clearDrift(car)
  Object.assign(car, { phase: 'jump', vz: speed, pitchAtTakeoff: car.pitch, airborneFor: 0, launchKind: kind, peak: car.z })
}
/** Slows a car towards a speed, never below it. */
function drag(car: GarageCar, rate: number, crawl: number) {
  const speed = Math.hypot(car.vx, car.vy)
  if (speed <= crawl) return
  const left = Math.max(crawl / speed, Math.exp(-rate * fixedStep))
  car.vx *= left
  car.vy *= left
}
/** A book has come down on it: up it goes, and tumbles, like any crash. */
function fling(car: GarageCar, from: Spot) {
  const away = Math.atan2(car.y - from.y, car.x - from.x)
  car.vx = .4 * car.vx + 70 * Math.cos(away)
  car.vy = .4 * car.vy + 70 * Math.sin(away)
  const tumble = planTumble(car, 380)
  clearDrift(car)
  car.phase = 'crashed'
  car.wreck = { ...tumble, clock: 0, fade: 1, angle: 0, from: { pitch: car.pitch, roll: car.roll, heading: car.heading } }
  car.vz = 110
  car.lift = restingLift(car, tumble.towards, 0)
}
/** Something solid that lies there, and will not move for a car. Says how hard they met. */
function shove(car: GarageCar, thing: Patch & { high: number }) {
  const hit = boxOverlap(carBody(car), { x: thing.x, y: thing.y, z0: thing.z, z1: thing.z + thing.high, cos: 1, sin: 0, halfX: thing.halfX, halfY: thing.halfY })
  if (!hit) return 0
  car.x += hit.nx * hit.depth
  car.y += hit.ny * hit.depth
  const speed = Math.min(0, car.vx * hit.nx + car.vy * hit.ny)
  car.vx -= 1.15 * speed * hit.nx
  car.vy -= 1.15 * speed * hit.ny
  return -speed
}
/** Which white key is under this spot, from the left, or nothing off the keys. */
export function keyUnder({ piano }: Pick<LivingHazards, 'piano'>, { x, y, z }: Spot) {
  if (Math.abs(z - piano.z) > 8 || y < piano.y0 || y > piano.y1) return
  const key = Math.floor((x - piano.x) / piano.key)
  return key >= 0 && key < piano.keys ? key : undefined
}

/** Steps the hazards, once the cars and the loose things have been stepped. */
export function livingHazards(spec: LivingHazards, world: Pick<GarageWorld, 'support'> & Partial<Pick<GarageWorld, 'hits'>>, props: LooseProp[] = [], random = Math.random) {
  const clock = restingClock(), { vacuum, embers, books, footrest, speaker, record } = spec
  const home = new Map(props.map(p => [p, { x: p.x, y: p.y, z0: p.z0, z1: p.z1, heading: p.heading, cos: p.cos, sin: p.sin }]))
  /** Where each car was a step ago and how fast it went, and how many times it had been put back on the road by then. */
  const last = new WeakMap<GarageCar, { x: number; y: number; z: number; vx: number; vy: number; recoveries?: number }>(), alone = new Map<LooseProp, number>()
  const squashy = props.flatMap(item => { const give = gives[item.name.split('.')[0]]; return give ? [{ item, give }] : [] })
  const had = new WeakMap<GarageCar, Map<string, number>>(), thrown = new WeakSet<GarageCar>()
  const drivers = new WeakMap<GarageCar, { readonly recoveries: number }>()
  /** Every driver is made known here, or a car that is put back on the road would go on from what it was doing before: landing from the
   *  footrest's throw, or ploughing through the popcorn. */
  const follow = ({ state }: { state: { car: GarageCar; readonly recoveries: number } }) => { drivers.set(state.car, state) }
  const hit = (name: string, speed: number, car: GarageCar) => { if (world.hits && speed > 0) noteHit({ hits: world.hits }, name, speed, car) }
  /** Has this car not had this within the last while? Notes it down if so. */
  function once(car: GarageCar, what: string, again: number) {
    const mine = had.get(car) ?? new Map<string, number>()
    had.set(car, mine)
    if ((mine.get(what) ?? 0) > 0) return false
    mine.set(what, again)
    return true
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
    const before = clock.time, set = clock.rest, fallen = bookAt(before).lies, beats = bassAt(before).count
    // On the exact step each time, so that a turn's end is never shown as the next one's start.
    clock.time = Math.round((before + fixedStep) / fixedStep) * fixedStep % livingCycle
    const { time } = clock
    if (Math.floor(time / emberEvery) !== Math.floor(before / emberEvery)) clock.embers = [nextSpot(embers.spots, clock.embers[0], random), clock.embers[0]]
    if (Math.floor(time / bookEvery) !== Math.floor(before / bookEvery)) clock.books = [nextSpot(books.spots, clock.books[0], random), clock.books[0]]
    const robot = vacuumAt(vacuum, time, clock.parked), ember = emberAt(time), coal = embers.spots[clock.embers[0]], book = bookAt(time), lying = { ...books.spots[clock.books[0]], halfX: books.halfX, halfY: books.halfY, high: books.high }
    const landed = book.lies && !fallen, sprung = set < restGoes && set + fixedStep >= restGoes, thump = bassAt(time), thumped = thump.count >= 0 && thump.count !== beats
    clock.rest = Math.min(restReady, set + fixedStep)
    tidy(cars)
    for (const car of cars) {
      const mine = had.get(car)
      if (mine) for (const [what, left] of mine) mine.set(what, left - fixedStep)
      const { recoveries } = drivers.get(car) ?? {}, before = last.get(car), was = before?.recoveries === recoveries ? before : undefined
      if (!was) thrown.delete(car)
      if (car.phase !== 'crashed') act(car, was)
      else thrown.delete(car)
      last.set(car, { x: car.x, y: car.y, z: car.z, vx: car.vx, vy: car.vy, recoveries })
    }
    // Whoever drives on to the footrest sets it off.
    if (clock.rest >= restReady && cars.some(car => onGround(car) && within(car, footrest, -14))) clock.rest = 0

    function act(car: GarageCar, was?: { x: number; y: number; z: number; vx: number; vy: number }) {
      if (was && !onGround(car)) holdUp(car, was)
      // What is soft is knocked away and hardly slows a car.
      if (was) for (const { item, give } of squashy) {
        if (item.fallen || !(item.vx || item.vy) || Math.hypot(item.x - car.x, item.y - car.y) > Math.max(34, 27 + item.halfX) || car.vx * was.vx + car.vy * was.vy > was.vx * was.vx + was.vy * was.vy - 1) continue
        car.vx += (was.vx - car.vx) * give
        car.vy += (was.vy - car.vy) * give
      }
      // The vacuum goes its way whoever is there: a car is pushed along in front of it, or aside.
      if (car.z < vacuum.high) {
        const met = knockOff(car, { ...robot, radius: vacuum.radius })
        if (met) {
          car.x += met.nx * met.depth
          car.y += met.ny * met.depth
          if (met.knock > 40) {
            car.vx *= vacuumKeeps
            car.vy *= vacuumKeeps
          }
          hit('Vacuum', met.knock, car)
        }
      }
      // Under a book as it lands is a crash; lying there it is a low wall across half the road.
      if (car.z < lying.z + 2 * lying.high + 20) {
        if (landed && boxOverlap(carBody(car), { x: lying.x, y: lying.y, z0: lying.z, z1: lying.z + lying.high, cos: 1, sin: 0, halfX: lying.halfX, halfY: lying.halfY })) {
          hit('Book', 300, car)
          return fling(car, lying)
        }
        if (book.lies) hit('Book', shove(car, lying), car)
      }
      if (thrown.has(car) && (onGround(car) || car.vz < 0 && car.z < footrest.aim.z + drops)) {
        // Over the plank it stops flying across, and comes down along it: whoever drives there is nudged on, not knocked off its side.
        // It keeps some speed towards the sofa, so that it only has to drive on.
        if (onGround(car)) thrown.delete(car)
        Object.assign(car, { vx: settles * Math.cos(footrest.way), vy: settles * Math.sin(footrest.way), heading: footrest.way })
      }
      if (!onGround(car)) return
      // The footrest throws whoever is on it to the plank. One that is only half on it is tipped off, back towards the road.
      if (sprung && within(car, footrest, 10)) return kick(car)
      // A glowing ember: the tyres will not stay on it.
      if (ember.hot && Math.abs(car.z - coal.z) < 14 && apart(car, coal.x, coal.y) < embers.radius && once(car, 'ember', 1.2)) {
        drag(car, 60, emberCrawl)
        car.heading += (car.y > coal.y ? .22 : -.22) * Math.sign(car.x - coal.x || 1)
        hit('Ember', 120, car)
        return hop(car, emberHop, 'ember')
      }
      const under = world.support(car.x, car.y, car.z)
      if (under?.kind === 'cushion' || under?.kind === 'pillow') drag(car, cushionDrag, cushionCrawl)
      if (within(car, footrest)) drag(car, restDrag, restCrawl)
      if (under?.kind === 'vinyl') {
        // The record goes round under the car, and takes it along: forwards on the wall's side, backwards on the other.
        const dx = car.x - record.x, dy = car.y - record.y, turn = recordTurns * carries * fixedStep
        car.x -= dy * turn
        car.y += dx * turn
        car.heading += .6 * turn
      }
      if (thumped && under?.kind === 'speaker') {
        // Each thump lifts it, and shakes it a little to one side and then the other.
        const aside = (thump.count % 2 ? 1 : -1) * bassAside
        car.vx -= Math.sin(car.heading) * aside
        car.vy += Math.cos(car.heading) * aside
        hit('Speaker', 60, car)
        hop(car, bassHop, 'speaker')
      }
    }
  }

  /** Slopes are solid from above, whichever way a car comes down on one: one that drops slower than the slope rises lands on it. */
  function holdUp(car: GarageCar, was: Spot) {
    const slope = world.support(car.x, car.y, car.z, 40)
    if (!slope || !slopes.includes(slope.kind) || slope.height <= car.z) return
    const before = slope.height - slope.gx * (car.x - was.x) - slope.gy * (car.y - was.y)
    if (was.z < before - .5 || Math.hypot(car.x - was.x, car.y - was.y) > 20) return
    clearDrift(car)
    Object.assign(car, { z: slope.height, vz: 0, phase: 'landed', peak: slope.height })
  }

  function kick(car: GarageCar) {
    const { aim } = footrest, whole = within(car, { ...footrest, halfX: footrest.halfX - 4, halfY: footrest.halfY - 4 })
    hit('Footrest', 200, car)
    hop(car, 0, 'footrest')
    if (!whole) {
      car.vz = 230
      car.vx = (car.x < footrest.x ? -1 : 1) * 60
      car.vy = 150
      return
    }
    // As high as it takes to come down on the seat from above, whatever speed it came with.
    const top = aim.z - car.z + restHigh, down = Math.sqrt(2 * (restHigh - drops) / gravity)
    car.vz = Math.sqrt(2 * gravity * top)
    const time = car.vz / gravity + down
    // Two that stood side by side come down one behind the other along the plank, as far apart as they were.
    car.vx = (aim.x + across * (car.y - footrest.y) - car.x) / time
    car.vy = (aim.y + spread * (car.x - footrest.x) - car.y) / time
    car.heading = footrest.way
    thrown.add(car)
  }
  /** As a new round finds it: nothing that cars have changed is left. The clock runs on. */
  function settle() {
    for (const [item, place] of home) Object.assign(item, place, { vx: 0, vy: 0, vz: 0, spin: 0, fallen: false })
    clock.rest = restReady
  }
  return { clock, step, settle, follow }
}

/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again. */
export function hazardFree({ vacuum, embers, books, footrest, speaker, record }: LivingHazards, car: Spot) {
  const by = 30, near = (p: Patch) => Math.abs(car.z - p.z) < 60 && Math.abs(car.x - p.x) < p.halfX + by && Math.abs(car.y - p.y) < p.halfY + by
  const beside = ([ax, ay]: [number, number], [bx, by]: [number, number]) => { const t = clamp(((car.x - ax) * (bx - ax) + (car.y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)); return Math.hypot(car.x - ax - (bx - ax) * t, car.y - ay - (by - ay) * t) }
  if (car.z < 60 && vacuum.path.some((a, i) => beside(a, vacuum.path[(i + 1) % vacuum.path.length]) < vacuum.radius + carHalfLength + 3 * by)) return false
  if (embers.spots.some(s => Math.abs(car.z - s.z) < 40 && Math.hypot(car.x - s.x, car.y - s.y) < embers.radius + carHalfLength + by)) return false
  if (books.spots.some(s => near({ ...s, halfX: books.halfX + carHalfLength, halfY: books.halfY + carHalfLength }))) return false
  return !(near(footrest) || near(speaker) || Math.abs(car.z - record.z) < 60 && Math.hypot(car.x - record.x, car.y - record.y) < record.radius + by)
}
