// What gets in the way in the Garden, and how its different grounds feel. art/garden/build-garden.mjs places it all. The sprinkler,
// ball, moles, ants, frog and pigeon run off one clock that repeats every `gardenCycle` seconds. What cars change (the ball's
// place, the seesaw's tilt, the bees) and where chance sends the mole stand in the same `clock`, a few plain numbers, so that a room's server can decide it for everyone.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { knockOff } from '../garage/gym.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageCourse, GarageWorld } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number; z: number }
export type GardenHazards = {
  sprinkler: Spot & { reach: number }
  /** `goal` is the mouth of the little goal: past its x and below its y the ball is in. */
  ball: { from: Spot; to: Spot; radius: number; goal: { x: number; y: number } }
  /** Everywhere on the lawn that a mole may come up. */
  moles: Spot[]
  /** The lines they cross the road along, from one hole in the wall to the other. */
  ants: { from: [number, number]; to: [number, number]; z: number }[]
  frog: { pads: [Spot, Spot]; land: [Spot, Spot]; z: number }
  /** `foot` is the end by the road, `far` where the other end is while that one is down, `aim` where a thrown car comes down. Its foot is
   *  wider than the rest: `mouth` is half its width there on a driver's left and right, and how far along it is as narrow as `half`. */
  seesaw: { foot: Spot; far: Spot; half: number; aim: Spot; mouth: [left: number, right: number, long: number] }
  trampoline: Spot & { halfX: number; halfY: number }
  /** They chase from one point of the road to another, but not under the netting: `inner` units and more to `side` of the middle. */
  bees: { hive: Spot; from: number; to: number; shelter: [number, number]; side: number; inner: number }
  /** The stretch of road the goal's net goes round. */
  net: { from: number; to: number; side: number }
}
export type BeeMood = 'home' | 'warn' | 'chase' | 'sting' | 'return'
export type GardenClock = {
  time: number
  /** How far the ball is off its usual path, how fast that changes, and how long ago it last went into the little goal. */
  ball: { x: number; y: number; vx: number; vy: number; scored: number }
  /** 1 with the seesaw's foot down by the road, 0 with its far end down. */
  tilt: number
  /** Which of its spots the mole is at in this turn, and where it was in the one before: -1 for nowhere. */
  moles: [now: number, was: number]
  bees: Spot & { mood: BeeMood; since: number; sample: number }
}
export const gardenCycle = 24
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
const turned = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

