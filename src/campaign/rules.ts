// The rules of the campaign's tasks and bosses, room by room, over the race that events.ts runs. Each is given the race and the player's car,
// is stepped 120 times a second, and says what is to be seen (`things` and `marks`, drawn by thing-view.ts) and how it went. No drawing.
import { bathroom } from '../bathroom/bathroom-course.ts'
import type { bathroomHazards } from '../bathroom/hazards.ts'
import { bedroom } from '../bedroom/bedroom-course.ts'
import type { snakeAt } from '../bedroom/hazards.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { track as shed } from '../garage/garage-course.ts'
import { jetOn } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWater, GarageWorld } from '../garage/garage-physics.ts'
import { games } from '../games/games-course.ts'
import { catSpots } from '../office/cat.ts'
import type { CatNow } from '../office/office-motion.ts'
import type { CourseId } from '../route.ts'
import type { trackRace } from '../../server/garage-race.ts'
import { chaser } from './chase.ts'
import type { ChaseTuning } from './chase.ts'
import type { EventId } from './house.ts'

type Race = ReturnType<typeof trackRace>
export type Hit = readonly [slot: number, material: string, speed: number, ...rest: unknown[]]
export type Spot = { x: number; y: number; z: number }
/** A ring or disc on the road. `safe` ones are cushions to stand on. */
export type Mark = Spot & { radius: number; tone: 'warn' | 'hot' | 'safe' | 'blue' | 'orange' }
export type ThingKind = 'water' | 'foam' | 'lava' | 'domino' | 'trolley' | 'vacuum' | 'bee' | 'mower' | 'tin' | 'plate' | 'yarn' | 'photo' | 'ticket' | 'car'
/** `size` stretches it along, across and up, `tilt` tips it forward (radians). `tint` is for a car: which one it is. */
export type Thing = Spot & { kind: ThingKind; heading: number; tilt?: number; size?: [number, number, number] }
export type Outcome = { stars: number; line: string }
/** What a driver who knows the rules would do: where across the road to be, and whether to lift, brake or do something else altogether. */
export type Advice = { off?: (sample: number) => number; most?: () => number; drive?: () => Controls | undefined }
export type Rule = {
  /** Before the car is moved: what the rules leave of what the driver asked for. */
  before?(controls: Controls): Controls
  step(hits: readonly Hit[]): void
  outcome(): Outcome | undefined
  /** Under the event's name, and what the clock shows if it is not the time so far. */
  hud(): string
  clock?(): number
  things?(): Thing[]
  marks?(): Mark[]
  /** The Study's cat, when the rules move it. */
  cat?: CatNow
  /** What is after the car: the picture leans back towards it, so that it is seen coming. */
  threat?(): Spot | undefined
  /** The Bedroom's snake, when it is out of its tank. */
  snake?(): ReturnType<typeof snakeAt>
  /** Something to steer for, for the map. */
  goal?(): Spot | undefined
  /** Cars that are not in the race, by slot: Nine on the tow rope, and Ace. */
  extras?(): (Spot & { heading: number } | undefined)[]
  advice?: Advice
}
export type Table = {
  race: Race; seed: number; ease: boolean
  /** What the car would stand on here, in the rooms that have a rule about it. */
  support?: GarageWorld['support']
  /** The pressure washer, as it stands. */
  water(): GarageWater
  /** units the player has come from where this began, by the road, and units between its points. */
  along(): number; per: number
  /** The road this many units on from where it began. */
  place(units: number): Spot & { heading: number }
  /** The player's lap, from 0. */
  lap(): number
  moment(name: 'take' | 'grab' | 'good' | 'warn' | 'bang'): void
  say(text: string, seconds?: number): void
  bathroom?: ReturnType<typeof bathroomHazards>
}

const count = (n: number, one: string) => n + ' ' + one + (n === 1 ? '' : 's')
const random = (seed: number) => { let r = seed * 7919 + 13; return () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296 }
const beside = <T extends Spot & { heading: number }>(at: T, off: number): T => ({ ...at, x: at.x - Math.sin(at.heading) * off, y: at.y + Math.cos(at.heading) * off })
const signed = (value: number, n: number) => { const v = ((value % n) + n) % n; return v > n / 2 ? v - n : v }
const down = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
/** How far to the side of the middle of the road the player is: positive to the left. */
const lateral = ({ race }: Table) => { const { car, sample } = race.driver(0), { x, y, heading } = race.course.pose(sample); return (car.y - y) * Math.cos(heading) - (car.x - x) * Math.sin(heading) }
/** Up in the air, with this much of its speed. */
function hop(car: GarageCar, keeps: number, up: number) {
  if (!down(car)) return
  clearDrift(car)
  Object.assign(car, { vx: car.vx * keeps, vy: car.vy * keeps, phase: 'jump', vz: up, pitchAtTakeoff: car.pitch, airborneFor: 0, launchKind: 'floor', peak: car.z })
}
/** Swept on down the road by whatever has caught it. */
function sweep(table: Table, speed: number) {
  const { car } = table.race.driver(0), { heading } = table.place(table.along() + 60)
  if (car.phase === 'crashed') return
  Object.assign(car, { vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed, heading })
}
/** Tries that may go wrong before it is lost, and the stars for each: none, one, and any more. */
const lives = (ease: boolean, most: number) => { const allowed = most + Number(ease); return { allowed, lost: 0, over() { return this.lost > allowed }, stars() { return 3 - Math.min(2, this.lost) }, left() { return Math.max(0, allowed - this.lost) } } }

// ---------------------------------------------------------------- what comes after the car
type Skin = 'wave' | 'dominoes' | 'trolley' | 'vacuum' | 'bees' | 'mower'
const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }
/** What it looks like, out of simple things along the road behind its front. `gone` runs from 0 to 1 as it goes down a plughole. */
function dress(skin: Skin, { place }: Table, front: number, time: number, gone = 0): Thing[] {
  if (skin === 'wave') {
    const left = 1 - smooth(gone)
    if (left < .03) return []
    return [
      ...Array.from({ length: 8 }, (_, i): Thing => { const high = [58, 92, 78, 56, 38, 25, 16, 10][i] * left; return { kind: 'water', ...place(front - 26 - i * 62), size: [104, 215 * left, high] } }),
      ...Array.from({ length: 11 }, (_, i): Thing => { const at = beside(place(front - 18 - 16 * Math.sin(i * 2.3 + time * 5)), (i - 5) * 19 * left); return { kind: 'foam', ...at, z: at.z + (62 + 16 * Math.sin(time * 7 + i * 1.9)) * left, size: [44 * left, 40 * left, 34 * left] } }),
      ...Array.from({ length: 6 }, (_, i): Thing => { const at = beside(place(front + 10), (i - 2.5) * 34 * left); return { kind: 'foam', ...at, z: at.z + 6, size: [38 * left, 36 * left, 17 * left] } }),
    ]
  }
  if (skin === 'dominoes') {
    const apart = 82, first = Math.floor(front / apart) * apart, into = (front - first) / apart
    return Array.from({ length: 10 }, (_, i): Thing => ({ kind: 'domino', ...place(first - (i + 1) * apart), tilt: Math.min(1.46, .1 + (i + into) * .5) }))
  }
  if (skin === 'bees') return Array.from({ length: 16 }, (_, i): Thing => {
    const at = beside(place(front - 30 - 36 * (1 + Math.sin(time * 3.1 + i * 2.4))), 62 * Math.sin(time * 4.3 + i * 1.7))
    return { kind: 'bee', ...at, z: at.z + 34 + 20 * Math.sin(time * 9 + i), heading: at.heading + Math.sin(time * 5 + i) }
  })
  const nose = place(front), back = place(front - 150), heading = Math.atan2(nose.y - back.y, nose.x - back.x)
  return [{ kind: skin, ...nose, heading: skin === 'trolley' ? heading + .07 * Math.sin(time * 9) : heading }]
}

