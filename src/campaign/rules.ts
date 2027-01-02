// The rules of the campaign's tasks and bosses, room by room, over the race that events.ts runs. Each is given the race and the player's car,
// is stepped 120 times a second, and says what is to be seen (`things` and `marks`, drawn by thing-view.ts) and how it went. No drawing.
import { finish, ropeWay, towFrom } from './finish-place.ts'
import type { Paving } from './paving.ts'
import { bathroom } from '../bathroom/bathroom-course.ts'
import type { bathroomHazards } from '../bathroom/hazards.ts'
import { bedroom } from '../bedroom/bedroom-course.ts'
import type { snakeAt } from '../bedroom/hazards.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { track as shed } from '../garage/garage-course.ts'
import type { RogueRobot } from '../garage/gym.ts'
import { jetOn } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWater, GarageWorld } from '../garage/garage-physics.ts'
import { games } from '../games/games-course.ts'
import { catSpots, swat } from '../office/cat.ts'
import type { CatNow } from '../office/office-motion.ts'
import type { CourseId } from '../route.ts'
import type { trackRace } from '../../server/garage-race.ts'
import { catBoss } from './cat-boss.ts'
import type { HockeyMatch } from '../../server/games-race.ts'
import type { SharedView, Shot } from '../track-camera.ts'
import { carBand } from './car-band.ts'
import { dinnerRush } from './crockery.ts'
import { eggDelivery } from './egg.ts'
import type { EggNow } from './egg.ts'
import type { Crockery } from './crockery.ts'
import { lavaBoss } from './lava-boss.ts'
import type { Lava, Pad } from './lava-boss.ts'
import { poolBoss } from './pool-boss.ts'
import { hockeyAfter } from './hockey.ts'
import { arcade } from './arcade/arcade.ts'
import type { Score, Shown } from './arcade/arcade.ts'
import { chaser, chaseTuning } from './chase.ts'
import { trolleyRun } from './layouts/supermarket.ts'
import { beeLine } from './honey.ts'
import { tideDecks } from './layouts/beach.ts'
import type { Jar } from './honey.ts'
import { gymWorkout } from './workout.ts'
import type { Weight } from './workout.ts'
import type { ChaseTuning } from './chase.ts'
import type { EventId } from './house.ts'
import { noHands, swallow, swallowing } from './swallow.ts'
import type { Swallow } from './swallow.ts'
import { closeCall, justMissed, lastMoment, narrowEscapes } from './near-miss.ts'

type Race = ReturnType<typeof trackRace>
export type Hit = readonly [slot: number, material: string, speed: number, ...rest: unknown[]]
export type Spot = { x: number; y: number; z: number }
/** How much wider than it is a ring that beats gets, and how much narrower. */
export const markBeat = .07
/** A ring or disc on the road. `safe` ones are places to stand. `park` is a green ring to stop in, `count` a red one that closes as time
 *  runs out, and `reach` a faint red one round something that is not to be come near. */
export type Mark = Spot & { /** Drawn this much higher, over what would hide it, and brought in line with the camera so that it is still seen round the spot it is for. */ over?: number; /** How it lies where the road climbs, in radians, and which way that is. */ climb?: number; heading?: number; radius: number
  /** How many times longer than it is wide, the way it is headed: 1 is round. */ long?: number; tone: 'warn' | 'hot' | 'safe' | 'blue' | 'dig' | 'pounce' | 'ghost' | 'pot' | 'park' | 'count' | 'reach' }
export type ThingKind = 'nine' | 'rope' | 'pointer' | 'trolley' | 'bee' | 'mower' | 'tin' | 'clod' | 'photo' | 'ticket' | 'car' | 'block' | 'duck' | 'rattle' | 'boat' | 'teddy' | 'stacker' | 'dummy' | 'ball0' | 'ball1' | 'ball2' | 'ball3' | 'board' | 'ourGoal' | 'theirGoal' | 'line' | 'aimLine' | 'shotLine' | 'potLine' | 'missLine'
  | 'note0' | 'note1' | 'note2' | 'note3' | 'note4' | 'landing' | 'landingOn' | 'string'
  /** A room laid out again for one event (layouts.ts): what its road is made of, and its fences. */
  | 'paper' | 'print' | 'plank' | 'ruler' | 'pencil' | 'spill'
  /** On the paper as it runs into the shredder (paper-feed.ts): what is in the way, the stripes before the slot, and what is left of a car. */
  | 'stapler' | 'rubber' | 'hazard' | 'shred' | 'strip'
  /** The edge of a road that an event has laid for itself (layouts.ts), and the line it starts from. */
  | 'lane' | 'grid' | 'bed' | 'bedPale' | 'bedSand' | 'kerbRed' | 'kerbWhite' | 'road'
  /** The Beach's own roads (layouts/beach.ts): a board of a duckboard walk and what it lies on, and a boulder. */
  | 'deck' | 'bearer' | 'boulder'
  /** The television's remote control, and the same with its light on (won-scene.ts). */
  | 'remote' | 'remoteOn'
/** `size` stretches it along, across and up, `tilt` tips it forward (radians). `tint` is for a car: which one it is. */
export type Thing = Spot & { kind: ThingKind; heading: number; tilt?: number; size?: [number, number, number]; /** With kind 'road': an event's own road, drawn in one piece (road-view.ts). */ road?: Paving }
/** Water that is after the car (wave-view.ts). The Bathroom's runs along the road: `spine` is the middle of that every `step` units, from
 *  `ahead` units in front of the wave to its tail, and `left` is how much of it there still is. The Beach's comes over all the low ground:
 *  `age` is s since it reached the car, `at`, less than nothing before; it stays for `lasts`, and leaves the places in `dry` alone. */
export type Water = { kind: 'surge'; front: number; spine: Spot[]; step: number; ahead: number; wide: number; high: number; left: number; time: number }
  | { kind: 'tide'; at: Spot; age: number; lasts: number; high: number; dry: (Spot & { radius: number })[] }
