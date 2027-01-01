// The Bedroom's sleeper, once the noise has woken them: that is the end of it. They sit up, throw the duvet open, get out of bed, walk over to the car, which
// can only wait, and pick it up. There is no getting away.
// No drawing, so that a test can drive it: `body` says how they stand, and giant-view.ts bends the model to it.
import { bedroom } from '../bedroom/bedroom-course.ts'
import type { GarageCar, GarageWorld } from '../garage/garage-physics.ts'
import { thrownOpen } from '../bedroom/sleeper.ts'
import type { Leaving } from '../bedroom/sleeper.ts'
import { fixedStep } from '../driving.ts'
import type { Mark, Outcome, Spot } from './rules.ts'

export const giantRules = {
  /** s of watching them sit up, while the car waits; then s until they are on their feet, which is the driver's start on them. */
  wakes: 3.3, rises: 2.5,
  /** s from waking: when they have hold of the duvet's top edge, when it has been thrown open, and when they let go; then when their feet are out from under what is left of it. */
  duvet: { held: .35, open: 1.5, lets: 1.2, feet: 2.35 },
  /** units/s on foot: at first, how much that grows by each second, and at most. */
  speed: { from: 420, gains: 60, most: 640 },
  /** s from when the hand starts down to when it has the car, and s at most on the way over before it reaches from where they are. */
  grab: { warns: .7 }, comes: 9,
  caught: 2.1,
}
type V3 = [number, number, number]
/** How they stand, in units on the plan with z up. `down` runs along their back to their hips, and `front` is the way their chest faces. Hands are where the palms are. */
export type GiantBody = { hips: Spot; down: V3; front: V3; feet: [Spot & { heading: number }, Spot & { heading: number }]; hands: [Spot, Spot]; /** How far each hand is closed. */ grip: [number, number]; /** Whether each hand lies on something. */ flat: [number, number]; gaze: Spot }
type Table = {
  car: GarageCar; support?: GarageWorld['support']
  /** Where the duvet's top edge is as they wake. */
  hem?: number
  moment(name: 'stomp' | 'slam' | 'grab' | 'warn' | 'yawn'): void
}

const { bed, sleeper } = bedroom.hazards, turn = 2 * Math.PI
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const between = (a: Spot, b: Spot, k: number): Spot => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k) })
const unit = ([x, y, z]: V3): V3 => { const long = Math.hypot(x, y, z) || 1; return [x / long, y / long, z / long] }
const towards = (a: V3, b: V3, k: number) => unit([mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)])

// ---------------------------------------------------------------- finding a way round the furniture
const cell = 60, x0 = -2280, y0 = -1740, wide = 76, deep = 59, at = (x: number, y: number) => clamp(Math.floor((y - y0) / cell), 0, deep - 1) * wide + clamp(Math.floor((x - x0) / cell), 0, wide - 1)
const middle = (i: number) => ({ x: x0 + (i % wide + .5) * cell, y: y0 + (Math.floor(i / wide) + .5) * cell })
/** What is too high to step over, a foot's width round it. */
const blocked = (() => {
  const taken = new Uint8Array(wide * deep), room = 44
  for (const shape of bedroom.shapes) {
    if (shape.k !== 'box' && shape.k !== 'can' || shape.z1 < 130) continue
    const cos = Math.cos(shape.heading), sin = Math.sin(shape.heading)
    for (let i = 0; i < taken.length; i++) {
      const { x, y } = middle(i), dx = x - shape.x, dy = y - shape.y
      if (Math.abs(dx * cos + dy * sin) < shape.halfX + room && Math.abs(dy * cos - dx * sin) < shape.halfY + room) taken[i] = 1
    }
  }
  return taken
})()
/** How far every place in the room is from one of them. They would rather go round something than climb over it, but they can. */
function wayTo(goal: number) {
  const far = new Uint32Array(wide * deep).fill(1e9), waiting: number[][] = [[goal]]
  far[goal] = 0
  for (let cost = 0; cost < waiting.length; cost++) for (const i of waiting[cost] ?? []) {
    if (far[i] !== cost) continue
    const x = i % wide, y = Math.floor(i / wide)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy || x + dx < 0 || x + dx >= wide || y + dy < 0 || y + dy >= deep) continue
      const next = i + dy * wide + dx, on = cost + (dx && dy ? 7 : 5) * (blocked[next] ? 9 : 1)
      if (on < far[next]) { far[next] = on; (waiting[on] ??= []).push(next) }
    }
  }
  return far
}
const roofs = bedroom.shapes.filter(shape => shape.k === 'box' && shape.roof) as Extract<(typeof bedroom.shapes)[number], { k: 'box' }>[]
/** Under the bed, or under anything else that has a car beneath it. */
export function covered({ x, y, z }: Spot) {
  if (x > bed.x0 && x < bed.x1 && y > bed.y0 && y < bed.y1 && z < bed.z - 60) return true
  return roofs.some(({ x: mx, y: my, z0, halfX, halfY, heading }) => {
    const dx = x - mx, dy = y - my, cos = Math.cos(heading), sin = Math.sin(heading)
    return z0 > z + 20 && Math.abs(dx * cos + dy * sin) < halfX && Math.abs(dy * cos - dx * sin) < halfY
  })
}