type ChaseSpec = { skin: Skin; quick: number; units: number; soaks: number; tuning?: Partial<ChaseTuning>; caught: string; won: string; clean: string; lost: string; unit: string; throws?: number
  /** Whatever else there is to it. `at` is how far along the car is. */
  also?: (table: Table, chase: ReturnType<typeof chaser>) => { step(at: number): void; things?(): Thing[]; marks?(): Mark[]; off?(sample: number): number } }
/** Gets to the end of a stretch of road with something behind it. */
function chased(table: Table, spec: ChaseSpec): Rule {
  const { race, ease } = table, me = race.driver(0), hunt = chaser(spec.quick, { ease, tuning: spec.tuning }), { chase } = hunt, life = lives(ease, spec.soaks), more = spec.also?.(table, hunt)
  let ended = -1
  return {
    step() {
      const at = table.along()
      if (ended >= 0) { ended += fixedStep; return }
      if (at >= spec.units) { ended = 0; chase.stopped = true; table.moment('good'); return }
      if (hunt.step(at, me.car.phase === 'crashed')) {
        life.lost++
        table.moment('grab')
        table.say(life.over() ? '' : life.left() ? `${spec.caught} ${count(life.left(), 'more')} and it’s over.`.replace('1 mores', 'One more').replace(/(\d) mores/, '$1 more') : 'Last chance. Not one more!', 2.5)
        sweep(table, spec.throws ?? 460)
      }
      more?.step(at)
    },
    outcome: () => life.over() ? { stars: 0, line: spec.lost } : ended > 1.1 ? { stars: life.stars(), line: life.lost ? `${spec.won} ${count(life.lost, spec.unit)}.` : spec.clean } : undefined,
    hud: () => Math.max(0, Math.round((spec.units - table.along()) / 545)) + ' m to go · ' + count(life.left(), 'life').replace('lifes', 'lives') + ' left',
    things: () => [...dress(spec.skin, table, chase.front, chase.time, spec.skin === 'wave' ? Math.max(0, ended) / 1.1 : 0), ...more?.things?.() ?? []],
    marks: () => more?.marks?.() ?? [],
    threat: () => table.place(chase.front),
    advice: { off: more?.off },
  }
}

// ---------------------------------------------------------------- things that come down on the road
type Drop = { at: Spot & { heading: number }; sample: number; off: number; due: number; age: number }
/** Drops things on the road where the car is about to be. `every` is s between them, for how far through this is (0 to 1), and `pair` whether a second comes down beside the first. */
function dropper(table: Table, kind: 'tin' | 'plate', { every, warns = 1.25, pair = () => false, from = 1.5 }: { every(part: number): number; warns?: number; pair?(part: number): boolean; from?: number }, struck: () => void) {
  const { race } = table, me = race.driver(0), rng = random(table.seed), falling: Drop[] = [], reach = 36
  let wait = from, second = -1
  function add(off: number) {
    const { car } = me, ahead = Math.max(150, Math.hypot(car.vx, car.vy) * warns), units = table.along() + ahead, at = beside(table.place(units), off)
    falling.push({ at, sample: me.sample + ahead / table.per, off, due: warns, age: 0 })
  }
  return {
    step(part: number) {
      wait -= fixedStep
      if (second > 0 && (second -= fixedStep) <= 0) add(Math.max(-52, Math.min(52, lateral(table))))
      if (wait <= 0 && down(me.car)) {
        const off = Math.max(-52, Math.min(52, lateral(table)))
        add(off)
        // Another straight after it, for whoever has only just moved over.
        if (pair(part)) second = .6
        wait = every(part) * (.85 + .3 * rng())
      }
      for (const drop of falling) {
        const before = drop.age
        drop.age += fixedStep
        if (before < drop.due && drop.age >= drop.due) {
          table.moment('bang')
          if (me.car.phase !== 'crashed' && Math.abs(me.car.z - drop.at.z) < 40 && Math.hypot(me.car.x - drop.at.x, me.car.y - drop.at.y) < reach) { hop(me.car, .3, 170); struck() }
        }
      }
      while (falling[0]?.age > falling[0]?.due + .7) falling.shift()
    },
    things: (): Thing[] => falling.map(({ at, age, due }) => ({ kind, ...at, z: at.z + (age < due ? 620 * (1 - age / due) ** 1.0 : 26 * Math.abs(Math.sin((age - due) * 9)) * Math.max(0, 1 - (age - due) * 2)), heading: at.heading + age * 3, tilt: age < due ? age * 2 : 0 })),
    marks: (): Mark[] => falling.filter(({ age, due }) => age < due).map(({ at, age, due }) => ({ ...at, radius: reach + 26 * (1 - age / due), tone: age > due * .6 ? 'hot' : 'warn' })),
    /** Away from the nearest one still to land. */
    off(sample: number) {
      const near = falling.find(drop => drop.age < drop.due && Math.abs(signed(drop.sample - sample, race.course.n)) < 14)
      return near ? near.off > 0 ? Math.max(-62, near.off - 74) : Math.min(62, near.off + 74) : 0
    },
  }
}
/** Laps with things coming down, more of them as it goes on. */
function barrage(table: Table, { laps, soaks, courses }: { laps: number; soaks: number; courses: string[] }): Rule {
  const life = lives(table.ease, soaks), total = laps * table.race.course.length
  const part = () => Math.max(0, Math.min(.999, table.along() / total)), course = () => Math.floor(part() * courses.length)
  const drops = dropper(table, 'plate', { warns: 1.5, every: at => [3.6, 2.9, 2.3][Math.floor(at * 3)], pair: at => at > .34 }, () => { life.lost++; table.moment('grab'); table.say(life.over() ? '' : life.left() ? count(life.left(), 'plate') + ' left before you’re off the menu.' : 'Last chance. Not one more!', 2.2) })
  let served = 0
  return {
    step() {
      if (course() > served) { served = course(); table.moment('warn'); table.say(courses[served] + '!', 2.2) }
      drops.step(part())
    },
    outcome: () => life.over() ? { stars: 0, line: 'You’ve been served.' } : table.along() >= total ? { stars: life.stars(), line: life.lost ? `Service is over. ${count(life.lost, 'hit')}.` : 'Three courses and not a scratch!' } : undefined,
    hud: () => courses[course()] + ' · ' + count(life.left(), 'life').replace('lifes', 'lives') + ' left',
    things: drops.things, marks: drops.marks, advice: { off: drops.off },
  }
}

