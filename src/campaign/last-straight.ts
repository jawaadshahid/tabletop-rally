// The end of the flashback, from the moment the mower comes: the last straight of last summer's final, on a road mown through the wild
// patch at the bottom of the garden, which is left long for the bees and cut once a year. It is a place of its own, as it is remembered, and no part of the Garden's track. The film cuts to the mower and to a
// small car that will not start; Nine is driven to the line; and there the film takes over again: Nine sees the small car, stops, turns,
// shoves it clear, off the grass and onto a patio, and is thrown into the long grass as the mower comes through. No drawing here, so that a test can run it.
// x is along the road and y to its left, in units; `s` is the seconds since the mower came or since the last scene began.
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { garageCar, garageWorld, stepGarageCar } from '../garage/garage-physics.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'

export const straight = {
  /** Half the road's width, where the grass begins, and the finish line. */
  half: 92, finish: 4000,
  /** Where the small car has stalled, just short of the line. */
  little: { x: 3850, y: -34, heading: .3 },
  /** A patio beside the road, just past it: the one place a mower never goes. It is from `x0` to `x1`, and from y = `near` to `far`. */
  patio: { x0: 3860, x1: 4460, near: -106, far: -446 },
  /** Where the small car comes to rest on it, looking back at the road. */
  safe: { x: 4170, y: -252, heading: 1.47 },
  /** Nine has got this far when the film takes over. */
  scene: 3270,
  /** The mower starts this far behind, keeps about `keep` behind and never comes nearer than `spares`. After `patience` s the game drives. */
  headStart: 520, keep: 300, spares: 170, fastest: 520, patience: 12,
  /** Ace is this far ahead, and gets further. */
  lead: 330,
}
/** When each thing happens. The first three are s from when the mower comes, with time slowed until Nine may drive; the others from when the last scene begins. */
export const cuts = { mower: 0, little: 2.1, drive: 4.4, slow: .2 }
export const acts = { nose: 0, eyes: 3.4, shove: 6, hit: 6.7, thrown: 7.75, safe: 10.5, quiet: 11, over: 14 }
/** Where the opening leaves it, in s of the last scene: Nine has the line, slows, and looks in its mirror; the picture is white from `white`,
 *  and it is over at `over`. What it stopped for is not shown there: the story tells that later. */
export const cutShort = { glance: 1.35, white: 2.75, over: 5.5 }
/** Nine's spoiler jams in its blade, so the mower gets this many units further and stops; the bigger `dies` the sooner. */
const jams = 330, dies = 1.9

export type Stand = { x: number; y: number; z: number; heading: number; roll?: number; pitch?: number }
const clamp = (v: number) => Math.max(0, Math.min(1, v))
export const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const between = (a: Stand, b: Stand, k: number): Stand => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k), heading: mix(a.heading, b.heading, k) })

/** Where everything is, `s` seconds into the last scene, for a Nine that came into it at `from` with the mower's front at `front`. */
export function lastScene(from: Stand, front: number, s: number) {
  const { little: at, finish, safe } = straight, { eyes, shove, hit, thrown, quiet } = acts
  const beside: Stand = { x: at.x - 175, y: 48, z: 0, heading: 0 }, looks = Math.atan2(at.y - beside.y, at.x - beside.x), touch: Stand = { x: at.x - 36, y: at.y + 17, z: 0, heading: looks }, pushed: Stand = { x: at.x + 22, y: at.y - 26, z: 0, heading: looks }
  // Thrown on ahead of the mower first, and only then off to the side.
  const flown = Math.max(0, s - thrown), fly = clamp(flown / 3), out = 1 - (1 - fly) ** 1.8
  const nine: Stand = s < eyes ? between(from, beside, 1 - (1 - clamp(s / (eyes - .1))) ** 1.8)
    // It turns its nose to the small car, and holds still a moment.
    : s < shove ? { ...beside, heading: looks * smooth((s - eyes - .5) / .9) }
    : s < hit ? between({ ...beside, heading: looks }, touch, clamp((s - shove) / (hit - shove)) ** 2)
    : s < thrown ? between(touch, pushed, 1 - (1 - clamp((s - hit) / (thrown - hit))) ** 2)
    : { x: pushed.x + 500 * (1 - Math.exp(-2.2 * flown)), y: pushed.y + 370 * Math.min(1, flown / 2.6) ** 1.3, z: 24 * Math.sin(Math.PI * Math.min(1, fly * 3)), heading: looks + 8.4 * out, roll: .5 * Math.sin(fly * 9) * (1 - fly) }
  // It slides the way it was shoved, off the grass, and spins to a stop on the patio with its nose to the road. The slabs' edge gives it a hop.
  const slid = clamp((s - hit) / 1.75), clear = 1 - (1 - slid) ** 2.2, hop = clamp((slid - .2) / .2)
  const little: Stand = { x: mix(at.x, safe.x, clear), y: mix(at.y, safe.y, clear), z: 3 * clamp((slid - .2) * 12) + 9 * Math.sin(Math.PI * hop), heading: at.heading + (safe.heading + 2 * Math.PI - at.heading) * smooth(clear), roll: .22 * Math.sin(Math.PI * hop) }
  // The mower: closing, then right over the place where the small car was and through the banner, where it chokes on what it has caught and stops.
  const strikes = at.x - 14, mower = s < eyes ? mix(front, at.x - 760, smooth(s / eyes)) : s < shove ? mix(at.x - 760, at.x - 470, (s - eyes) / (shove - eyes)) : s < thrown ? mix(at.x - 470, strikes, ((s - shove) / (thrown - shove)) ** 1.25) : strikes + jams * (1 - Math.exp(-dies * (s - thrown)))
  return { nine, little, mower, /** s since the mower went through the banner. */ broken: s - thrown + Math.log(1 - (finish - strikes) / jams) / dies, /** s since it struck Nine. */ struck: s - thrown, looking: s > eyes + 1.5 && s < shove, resting: s > quiet }
}