// ---------------------------------------------------------------- where everything is at a moment
export const sprinklerRound = 8, jetHalf = .085, wetFor = 2.4
/** Which way the jet points. It is at the ball when the clock starts, and goes round the way the cars do on both sides of it. */
export function jetAt({ sprinkler, ball }: GardenHazards, time: number) {
  return Math.atan2(ball.from.y - sprinkler.y, ball.from.x - sprinkler.x) + time / sprinklerRound * 2 * Math.PI
}
/** How wet the ground is here, 0 to 1: soaked as the jet goes over, then drying. */
export function wetAt(spec: GardenHazards, time: number, x: number, y: number) {
  const { sprinkler: s } = spec, away = Math.hypot(x - s.x, y - s.y)
  if (away > s.reach || away < 40) return 0
  const behind = ((jetAt(spec, time) - Math.atan2(y - s.y, x - s.x)) / (2 * Math.PI) % 1 + 1) % 1 * sprinklerRound
  return clamp(1.25 * (1 - behind / wetFor))
}
export const ballRound = 8
const ballOut = 3.2, ballWaits = .9, ballHome = 3
/** The ball on its usual path, before any car has touched it: part of the way across, 0 to 1. */
export function ballPart(time: number) {
  const t = time % ballRound
  return t < ballOut ? 1 - (1 - t / ballOut) ** 1.7 : t < ballOut + ballWaits ? 1 : 1 - smooth((t - ballOut - ballWaits) / ballHome)
}
export function ballAt({ ball: { from, to, radius } }: GardenHazards, { time, ball }: Pick<GardenClock, 'time' | 'ball'>) {
  const p = ballPart(time), dx = to.x - from.x, dy = to.y - from.y, rate = (ballPart(time + fixedStep) - p) / fixedStep
  // It hops over the edging on both sides of the road.
  const hop = (at: number) => Math.max(0, 1 - ((p - at) / .1) ** 2) * 38
  return { x: from.x + dx * p + ball.x, y: from.y + dy * p + ball.y, z: radius + hop(.25) + hop(.8), vx: dx * rate + ball.vx, vy: dy * rate + ball.vy }
}
export const moleEvery = 4
const moleWarn = 1.4, moleUp = .25, moleStay = 1.7, moleDown = .5
/** The mole's turn: how far the soil has bulged as a warning, how far up its hill is, 0 to 1, and the seconds since it broke through. */
export function moleAt(time: number) {
  const t = time % moleEvery
  const up = t < moleWarn ? 0 : t < moleWarn + moleUp ? (t - moleWarn) / moleUp : 1 - smooth((t - moleWarn - moleUp - moleStay) / moleDown)
  return { bulge: t < moleWarn ? smooth(t / .5) : 0, up, rising: t >= moleWarn && t < moleWarn + moleUp, since: t - moleWarn }
}
const moleApart = 240
/** Where the mole comes up next: anywhere but near where it just was, so that nobody can tell. */
export function nextMole({ moles }: GardenHazards, now: number, random = Math.random) {
  const from = moles[now], far = moles.flatMap((m, i) => Math.hypot(m.x - from.x, m.y - from.y) < moleApart ? [] : [i])
  return far[Math.floor(random() * far.length)]
}
export const antsEvery = 4
const antsWait = 1
/** A band of ants with a leaf: how far over the road it is, 0 to 1, and whether it is still waving its leaf in the hole. */
export function antsAt({ from, to, z }: GardenHazards['ants'][number], i: number, time: number) {
  const t = (time + i * antsEvery / 2) % antsEvery, part = clamp((t - antsWait) / (antsEvery - antsWait))
  return { x: from[0] + (to[0] - from[0]) * part, y: from[1] + (to[1] - from[1]) * part, z, part, waiting: t < antsWait }
}
export const frogRound = 6
const frogSits = 1.8, frogPuffs = 1.3, frogHop = .4, frogRests = 1
/** When in its round it leaves its pad, and when it lands on the other one. */
export const frogLeaves = frogSits + frogPuffs, frogLands = frogLeaves + 2 * frogHop + frogRests
/** The frog: from its pad to a spot on the boards, a rest there, and on to the other pad. Next time it comes back the other way. */
export function frogAt({ pads, land, z }: GardenHazards['frog'], time: number) {
  const way = Math.floor(time / frogRound) % 2, t = time % frogRound, from = pads[way], to = pads[1 - way], stop = land[way]
  const between = (a: Spot, b: Spot, p: number, high: number) => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, z: a.z + (b.z - a.z) * p + 4 * p * (1 - p) * high })
  const one = (t - frogSits - frogPuffs) / frogHop, two = (t - frogSits - frogPuffs - frogHop - frogRests) / frogHop, on = { ...stop, z }
  const at = one < 0 ? from : one < 1 ? between(from, on, one, 75) : two < 0 ? on : two < 1 ? between(on, to, two, 75) : to
  return { x: at.x, y: at.y, z: at.z, next: stop, puff: one < 0 ? smooth((t - frogSits) / .4) : 0, down: one >= .8 && two < .2,
    heading: Math.atan2(to.y - from.y, to.x - from.x) }
}
export const pigeonEvery = 4
export const pigeonLands = 2, pigeonSits = .5
const pigeonWarn = 1.6
/** The pigeon over the seesaw's far end: how dark its shadow is, how high up it is (1 out of the picture) and whether it sits there. */
export function pigeonAt(time: number) {
  const t = time % pigeonEvery - pigeonLands
  return { shadow: t < 0 ? clamp(1 + t / pigeonWarn) : clamp(1 - (t - pigeonSits) / .4), up: t < 0 ? smooth(-t / .7) : smooth((t - pigeonSits) / .7), sits: t >= 0 && t < pigeonSits }
}
/** The seesaw: its middle, the way it points from the road, its half length and how steep it is with its foot down. */
export function plankOf({ foot, far }: GardenHazards['seesaw']) {
  const long = Math.hypot(far.x - foot.x, far.y - foot.y)
  return { x: (foot.x + far.x) / 2, y: (foot.y + far.y) / 2, z: far.z / 2, ux: (far.x - foot.x) / long, uy: (far.y - foot.y) / long, half: long / 2, steep: far.z / long }
}
export const plankSlope = (steep: number, tilt: number) => steep * (2 * tilt - 1)
export const beesWarn = 1.3, beesSting = 1.2, beesReturn = 2.5
export const newClock = (spec: GardenHazards): GardenClock => ({ time: 0, ball: { x: 0, y: 0, vx: 0, vy: 0, scored: 99 }, tilt: 1, moles: [0, -1],
  bees: { ...spec.bees.hive, mood: 'home', since: 0, sample: spec.bees.from } })