// ---------------------------------------------------------------- the floor is lava, and the tide
type CallSpec = { laps: number; every: number; warns: number; lasts: number; high: number; wide: number; apart: number; soaks: number; kind: 'lava' | 'water'; shout: string; pad: string; what: string; lost: string; won: string; clean: string; unit: string }
/** Every so often the floor is not to be touched. Off the floor, or on one of the pads along it, is safe. */
function called(table: Table, spec: CallSpec): Rule {
  const { race, per } = table, { course } = race, me = race.driver(0), life = lives(table.ease, spec.soaks), first = course.pose(0)
  const step = Math.round(spec.apart / per), pads: (Mark & { sample: number; off: number })[] = []
  for (let k = 0; k + step / 2 < course.n; k += step) {
    const at = course.pose(k), off = 0
    if (at.z < spec.high - 12) pads.push({ ...beside(at, off), radius: spec.wide, tone: 'safe', sample: k, off })
  }
  let time = 0, burnt = false, safe = false, beeped = 0
  const cycle = () => time % spec.every, calm = spec.every - spec.warns - spec.lasts
  const warning = () => cycle() >= calm && cycle() < calm + spec.warns, hot = () => cycle() >= calm + spec.warns
  const standsOn = () => pads.find(pad => Math.hypot(me.car.x - pad.x, me.car.y - pad.y) < pad.radius && Math.abs(me.car.z - pad.z) < 30)
  const next = (from = me.sample) => pads.reduce((a, b) => { const far = (pad: typeof a) => ((pad.sample - from) % course.n + course.n) % course.n; return far(b) < far(a) ? b : a }, pads[0] ?? { ...first, radius: 0, tone: 'safe', sample: 0, off: 0 })
  return {
    step() {
      const was = cycle()
      time += fixedStep
      const left = calm + spec.warns - cycle(), before = calm + spec.warns - was
      if (was < calm && cycle() >= calm) { table.say(spec.shout, spec.warns); table.moment('warn'); beeped = 3 }
      else if (warning() && Math.ceil(left) < Math.ceil(before) && beeped-- > 0) table.moment('warn')
      if (!hot()) { burnt = safe = false; return }
      // Whoever has made it on to one is safe until it is over, wherever the sea takes them.
      safe ||= !!standsOn()
      if (burnt || safe || !down(me.car) || me.car.z > spec.high) return
      burnt = true
      life.lost++
      hop(me.car, .35, 230)
      table.moment('grab')
      table.say(life.over() ? '' : life.left() ? `${spec.what} ${count(life.left(), 'life').replace('lifes', 'lives')} left.` : 'Last chance. Not one more!', 2)
    },
    outcome: () => life.over() ? { stars: 0, line: spec.lost } : table.lap() >= spec.laps ? { stars: life.stars(), line: life.lost ? `${spec.won} ${count(life.lost, spec.unit)}.` : spec.clean } : undefined,
    hud: () => (warning() ? spec.pad + ': ' + Math.ceil(calm + spec.warns - cycle()) : hot() ? 'Stay there!' : `Lap ${Math.min(spec.laps, table.lap() + 1)} of ${spec.laps}`) + ' · ' + count(life.left(), 'life').replace('lifes', 'lives'),
    things(): Thing[] {
      if (!hot() && !(warning() && cycle() > calm + spec.warns - .5)) return []
      const rise = hot() ? Math.min(1, (cycle() - calm - spec.warns) / .15 + .3) : .3, at = table.along(), low: Thing[] = []
      for (let i = -9; i < 14; i++) { const spot = table.place(Math.round(at / 78) * 78 + i * 78); if (spot.z < spec.high - 12) low.push({ kind: spec.kind, ...spot, z: spot.z + 2, size: [92, 210, 9 * rise] }) }
      return low
    },
    marks: () => pads.filter(pad => Math.abs(signed(pad.sample - me.sample, course.n)) * per < 1500),
    advice: {
      off: sample => pads.find(pad => Math.abs(signed(pad.sample - sample, course.n)) < 9)?.off ?? 0,
      // Stops on the cushion it is on, or the first it can get to, once there is no time for another.
      drive() {
        if (hot() && standsOn() || warning() && standsOn() && ((signed(next(me.sample + 4).sample - me.sample, course.n)) * per / 190 > calm + spec.warns - cycle())) return { left: false, right: false, gas: false, brake: (me.car.vx * Math.cos(me.car.heading) + me.car.vy * Math.sin(me.car.heading)) > 20 }
        return undefined
      },
      most() {
        if (!warning() && !hot() || me.car.z > spec.high) return Infinity
        const pad = standsOn() ?? next(), far = Math.hypot(me.car.x - pad.x, me.car.y - pad.y)
        return Math.max(90, far * 1.5)
      },
    },
  }
}

// ---------------------------------------------------------------- one or the other
/** Pairs of pads across the road, one blue and one orange. The screen says which: five in a row is easy to say. */
function channels(table: Table, { stations, clock, stars }: { stations: number; clock: number; stars: number[] }): Rule {
  const { race, per, seed } = table, { course } = race, me = race.driver(0), rng = random(seed), apart = (course.length - 900) / stations
  const all = Array.from({ length: stations }, (_, i) => {
    const units = 700 + i * apart, at = table.place(units), blueLeft = rng() < .5, wanted = rng() < .5 ? 'blue' as const : 'orange' as const, off = 47
    return { units, wanted, sample: course.locate(at.x, at.y, at.z).sample, done: false, pads: (['blue', 'orange'] as const).map(tone => { const side = (tone === 'blue') === blueLeft ? off : -off; return { ...beside(at, side), radius: 42, tone, off: side } }) }
  })
  let at = 0, right = 0, row = 0, left = clock
  const now = () => all[at], names = { blue: 'BLUE', orange: 'ORANGE' }
  return {
    step() {
      left = Math.max(0, left - fixedStep)
      const station = now()
      if (!station) return
      const hit = down(me.car) && station.pads.find(pad => Math.hypot(me.car.x - pad.x, me.car.y - pad.y) < pad.radius + 8 && Math.abs(me.car.z - pad.z) < 40)
      if (!hit && table.along() < station.units + 70) return
      at++
      if (hit && hit.tone === station.wanted) { right++; row++; table.moment('take'); table.say(row > 1 ? row + ' in a row!' : 'That’s it!', 1) }
      else { row = 0; table.moment('grab'); table.say(hit ? 'Wrong button.' : 'Missed it.', 1) }
    },
    outcome: () => now() && left ? undefined : { stars: stars.filter(least => right >= least).length, line: right === stations ? 'Every channel, first time!' : `${right} of ${stations} right.` + (right < stars[0] ? ` You need ${stars[0]}.` : '') },
    hud: () => now() ? `Press ${names[now().wanted]} · ${right} right` : right + ' right',
    clock: () => left,
    marks: () => all.slice(at, at + 2).flatMap(({ pads }) => pads),
    goal: () => now()?.pads.find(pad => pad.tone === now().wanted),
    advice: { off: sample => { const station = now(); return station && signed(station.sample - sample, course.n) * per < 500 ? station.pads.find(pad => pad.tone === station.wanted)!.off : 0 } },
  }
}