/** `from` is the score that the next try may start with, where only the last part has to be done again. */
/** `ending` is which way the finale went, where that changes the comic after it: `left` is Ace left for somebody else to fetch. */
export type Outcome = { stars: number; line: string; from?: Score; ending?: 'left' }
/** What a driver who knows the rules would do: where across the road to be, and whether to lift, brake, boost or do something else altogether. */
export type Advice = { off?: (sample: number) => number; most?: () => number; push?: () => boolean; /** `pace` is how good a driver it is to be, 1 at best. */ drive?: (pace?: number) => Controls | undefined }
export type Rule = {
  /** Before the car is moved: what the rules leave of what the driver asked for. */
  before?(controls: Controls): Controls
  step(hits: readonly Hit[]): void
  outcome(): Outcome | undefined
  /** It begins in its own time, and needs no countdown. */
  opens?: boolean
  /** Is its opening scene still on, with nothing to drive? `skipIntro` goes on from it. */
  intro?(): boolean
  skipIntro?(): void
  /** How much of it is done, 0 to 1, for whoever is told that they lost. */
  done?(): number
  /** Under the event's name, and what the clock shows if it is not the time so far. */
  hud(): string
  /** The pool table's balls by the number on each: those that have gone down, in order, and those still up. */
  rail?(): { down: number[]; up: number[] }
  clock?(): number
  things?(): Thing[]
  marks?(): Mark[]
  water?(): Water | undefined
  /** The Living Room's floor, and what there is to stand on (lava-view.ts). */
  lava?(): Lava
  /** What the Kitchen drops on the road (crockery-view.ts). */
  crockery?(): Crockery
  /** The Kitchen's egg, on the car's roof and off it (egg-view.ts). */
  egg?(): EggNow
  /** The weights of the Garage's gym circuit (props-view.ts), and how much faster than usual its treadmill runs, units/s. */
  weights?(): readonly Weight[]
  belt?(): number
  /** The Garden's honey (honey-view.ts). */
  jars?(): readonly Jar[]
  /** The Garden's swarm: how far behind the car it is by the road, units, and whether it is at honey or has the car. */
  swarm?(): { gap: number; eating: boolean; carrying: boolean }
  /** The Garage's robot vacuum, off its round: after the car, or put away. */
  rogue?(): RogueRobot
  /** What it is doing to the car that it has in its mouth (vacuum-view.ts). */
  swallow?(): Swallow | undefined
  /** How many of the car's recoveries were that, which the picture does not jump for. */
  spat?(): number
  /** The Study's cat, when the rules move it. */
  cat?: CatNow
  /** What is after the car: the picture leans back towards it, so that it is seen coming. */
  threat?(): Spot | undefined
  /** Where the picture stands still, and how much of the room it takes in. Otherwise it follows the car. `upright` is a screen taller than it is wide.
   *  One that `follows` goes along with the car after all, so the map and the boost stay on the screen. */
  camera?(upright: boolean): Spot & { boundary: (SharedView & { television?: undefined }) | Watching; follows?: boolean } | undefined
  /** Once it is won, where the last of it was: the pocket that the black went down, or the vacuum. The scene after it starts there (won-scene.ts). */
  last?(): Spot & { heading: number }
  /** Puts it as it stands when it has been won, for that scene to be shown again without playing for it. */
  settle?(): void
  /** How fast the car is to be heard going, units/s, when that is not how fast it is moving. */
  speed?(): number
  /** The Bedroom's snake, when it is out of its tank. */
  snake?(): ReturnType<typeof snakeAt>
  /** Something to steer for, for the map. */
  goal?(): Spot | undefined
  /** Cars that are not in the race, by slot, such as Ace in the finale. */
  extras?(): (Spot & { heading: number; roll?: number } | undefined)[]
  advice?: Advice
}
/** The picture on the Games Room's television, which the page draws (arcade/paint.ts). */
export type Watching = { width: number; height: number; angle?: undefined; television: { near: number; from: Shot; shown: Shown } }
/** A note of the Living Room's tune: what plays it, and which of five it is. */
export type Played = `${'piano' | 'record' | 'guitar'}:${number}`
export type Table = {
  race: Race; seed: number; ease: boolean
  /** Somebody who is straight back in, and the score that they carry over if it is only the last part again. */
  again?: boolean; from?: Score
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
  /** Puts the car down on the road this many units on from where it began, if it can stand there. Only the Garage's boss has it. */
  putDown?(units: number): boolean
  /** s since the car was last put back on the road after a fall (on-boards.ts). Pressing Recover is not that. */
  putBack(): number
  moment(name: 'gulp' | 'spit' | 'shot' | `chain${number}` | 'go' | 'puck' | 'puckHard' | 'puckRail' | 'goalOurs' | 'goalTheirs' | 'take' | 'grab' | 'clunk' | 'good' | 'warn' | 'bang' | 'smash' | 'dud' | 'close' | 'slam' | Played): void
  say(text: string, seconds?: number): void
  bathroom?: ReturnType<typeof bathroomHazards>
  /** The Games Room's air hockey puck and pool balls, once somebody is playing with them. */
  air?: HockeyMatch
  /** What lies about in the Living Room when its floor is lava, and what the world is made of. */
  pads?: { pads: Pad[]; triangles: GarageWorld['triangles'] }
}

export const count = (n: number, one: string) => n + ' ' + one + (n === 1 ? '' : 's')
const times = (n: number) => ['never', 'once', 'twice'][n] ?? n + ' times'
export const random = (seed: number) => { let r = seed * 7919 + 13; return () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296 }
const beside = <T extends Spot & { heading: number }>(at: T, off: number): T => ({ ...at, x: at.x - Math.sin(at.heading) * off, y: at.y + Math.cos(at.heading) * off })
export const signed = (value: number, n: number) => { const v = ((value % n) + n) % n; return v > n / 2 ? v - n : v }
export const clamp = (v: number, least: number, most: number) => Math.max(least, Math.min(most, v))
export const down = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
/** How far to the side of the middle of the road the player is: positive to the left. */
const lateral = ({ race }: Table) => { const { car, sample } = race.driver(0), { x, y, heading } = race.course.pose(sample); return (car.y - y) * Math.cos(heading) - (car.x - x) * Math.sin(heading) }
/** Up in the air, with this much of its speed. */
export function hop(car: GarageCar, keeps: number, up: number) {
  if (!down(car)) return
  clearDrift(car)
  Object.assign(car, { vx: car.vx * keeps, vy: car.vy * keeps, phase: 'jump', vz: up, pitchAtTakeoff: car.pitch, airborneFor: 0, launchKind: 'floor', peak: car.z })
}
/** Knocked right over by whatever has hit it, the way that was going: it tumbles, lies there, and is put back on its wheels like any crash. */
export function thrown(car: GarageCar, way = car.heading) {
  if (down(car)) swat(car, way)
}
/** Swept on down the road by whatever has caught it. */
export function sweep(table: Table, speed: number) {
  const { car } = table.race.driver(0), { heading } = table.place(table.along() + 60)
  if (car.phase === 'crashed') return
  Object.assign(car, { vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed, heading })
}
/** Tries that may go wrong before it is lost, and the stars for each: none, one, and any more. */
export const lives = (ease: boolean, most: number) => { const allowed = most + Number(ease); return { allowed, lost: 0, over() { return this.lost > allowed }, stars() { return 3 - Math.min(2, this.lost) }, left() { return Math.max(0, allowed - this.lost) } } }

// ---------------------------------------------------------------- what comes after the car
type Skin = 'wave' | 'trolley' | 'mower'
const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }
/** The wave: the road it lies on, from in front of it to its tail. `gone` runs from 0 to 1 as it goes down a plughole. */
const surge = ({ place }: Table, front: number, time: number, gone: number): Water => ({ kind: 'surge', front, spine: Array.from({ length: 46 }, (_, i) => place(front + 300 - i * 20)), step: 20, ahead: 300, wide: 236, high: 96, left: 1 - smooth(gone), time })
/** What it looks like, out of simple things along the road behind its front. */
function dress(skin: Exclude<Skin, 'wave'>, { place }: Table, front: number, time: number): Thing[] {
  const nose = place(front), back = place(front - 150), heading = Math.atan2(nose.y - back.y, nose.x - back.x)
  return [{ kind: skin, ...nose, heading: skin === 'trolley' ? heading + .07 * Math.sin(time * 9) : heading }]
}