// ---------------------------------------------------------------- getting up
/** Beside the bed, on the side that is clear, and where they sit on its edge. */
const stands = { x: -1010, y: -800 }, hipsAt = sleeper.hips + 30, tall = 372
const lying: V3 = [0, 1, 0], upwards: V3 = [0, 0, -1]
type Key = { at: number; hips: Spot; down: V3; front: V3; feet: [Spot, Spot]; hands: [Spot, Spot] }
/** Their left is at the greater x while they lie on their back with their head at the back wall, and at the greater y once they face the wardrobe. */
const keys: Key[] = [
  { at: 0, hips: { x: sleeper.x, y: hipsAt, z: bed.z + 58 }, down: lying, front: [0, 0, 1], feet: [{ x: sleeper.x + 52, y: hipsAt + 395, z: bed.z + 6 }, { x: sleeper.x - 52, y: hipsAt + 395, z: bed.z + 6 }], hands: [{ x: sleeper.x + 120, y: hipsAt - 20, z: bed.z + 30 }, { x: sleeper.x - 120, y: hipsAt - 20, z: bed.z + 30 }] },
  // Not up before the duvet is off their chest.
  { at: .5, hips: { x: sleeper.x, y: hipsAt, z: bed.z + 58 }, down: lying, front: [0, 0, 1], feet: [{ x: sleeper.x + 52, y: hipsAt + 395, z: bed.z + 6 }, { x: sleeper.x - 52, y: hipsAt + 395, z: bed.z + 6 }], hands: [{ x: sleeper.x + 120, y: hipsAt - 20, z: bed.z + 30 }, { x: sleeper.x - 120, y: hipsAt - 20, z: bed.z + 30 }] },
  { at: 1.5, hips: { x: sleeper.x, y: hipsAt, z: bed.z + 60 }, down: unit([0, -.14, -1]), front: unit([0, 1, -.14]), feet: [{ x: sleeper.x + 56, y: hipsAt + 385, z: bed.z + 6 }, { x: sleeper.x - 56, y: hipsAt + 385, z: bed.z + 6 }], hands: [{ x: sleeper.x + 140, y: hipsAt - 70, z: bed.z + 14 }, { x: sleeper.x - 140, y: hipsAt - 70, z: bed.z + 14 }] },
  // Their feet come up out of what still lies over them.
  { at: giantRules.duvet.feet, hips: { x: sleeper.x, y: hipsAt, z: bed.z + 60 }, down: unit([.06, .16, -1]), front: unit([-.35, 1, .16]), feet: [{ x: sleeper.x + 50, y: hipsAt + 172, z: bed.z + 6 }, { x: sleeper.x - 62, y: hipsAt + 160, z: bed.z + 6 }], hands: [{ x: sleeper.x + 150, y: hipsAt - 60, z: bed.z + 14 }, { x: sleeper.x - 150, y: hipsAt - 40, z: bed.z + 14 }] },
  { at: 3.75, hips: { x: bed.x0 + 70, y: stands.y, z: bed.z + 60 }, down: unit([.18, 0, -1]), front: unit([-1, 0, -.18]), feet: [{ x: stands.x - 40, y: stands.y + 50, z: 0 }, { x: stands.x - 40, y: stands.y - 50, z: 0 }], hands: [{ x: bed.x0 + 60, y: stands.y + 150, z: bed.z + 14 }, { x: bed.x0 + 60, y: stands.y - 150, z: bed.z + 14 }] },
  { at: 4.35, hips: { x: bed.x0 + 10, y: stands.y, z: bed.z + 82 }, down: unit([.85, 0, -1]), front: unit([-1, 0, -.85]), feet: [{ x: stands.x - 40, y: stands.y + 50, z: 0 }, { x: stands.x - 40, y: stands.y - 50, z: 0 }], hands: [{ x: stands.x - 60, y: stands.y + 90, z: 235 }, { x: stands.x - 60, y: stands.y - 90, z: 235 }] },
  { at: giantRules.wakes + giantRules.rises, hips: { ...stands, z: tall }, down: unit([.5, 0, -1]), front: unit([-1, 0, -.5]), feet: [{ x: stands.x - 40, y: stands.y + 50, z: 0 }, { x: stands.x - 40, y: stands.y - 50, z: 0 }], hands: [{ x: stands.x - 260, y: stands.y + 110, z: 330 }, { x: stands.x - 260, y: stands.y - 110, z: 330 }] },
]
/** How the duvet lies so many seconds after they wake. */
export function leavingAt(time: number): Leaving {
  const { held, open, feet } = giantRules.duvet
  return { back: smooth(time / .35), open: smooth((time - held) / (open - held)), flat: smooth((time - open) / (feet - open + .2)) }
}
function rising(time: number, gaze: Spot, hem: number): GiantBody {
  let i = 0
  while (i < keys.length - 2 && keys[i + 1].at <= time) i++
  const a = keys[i], b = keys[i + 1], k = smooth((time - a.at) / (b.at - a.at)), down = towards(a.down, b.down, k), heading = Math.PI / 2 * (1 + smooth((time - giantRules.duvet.feet) / 1.4))
  const foot = (n: 0 | 1) => ({ ...between(a.feet[n], b.feet[n], k), heading })
  // The legs swing out over the edge and not through it.
  const over = keys[i].at === giantRules.duvet.feet ? 46 * Math.sin(Math.PI * k) : 0, feet: GiantBody['feet'] = [foot(0), foot(1)]
  for (const each of feet) if (over && each.x > bed.x0 - 40) each.z = Math.max(each.z, bed.z + 6 + over)
  // Both hands take the duvet by its top edge and go with it, until they let go and it flies on by itself.
  const { held, lets } = giantRules.duvet, holds = smooth(time / (held - .05)) * (1 - smooth((time - lets) / .35)), { open } = leavingAt(time)
  const hand = (n: 0 | 1) => {
    const edge = thrownOpen(bed, sleeper, hem, open, sleeper.x + (n ? -112 : 112), hem)
    return between(between(a.hands[n], b.hands[n], k), { x: edge.x, y: edge.y - 10, z: bed.z + 118 - 60 * open + edge.up }, holds)
  }
  return { hips: between(a.hips, b.hips, k), down, front: towards(a.front, b.front, k), feet, hands: [hand(0), hand(1)], grip: [.25 + .65 * holds, .25 + .65 * holds], flat: [0, 0], gaze }
}