// ---------------------------------------------------------------- the Bathroom's dry run
/** The dry way past each puddle, round the front of the basin and along the shower: from and to where on the lap, and how far to the side. */
const dryWays = [[386, 420, -57], [446, 474, -62], [628, 660, 118], [988, 1020, -62]]
function dryRun(table: Table, { laps, clock, most }: { laps: number; clock: number; most: number[] }): Rule {
  const { car } = table.race.driver(0), hazards = table.bathroom!
  let splashes = 0, soaked = false, dried = 9, left = clock
  function wetter() {
    if (hazards.splashes.some(({ age, x, y }) => age < .1 && Math.hypot(car.x - x, car.y - y) < 60)) return 'the water'
    if (!down(car)) return ''
    if (table.support!(car.x, car.y, car.z)?.kind === 'wet') return 'a puddle'
    return hazards.gripAt(car.x, car.y, car.z) > .85 ? '' : car.z > 200 ? 'the tap' : 'the shower'
  }
  return {
    step() {
      left = Math.max(0, left - fixedStep)
      const wet = wetter()
      if (wet && !soaked && dried > 1) {
        splashes++
        table.moment('grab')
        table.say(splashes > most.at(-1)! ? '' : `Splash! That was ${wet}. ${splashes === most.at(-1) ? 'Not one more.' : ''}`, 2)
      }
      dried = wet ? 0 : dried + fixedStep
      soaked = !!wet
    },
    outcome() {
      const stars = most.filter(each => splashes <= each).length
      if (!stars) return { stars: 0, line: `Soaked! ${count(splashes, 'splash').replace('splashs', 'splashes')}.` }
      if (table.lap() >= laps) return { stars, line: splashes ? `${count(splashes, 'splash').replace('splashs', 'splashes')}. Nearly dry.` : 'Bone dry!' }
      if (!left) return { stars: 0, line: 'Dry, but out of time.' }
    },
    hud: () => `Lap ${Math.min(laps, table.lap() + 1)} of ${laps} · ${count(splashes, 'splash').replace('splashs', 'splashes')}`,
    clock: () => left,
    advice: { off: sample => dryWays.find(([from, to]) => sample >= from && sample <= to)?.[2] ?? 0 },
  }
}

// ---------------------------------------------------------------- the Bedroom's snake
const reptile = bedroom.hazards.snake
/** The snake is out of its tank. Catch it up and tap its tail three times. After each of the first two it turns and strikes; after the third it
 *  has had enough, and comes after the car, which leads it round to its tank and in. */