type ChaseSpec = { skin: Skin; quick: number; units: number; soaks: number; tuning?: Partial<ChaseTuning>; caught: string; won: string; clean: string; lost: string; unit: string; throws?: number
  /** Whatever else there is to it. `at` is how far along the car is. */
  also?: (table: Table, chase: ReturnType<typeof chaser>, /** Something of its own has hit the car: that costs a life, as being caught does. */ hit: () => void) => { step(at: number): void; things?(): Thing[]; marks?(): Mark[]; off?(sample: number): number } }
/** While a car that has come off the boards lies on the floor, what is after it comes on as ever, and can have it there. But it is not put
 *  back on them (on-boards.ts) under its nose: then it gets the moment that a car gets after a crash, and no more than that. Call it every
 *  step: it says whether the car is not to be had just now. */
function puttingBack({ race, along }: Table, hunt: ReturnType<typeof chaser>) {
  const me = race.driver(0)
  let times = me.recovery
  return () => {
    if (times === me.recovery) return me.car.phase === 'crashed'
    times = me.recovery
    hunt.putBack(along())
    return true
  }
}
/** Gets to the end of a stretch of road with something behind it. */
function chased(table: Table, spec: ChaseSpec): Rule {
  const { race, ease } = table, me = race.driver(0), hunt = chaser(spec.quick, { ease, tuning: spec.tuning }), { chase } = hunt, life = lives(ease, spec.soaks), more = spec.also?.(table, hunt, () => { life.lost++; table.moment('grab') })
  const escaped = narrowEscapes(spec.tuning?.bite ?? chaseTuning.bite), safe = puttingBack(table, hunt)
  let ended = -1
  return {
    step() {
      const at = table.along()
      if (ended >= 0) { ended += fixedStep; return }
      if (at >= spec.units) { ended = 0; chase.stopped = true; table.moment('good'); return }
      const helpless = safe(), caught = hunt.step(at, helpless)
      if (caught) {
        life.lost++
        table.moment('grab')
        sweep(table, spec.throws ?? 460)
      }
      if (escaped(chase.gap, caught || helpless, fixedStep)) closeCall(me.car, table.moment)
      more?.step(at)
    },
    outcome: () => life.over() ? { stars: 0, line: spec.lost } : ended > 1.1 ? { stars: life.stars(), line: life.lost ? `${spec.won} ${count(life.lost, spec.unit)}.` : spec.clean } : undefined,
    done: () => clamp(table.along() / spec.units, 0, 1),
    hud: () => Math.max(0, Math.round((spec.units - table.along()) / 545)) + ' m to go · ' + count(life.left(), 'life').replace('lifes', 'lives') + ' left',
    things: () => [...spec.skin === 'wave' ? [] : dress(spec.skin, table, chase.front, chase.time), ...more?.things?.() ?? []],
    water: () => spec.skin === 'wave' ? surge(table, chase.front, chase.time, Math.max(0, ended) / 1.1) : undefined,
    marks: () => more?.marks?.() ?? [],
    threat: () => table.place(chase.front),
    advice: { off: more?.off },
  }
}