export function giant({ car, support, hem = sleeper.hem[0], moment }: Table) {
  const { wakes, rises, speed, grab } = giantRules, up = wakes + rises
  let time = 0, stage: 'waking' | 'coming' | 'caught' = 'waking', since = 0
  let x = stands.x, y = stands.y, heading = Math.PI, pace = 0, lean = .46, low = tall, looksAt = 0, far = new Uint32Array(0)
  let hold: Spot = { x: stands.x - 260, y: stands.y, z: 330 }, over: Outcome | undefined
  const feet: (Spot & { heading: number; from: Spot & { heading: number }; to: Spot & { heading: number }; t: number })[] = [1, -1].map(side => { const spot = { x: stands.x - 40, y: stands.y + side * 50, z: 0, heading: Math.PI }; return { ...spot, from: spot, to: spot, t: 1 } })
  /** A hand on its way down: `spot` is where, `t` s since it was marked, and `hand` which of the two. */
  let going: { spot: Spot; t: number; hand: 0 | 1; done: boolean } | undefined
  const hands: [Spot, Spot] = [{ x: stands.x - 260, y: stands.y + 110, z: 330 }, { x: stands.x - 260, y: stands.y - 110, z: 330 }], grip: [number, number] = [.25, .25], flat: [number, number] = [0, 0]
  let body = rising(0, { x: sleeper.x, y: 400, z: 600 }, hem)
  const reaches = (z: number) => 430 + Math.min(130, z * .42)

  /** Where to stand to get at the car: near, on clear floor, and beyond it in the picture, so that they do not stand in front of it. */
  function choose() {
    let best = Infinity, spot = at(x, y)
    for (const out of [270, 360, 460, 540]) for (let k = 0; k < 16; k++) {
      const way = k / 16 * turn, sx = car.x + Math.cos(way) * out, sy = car.y + Math.sin(way) * out
      if (out > reaches(car.z) - 20 || sx < x0 + 60 || sy < y0 + 90 || sx > x0 + wide * cell - 60 || sy > y0 + deep * cell - 60 || blocked[at(sx, sy)]) continue
      const cost = out * .8 + 260 * (Math.cos(way) + Math.sin(way)) + .55 * Math.hypot(sx - x, sy - y)
      if (cost < best) { best = cost; spot = at(sx, sy) }
    }
    far = wayTo(best === Infinity ? at(car.x, car.y) : spot)
  }
  function walk(still: boolean) {
    if ((looksAt -= fixedStep) <= 0) { looksAt = .3; choose() }
    // Down the way there, as far as they can see it.
    let here = at(x, y), aim = here
    for (let k = 0; k < 4; k++) {
      let next = aim
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = aim + dy * wide + dx; if (far[i] < far[next] && Math.abs(i % wide - aim % wide) < 2) next = i }
      aim = next
    }
    const to = middle(aim), dx = to.x - x, dy = to.y - y, off = Math.hypot(dx, dy), most = Math.min(speed.most, speed.from + speed.gains * (time - up))
    const wish = still || aim === here ? 0 : most
    pace += clamp(wish - pace, -900 * fixedStep, 700 * fixedStep)
    if (off > 1) { x += dx / off * Math.min(off, pace * fixedStep); y += dy / off * Math.min(off, pace * fixedStep) }
    const near = Math.hypot(car.x - x, car.y - y) < 780, wants = near || off < 2 ? Math.atan2(car.y - y, car.x - x) : Math.atan2(dy, dx), by = Math.atan2(Math.sin(wants - heading), Math.cos(wants - heading))
    heading += clamp(by * 6, -3.4, 3.4) * fixedStep
    // One foot at a time, to where they are about to be.
    const mx = off > 1 ? dx / off : 0, my = off > 1 ? dy / off : 0, busy = feet.some(foot => foot.t < 1)
    for (const [n, foot] of feet.entries()) {
      // Their left hand is on the plan's right as they face down it.
      const side = n ? 1 : -1, lead = pace * .27, wx = x - Math.sin(heading) * side * 50 + mx * lead + Math.cos(heading) * 26, wy = y + Math.cos(heading) * side * 50 + my * lead + Math.sin(heading) * 26
      if (foot.t < 1) {
        foot.t = Math.min(1, foot.t + fixedStep / (pace > 120 ? .3 : .36))
        const k = smooth(foot.t)
        Object.assign(foot, between(foot.from, foot.to, k), { heading: foot.from.heading + Math.atan2(Math.sin(foot.to.heading - foot.from.heading), Math.cos(foot.to.heading - foot.from.heading)) * k })
        foot.z += Math.sin(Math.PI * k) * 70
        if (foot.t === 1) moment('stomp')
      } else if (!busy && Math.hypot(foot.x - wx, foot.y - wy) > (pace > 60 ? 120 : 62) && Math.hypot(foot.x - wx, foot.y - wy) >= Math.hypot(feet[1 - n].x - wx - Math.sin(heading) * side * 100, feet[1 - n].y - wy + Math.cos(heading) * side * 100) - 1) {
        const ground = support?.(wx, wy, 120, 0)
        foot.from = { x: foot.x, y: foot.y, z: foot.z, heading: foot.heading }
        foot.to = { x: wx, y: wy, z: Math.max(0, Math.min(110, ground?.height ?? 0)), heading }
        foot.t = 0
        break
      }
    }
  }
  /** Bent over as far as it takes for a hand to get there. */
  function bend(to: Spot) {
    const off = Math.hypot(to.x - x, to.y - y), near = off < 780
    const high = near ? clamp(230 + to.z * .42, 230, tall + 20) : tall - 20
    let wish = .5
    if (near) for (wish = .5; wish < 1.75; wish += .05) if (Math.hypot(off - Math.sin(wish) * 288, high + Math.cos(wish) * 288 - to.z - 20) < 292) break
    lean += (wish - lean) * 5 * fixedStep
    low += (high + 9 * Math.sin((feet[0].t < 1 ? feet[0].t : feet[1].t) * Math.PI) - low) * 6 * fixedStep
  }
  function reach() {
    const cos = Math.cos(heading), sin = Math.sin(heading), sx = x + cos * Math.sin(lean) * 288, sy = y + sin * Math.sin(lean) * 288, sz = low + Math.cos(lean) * 288
    for (const n of [0, 1] as const) {
      const side = n ? 1 : -1, swing = clamp(((feet[1 - n].x - x) * cos + (feet[1 - n].y - y) * sin) / 160, -1, 1)
      let to: Spot = { x: sx - sin * side * 118 + cos * (130 + 60 * swing), y: sy + cos * side * 118 + sin * (130 + 60 * swing), z: Math.max(70, sz - 190 + 26 * swing) }, quick = 7, closes = .3, lies = 0
      if (stage === 'caught') { if (n === (going?.hand ?? 0)) { to = hold; quick = 60; closes = 1; lies = 1 } } else if (going?.hand === n) {
        const falls = .13, t = going.t - (grab.warns - falls)
        // Up over the place and waiting, wide open; then down.
        // Held back a little while it waits, so that the place itself can be seen.
        const { spot } = going, off = Math.hypot(sx - spot.x, sy - spot.y) || 1, back = Math.min(95, off)
        to = t < 0 ? { x: spot.x + (sx - spot.x) / off * back, y: spot.y + (sy - spot.y) / off * back, z: spot.z + 165 } : spot
        quick = t < 0 ? 9 : 34
        closes = t < falls + .05 ? 0 : .75
        lies = clamp(1 + t / .2)
      }
      const k = 1 - Math.exp(-quick * fixedStep)
      Object.assign(hands[n], between(hands[n], to, k))
      grip[n] += (closes - grip[n]) * (1 - Math.exp(-16 * fixedStep))
      flat[n] += (lies - flat[n]) * (1 - Math.exp(-14 * fixedStep))
    }
  }
  function stand() {
    const c = Math.cos(heading), s = Math.sin(heading), gaze = { x: car.x, y: car.y, z: car.z }
    const now: GiantBody = { hips: { x, y, z: low }, down: [-c * Math.sin(lean), -s * Math.sin(lean), -Math.cos(lean)], front: [c * Math.cos(lean), s * Math.cos(lean), -Math.sin(lean)],
      feet: [{ x: feet[0].x, y: feet[0].y, z: feet[0].z, heading: feet[0].heading }, { x: feet[1].x, y: feet[1].y, z: feet[1].z, heading: feet[1].heading }], hands: [{ ...hands[0] }, { ...hands[1] }], grip: [...grip], flat: [...flat], gaze }
    // Out of getting up and into the walk.
    const k = smooth((time - up) / .3)
    if (k < 1) for (const spot of ['hips'] as const) now[spot] = between(keys.at(-1)!.hips, now[spot], k)
    if (k < 1) { now.down = towards(keys.at(-1)!.down, now.down, k); now.front = towards(keys.at(-1)!.front, now.front, k) }
    return now
  }
  /** They have it. */
  function seize() {
    stage = 'caught'
    since = 0
    going ??= { spot: { x: car.x, y: car.y, z: car.z }, t: grab.warns, hand: 0, done: true }
    moment('grab')
  }
  function step() {
    time += fixedStep
    if (time < up) {
      const wakeful = { x: sleeper.x + 60, y: 300, z: 500 }
      body = rising(time, time < 2.6 ? wakeful : between(wakeful, car, smooth((time - 2.6) / .5)), hem)
      // A car on the bed comes down with the duvet, or stays on the sheet when it goes.
      const under = car.z > bed.z - 5 && car.x > bed.x0 && car.x < bed.x1 && car.y < bed.y1 ? support?.(car.x, car.y, car.z) : undefined
      if (under && under.height < car.z) car.z = Math.max(under.height, car.z - 300 * fixedStep)
      if (time - fixedStep < .05 && time >= .05) moment('yawn')
    }
    if (stage === 'waking') {
      if (time < wakes) return
      stage = 'coming'
    }
    if (stage === 'caught') {
      since += fixedStep
      // Up off the floor, car and all, and held out in front of them to look at.
      const { spot } = going!, k = smooth((since - .25) / 1.2), out = between(spot, { x: x + Math.cos(heading) * 350, y: y + Math.sin(heading) * 350, z: Math.max(spot.z + 60, low + 70) }, k)
      hold = { ...out, z: out.z + 16 }
      Object.assign(car, { ...out, vx: 0, vy: 0, vz: 0 })
      lean += (.42 - lean) * 4 * fixedStep * Number(since > .25)
      reach()
      body = stand()
      if (since >= giantRules.caught) over = { stars: 0, line: 'You woke them! Back in the toy box.' }
      return
    }
    if (time < up) return
    // Over to the car, which waits, and down comes a hand for it. Under the bed they kneel no nearer, and reach in.
    if (going) {
      going.t += fixedStep
      if (!going.done && going.t >= grab.warns) { going.done = true; moment('slam'); seize() }
    } else if (Math.hypot(car.x - x, car.y - y) < reaches(car.z) - 40 || time - up > giantRules.comes) {
      const side = -(car.x - x) * Math.sin(heading) + (car.y - y) * Math.cos(heading)
      going = { spot: { x: car.x, y: car.y, z: car.z }, t: 0, hand: side > 0 ? 1 : 0, done: false }
      moment('warn')
    }
    if (stage !== 'coming') return
    walk(!!going)
    bend(going?.spot ?? car)
    reach()
    body = stand()
  }
  return {
    step,
    /** The car waits from the moment they wake. */
    scene: true,
    /** What they have done with the duvet. */
    get leaving() { return leavingAt(time) },
    /** While their legs are still under it: how far it is open, and where its top edge was. */
    under: () => time < giantRules.duvet.feet ? { open: leavingAt(time).open, hem } : undefined,
    get stage() { return stage },
    get body() { return body },
    /** Where the picture looks instead of at the car. */
    look: (): Spot | undefined => stage === 'waking' ? { x: sleeper.x - 40, y: -900, z: bed.z } : stage === 'caught' ? { x: car.x, y: car.y, z: car.z } : undefined,
    outcome: () => over,
    /** Where they are, once they are on their feet. */
    threat: (): Spot | undefined => stage === 'coming' && time > up ? { x, y, z: 0 } : undefined,
    marks: (): Mark[] => [],
    /** Where the hand is about to come down. */
    spot: (): Spot | undefined => going && !going.done && stage === 'coming' ? going.spot : undefined,
  }
}
export type Giant = ReturnType<typeof giant>