function snakeHunt(table: Table, { quick, taps, bites, clock }: { quick: number; taps: number; bites: number; clock: number }): Rule {
  const { race, per, support } = table, { course } = race, me = race.driver(0), life = lives(false, bites), { long, tank } = reptile
  const home = course.locate((tank.x0 + tank.x1) / 2, reptile.lane, 0).sample, start = me.sample, reach = 46, weave = 40
  type Mood = 'flees' | 'bolts' | 'turns' | 'waits' | 'aims' | 'strikes' | 'spent' | 'follows' | 'home'
  let mood: Mood = 'flees', since = 0, tapped = 0, spared = 0, left = clock, nose = 900, speed = quick * .7, aside = 0, way = 1, back = 0, rests = 0, told = false, tankAt = 0
  let ring: (Spot & { off: number }) | undefined
  const turn = (next: Mood) => { mood = next; since = 0 }
  const spotAt = (units: number, off: number) => { const at = beside(table.place(units), off); return { x: at.x, y: at.y, z: support?.(at.x, at.y, at.z + 30, 40)?.height ?? at.z } }
  /** Where its nose has been, newest last: the rest of it goes the same way. */
  const trail = Array.from({ length: 130 }, (_, i) => { const units = nose - (129 - i) * 6; return spotAt(units, weave * Math.sin(units / 120)) })
  function creep() {
    const head = spotAt(nose + back, aside), end = trail.at(-1)!
    if (Math.hypot(head.x - end.x, head.y - end.y) < 5) return
    trail.push(head)
    if (trail.length > 190) trail.shift()
  }
  /** The place on its body this far from its nose. */
  function along(d: number) {
    let far = 0
    for (let i = trail.length - 1; i > 0; i--) {
      const a = trail[i], b = trail[i - 1], step = Math.hypot(a.x - b.x, a.y - b.y)
      if (far + step >= d) { const k = (d - far) / (step || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k } }
      far += step
    }
    return trail[0]
  }
  const level = (units: number) => { const z = table.place(units).z; return [-420, -210, 160].every(more => Math.abs(table.place(units + more).z - z) < 7) }
  const poised = () => mood === 'aims' ? Math.min(1, since / .5) : mood === 'strikes' ? Math.max(0, 1 - Math.max(0, since - .3) / .4) : 0
  const lunge = () => mood === 'strikes' ? since < .13 ? since / .13 : Math.max(0, 1 - Math.max(0, since - .3) / .4) : 0
  function bitten(speed: number) {
    life.lost++
    spared = 1.6
    hop(me.car, speed, 190)
    table.moment('grab')
    table.say(life.over() ? '' : life.left() ? `Bitten! ${count(life.left(), 'life').replace('lifes', 'lives')} left.` : 'Last chance. Not one more!', 2)
  }
  const body = (): ReturnType<typeof snakeAt> => {
    const coil = poised(), strike = lunge(), neck = long * .36, tip = trail.at(-1)!, to = ring ?? tip
    return { body: Array.from({ length: 45 }, (_, i) => {
      const d = (i / 44) ** 1.15 * long, at = along(d), k = Math.max(0, 1 - d / neck)
      if (!k || !coil) return at
      // Reared up and drawn into an S, and then out along the way it strikes.
      const dx = to.x - tip.x, dy = to.y - tip.y, far = Math.hypot(dx, dy) || 1, bend = Math.sin(k * 2 * Math.PI) * 30 * coil * (1 - strike), out = k ** 1.4 * strike * Math.min(far, neck * 1.25) - k * 34 * coil * (1 - strike)
      return { x: at.x + dx / far * out - dy / far * bend, y: at.y + dy / far * out + dx / far * bend, z: at.z + coil * k ** 1.6 * (38 - 22 * strike) }
    }), coil, strike, way, gliding: mood === 'flees' || mood === 'follows', struck: false, since: 0, warns: mood === 'aims' || mood === 'waits' }
  }
  return {
    step() {
      since += fixedStep
      spared -= fixedStep
      left = Math.max(0, left - fixedStep)
      const { car } = me, at = table.along(), tail = nose - long - at
      if (mood === 'flees' || mood === 'bolts') {
        // Quick enough to need chasing, and never out of sight for long. It tires if nobody has caught it up.
        const wanted = mood === 'bolts' ? 640 : quick * (1 - Math.min(.4, Math.max(0, since - 12) * .03)) * (tail > 520 ? .45 : tail > 200 ? .68 : .76 + .03 * tapped)
        speed += Math.max(-9, Math.min(9, wanted - speed))
        nose += speed * fixedStep
        aside += (weave * Math.sin(nose / 120) - aside) * .06
        if (mood === 'bolts' && tail > (tapped < taps && told ? 260 : 330)) {
          if (!told) turn('flees')
          else if (level(nose)) { told = false; way = aside > 0 ? -1 : 1; turn('turns') }
        }
        if (mood === 'flees' && spared < 0 && car.phase !== 'crashed') for (let d = long * .42; d <= long; d += 26) {
          const part = along(d)
          if (Math.abs(part.z - car.z) > 40 || Math.hypot(part.x - car.x, part.y - car.y) > 32) continue
          tapped++
          spared = 1.4
          car.vx *= .82
          car.vy *= .82
          car.charge = Math.min(1, (car.charge ?? 1) + .5)
          table.moment('good')
          if (tapped >= taps) { table.say('It’s had enough! Drive past it.', 3); turn('spent') }
          else { table.say(tapped === 1 ? 'Got its tail! Now it’s cross.' : 'Twice! Look out, it’s coming round.', 2); told = true; turn('bolts') }
          break
        }
      } else if (mood === 'turns') {
        // Round in its own width, to look back down the road.
        const k = Math.min(1, since / .75), angle = Math.PI * k
        back = 62 * Math.sin(angle) - 40 * k
        aside += way * 96 * fixedStep / .75 * Math.sin(angle) * 1.2
        aside = Math.max(-70, Math.min(70, aside))
        if (k === 1) turn('waits')
      } else if (mood === 'waits') {
        if (nose - at < 610 && nose - at > 0 && down(car)) { turn('aims'); table.moment('warn'); table.say('Hissss!', .8) }
        else if (at > nose + 60) { turn('bolts'); spared = 1.4 }
      } else if (mood === 'aims') {
        // It follows the car, and then makes up its mind.
        if (since < .5) { const { heading } = course.pose(me.sample), ahead = Math.max(40, Math.min(420, (1.28 - since) * Math.max(0, car.vx * Math.cos(heading) + car.vy * Math.sin(heading)))), off = Math.max(-66, Math.min(66, lateral(table))); ring = { ...spotAt(Math.min(nose - 40, at + ahead), off), off } }
        if (since > 1.15) turn('strikes')
      } else if (mood === 'strikes') {
        if (since - fixedStep < .13 && since >= .13 && ring) {
          table.moment('bang')
          if (car.phase !== 'crashed' && Math.abs(car.z - ring.z) < 40 && Math.hypot(car.x - ring.x, car.y - ring.y) < reach) bitten(.3)
          else table.say('Missed! After it!', 1.2)
        }
        if (since > .75) { ring = undefined; back = 0; spared = 1; turn('bolts') }
      } else if (mood === 'spent') {
        if (at > nose + 260) { tankAt = (((home - start) % course.n + course.n) % course.n) * per; while (tankAt < at + 500) tankAt += course.length; speed = quick * .6; table.moment('warn'); table.say('Now it wants you! Lead it back to its tank.', 3.5); turn('follows') }
      } else if (mood === 'follows') {
        const gap = at - nose
        rests -= fixedStep
        if (rests < 0) {
          const wanted = Math.max(quick * .58, Math.min(quick * 1.32, quick * .9 + .8 * (gap - 250)))
          speed += Math.max(-5, Math.min(5, wanted - speed))
          nose = car.phase === 'crashed' ? Math.max(nose, Math.min(nose + speed * fixedStep, at - 230)) : nose + speed * fixedStep
          aside += (weave * .8 * Math.sin(nose / 120) - aside) * .06
          if (gap < 34 && spared < 0 && car.phase !== 'crashed') { bitten(.9); sweep(table, 440); rests = 1.3 }
        }
        if (nose > tankAt + 150 && at > nose) { table.moment('good'); table.say('Got it!', 2); turn('home') }
      }
      creep()
    },
    outcome: () => life.over() ? { stars: 0, line: 'Squeezed.' } : mood === 'home' && since > 1.2 ? { stars: life.stars(), line: life.lost ? `Back in its tank. ${count(life.lost, 'bite')}.` : 'Back in its tank, and never a bite!' } : left ? undefined : { stars: 0, line: 'It’s gone down the back of the wardrobe.' },
    hud: () => (mood === 'follows' ? Math.max(0, Math.round((tankAt - table.along()) / 545)) + ' m to its tank' : mood === 'spent' ? 'Drive past it' : `Tail taps ${tapped} of ${taps}`) + ' · ' + count(life.left(), 'life').replace('lifes', 'lives'),
    clock: () => left,
    snake: body,
    marks: () => mood === 'follows' || mood === 'home' ? [{ x: (tank.x0 + tank.x1) / 2, y: reptile.lane, z: 1, radius: 90, tone: 'safe' }]
      : (mood === 'aims' || mood === 'strikes' && since < .2) && ring ? [{ ...ring, z: ring.z + 2, radius: reach, tone: mood === 'aims' && since < .5 ? 'warn' : 'hot' }]
      : mood === 'flees' && spared < 0 ? [{ ...along(long * .86), radius: 30, tone: 'blue' }] : [],
    goal: () => mood === 'follows' ? { x: (tank.x0 + tank.x1) / 2, y: reptile.lane, z: 0 } : along(long * .8),
    threat: () => mood === 'follows' ? along(60) : mood === 'flees' ? along(long * .8) : mood === 'waits' || mood === 'aims' ? trail.at(-1) : undefined,
    advice: {
      off(sample) {
        if (ring && mood === 'aims') return ring.off > 0 ? ring.off - 96 : ring.off + 96
        if (mood === 'spent') return aside > 0 ? -58 : 58
        if (mood !== 'flees') return 0
        // Where its tail lies on this piece of road.
        const { x, y, heading } = course.pose(sample), near = [.6, .75, .9].map(part => along(long * part)).reduce((a, b) => Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? a : b)
        return Math.hypot(near.x - x, near.y - y) < 160 ? Math.max(-60, Math.min(60, (near.y - y) * Math.cos(heading) - (near.x - x) * Math.sin(heading))) : 0
      },
    },
  }
}