// ---------------------------------------------------------------- things that come down on the road
type Drop = { at: Spot & { heading: number }; sample: number; off: number; due: number; age: number }
/** Drops things on the road where the car is about to be. `every` is s between them, and `from` s to the first. */
function dropper(table: Table, { every, from, kind = 'tin' }: { every: number; from: number; kind?: 'tin' | 'clod' }, struck: () => void) {
  const { race } = table, me = race.driver(0), rng = random(table.seed), falling: Drop[] = [], reach = 36, warns = 1.25
  let wait = from
  function add(off: number) {
    const { car } = me, ahead = Math.max(150, Math.hypot(car.vx, car.vy) * warns), units = table.along() + ahead, at = beside(table.place(units), off)
    falling.push({ at, sample: me.sample + ahead / table.per, off, due: warns, age: 0 })
  }
  return {
    step() {
      wait -= fixedStep
      if (wait <= 0 && down(me.car)) {
        add(Math.max(-52, Math.min(52, lateral(table))))
        wait = every * (.85 + .3 * rng())
      }
      for (const drop of falling) {
        const before = drop.age
        drop.age += fixedStep
        if (before < drop.due && drop.age >= drop.due) {
          table.moment('bang')
          if (me.car.phase !== 'crashed' && Math.abs(me.car.z - drop.at.z) < 40 && Math.hypot(me.car.x - drop.at.x, me.car.y - drop.at.y) < reach) { thrown(me.car); struck() }
          else if (justMissed(me.car, drop.at, reach)) closeCall(me.car, table.moment)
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

// ---------------------------------------------------------------- the tide
type Deck = { x: number; y: number; halfX: number; halfY: number }
type CallSpec = { laps: number; every: number; warns: number; lasts: number; high: number; wide: number; apart: number; soaks: number; shout: string; pad: string; what: string; lost: string; won: string; clean: string; unit: string
  /** Boards that stand clear of the floor, as good as high ground. */ decks?: Deck[]
  /** Where there are no pads, however far it is: a run to be made between one wave and the next. */ bare?: (at: Spot) => boolean }
/** s that no wave has a car that has been put back after a fall: one that is on its way then goes by it. */
const putBackFor = 1.8
/** Every so often the floor is not to be touched. Off the floor is safe: on high ground, on a deck, or on one of the pads. The pads are
 *  only where there is nothing else: each stretch of low road is cut into equal lengths of no more than `apart`, with a pad at each cut. */
function called(table: Table, spec: CallSpec): Rule {
  const { race, per } = table, { course } = race, { n } = course, me = race.driver(0), life = lives(table.ease, spec.soaks), decks = spec.decks ?? []
  const decked = ({ x, y, z }: Spot) => z > 8 && decks.some(deck => Math.abs(x - deck.x) < deck.halfX && Math.abs(y - deck.y) < deck.halfY)
  const poses = Array.from({ length: n }, (_, k) => course.pose(k)), dry = poses.map(at => at.z > spec.high + 2 || decked(at)), pads: (Mark & { sample: number; off: number })[] = []
  const firstDry = dry.indexOf(true)
  for (let k = 0; firstDry >= 0 && k < n;) {
    const from = (firstDry + k) % n
    if (dry[from]) { k++; continue }
    let long = 1
    while (!dry[(from + long) % n]) long++
    const cuts = Math.ceil((long + 1) * per / spec.apart)
    for (let cut = 1; cut < cuts && !spec.bare?.(poses[from]); cut++) { const sample = (from - 1 + Math.round((long + 1) * cut / cuts) + n) % n; pads.push({ ...poses[sample], radius: spec.wide, tone: 'safe', sample, off: 0 }) }
    k += long
  }
  /** Somewhere to be when it comes: a point of the road that is dry, or in the middle of a pad. */
  const refuge = dry.map((is, k) => is || pads.some(pad => Math.abs(signed(pad.sample - k, n)) * per < pad.radius - 50))
  /** Points of the road from here to the next that is a refuge, or that is not. */
  const until = (from: number, want: boolean) => { let k = 0; while (k < n && refuge[((Math.round(from) + k) % n + n) % n] !== want) k++; return k }
  let time = 0, burnt = false, safe = false, beeped = 0
  const justInTime = lastMoment()
  const cycle = () => time % spec.every, calm = spec.every - spec.warns - spec.lasts
  const warning = () => cycle() >= calm && cycle() < calm + spec.warns, hot = () => cycle() >= calm + spec.warns
  const standsOn = () => pads.find(pad => Math.hypot(me.car.x - pad.x, me.car.y - pad.y) < pad.radius && Math.abs(me.car.z - pad.z) < 30)
  const clear = () => me.car.z > spec.high || decked(me.car)
  const next = (from = me.sample) => pads.reduce((a, b) => { const far = (pad: typeof a) => ((pad.sample - from) % n + n) % n; return far(b) < far(a) ? b : a }, pads[0] ?? { ...poses[0], radius: 0, tone: 'safe', sample: 0, off: 0 })
  /** For a driver who is somewhere safe with the wave on its way: is there no getting to the next safe place, so that this is where to stop? */
  function stay() {
    if (!(standsOn() || clear())) return undefined
    const edge = until(me.sample, false), gap = until(me.sample + edge, true), speed = Math.hypot(me.car.vx, me.car.vy), left = calm + spec.warns - cycle()
    // Still safe for as far as it could get before the wave has gone.
    if (edge * per > Math.max(150, speed * .5)) return undefined
    if (hot()) return edge * per
    // As soon as a wave has gone is as good a time to set out as there will ever be. Otherwise only if there is time: at a good speed,
    // and a little longer from a standing start.
    if (cycle() < .6) return undefined
    return ((edge + gap) * per + 60) / 400 + (speed < 200 ? .8 : 0) > left - .3 ? edge * per : undefined
  }
  return {
    step() {
      const was = cycle()
      time += fixedStep
      const left = calm + spec.warns - cycle(), before = calm + spec.warns - was
      // It is said once. After that the sea drawing back, the count and the beeps say it.
      if (was < calm && cycle() >= calm) { if (time < spec.every) table.say(spec.shout, spec.warns); table.moment('warn'); beeped = 3 }
      else if (warning() && Math.ceil(left) < Math.ceil(before) && beeped-- > 0) table.moment('warn')
      // Up on one, or on high ground, with no time to spare.
      if (justInTime(calm + spec.warns - cycle(), down(me.car) && (!!standsOn() || clear()), burnt)) closeCall(me.car, table.moment)
      if (!hot()) { burnt = safe = false; return }
      // Whoever has made it on to one is safe until it is over, wherever the sea takes them. So is a car that has only just been put back after a fall: that may be down at
      // the foot of the groyne, where no car can be put, and it has had no time to get up that.
      safe ||= !!standsOn() || table.putBack() < putBackFor
      if (burnt || safe || !down(me.car) || clear()) return
      burnt = true
      life.lost++
      thrown(me.car)
      table.moment('grab')
    },
    outcome: () => life.over() ? { stars: 0, line: spec.lost } : table.lap() >= spec.laps ? { stars: life.stars(), line: life.lost ? `${spec.won} ${count(life.lost, spec.unit)}.` : spec.clean } : undefined,
    done: () => clamp(table.along() / (spec.laps * course.length), 0, 1),
    hud: () => (warning() ? spec.pad + ': ' + Math.ceil(calm + spec.warns - cycle()) : hot() ? 'Stay there!' : spec.laps > 1 ? `Lap ${Math.min(spec.laps, table.lap() + 1)} of ${spec.laps}` : Math.round(100 * clamp(table.along() / course.length, 0, 1)) + '%') + ' · ' + count(life.left(), 'life').replace('lifes', 'lives'),
    water(): Water | undefined {
      // The last one is still draining away as the clock starts again.
      const since = cycle() - calm - spec.warns, age = since < -spec.every / 2 && time > spec.every ? since + spec.every : since, near = (pad: Spot) => Math.hypot(pad.x - me.car.x, pad.y - me.car.y)
      // It leaves the pads alone, and the decks: a row of rounds along each.
      const boards = decks.flatMap(deck => { const rounds = Math.ceil(deck.halfX / deck.halfY); return Array.from({ length: rounds }, (_, k) => ({ x: deck.x - deck.halfX + (k + .5) * 2 * deck.halfX / rounds, y: deck.y, z: 0, radius: deck.halfY * 1.25 })) })
      return { kind: 'tide', at: { x: me.car.x, y: me.car.y, z: me.car.z }, age, lasts: spec.lasts, high: spec.high, dry: [...pads, ...boards].sort((a, b) => near(a) - near(b)).slice(0, 6) }
    },
    marks: () => pads.filter(pad => Math.abs(signed(pad.sample - me.sample, n)) * per < 1500),
    advice: {
      off: sample => pads.find(pad => Math.abs(signed(pad.sample - sample, n)) < 9)?.off ?? 0,
      // Stops where it is safe, once there is no time to get to the next such place.
      drive() {
        const room = stay()
        if (room === undefined || room > 70 && !standsOn()) return undefined
        return { left: false, right: false, gas: false, brake: (me.car.vx * Math.cos(me.car.heading) + me.car.vy * Math.sin(me.car.heading)) > 20 }
      },
      most() {
        const room = stay()
        if (room !== undefined) return Math.max(60, room * 1.4)
        if (clear() || !warning() && !hot()) return Infinity
        const pad = standsOn() ?? next(), far = Math.hypot(me.car.x - pad.x, me.car.y - pad.y)
        return until(me.sample, true) * per > far + 150 ? Infinity : Math.max(90, far * 1.5)
      },
    },
  }
}

// ---------------------------------------------------------------- the Bathroom's dry run
/** Which side of the road is dry, wherever the middle of it is wet: a puddle, a spill, or the shower's tray. Looked for along the road
 *  that the run is on (layouts/bathroom.ts), and told to the game's own driver a little before it gets there. */
function dryWays({ race, support }: Table) {
  const { course } = race, { shower } = bathroom.hazards, wide = 16, early = 12
  const wet = (x: number, y: number, z: number) => support!(x, y, z + 6)?.kind === 'wet' || z < 12 && Math.abs(x - shower.x) < shower.halfX && Math.abs(y - shower.y) < shower.halfY && y < shower.dry
  const ways = Array.from({ length: course.n }, (_, sample) => {
    const { x, y, z, heading } = course.pose(sample), at = (off: number) => wet(x - Math.sin(heading) * off, y + Math.cos(heading) * off, z)
    return [-wide, 0, wide].some(at) ? [44, -44, 52, -52, 60, -60, 68, -68].find(off => ![-wide, 0, wide].some(more => at(off + more))) ?? 0 : 0
  })
  // The same side all the way past one stretch of wet: the one it needs at its widest.
  return ways.map((_, sample) => { let far = 0; for (let k = -early; k <= early; k++) { const off = ways[((sample + k) % course.n + course.n) % course.n]; if (Math.abs(off) > Math.abs(far)) far = off } return far })
}
/** `most` is the most splashes for one star, two and three, and `brisk` the seconds after which a dry run is worth two stars, and one. */
function dryRun(table: Table, { laps, clock, most, brisk }: { laps: number; clock: number; most: number[]; brisk: number[] }): Rule {
  const { car } = table.race.driver(0), hazards = table.bathroom!
  if (table.ease) { clock += 15; most = [...most.slice(0, -1), most.at(-1)! + 1] }
  let splashes = 0, soaked = false, dried = 9, left = clock
  const ways = dryWays(table)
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
      }
      dried = wet ? 0 : dried + fixedStep
      soaked = !!wet
    },
    outcome() {
      const dry = most.filter(each => splashes <= each).length, stars = Math.min(dry, 3 - brisk.filter(each => clock - left > each).length)
      if (!dry) return { stars: 0, line: `Soaked! ${count(splashes, 'splash').replace('splashs', 'splashes')}.` }
      if (table.lap() >= laps) return { stars, line: splashes ? `${count(splashes, 'splash').replace('splashs', 'splashes')}. Nearly dry.` : stars < 3 ? 'Dry, but slow.' : 'Bone dry!' }
      if (!left) return { stars: 0, line: 'Dry, but out of time.' }
    },
    done: () => clamp(table.along() / (laps * table.race.course.length), 0, 1),
    hud: () => `Lap ${Math.min(laps, table.lap() + 1)} of ${laps} · ${count(splashes, 'splash').replace('splashs', 'splashes')}`,
    clock: () => left,
    advice: { off: sample => ways[Math.round(sample) % ways.length] ?? 0 },
  }
}

// ---------------------------------------------------------------- the Bedroom's snake
const reptile = bedroom.hazards.snake
/** The snake is out of its tank. Catch it up and tap its tail three times. After each of the first two it turns and strikes; after the third it
 *  has had enough, and comes after the car, which leads it round to its tank and in. */
function snakeHunt(table: Table, { quick, taps, bites, clock }: { quick: number; taps: number; bites: number; clock: number }): Rule {
  const { race, per, support } = table, { course } = race, me = race.driver(0), life = lives(table.ease, bites), { long, tank } = reptile
  if (table.ease) clock += 30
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
  }
  const body = (): ReturnType<typeof snakeAt> => {
    const coil = poised(), strike = lunge(), neck = long * .36, tip = trail.at(-1)!, to = ring ?? tip
    const dx = to.x - tip.x, dy = to.y - tip.y, far = Math.hypot(dx, dy) || 1
    return { body: Array.from({ length: 45 }, (_, i) => {
      const d = (i / 44) ** 1.15 * long, at = along(d), k = Math.max(0, 1 - d / neck)
      if (!k || !coil) return at
      // Reared up and drawn into an S, and then out along the way it strikes.
      const bend = Math.sin(k * 2 * Math.PI) * 30 * coil * (1 - strike), out = k ** 1.4 * strike * Math.min(far, neck * 1.25) - k * 34 * coil * (1 - strike)
      return { x: at.x + dx / far * out - dy / far * bend, y: at.y + dy / far * out + dx / far * bend, z: at.z + coil * k ** 1.6 * (38 - 22 * strike) }
    }), coil, strike, way: [dx / far, dy / far], struck: false, since: 0, warns: mood === 'aims' || mood === 'waits' }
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
          // The car is at its tail, so it is this far along the road too, however many laps either has counted. A snake that had got a lap
          // ahead of a slow car, or a car that crossed from one stretch of road to another, was otherwise never "driven past".
          nose -= Math.round((nose - d - at) / course.length) * course.length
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
          // Put back after a fall, the car has it no nearer behind than it would a chaser (chase.ts), and a moment to be off.
          if (table.putBack() < fixedStep * 1.5) { nose = Math.min(nose, at - chaseTuning.behind); spared = Math.max(spared, chaseTuning.mercy) }
          if (gap < 34 && spared < 0 && car.phase !== 'crashed') { bitten(.9); sweep(table, 440); rests = 1.3 }
        }
        if (nose > tankAt + 150 && at > nose) { table.moment('good'); table.say('Got it!', 2); turn('home') }
      }
      creep()
    },
    outcome: () => life.over() ? { stars: 0, line: 'Squeezed.' } : mood === 'home' && since > 1.2 ? { stars: life.stars(), line: life.lost ? `Back in its tank. ${count(life.lost, 'bite')}.` : 'Back in its tank, and never a bite!' } : left ? undefined : { stars: 0, line: 'It’s gone down the back of the wardrobe.' },
    // Three taps, and then the way to its tank.
    done: () => mood === 'home' ? 1 : .75 * clamp(tapped / taps, 0, 1),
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