// ---------------------------------------------------------------- what they do to cars
/** Grip on each kind of ground, next to 1 on paving and wood. Long grass and soil also slow a car down: that is in the layout. */
export const grounds: Record<string, number> = { mown: .88, nest: .8, gravel: .6 }
const wetGrip = .3
const jetPush = 1500, jetTop = 190               // units/s²: how hard the water shoves, and the speed across the road it stops at
const ballKnock = 210, ballGive = .55, ballStray = 165, ballSlows = 1.1, ballBack = 1.5
const moleRadius = 30, moleKnock = 150, moleHop = 150
const antsRadius = 27, antsDrag = 5, antsCrawl = 200
const frogRadius = 22, frogKnock = 170
const pigeonStrikes = .05                        // s after it lands in which it still throws a car
const flight = .95                               // s in the air off the seesaw
const tips = 2.2, returns = 1.8                  // how much of its tilt the seesaw covers in a second, under a car and on its own
const bounceUp = 480, bounceOn = 335, bounceAside = 60
const beesFly = 335, beesReach = 34, beesMiss = 372, beesDrag = 4, beesCrawl = 190
const netGive = 11, netPush = 3400, netDamp = 9
const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'

/** Throws a car up, with what is left of its speed over the ground. */
function hop(car: GarageCar, up: number, kind = 'floor') {
  clearDrift(car)
  Object.assign(car, { phase: 'jump', vz: up, airborneFor: 0, peak: car.z, pitchAtTakeoff: car.pitch, launchKind: kind })
}
/** Slows a car towards a speed, never below it. */
function drag(car: GarageCar, rate: number, crawl: number) {
  const speed = Math.hypot(car.vx, car.vy)
  if (speed <= crawl) return
  const left = Math.max(crawl / speed, Math.exp(-rate * fixedStep))
  car.vx *= left
  car.vy *= left
}
/** How far something round is from a car's body. */
function apart(car: GarageCar, x: number, y: number) {
  const dx = x - car.x, dy = y - car.y, cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - carHalfLength), Math.max(0, Math.abs(dy * cos - dx * sin) - carHalfWidth))
}
/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again. */
export function hazardFree(spec: GardenHazards, course: GarageCourse, { x, y, z }: Spot) {
  const near = (px: number, py: number, reach: number) => Math.hypot(x - px, y - py) < reach + 24, { sprinkler, ball, moles, ants, frog, seesaw, bees } = spec
  const beside = (ax: number, ay: number, bx: number, by: number) => { const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)); return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) }
  if (z > -20 && z < 60 && (near(sprinkler.x, sprinkler.y, sprinkler.reach) || beside(ball.from.x, ball.from.y, ball.to.x, ball.to.y) < ball.radius + ballStray + 24)) return false
  if (moles.some(m => near(m.x, m.y, moleRadius)) || z < -20 && ants.some(a => beside(...a.from, ...a.to) < antsRadius + 24)) return false
  if (z < 60 && (frog.land.some(l => near(l.x, l.y, frogRadius)) || near(seesaw.foot.x, seesaw.foot.y, 60))) return false
  const at = course.locate(x, y, z).sample
  return at < bees.from - 30 || at > bees.to
}