// ---------------------------------------------------------------- the Study's cat
/** The cat waits at a ball of yarn. Drive at the yarn until its ring turns red, then get out of the way: it pounces on the yarn instead. */
function catHunt(table: Table, { tangles, laps, soaks }: { tangles: number; laps: number; soaks: number }): Rule {
  const { race, per } = table, { course } = race, me = race.driver(0), life = lives(table.ease, soaks), bait = 62, clear = 46, locks = 330
  const stops = catSpots.map(({ x, y, heading }, spot) => {
    // In front of the cat, as far as its paw comes.
    const { sample } = course.locate(x + Math.cos(heading) * 285, y + Math.sin(heading) * 285, 0), at = course.pose(sample)
    return { spot, sample, yarn: { ...at }, side: Math.sign((y - at.y) * Math.cos(at.heading) - (x - at.x) * Math.sin(at.heading)) }
  }).sort((a, b) => a.sample - b.sample)
  const ahead = (sample: number) => signed(sample - me.sample, course.n) * per
  const cat: CatNow = { spot: stops[0].spot, mood: 'play', since: 0, bearing: 0 }
  let tangled = 0, at = 0, state: 'coming' | 'locked' | 'past' = 'coming', tangledUp = 0
  const mood = (next: CatNow['mood']) => { if (cat.mood !== next) { cat.mood = next; cat.since = 0 } }
  const pick = () => { at = stops.reduce((best, stop, i) => { const far = (k: number) => { const units = ahead(stops[k].sample); return units < 120 ? units + course.length : units }; return far(i) < far(best) ? i : best }, 0); cat.spot = stops[at].spot; state = 'coming'; mood('play') }
  pick()
  return {
    cat,
    step() {
      cat.since += fixedStep
      const stop = stops[at], far = ahead(stop.sample), { x, y, heading } = catSpots[stop.spot], turned = heading - Math.atan2(me.car.y - y, me.car.x - x)
      cat.bearing = Math.atan2(Math.sin(turned), Math.cos(turned))
      if (state === 'coming') {
        mood(far < 620 && far > -100 ? 'ready' : far < 1100 && far > -100 ? 'watch' : 'play')
        if (far < locks && far > 0 && down(me.car)) {
          if (Math.abs(lateral(table)) < bait) { state = 'locked'; table.moment('warn'); table.say('Now! Swerve!', .9) }
          else { state = 'past'; table.say('Too far away. It didn’t bite.', 1.6) }
        }
        if (far < -250) state = 'past'
      } else if (state === 'locked' && far < 26) {
        state = 'past'
        mood('swipe')
        if (Math.abs(lateral(table)) < clear && me.car.phase !== 'crashed') { life.lost++; hop(me.car, .25, 200); table.moment('grab'); table.say(life.over() ? '' : life.left() ? 'Got you! ' + count(life.left(), 'life').replace('lifes', 'lives') + ' left.' : 'Last chance. Not one more!', 2) }
        else { tangled++; tangledUp = 0; table.moment('good'); table.say(tangled < tangles ? `It got the yarn! ${tangles - tangled} to go.` : 'It’s all tangled up!', 2) }
      } else if (state === 'past') {
        if (cat.mood === 'swipe' && cat.since > .5) mood('wash')
        if (far < -900 || far > 1500) pick()
      }
      if (tangled >= tangles) tangledUp += fixedStep
    },
    outcome: () => life.over() ? { stars: 0, line: 'The cat has a new toy.' } : tangledUp > 1.2 ? { stars: life.stars(), line: life.lost ? `One tangled cat. ${count(life.lost, 'swipe')}.` : 'It never laid a paw on you!' } : table.lap() >= laps ? { stars: 0, line: 'The cat got bored and went to find Ace.' } : undefined,
    hud: () => `Yarn ${tangled} of ${tangles} · ${count(life.left(), 'life').replace('lifes', 'lives')} left`,
    things: () => stops.map(({ yarn }): Thing => ({ kind: 'yarn', ...yarn })),
    marks: () => { const far = ahead(stops[at].sample); return state !== 'past' && far > -20 && far < 1300 ? [{ ...stops[at].yarn, radius: 60, tone: state === 'locked' ? 'hot' : 'warn' }] : [] },
    goal: () => stops[at].yarn,
    advice: { off: () => state === 'locked' ? -stops[at].side * 82 : 0 },
  }
}

// ---------------------------------------------------------------- the Games Room's houses
function clearance({ moment, race }: Table, { clock, stars }: { clock: number; stars: number[] }): Rule {
  const lots = games.track.loose.flatMap(({ name, x, y, z }, index) => /^(House|Hotel)/.test(name) ? [{ index, x, y, z, down: false }] : []), me = race.driver(0)
  let left = clock, flat = 0, backing = 0, stuck = 0, steps = 0
  const next = () => lots.filter(lot => !lot.down).sort((a, b) => Math.hypot(a.x - me.car.x, a.y - me.car.y) - Math.hypot(b.x - me.car.x, b.y - me.car.y))[0]
  return {
    step() {
      left = Math.max(0, left - fixedStep)
      if (steps++ % 6) return
      for (const [index, x, y] of race.propChanges()) { const lot = lots.find(lot => lot.index === index && !lot.down); if (lot && (x === undefined || Math.hypot(x - lot.x, y! - lot.y) > 12)) { lot.down = true; flat++; moment('take') } }
    },
    outcome: () => left && flat < lots.length ? undefined : { stars: stars.filter(least => flat >= least).length, line: flat === lots.length ? `The whole street, with ${left.toFixed(1)} s to spare!` : `${flat} of ${lots.length} flattened.` + (flat < stars[0] ? ` You need ${stars[0]}.` : '') },
    hud: () => `${flat} of ${lots.length} houses`,
    clock: () => left,
    goal: () => { const lot = next(); return lot && { x: lot.x, y: lot.y, z: 0 } },
    marks: () => lots.filter(lot => !lot.down).map(({ x, y, z }) => ({ x, y, z, radius: 34, tone: 'warn' })),
    advice: { drive() {
      const lot = next(), { car } = me
      if (!lot) return
      const turn = Math.atan2(lot.y - car.y, lot.x - car.x) - car.heading, off = Math.atan2(Math.sin(turn), Math.cos(turn)), speed = Math.hypot(car.vx, car.vy)
      stuck = speed < 25 ? stuck + 1 : 0
      if (stuck > 60) { backing = 70; stuck = 0 }
      if (backing-- > 0) return { left: false, right: false, gas: false, brake: true, steering: off > 0 ? -1 : 1 }
      return { left: false, right: false, gas: speed < (Math.abs(off) > .6 ? 130 : 230), brake: false, steering: Math.max(-1, Math.min(1, off * 2.5)) }
    } },
  }
}

// ---------------------------------------------------------------- the Kitchen's egg
/** The knocks that crack it: running into something at `knock` units/s, or landing at `land`. Fruit is soft, and the toaster throws every car over at up to `toast`. */
export const eggs = { knock: 235, land: 600, toast: 400, rest: 1 }
function egg(table: Table, { laps, clock }: { laps: number; clock: number }): Rule {
  let cracks = 0, since = 9, left = clock
  return {
    step(hits) {
      since += fixedStep
      left = Math.max(0, left - fixedStep)
      const hard = hits.find(([slot, material, speed]) => slot === 0 && material !== 'bump' && material !== 'food' && speed > (material === 'landing' ? eggs.land : material === 'steel' ? eggs.toast : eggs.knock))
      if (!hard || since < eggs.rest) return
      since = 0
      cracks++
      table.moment('grab')
      table.say(cracks > 2 ? '' : cracks === 2 ? 'Crack! One more and it’s scrambled.' : 'Crack! Careful.', 2)
    },
    outcome: () => cracks > 2 ? { stars: 0, line: 'Scrambled.' } : table.lap() >= laps ? { stars: 3 - cracks, line: cracks ? `Delivered, with ${count(cracks, 'crack')}.` : 'Not a crack in it!' } : left ? undefined : { stars: 0, line: 'The egg has gone cold.' },
    hud: () => 'Egg: ' + ['whole', 'one crack', 'two cracks', 'scrambled'][Math.min(3, cracks)],
    clock: () => left,
  }
}