// ---------------------------------------------------------------- the Garage's robot vacuum
/** It follows the car round. Hit the washer's pedal with the vacuum close behind, and it drives into the jet. `laps` is how many times round
 *  there is to do it in, and need not be whole. `tuning` is how it chases (chase.ts). A car that it catches goes in under it and comes out again
 *  a little further on (swallow.ts), and then it stands there until the car has the start that it had to begin with. */
function vacuumHunt(table: Table, { quick, soakings, laps, soaks, tuning }: { quick: number; soakings: number; laps: number; soaks: number; tuning: Partial<ChaseTuning> }): Rule {
  const { race } = table, me = race.driver(0), { car } = me, hunt = chaser(quick, { ease: table.ease, tuning }), { chase, rules } = hunt, life = lives(table.ease, soaks), { jet, trigger } = shed.washer!, escaped = narrowEscapes(rules.bite)
  /** units: how far in front of it a car is put down, how far behind its front the middle of it is, and about how much a car gains on it while
   *  it gets up to speed. */
  const clear = rules.bite + swallowing.ahead, middle = 60, going = 110
  let wet = 0, last = -9, over = 0, putBack = me.recovery, had: number = rules.headStart, held: ReturnType<typeof swallow> | undefined, swallowed = false, still = 0, spat = 0
  const pose = () => {
    const nose = table.place(chase.front + 22), tail = table.place(chase.front - 142)
    return { x: (nose.x + tail.x) / 2, y: (nose.y + tail.y) / 2, z: (nose.z + tail.z) / 2, heading: Math.atan2(nose.y - tail.y, nose.x - tail.x), pitch: Math.atan2(nose.z - tail.z, Math.hypot(nose.x - tail.x, nose.y - tail.y) || 1) }
  }
  function bite() {
    const at = Math.max(table.along(), chase.front + rules.bite)
    life.lost++
    table.moment('grab')
    held = swallow(car, pose(), life.over(), () => {
      // In front of where it was caught, or as little further on as it can stand. Where that is nowhere, it is behind that, and the vacuum with it.
      const spot = [...Array.from({ length: 16 }, (_, i) => i * 10), ...Array.from({ length: 30 }, (_, i) => -10 - i * 10)].map(more => at + swallowing.ahead + more).find(units => table.putDown!(units))
      if (spot === undefined) me.recover()
      hunt.stand(spot ?? table.along(), clear)
    }, table.moment)
  }
  return {
    before: controls => held ? noHands : controls,
    step() {
      last += fixedStep
      if (wet >= soakings) { over += fixedStep; chase.stopped = true; return }
      if (held) {
        chase.time += fixedStep
        const through = held.step()
        // The picture does not jump for its being put down, nor for on-boards.ts seeing to one that the vacuum has had from the floor under the boards.
        spat += me.recovery - putBack
        putBack = me.recovery
        if (!through) return
        swallowed = life.over()
        if (swallowed) return
        held = undefined
        had = rules.headStart
      }
      const at = table.along(), crashed = car.phase === 'crashed'
      // While a car that has come off the boards lies on the floor the vacuum comes on as ever, and can have it there. But one that is put back
      // on the road, from there (on-boards.ts) or after a crash, is given the lead that it had when it came off, and the vacuum stands until
      // it has it, as after a bite: up to `waits`, and less what the car gains while the vacuum gets going again, so that nobody shakes it off by
      // going over the side.
      if (putBack !== me.recovery) { putBack = me.recovery; hunt.stand(at, clear, clamp(had - going, rules.waits - going, rules.waits)) }
      else if (!crashed && hunt.waits() === undefined && Math.abs(car.z - table.place(at).z) < 12) had = chase.gap
      const caught = hunt.step(at, crashed), waiting = hunt.waits() !== undefined
      if (caught) return bite()
      still += ((waiting ? 1 : 0) - still) * fixedStep * 9
      if (escaped(chase.gap, crashed || waiting, fixedStep)) closeCall(car, table.moment)
      // The treadmill holds a car back, and would make a present of it.
      if (!waiting && me.surface === 'treadmill') chase.front -= 170 * fixedStep
      const body = table.place(chase.front - 80)
      // Soaked: seen and heard, not said. It spins on the spot and its light stutters (`rogue`).
      if (last > 3 && jetOn(table.water()) && Math.abs(body.x - jet.x) < jet.halfX + 90 && Math.abs(body.y - jet.y) < jet.halfY + 120 && body.z < 60) {
        wet++
        last = 0
        // The last time, it stays there in the water.
        if (wet < soakings) hunt.fallBack(900)
        table.moment('good')
      }
    },
    outcome: () => swallowed ? { stars: 0, line: 'You’re in the dust bag.' } : over > 1.2 ? { stars: life.stars(), line: life.lost ? `Fizz, pop, gone. It caught you ${times(life.lost)}.` : 'Fizz, pop, gone. It never touched you!' } : !held && table.along() >= laps * race.course.length ? { stars: 0, line: 'It’s still running. Lure it into the water.' } : undefined,
    done: () => clamp(wet / soakings, 0, 1),
    hud: () => `Soaked ${wet} of ${soakings} · ${count(life.left(), 'life').replace('lifes', 'lives')} left`,
    // It is the one that goes round the gym floor the rest of the time. Its light stutters: something in there has come loose.
    rogue() {
      const at = pose(), { time } = chase, left = hunt.waits()
      if (held) {
        const { ahead, up, turn, tip } = held.judder(), choking = held.look().car < .5
        return { x: at.x + Math.cos(at.heading) * ahead, y: at.y + Math.sin(at.heading) * ahead, z: at.z + up, heading: at.heading + turn, pitch: at.pitch + tip, lit: choking ? Number(Math.sin(time * 43) > .2) * .8 : 1 }
      }
      const wobble = chase.stopped ? 0 : (.10 * Math.sin(time * 11) + .06 * Math.sin(time * 17.3)) * (1 - .88 * still), flash = Math.sin(time * 13) > -.25
      return { ...at, heading: at.heading + wobble + (wet && last < 1.6 ? last * 9 : 0),
        // Standing, it blinks dimly, and is wide awake again when it goes.
        lit: chase.stopped ? 0 : last < 1.6 && wet ? Number(Math.sin(time * 17) > .5) * .6 : left !== undefined ? Number(Math.sin(time * 9) > 0) * .45 : flash ? 1 : 0 }
    },
    last: () => ({ ...pose() }),
    settle() {
      // In the jet, with the car a little further on.
      const far = (units: number) => { const { x, y } = table.place(units - 80); return Math.hypot(x - jet.x, y - jet.y) }, rounds = Array.from({ length: Math.floor(race.course.length / 10) }, (_, i) => i * 10)
      chase.front = rounds.reduce((best, units) => far(units) < far(best) ? units : best)
      table.putDown?.(chase.front + 260)
      wet = soakings
      over = 2
    },
    swallow: () => held?.look(),
    spat: () => spat,
    threat: () => table.place(chase.front),
    marks() {
      const left = hunt.waits(), pedal: Mark = { x: trigger.x, y: trigger.y, z: 4, radius: 62, tone: 'blue' }
      if (left === undefined || held || wet >= soakings) return [pedal]
      // A ring that closes on the vacuum: it goes when the ring has shut.
      const at = table.place(chase.front - middle)
      return [pedal, { ...at, z: at.z + 2, radius: 84 + 50 * left, tone: 'reach' }]
    },
    goal: () => ({ x: trigger.x, y: trigger.y, z: 0 }),
    advice: { off: sample => { const { x, y, heading } = race.course.pose(sample), away = (trigger.x - x) * Math.cos(heading) + (trigger.y - y) * Math.sin(heading); return Math.abs(away) < 260 && Math.hypot(trigger.x - x, trigger.y - y) < 360 ? (trigger.y - y) * Math.cos(heading) - (trigger.x - x) * Math.sin(heading) : 0 } },
  }
}