/** `edges` is how far the road's edge lies from its middle at each point. `world` is the track's own: the seesaw becomes something to drive on, whichever way it lies. */
export function gardenHazards(spec: GardenHazards, world: GarageWorld, course: GarageCourse, edges: number[], random = Math.random) {
  const clock = newClock(spec), { ball, moles, seesaw, trampoline, bees, net, frog, sprinkler } = spec
  const plank = plankOf(seesaw), ground = world.support
  /** Where a spot is on the plank: how far along from its middle, or nothing beside it. */
  function along(x: number, y: number) {
    const dx = x - plank.x, dy = y - plank.y, a = dx * plank.ux + dy * plank.uy
    if (Math.abs(a) > plank.half) return
    const off = dy * plank.ux - dx * plank.uy, [left, right, long] = seesaw.mouth, wide = Math.max(0, 1 - (a + plank.half) / long)
    return Math.abs(off) <= seesaw.half + ((off < 0 ? left : right) - seesaw.half) * wide ? a : undefined
  }
  world.support = (x, y, z, reach = 6) => {
    const under = ground(x, y, z, reach), a = along(x, y)
    if (a === undefined) return under
    const slope = plankSlope(plank.steep, clock.tilt), height = plank.z + a * slope
    if (height > z + reach || under && under.height > height) return under
    return { height, gx: slope * plank.ux, gy: slope * plank.uy, kind: 'seesaw', grip: 1, noRecover: true }
  }

  const had = new WeakMap<GarageCar, Map<string, number>>()
  const last = new WeakMap<GarageCar, { vx: number; vy: number }>()
  /** Has this car not had this within the last while? Notes it down if so. */
  function once(car: GarageCar, what: string, again: number) {
    const mine = had.get(car) ?? new Map<string, number>()
    had.set(car, mine)
    if ((mine.get(what) ?? 0) > 0) return false
    mine.set(what, again)
    return true
  }
  /** Lets the tyres change the car's way only so far in this step. Bumps and crashes, which are sudden, count in full. */
  function slide(car: GarageCar, grip: number) {
    const was = last.get(car)
    if (!was || grip >= 1) return
    const dx = car.vx - was.vx, dy = car.vy - was.vy
    if (Math.hypot(dx, dy) > 22) return
    // Only across the way it points: loose ground takes nothing off the engine or the brakes.
    const nx = -Math.sin(car.heading), ny = Math.cos(car.heading), aside = (dx * nx + dy * ny) * (1 - grip)
    car.vx -= aside * nx
    car.vy -= aside * ny
  }

  function stepBall(cars: GarageCar[], before: ReturnType<typeof ballAt>) {
    const own = clock.ball, away = Math.hypot(own.x, own.y)
    own.scored = Math.min(99, own.scored + fixedStep)
    for (const car of cars) {
      if (car.phase === 'crashed' || car.z > 2 * ball.radius) continue
      const hit = knockOff(car, { ...before, radius: ball.radius })
      if (!hit) continue
      // Both give way, so that a car is never held between the ball and a wall.
      car.x += hit.nx * hit.depth * .5
      car.y += hit.ny * hit.depth * .5
      own.x -= hit.nx * hit.depth * .5
      own.y -= hit.ny * hit.depth * .5
      own.vx -= hit.nx * hit.knock * ballGive
      own.vy -= hit.ny * hit.knock * ballGive
      const speed = Math.hypot(car.vx - before.vx, car.vy - before.vy)
      if (hit.knock > ballKnock * 2 && speed > ballKnock) drag(car, 20, ballKnock)
    }
    own.x += own.vx * fixedStep
    own.y += own.vy * fixedStep
    const slow = Math.exp(-ballSlows * fixedStep)
    own.vx *= slow
    own.vy *= slow
    // It finds its way back to where it always rolls while it comes home, and never strays far from it.
    const t = clock.time % ballRound, home = t > ballOut + ballWaits ? Math.exp(-ballBack * fixedStep * 1.6) : 1
    own.x *= home
    own.y *= home
    own.vx *= home
    own.vy *= home
    if (away > ballStray) {
      own.x *= ballStray / away
      own.y *= ballStray / away
      own.vx *= .9
      own.vy *= .9
    }
    const now = ballAt(spec, clock)
    if (own.scored > 6 && now.x < ball.goal.x && now.y > ball.goal.y) own.scored = 0
  }

  function stepSeesaw(cars: GarageCar[]) {
    const bird = pigeonAt(clock.time), on = cars.filter(car => onGround(car) && world.support(car.x, car.y, car.z)?.kind === 'seesaw')
    // As it lands, down comes the far end, and whoever stands on the near half goes up. With nobody there the plank stays as it is, so
    // that a car that comes late finds its foot on the ground.
    const thrown = clock.time % pigeonEvery - pigeonLands < pigeonStrikes && bird.sits && clock.tilt >= .6 ? on.filter(car => along(car.x, car.y)! <= 0 && once(car, 'seesaw', 2)) : []
    for (const car of thrown) {
      car.vx = (seesaw.aim.x - car.x) / flight
      car.vy = (seesaw.aim.y - car.y) / flight
      car.heading = Math.atan2(car.vy, car.vx)
      hop(car, (seesaw.aim.z - car.z + 625 * flight ** 2) / flight, 'seesaw')
    }
    if (thrown.length || bird.sits && clock.tilt < 1) {
      clock.tilt = Math.max(0, clock.tilt - 9 * fixedStep)
    } else if (on.some(car => along(car.x, car.y)! > 8)) clock.tilt = Math.max(0, clock.tilt - tips * fixedStep)
    // It waits for whoever is under it.
    else if (clock.tilt < 1 && !cars.some(car => !on.includes(car) && car.z < 30 && (along(car.x, car.y) ?? 99) < 0)) clock.tilt = Math.min(1, clock.tilt + returns * fixedStep)
  }

  function stepBees(cars: GarageCar[]) {
    const { mood } = clock.bees, own = clock.bees, near = (car: GarageCar) => course.locate(car.x, car.y, car.z)
    own.since += fixedStep
    const go = (next: BeeMood) => { own.mood = next; own.since = 0 }
    const flying = (sample: number) => { const p = course.pose(sample); own.x += (p.x - own.x) * .12; own.y += (p.y - own.y) * .12; own.z += (24 - own.z) * .05 }
    if (mood === 'home') {
      Object.assign(own, bees.hive)
      if (cars.some(car => { const { sample, score } = near(car); return score < 130 && sample > bees.from && sample < bees.from + 25 })) go('warn')
    } else if (mood === 'warn') {
      if (own.since > beesWarn) { own.sample = bees.from; go('chase') }
    } else if (mood === 'chase') {
      own.sample += beesFly * fixedStep / stepLength
      flying(own.sample)
      if (own.sample > bees.to) go('return')
      for (const car of cars) {
        if (car.phase === 'crashed' || car.z > 60 || apart(car, own.x, own.y) > beesReach || Math.hypot(car.vx, car.vy) > beesMiss || sheltered(car) || !once(car, 'bees', 6)) continue
        go('sting')
        stung = car
        break
      }
    } else if (mood === 'sting') {
      if (!stung || stung.phase === 'crashed' || own.since > beesSting || !cars.includes(stung)) { stung = undefined; go('return') }
      else {
        Object.assign(own, { x: stung.x, y: stung.y, z: stung.z + 24 })
        drag(stung, beesDrag, beesCrawl)
        stung.heading += Math.sin(own.since * 21) * .55 * fixedStep
      }
    } else {
      const { hive } = bees, p = 1.6 * fixedStep
      own.x += (hive.x - own.x) * p
      own.y += (hive.y - own.y) * p
      own.z += (hive.z - own.z) * p
      if (own.since > beesReturn) go('home')
    }
  }
  let stung: GarageCar | undefined
  const [one, two] = course.points, stepLength = Math.hypot(two.x - one.x, two.y - one.y)
  /** Is this car under the netting? */
  function sheltered(car: GarageCar) {
    const at = course.locate(car.x, car.y, car.z)
    return at.sample > bees.shelter[0] && at.sample < bees.shelter[1] && at.lateral * bees.side > bees.inner
  }

  function step(cars: GarageCar[]) {
    const ballWas = ballAt(spec, clock)
    const turn = Math.floor(clock.time / moleEvery)
    // On the exact step each time: sums that fall a hair short would show a turn's end as the next one's start, with the mole still at its old spot.
    clock.time = Math.round((clock.time + fixedStep) / fixedStep) * fixedStep % gardenCycle
    if (Math.floor(clock.time / moleEvery) !== turn) clock.moles = [nextMole(spec, clock.moles[0], random), clock.moles[0]]
    const { time } = clock, mole = moles[clock.moles[0]], { up: moleOut, rising } = moleAt(time), jet = jetAt(spec, time), toad = frogAt(frog, time)
    for (const car of cars) {
      const mine = had.get(car)
      if (mine) for (const [what, left] of mine) mine.set(what, left - fixedStep)
      if (car.phase === 'crashed') { last.delete(car); continue }
      if (onGround(car)) {
        const under = world.support(car.x, car.y, car.z), wet = car.z > -20 && car.z < 40 ? wetAt(spec, time, car.x, car.y) : 0
        slide(car, Math.min(grounds[under?.kind ?? ''] ?? 1, 1 - (1 - wetGrip) * wet))
        const dx = car.x - sprinkler.x, dy = car.y - sprinkler.y, away = Math.hypot(dx, dy)
        if (car.z > -20 && car.z < 40 && away < sprinkler.reach && Math.abs(turned(jet - Math.atan2(dy, dx))) < jetHalf + 12 / away) {
          const out = (car.vx * dx + car.vy * dy) / away, more = Math.max(0, Math.min(jetPush * fixedStep, jetTop - out))
          car.vx += more * dx / away
          car.vy += more * dy / away
        }
        if (moleOut >= .3 && Math.abs(car.z - mole.z) <= 20 && apart(car, mole.x, mole.y) <= moleRadius * moleOut) {
          if (rising && Math.hypot(car.x - mole.x, car.y - mole.y) < moleRadius) { if (once(car, 'mole', 1.2)) hop(car, moleHop) }
          const hit = knockOff(car, { ...mole, vx: 0, vy: 0, radius: moleRadius * moleOut })
          if (hit) {
            car.x += hit.nx * hit.depth
            car.y += hit.ny * hit.depth
            noteHit(world, 'Mole', hit.knock, car)
            drag(car, hit.knock > 60 ? 30 : 0, moleKnock)
          }
        }
        for (const [i, line] of spec.ants.entries()) {
          const band = antsAt(line, i, time)
          if (band.waiting || Math.abs(car.z - band.z) > 25 || apart(car, band.x, band.y) > antsRadius) continue
          drag(car, antsDrag, antsCrawl)
          car.heading += Math.sin(time * 26 + i) * .5 * fixedStep
        }
        if (toad.down && Math.abs(car.z - frog.z) < 14 && toad.z < frog.z + 20) {
          const hit = knockOff(car, { ...toad, vx: 0, vy: 0, radius: frogRadius })
          if (hit) {
            // The frog gives way too: cars go by, and none is pushed into the pond from a standstill.
            const cap = Math.max(frogKnock, .6 * Math.hypot(car.vx, car.vy))
            noteHit(world, 'Frog', hit.knock, car)
            drag(car, 30, cap)
          }
        }
        if (under?.kind === 'mat') {
          const middle = trampoline.y - car.y
          car.vx = Math.max(bounceOn, car.vx)
          car.vy = Math.max(-bounceAside, Math.min(bounceAside, car.vy * .4 + middle * .5))
          hop(car, bounceUp, 'mat')
        }
        softNet(car)
      }
      last.set(car, { vx: car.vx, vy: car.vy })
    }
    stepBall(cars, ballWas)
    stepSeesaw(cars)
    stepBees(cars)
    for (const car of cars) if (last.has(car)) last.set(car, { vx: car.vx, vy: car.vy })
  }

  /** The goal's net stretches, slows a car and hands it back towards the road. */
  function softNet(car: GarageCar) {
    const at = course.locate(car.x, car.y, car.z)
    if (at.sample < net.from || at.sample > net.to) return
    const p = course.pose(at.sample), deep = at.lateral * net.side - (edges[Math.floor(at.sample)] - carHalfWidth - netGive)
    if (deep <= 0) return
    const nx = Math.sin(p.heading) * net.side, ny = -Math.cos(p.heading) * net.side, into = -(car.vx * nx + car.vy * ny)
    const push = netPush * Math.min(1, deep / 20) * fixedStep + Math.max(0, into) * (1 - Math.exp(-netDamp * fixedStep))
    car.vx += nx * push
    car.vy += ny * push
    // It turns the nose along the road too, or a car would sit there with its bonnet in the net.
    car.heading += Math.max(-1, Math.min(1, turned(p.heading - car.heading))) * 3.2 * fixedStep
  }
  /** As everyone finds it when a round starts. The clock runs on: it is only what cars have changed that is put right. */
  function settle() {
    const { ball, tilt, bees } = newClock(spec)
    Object.assign(clock, { ball, tilt, bees })
    stung = undefined
  }
  return { clock, step, sheltered, settle }
}