// ---------------------------------------------------------------- the Garage's treadmill, and its robot vacuum
function treadmill(table: Table, { clock, stars, gains }: { clock: number; stars: number[]; gains: number }): Rule {
  const belt = shed.gym!.treadmill, me = table.race.driver(0), cos = Math.cos(belt.heading), sin = Math.sin(belt.heading)
  const on = () => ({ ahead: (me.car.x - belt.x) * cos + (me.car.y - belt.y) * sin, aside: (me.car.y - belt.y) * cos - (me.car.x - belt.x) * sin })
  let time = 0, off = false, told = 0
  Object.assign(me.car, { x: belt.x + cos * belt.length * .45, y: belt.y + sin * belt.length * .45, z: belt.z, heading: belt.heading, vx: cos * 300, vy: sin * 300 })
  return {
    step() {
      if (off) return
      time = Math.min(clock, time + fixedStep)
      const { ahead, aside } = on()
      if (me.car.phase === 'crashed' || ahead < -10 || ahead > belt.length + 10 || Math.abs(aside) > belt.half + 16) { off = true; table.moment('grab'); return }
      // Over what the belt does already.
      const faster = gains * time / clock * fixedStep
      if (down(me.car)) { me.car.x -= cos * faster; me.car.y -= sin * faster }
      if (told < 2 && time > clock * (told + 1) / 3) { told++; table.moment('warn'); table.say(told === 1 ? 'Faster!' : 'Flat out! Use your boost!', 1.8) }
    },
    outcome: () => off || time >= clock ? { stars: stars.filter(least => time >= least).length, line: time >= clock ? 'You outran the machine!' : `${time.toFixed(1)} seconds.` + (time < stars[0] ? ` You need ${stars[0]}.` : '') } : undefined,
    hud: () => 'Stay on the belt',
    clock: () => clock - time,
    advice: { drive() {
      const { ahead, aside } = on(), turn = belt.heading - me.car.heading - Math.max(-.35, Math.min(.35, aside / 160)), wish = belt.length * .5
      const speed = Math.hypot(me.car.vx, me.car.vy), hold = 300 + gains * time / clock + (wish - ahead) * 1.4
      return { left: false, right: false, gas: speed < hold, brake: false, boost: hold > 445, steering: Math.max(-1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.5)) }
    } },
  }
}
/** It follows the car round. Hit the washer's pedal with the vacuum close behind, and it drives into the jet. */
function vacuumHunt(table: Table, { quick, soakings, laps, soaks }: { quick: number; soakings: number; laps: number; soaks: number }): Rule {
  const { race } = table, me = race.driver(0), hunt = chaser(quick, { ease: table.ease, tuning: { cruise: .9, slowest: .55, fastest: 1.4, keep: 230, pull: .8, falls: 620 } }), { chase } = hunt, life = lives(table.ease, soaks), { jet, trigger } = shed.washer!
  let wet = 0, last = -9, over = 0
  return {
    step() {
      last += fixedStep
      if (wet >= soakings) { over += fixedStep; chase.stopped = true; return }
      if (hunt.step(table.along(), me.car.phase === 'crashed')) { life.lost++; sweep(table, 440); table.moment('grab'); table.say(life.over() ? '' : life.left() ? 'Sucked in! ' + count(life.left(), 'life').replace('lifes', 'lives') + ' left.' : 'Last chance. Not one more!', 2.2) }
      // The treadmill holds a car back, and would make a present of it.
      if (me.surface === 'treadmill') chase.front -= 170 * fixedStep
      const at = table.place(chase.front - 80)
      if (last > 3 && jetOn(table.water()) && Math.abs(at.x - jet.x) < jet.halfX + 90 && Math.abs(at.y - jet.y) < jet.halfY + 120 && at.z < 60) {
        wet++
        last = 0
        hunt.fallBack(900)
        table.moment('good')
        table.say(wet < soakings ? 'Soaked! Once more should do it.' : 'It’s shorted out!', 2.4)
      }
    },
    outcome: () => life.over() ? { stars: 0, line: 'You’re in the dust bag.' } : over > 1.2 ? { stars: life.stars(), line: life.lost ? `Fizz, pop, gone. ${count(life.lost, 'close shave')}.` : 'Fizz, pop, gone. It never touched you!' } : table.lap() >= laps ? { stars: 0, line: 'It’s still running. Lure it into the water.' } : undefined,
    hud: () => `Soaked ${wet} of ${soakings} · ${count(life.left(), 'life').replace('lifes', 'lives')} left`,
    things: () => dress('vacuum', table, chase.front, chase.time),
    threat: () => table.place(chase.front),
    marks: () => [{ x: trigger.x, y: trigger.y, z: 4, radius: 62, tone: 'blue' }],
    goal: () => ({ x: trigger.x, y: trigger.y, z: 0 }),
    advice: { off: sample => { const { x, y, heading } = race.course.pose(sample), away = (trigger.x - x) * Math.cos(heading) + (trigger.y - y) * Math.sin(heading); return Math.abs(away) < 260 && Math.hypot(trigger.x - x, trigger.y - y) < 360 ? (trigger.y - y) * Math.cos(heading) - (trigger.x - x) * Math.sin(heading) : 0 } },
  }
}