// ---------------------------------------------------------------- the finale
/** The rest of the mower. Nine is on a rope with no boost, while the crew hold it up. Then Ace is stalled in the grass behind you, the way out is
 *  open, and the mower is coming for him. Nobody says which way to go: the driving decides. Whoever turns back lets go of Nine, fetches Ace, and has
 *  his push and the boost for the way out. Whoever drives on gets out as well, and it is Button who goes back. */
function finale(table: Table, { quick, tow, ace, exit, soaks }: { quick: number; tow: number; ace: number; exit: number; soaks: number }): Rule {
  const { race } = table, me = race.driver(0), life = lives(table.ease, soaks), pull = chaser(quick, { ease: table.ease, tuning: { cruise: .97, slowest: .8, fastest: 1.28, keep: 215, headStart: finish.mower } })
  let { chase } = pull, step = pull.step, stage: 'tow' | 'choice' | 'home' | 'out' = 'tow', helped = 0, away = -1, told = false, hooked = true, clock = 0, since = 0
  const escaped = narrowEscapes(chaseTuning.bite)
  /** The car has crashed, or has just been put back after a fall: then the mower is not to be right behind it. */
  const helpless = (at: number) => { if (table.putBack() < fixedStep * 1.5 && !held()) { chase.front = Math.min(chase.front, at - chaseTuning.behind); return true } return me.car.phase === 'crashed' }
  const crew: [number, string, string][] = [[.2, 'Socks', 'turns the sprinkler on it'], [.45, 'Domino', 'topples the plant pots'], [.7, 'Dusty', 'kicks gravel in its engine']]
  /** units: how far on is far enough to have left him, and how near him the mower can come before somebody has to go; and units/s it comes at. */
  const gone = 1900, last = 600, creep = 165 * (table.ease ? .8 : 1)
  // Where the car has been, for what follows it.
  type Stand = Spot & { heading: number }
  // It starts with the way from Nine, who was left a little to the side, to where the car waits in front of him.
  const trail: Stand[] = ropeWay().map(at => ({ ...at, z: 0 }))
  const behind = (units: number) => { let far = 0; for (let i = trail.length - 1; i > 0; i--) { far += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y); if (far >= units) return trail[i - 1] } return trail[0] }
  const spot = beside(table.place(ace), 44), stalled: Stand = { ...spot, heading: spot.heading + .5 }, far = (units: number) => (Math.max(0, units) / 545).toFixed(1) + ' m'
  /** Where Nine waits, off to the side, while Ace is fetched, and how far along the road that is. */
  let parked: Stand | undefined, parkedAt = 0, furthest = 0
  /** Button, by the road, on his way to Ace and then out with him. */
  let button = 0, fetched = false
  // Whoever drives on has the harder road out: no push, no boost, and the mower throws clods of turf down on the road ahead. Each one that lands on the car costs a life.
  const spat = dropper(table, { every: .9, from: .4, kind: 'clod' }, () => { life.lost++; table.moment('grab') })
  const nine = () => hooked ? behind(74) : parked
  /** It has stopped there since the gravel, and is not in a hurry. */
  const held = () => helped === crew.length && stage === 'tow'
  const between = (a: Stand, b: Stand, k: number): Stand => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, heading: a.heading + Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)) * k })
  const aceNow = () => {
    if (stage === 'home') return between(stalled, behind(116), smooth(since / .9))
    if (stage === 'out' && fetched) return between(stalled, beside(table.place(button - 78), -40), smooth(since / .9))
    return stage === 'tow' && !held() ? undefined : stalled
  }
  const buttonNow = () => { if (stage !== 'out') return; const at = beside(table.place(button), -40); return fetched ? at : { ...at, heading: at.heading + Math.PI } }
  const rope = (front: Stand, back: Stand): Thing => {
    const x0 = front.x - Math.cos(front.heading) * 19, y0 = front.y - Math.sin(front.heading) * 19, x1 = back.x + Math.cos(back.heading) * 19, y1 = back.y + Math.sin(back.heading) * 19
    return { kind: 'rope', x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (front.z + back.z) / 2 + 7, heading: Math.atan2(y1 - y0, x1 - x0), size: [Math.hypot(x1 - x0, y1 - y0), 2.6, 2.6] }
  }
  return {
    // Only Ace, pushing, makes up for what Nine weighs.
    before: controls => { if (hooked && stage !== 'home') { me.car.charge = 0; return { ...controls, boost: false } } return controls },
    step() {
      const at = table.along(), { car } = me, end = trail.at(-1)
      if (!end || Math.hypot(end.x - car.x, end.y - car.y) > 6) { trail.push({ x: car.x, y: car.y, z: car.z, heading: car.heading }); if (trail.length > 90) trail.shift() }
      clock += fixedStep
      since += fixedStep
      if (away >= 0) { away += fixedStep; return }
      const caught = () => { life.lost++; table.moment('grab') }
      if (stage === 'tow') {
        if (!held() && step(at, helpless(at))) { caught(); sweep(table, 430) }
        if (!told) { told = true; table.say('Nine’s hooked on. No boost while you tow!', 4) }
        const next = crew[helped]
        if (next && at > tow * next[0]) { helped++; if (helped < crew.length) pull.fallBack(210); table.moment('good'); table.say(`${next[1]} ${next[2]}!`, 2.4) }
        // Past him; or stopped beside him, for whoever has seen him already.
        if (at < tow && !(held() && Math.hypot(car.x - stalled.x, car.y - stalled.y) < 82 && Math.hypot(car.vx, car.vy) < 60)) return
        stage = 'choice'
        since = 0
        furthest = at
        chase.front = Math.min(chase.front, ace - 2200)
        table.say('Ace, behind you: “I’ve stalled. Go on, get Nine out!”', 5)
      } else if (stage === 'choice') {
        const { heading } = table.place(at), facing = Math.cos(car.heading - heading), on = car.vx * Math.cos(heading) + car.vy * Math.sin(heading)
        chase.time += fixedStep
        chase.front += creep * fixedStep
        // His horn: three times, and then no more.
        if (hooked && since < 4.5 && Math.floor(since / 1.5) !== Math.floor((since - fixedStep) / 1.5)) table.moment('warn')
        if (hooked) {
          furthest = Math.max(furthest, at)
          // Turned round, or backing up: Nine lets go of the rope, and rolls out of the way.
          if (facing < -.2 || at < furthest - 60) { parked = { ...behind(74) }; parkedAt = at - 74; hooked = false; car.charge = 1; table.moment('clunk') }
        } else {
          const side = beside(table.place(parkedAt), -42), k = 1 - Math.exp(-fixedStep * 5)
          parked = { ...parked!, x: parked!.x + (side.x - parked!.x) * k, y: parked!.y + (side.y - parked!.y) * k }
          // And has it again if the car comes past on its way out after all.
          if (facing > .5 && on > 40 && at > parkedAt + 40) { hooked = true; furthest = at; table.moment('good') }
        }
        if (Math.hypot(car.x - stalled.x, car.y - stalled.y) < 82 && car.phase !== 'crashed') {
          stage = 'home'
          since = 0
          const run = chaser(quick, { ease: table.ease, tuning: { cruise: .96, slowest: .78, fastest: 1.28, keep: 225, wake: 1.4 } }), { front } = chase
          chase = run.chase
          chase.front = Math.min(front, at - 380)
          step = run.step
          car.charge = 1
          table.moment('good')
          table.say('“You came back,” says Ace.', 3)
        } else if (hooked) {
          // That is an answer too. Button comes the other way.
          if (at > tow + gone || chase.front > ace - last) { stage = 'out'; button = at + 700; table.say('Button turns round, and goes back for Ace.', 3) }
        } else if (chase.front > ace - 40 || chase.front > at - 34) { caught(); Object.assign(chase, { front: ace - 2400, speed: 0 }) }
      } else if (stage === 'out' && !fetched) {
        spat.step()
        button -= 460 * fixedStep
        chase.time += fixedStep
        chase.front = Math.min(ace - 60, chase.front + creep * fixedStep)
        // Out of sight, it is as good as done.
        if (button <= ace || button < at - 1300) { fetched = true; since = 0; button = ace; chase.front = Math.max(chase.front, at - 900) }
      } else {
        const had = step(at, helpless(at))
        if (had) { caught(); sweep(table, 440) }
        if (stage === 'out') { button += 460 * fixedStep; spat.step() }
        // There is a boost to win only with Ace there.
        else if (escaped(chase.gap, had || car.phase === 'crashed', fixedStep)) closeCall(car, table.moment)
        // Past where Nine waits, he is back on the rope.
        if (!hooked && at > parkedAt + 114) { hooked = true; table.moment('good'); table.say('Nine’s hooked on, and Ace is pushing. Boost!', 2.6) }
      }
      if ((stage === 'home' || stage === 'out') && at > exit) { away = 0; chase.stopped = true; table.moment('good') }
    },
    outcome: () => life.over() ? { stars: 0, line: 'Straight into the grass box.' } : away <= 1.2 ? undefined
      : stage === 'out' ? { stars: life.stars(), line: `Nine is out. It was Button who went back for Ace.${life.lost ? ` The mower caught you ${times(life.lost)}.` : ''}`, ending: 'left' }
      : { stars: life.stars(), line: life.lost ? `Everyone is out. The mower caught you ${times(life.lost)}.` : 'Everyone is out, and nobody was left behind!' },
    // Towing him clear is the long part of it.
    done: () => stage === 'tow' ? .6 * clamp(table.along() / tow, 0, 1) : stage === 'choice' ? .6 + (hooked ? 0 : .15 * clamp((tow - table.along()) / (tow - ace), 0, 1)) : .75 + .25 * clamp((table.along() - ace) / (exit - ace), 0, 1),
    hud: () => (stage === 'tow' ? 'Tow Nine ' + far(tow - table.along()) : stage === 'choice' && !hooked ? 'Ace ' + far(Math.hypot(me.car.x - stalled.x, me.car.y - stalled.y)) : 'Way out ' + far(exit - table.along())) + ' · ' + count(life.left(), 'life').replace('lifes', 'lives'),
    things: () => {
      const { car } = me, all = dress('mower', table, chase.front, chase.time), at = nine(), by = buttonNow()
      if (at) all.push({ kind: 'nine', ...at })
      if (hooked && at) all.push(rope(car, at))
      if (by && fetched) all.push(rope(by, aceNow()!))
      if (stage === 'out') all.push(...spat.things())
      if (stage === 'choice') {
        // The arrow shows the way out. Once the car has turned back it shows the way to him.
        const to = hooked ? table.place(table.along() + 300) : stalled, way = Math.atan2(to.y - car.y, to.x - car.x), off = 62 + 7 * Math.sin(clock * 6)
        if (Math.hypot(to.x - car.x, to.y - car.y) > 120) all.push({ kind: 'pointer', x: car.x + Math.cos(way) * off, y: car.y + Math.sin(way) * off, z: car.z + 22, heading: way })
      }
      return all
    },
    threat: () => held() || stage === 'choice' || stage === 'out' && !fetched ? stalled : table.place(chase.front),
    marks: () => stage === 'choice' ? [{ ...stalled, radius: 70, tone: 'warn' }] : stage === 'out' ? spat.marks() : [],
    goal: () => stage === 'choice' ? stalled : undefined,
    extras: () => [undefined, buttonNow(), aceNow()],
    advice: { off: sample => stage === 'out' ? spat.off(sample) : 0, drive() {
      if (stage !== 'choice') return
      const { car } = me, turn = Math.atan2(stalled.y - car.y, stalled.x - car.x) - car.heading, off = Math.atan2(Math.sin(turn), Math.cos(turn))
      // Straight back at it in reverse, if it is behind.
      if (Math.abs(off) > 1.6) { const rear = Math.atan2(Math.sin(off + Math.PI), Math.cos(off + Math.PI)); return { left: false, right: false, gas: false, brake: true, steering: Math.max(-1, Math.min(1, -rear * 2)) } }
      return { left: false, right: false, gas: Math.hypot(car.vx, car.vy) < 200, brake: false, steering: Math.max(-1, Math.min(1, off * 2)) }
    } },
  }
}