/** `until` is when the last scene is over, in s: all of it unless it is cut short. */
export function lastStraight({ until = acts.over } = {}) {
  const { half, scene } = straight, corner = [-900, -half, 0, 6000, -half, 0, 6000, half, 0, -900, -half, 0, 6000, half, 0, -900, half, 0]
  const world = garageWorld({ surfaces: [{ kind: 'floor', grip: 1, noRecover: false, tris: corner }], colliders: [], loose: [], points: [[0, 0, 0], [5000, 0, 0]], halfWidth: half } as unknown as GarageTrack)
  const car = garageCar(world, 0, 0, 0)
  car.vx = 400
  const run = { phase: 'cuts' as 'cuts' | 'driving' | 'scene' | 'done', s: 0, mower: -straight.headStart, speed: 330, ace: straight.lead, struck: false, broken: false, moments: [] as ('strike' | 'crash')[] }
  let entered: { nine: Stand; mower: number } | undefined
  const idle: Controls = { left: false, right: false, gas: true, brake: false }
  function drive(controls: Controls) {
    // Whoever is in no hurry is driven the rest of the way.
    if (run.s > cuts.drive + straight.patience || run.phase === 'cuts') controls = { ...idle, steering: Math.max(-1, Math.min(1, -car.y * .012 - Math.atan2(Math.sin(car.heading), Math.cos(car.heading)) * 2.2)) }
    if (car.phase === 'crashed') Object.assign(car, garageCar(world, car.x, 0, 0))
    stepGarageCar(world, car, controls)
    // The long grass takes hold of whatever runs into it, and gives it back.
    const edge = half - 16
    if (Math.abs(car.y) > edge) { car.y = Math.sign(car.y) * edge; car.vy *= -.2; car.vx *= .998; car.heading = Math.atan2(Math.sin(car.heading), Math.cos(car.heading)) * .96 }
    car.x = Math.max(-60, car.x)
    run.ace += (run.ace - car.x < 620 ? 450 : 330) * fixedStep
    const wanted = Math.max(120, Math.min(straight.fastest, 330 + (car.x - run.mower - straight.keep) * .9))
    run.speed += Math.max(-4, Math.min(4, wanted - run.speed))
    run.mower = Math.max(run.mower, Math.min(run.mower + run.speed * fixedStep, car.x - straight.spares))
    // Nor can anyone back into it, or past it.
    if (car.x < run.mower + straight.spares) { car.x = run.mower + straight.spares; car.vx = Math.max(0, car.vx) }
  }
  /** `seconds` have gone by on the wall. Returns whether that was the end. */
  let carry = 0
  function step(seconds: number, controls: Controls) {
    if (run.phase === 'done') return
    run.s += seconds
    if (run.phase === 'cuts' && run.s >= cuts.drive) run.phase = 'driving'
    if (run.phase === 'scene') {
      const now = lastScene(entered!.nine, entered!.mower, run.s)
      run.mower = now.mower
      run.ace += 430 * seconds
      if (now.struck > 0 && !run.struck) { run.struck = true; run.moments.push('strike') }
      if (now.broken > 0 && !run.broken) { run.broken = true; run.moments.push('crash') }
      if (run.s >= until) run.phase = 'done'
      return
    }
    for (carry += seconds * (run.phase === 'cuts' ? cuts.slow : 1); carry >= fixedStep; carry -= fixedStep) {
      drive(controls)
      if (car.x < scene) continue
      entered = { nine: { x: car.x, y: car.y, z: car.z, heading: car.heading }, mower: run.mower }
      run.phase = 'scene'
      run.s = carry = 0
      return
    }
  }
  /** Where Nine and the small car stand now. */
  const now = () => entered ? lastScene(entered.nine, entered.mower, run.s) : undefined
  return { run, car, world, step, now }
}
export type LastStraight = ReturnType<typeof lastStraight>
