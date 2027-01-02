// The end of the flashback, from the moment the mower comes: the last straight of last summer's final, on a road mown through the wild
// patch at the bottom of the garden, which is left long for the bees and cut once a year. It is a place of its own, as it is remembered, and no
// part of the Garden's track. The film cuts to the mower; Nine is driven for the line, with Ace behind all the way; and there the film takes over
// again: Nine has it won, sees in the mirror a small car that has stalled in the mower's way, brakes and turns back for it, and Ace goes by. What
// came of it is told later in the story. No drawing here, so that a test can run it.
// x is along the road and y to its left, in units; `s` is the seconds since the mower came or since the last scene began.
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { garageCar, garageWorld, stepGarageCar } from '../garage/garage-physics.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'

export const straight = {
  /** Half the road's width, where the grass begins, and the finish line. */
  half: 92, finish: 4000,
  /** Where the small car has stalled, at the very edge of the road. Nine passes it with eyes on the line. */
  little: { x: 3400, y: -70, heading: .3 },
  /** A patio beside the road, just past it. It is from `x0` to `x1`, and from y = `near` to `far`. */
  patio: { x0: 3860, x1: 4460, near: -106, far: -446 },
  /** Nine has got this far when the film takes over, and stops here, a few lengths from the line. */
  scene: 3000, stops: 3800,
  /** The mower starts this far behind, keeps about `keep` behind and never comes nearer than `spares`. After `patience` s the game drives. */
  headStart: 520, keep: 300, spares: 170, fastest: 520, patience: 12,
  /** Ace is never nearer behind than the first nor further than the second, and keeps to the side that Nine is not on. */
  behind: [85, 150], beside: 44,
}
/** When each thing happens. The first is s from when the mower comes, with time slowed until Nine may drive. */
export const cuts = { mower: 0, drive: 4.4, slow: .2 }
/** And in s of the last scene: the line ahead, the mirror, and Nine braking and turning round while Ace goes by. The picture is white from `white`, and it is over at `over`. */
export const acts = { line: 0, mirror: 1.5, turns: 3.3, white: 4.7, over: 7.4 }

export type Stand = { x: number; y: number; z: number; heading: number; roll?: number; pitch?: number }
const clamp = (v: number) => Math.max(0, Math.min(1, v))
export const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** Where everything is, `s` seconds into the last scene, for a Nine and an Ace that came into it at these places with the mower's front at `front`. */
export function lastScene(from: { nine: Stand; ace: Stand; mower: number }, s: number) {
  const { stops, little, beside } = straight, { mirror, turns } = acts, side = from.ace.y < 0 ? -1 : 1, braked = turns + .2
  const rolls = (t: number) => mix(from.nine.x, stops, 1 - (1 - clamp(t / braked)) ** 1.5), turned = smooth((s - turns) / .7), back = Math.max(0, s - turns - .75)
  const nine: Stand = { x: rolls(s) - Math.min(stops - little.x - 70, 300 * back * back), y: mix(from.nine.y, -side * 14, smooth(s / 1.2)), z: 0, heading: from.nine.heading * (1 - smooth(s / .8)) - side * Math.PI * turned, roll: .09 * Math.sin(Math.PI * turned) * side }
  // He hangs back a little, and then it is as if Nine were not there.
  const gap = (t: number) => mix(from.nine.x - from.ace.x, 210, smooth(t / turns)), since = s - turns, sped = Math.min(1.3, since)
  const ace: Stand = { x: since < 0 ? rolls(s) - gap(s) : rolls(turns) - gap(turns) + 200 * since + 125 * sped * (2 * since - sped), y: mix(from.ace.y, side * (beside + 4), smooth(s / 1.2)), z: 0, heading: from.ace.heading * (1 - smooth(s / .6)) }
  // It comes on, and has not got to the small car when the picture goes.
  const near = little.x - 400, mower = s < mirror ? mix(from.mower, Math.max(from.mower, near), s / mirror) : Math.max(from.mower, near) + (little.x - 165 - near) * clamp((s - mirror) / (acts.white + .6 - mirror))
  return { nine, ace, mower }
}

export function lastStraight() {
  const { half, scene, behind, beside } = straight, corner = [-900, -half, 0, 6000, -half, 0, 6000, half, 0, -900, -half, 0, 6000, half, 0, -900, half, 0]
  const world = garageWorld({ surfaces: [{ kind: 'floor', grip: 1, noRecover: false, tris: corner }], colliders: [], loose: [], points: [[0, 0, 0], [5000, 0, 0]], halfWidth: half } as unknown as GarageTrack)
  const car = garageCar(world, 0, 0, 0)
  car.vx = 400
  const run = { phase: 'cuts' as 'cuts' | 'driving' | 'scene' | 'done', s: 0, mower: -straight.headStart, speed: 330, ace: { x: -behind[1], y: beside, z: 0, heading: 0 } as Stand, moments: [] as 'turns'[] }
  let entered: Parameters<typeof lastScene>[0] | undefined, side = 1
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
    const wanted = Math.max(120, Math.min(straight.fastest, 330 + (car.x - run.mower - straight.keep) * .9))
    run.speed += Math.max(-4, Math.min(4, wanted - run.speed))
    run.mower = Math.max(run.mower, Math.min(run.mower + run.speed * fixedStep, car.x - straight.spares))
    // Nor can anyone back into it, or past it.
    if (car.x < run.mower + straight.spares) { car.x = run.mower + straight.spares; car.vx = Math.max(0, car.vx) }
    // Ace is held behind, however Nine is driven: in front of the mower, and out of the way.
    if (car.y * side > 24) side = -side
    const { ace } = run, x = car.x - Math.max(behind[0], Math.min(behind[1], (car.x - run.mower) * .5)), over = Math.max(-110 * fixedStep, Math.min(110 * fixedStep, side * beside - ace.y))
    ace.heading += (Math.max(-.25, Math.min(.25, over / fixedStep / 400)) - ace.heading) * .06
    ace.x = x
    ace.y += over
  }
  /** `seconds` have gone by on the wall. Returns whether that was the end. */
  let carry = 0
  function step(seconds: number, controls: Controls) {
    if (run.phase === 'done') return
    run.s += seconds
    if (run.phase === 'cuts' && run.s >= cuts.drive) run.phase = 'driving'
    if (run.phase === 'scene') {
      const now = lastScene(entered!, run.s)
      run.mower = now.mower
      run.ace = now.ace
      if (run.s >= acts.turns && run.s - seconds < acts.turns) run.moments.push('turns')
      if (run.s >= acts.over) run.phase = 'done'
      return
    }
    for (carry += seconds * (run.phase === 'cuts' ? cuts.slow : 1); carry >= fixedStep; carry -= fixedStep) {
      drive(controls)
      if (car.x < scene) continue
      entered = { nine: { x: car.x, y: car.y, z: car.z, heading: Math.atan2(Math.sin(car.heading), Math.cos(car.heading)) }, ace: { ...run.ace }, mower: run.mower }
      run.phase = 'scene'
      run.s = carry = 0
      return
    }
  }
  /** Where Nine is in the last scene. */
  const now = () => entered && lastScene(entered, run.s).nine
  return { run, car, world, step, now }
}
export type LastStraight = ReturnType<typeof lastStraight>