// ---------------------------------------------------------------- room by room
/** What a quick driver averages on each track, in units/s: the game's own computer driver at its best. */
const quick = { bedroom: 370, bathroom: 376, garage: 370, garden: 382, supermarket: 346 }
/** The runaway trolley: how it keeps up (chase.ts), how much of its speed a bend takes off it and how far ahead it meets one, and s between the tins that fly out of it. */
const trolley = { tuning: { cruise: 1.08, slowest: .74, fastest: 1.4, keep: 200, pull: .9 } as Partial<ChaseTuning>, skids: .55, sees: 150, tins: 5.4 }
const sink = bathroom.hazards.sink
/** Where on the lap an event begins, if not on the grid. */
export const starts: Partial<Record<`${CourseId}/${EventId}`, number>> = { 'bedroom/task': 640, 'games/boss': 146, 'living/task': 772, 'garden/boss': towFrom }
export const roomRules: Partial<Record<`${CourseId}/${EventId}`, (table: Table) => Rule>> = {
  'bedroom/task': table => snakeHunt(table, { quick: quick.bedroom, taps: 3, bites: 2, clock: 170 }),
  'bathroom/task': table => dryRun(table, { laps: 1, clock: 75, most: [0, 1, 3], brisk: [56, 64] }),
  'bathroom/boss': table => {
    const { course } = table.race, there = course.locate(sink.x, sink.y, sink.z).sample, from = course.finishSample
    return chased(table, { skin: 'wave', quick: quick.bathroom, units: ((there - from) % course.n + course.n) % course.n * table.per, soaks: 2, caught: 'Soaked!', unit: 'soaking', lost: 'The wave washed you away.', won: 'Down the plughole it goes!', clean: 'Down the plughole, and you’re still dry!' })
  },
  'desk/boss': table => catBoss(table, { soaks: 2 }),
  'games/task': table => hockeyAfter(table, arcade(table)),
  'games/boss': table => poolBoss(table),
  'living/task': table => carBand(table),
  'living/boss': table => lavaBoss(table, table.pads!.pads, table.pads!.triangles),
  'kitchen/task': eggDelivery,
  'kitchen/boss': dinnerRush,
  'garage/task': table => gymWorkout(table),
  'garage/boss': table => vacuumHunt(table, { quick: quick.garage, soakings: 2, laps: 2.4, soaks: 3, tuning: { cruise: .9, slowest: .78, fastest: 1.4, keep: 230, pull: .8, falls: 0 } }),
  'garden/task': table => beeLine(table),
  'garden/boss': table => finale(table, { quick: quick.garden, tow: 7140, ace: 6990, exit: 11490, soaks: 2 }),
  // The length of its road is the chase (layouts/supermarket.ts). A trolley cannot take a bend: where the road turns under it, it loses up to `skids` of its speed, and so
  // falls behind in every corner and comes back down every straight.
  'supermarket/boss': table => chased(table, { skin: 'trolley', quick: quick.supermarket, units: table.race.course.length * ((trolleyRun.to - trolleyRun.from + 1) % 1), soaks: 3, tuning: trolley.tuning, caught: 'Run over!', unit: 'bump', lost: 'Checked out.', won: 'It’s back in the trolley park.', clean: 'Not a scratch on you!',
    // Its shopping flies out over the driver's head.
    also(own, hunt, hit) {
      const tins = dropper(own, { every: trolley.tins, from: 5 }, hit), { chase } = hunt
      const bend = () => { const here = own.place(chase.front - 40), on = own.place(chase.front + trolley.sees); return Math.abs(Math.atan2(Math.sin(on.heading - here.heading), Math.cos(on.heading - here.heading))) }
      return { step() { tins.step(); if (!chase.stopped && chase.time >= chaseTuning.wake) chase.front -= chase.speed * fixedStep * trolley.skids * clamp((bend() - .3) / .9, 0, 1) }, things: tins.things, marks: tins.marks, off: tins.off }
    } }),
  'beach/boss': table => called(table, { laps: 1, every: 10, warns: 3.4, lasts: 1.6, high: 38, wide: 98, apart: 1300, soaks: 3, decks: tideDecks, bare: at => at.y > 100 && at.x > -300 && at.x < 2000, shout: 'Big wave! Get to high ground!', pad: 'Get on a mound', what: 'Washed off your wheels!', lost: 'Out with the tide.', won: 'The tide has turned.', unit: 'dunking', clean: 'High and dry!' }),
}