// ---------------------------------------------------------------- the finale
/** The last two parts of the mower: Nine on a rope with no boost, while the crew hold it up; and then Ace, stalled behind you. */
function finale(table: Table, { quick, tow, ace, exit, soaks }: { quick: number; tow: number; ace: number; exit: number; soaks: number }): Rule {
  const { race } = table, me = race.driver(0), life = lives(table.ease, soaks), pull = chaser(quick, { ease: table.ease, tuning: { cruise: .92, slowest: .7, fastest: 1.28, keep: 225, headStart: 480 } })
  let { chase } = pull, step = pull.step, stage: 'tow' | 'back' | 'home' = 'tow', helped = 0, away = -1, left = false
  const crew: [number, string, string][] = [[.2, 'Socks', 'turns the sprinkler on it'], [.45, 'Domino', 'topples the plant pots'], [.7, 'Dusty', 'kicks gravel in its engine']]
  // Where the car has been, for what follows it.
  const trail: (Spot & { heading: number })[] = []
  const behind = (units: number) => { let far = 0; for (let i = trail.length - 1; i > 0; i--) { far += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y); if (far >= units) return trail[i - 1] } return trail[0] }
  const stalled = beside(table.place(ace), 30)
  const waitForAce = () => { chase = { front: ace - 2400, speed: 0, gap: 0, time: 0, stopped: false }; step = () => false }
  return {
    before: controls => { if (stage === 'tow') { me.car.charge = 0; return { ...controls, boost: false } } return controls },
    step() {
      const at = table.along(), { car } = me, end = trail.at(-1)
      if (!end || Math.hypot(end.x - car.x, end.y - car.y) > 6) { trail.push({ x: car.x, y: car.y, z: car.z, heading: car.heading }); if (trail.length > 90) trail.shift() }
      if (away >= 0) { away += fixedStep; return }
      const caught = () => { life.lost++; table.moment('grab'); table.say(life.over() ? '' : 'Into the grass box, and out again. ' + (life.left() ? count(life.left(), 'life').replace('lifes', 'lives') + ' left.' : 'Last chance!'), 2.4) }
      if (stage === 'tow') {
        if (step(at, car.phase === 'crashed')) { caught(); sweep(table, 430) }
        const next = crew[helped]
        if (next && at > tow * next[0]) { helped++; pull.fallBack(330); table.moment('good'); table.say(`${next[1]} ${next[2]}!`, 2.4) }
        if (at < tow) return
        stage = 'back'
        car.charge = 1
        waitForAce()
        table.moment('warn')
        table.say('Your boost is back, and the way out is ahead. Behind you, Ace has stalled…', 5)
      } else if (stage === 'back') {
        chase.time += fixedStep
        chase.speed = 130 * (table.ease ? .8 : 1)
        chase.front += chase.speed * fixedStep
        if (Math.hypot(car.x - stalled.x, car.y - stalled.y) < 82 && car.phase !== 'crashed') {
          stage = 'home'
          const run = chaser(quick, { ease: table.ease, tuning: { cruise: .9, slowest: .66, fastest: 1.28, keep: 240, wake: 1.6 } }), { front } = chase
          chase = run.chase
          chase.front = Math.min(front, at - 380)
          step = run.step
          car.charge = 1
          table.moment('good')
          table.say('Ace is moving. Now get everyone out!', 3)
        } else if (chase.front > ace - 40 || chase.front > at - 34) { caught(); waitForAce() }
        else if (at > exit) { left = true; away = 0 }
      } else {
        if (step(at, car.phase === 'crashed')) { caught(); sweep(table, 440) }
        if (at > exit) { away = 0; chase.stopped = true; table.moment('good') }
      }
    },
    outcome: () => life.over() ? { stars: 0, line: 'Straight into the grass box.' } : away > 1.2 ? left ? { stars: 0, line: 'You got away. Ace didn’t. Nine never left anyone behind.' } : { stars: life.stars(), line: life.lost ? `Everyone is out. ${count(life.lost, 'close shave')}.` : 'Everyone is out, and nobody was left behind!' } : undefined,
    hud: () => (stage === 'tow' ? 'Tow Nine to safety. No boost' : stage === 'back' ? 'Go back?' : 'Get to the way out') + ' · ' + count(life.left(), 'life').replace('lifes', 'lives'),
    things: () => dress('mower', table, chase.front, chase.time),
    threat: () => stage === 'back' ? stalled : table.place(chase.front),
    marks: () => stage === 'back' ? [{ ...stalled, radius: 70, tone: 'warn' }] : [],
    goal: () => stage === 'back' ? stalled : undefined,
    extras: () => [undefined, behind(74), stage === 'home' ? behind(150) : stage === 'back' ? { ...stalled, heading: stalled.heading + .5 } : undefined],
    advice: { drive() {
      if (stage !== 'back') return
      const { car } = me, turn = Math.atan2(stalled.y - car.y, stalled.x - car.x) - car.heading, off = Math.atan2(Math.sin(turn), Math.cos(turn))
      // Straight back at it in reverse, if it is behind.
      if (Math.abs(off) > 1.6) { const rear = Math.atan2(Math.sin(off + Math.PI), Math.cos(off + Math.PI)); return { left: false, right: false, gas: false, brake: true, steering: Math.max(-1, Math.min(1, -rear * 2)) } }
      return { left: false, right: false, gas: Math.hypot(car.vx, car.vy) < 200, brake: false, steering: Math.max(-1, Math.min(1, off * 2)) }
    } },
  }
}

// ---------------------------------------------------------------- room by room
/** What a quick driver averages on each track, in units/s: the game's own computer driver at its best. */
const quick = { bedroom: 370, bathroom: 376, games: 366, garage: 347, garden: 382, supermarket: 346 }
const sink = bathroom.hazards.sink
/** Where on the lap an event begins, if not on the grid. */
export const starts: Partial<Record<`${CourseId}/${EventId}`, number>> = { 'bedroom/task': 640, 'games/task': 214, 'garage/task': 762, 'garage/boss': 1010, 'garden/boss': 962 }
export const roomRules: Partial<Record<`${CourseId}/${EventId}`, (table: Table) => Rule>> = {
  'bedroom/task': table => snakeHunt(table, { quick: quick.bedroom, taps: 3, bites: 2, clock: 170 }),
  'bathroom/task': table => dryRun(table, { laps: 2, clock: 160, most: [0, 1, 3] }),
  'bathroom/boss': table => {
    const { course } = table.race, there = course.locate(sink.x, sink.y, sink.z).sample, from = course.finishSample
    return chased(table, { skin: 'wave', quick: quick.bathroom, units: (((there - from) % course.n + course.n) % course.n + course.n) * table.per, soaks: 2, caught: 'Soaked!', unit: 'soaking', lost: 'The wave washed you away.', won: 'Down the plughole it goes!', clean: 'Down the plughole, and you’re still dry!' })
  },
  'desk/boss': table => catHunt(table, { tangles: 3, laps: 3, soaks: 2 }),
  'games/task': table => clearance(table, { clock: 40, stars: [5, 8, 12] }),
  'games/boss': table => chased(table, { skin: 'dominoes', quick: quick.games, units: table.race.course.length * 1.6, soaks: 2, caught: 'Flattened!', unit: 'flattening', lost: 'Double six. You’re out.', won: 'The last domino falls short.', clean: 'You outran the whole box!' }),
  'living/task': table => channels(table, { stations: 10, clock: 90, stars: [6, 8, 10] }),
  'living/boss': table => called(table, { laps: 2, every: 9.5, warns: 3, lasts: 1.3, high: 60, wide: 84, apart: 400, soaks: 2, kind: 'lava', shout: 'The floor is lava!', pad: 'Get on a cushion', what: 'Ouch! Hot!', lost: 'Toast.', won: 'You made it across.', unit: 'burn', clean: 'You never touched the lava!' }),
  'kitchen/task': table => egg(table, { laps: 1, clock: 110 }),
  'kitchen/boss': table => barrage(table, { laps: 2, soaks: 3, courses: ['Starter', 'Main course', 'Dessert'] }),
  'garage/task': table => treadmill(table, { clock: 45, stars: [15, 30, 45], gains: 190 }),
  'garage/boss': table => vacuumHunt(table, { quick: quick.garage, soakings: 2, laps: 3, soaks: 3 }),
  'garden/task': table => chased(table, { skin: 'bees', quick: quick.garden, units: table.race.course.length, soaks: 2, tuning: { cruise: .9, slowest: .7, pull: .7 }, throws: 330, caught: 'Stung!', unit: 'sting', lost: 'Stung once too often.', won: 'The bees have gone home.', clean: 'Not one sting!' }),
  'garden/boss': table => finale(table, { quick: quick.garden, tow: 8000, ace: 7600, exit: 12100, soaks: 2 }),
  'supermarket/boss': table => chased(table, { skin: 'trolley', quick: quick.supermarket, units: table.race.course.length * 1.6, soaks: 3, tuning: { cruise: .85, slowest: .58 }, caught: 'Run over!', unit: 'bump', lost: 'Checked out.', won: 'It’s back in the trolley park.', clean: 'Not a scratch on you!',
    // Its shopping flies out over the driver's head.
    also(own, hunt) { const tins = dropper(own, 'tin', { every: () => 5.4, from: 5 }, () => { hunt.fallBack(120); own.say('Tin on the bonnet!', 1.4) }); return { step: () => tins.step(0), things: tins.things, marks: tins.marks, off: tins.off } } }),
  'beach/boss': table => called(table, { laps: 2, every: 10, warns: 3.6, lasts: 1.6, high: 38, wide: 98, apart: 400, soaks: 3, kind: 'water', shout: 'Big wave! Get to high ground!', pad: 'Get on a mound', what: 'Washed off your wheels!', lost: 'Out with the tide.', won: 'The tide has turned.', unit: 'dunking', clean: 'High and dry!' }),
}
