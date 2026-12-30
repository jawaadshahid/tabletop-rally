// The Bedroom's sleeper, once the noise has woken them. They sit up, get out of bed and come after the car on foot, round the furniture, and
// wherever they can reach it a hand comes down. Its place is marked first and does not move after that, so a driver who brakes, boosts or
// steers clear is missed. Under the bed nobody can be reached. The clock runs too: enough to get to the line, and some seconds over.
// No drawing, so that a test can drive it: `body` says how they stand, and giant-view.ts bends the model to it.
import { bedroom } from '../bedroom/bedroom-course.ts'
import type { GarageCar, GarageWorld } from '../garage/garage-physics.ts'
import { fixedStep } from '../driving.ts'
import type { Mark, Outcome, Spot } from './rules.ts'
import { closeCall, justMissed } from './near-miss.ts'

export const giantRules = {
  /** s of watching them sit up, while the car waits; then s until they are on their feet, which is the driver's start on them. */
  wakes: 2.9, rises: 2.4,
  /** units/s on foot: at first, how much that grows by each second, and at most. */
  speed: { from: 300, gains: 5, most: 420, eased: .8 },
  /** A grab: s its place is marked before the hand lands, how much of the car's speed it is aimed ahead by, how near its middle is caught, s the hand lies there, and s until the next. */
  grab: { warns: .95, leads: .92, radius: 50, lies: .4, rests: 1.5, eased: 2.4 },
  /** The clock: units/s that the way left to the line is reckoned at, and the seconds over. */
  clock: { pace: 390, extra: 15, eased: 8 },
  /** The line they have to reach is at least this much of a lap away. */
  least: .45,
  caught: 2.1,
}
type V3 = [number, number, number]
/** How they stand, in units on the plan with z up. `down` runs along their back to their hips, and `front` is the way their chest faces. Hands are where the palms are. */
export type GiantBody = { hips: Spot; down: V3; front: V3; feet: [Spot & { heading: number }, Spot & { heading: number }]; hands: [Spot, Spot]; /** How far each hand is closed. */ grip: [number, number]; /** Whether each hand lies on something. */ flat: [number, number]; gaze: Spot }
type Table = {
  car: GarageCar; ease: boolean; support?: GarageWorld['support']
  /** The road ahead of the car by this many units. */
  ahead(units: number): Spot
  /** units left to the line they have to reach, and whether they are over it. */
  left(): number; home(): boolean
  moment(name: 'stomp' | 'slam' | 'grab' | 'warn' | 'yawn' | 'close'): void
  say(text: string, seconds?: number): void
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
  { at: 1.1, hips: { x: sleeper.x, y: hipsAt, z: bed.z + 60 }, down: unit([0, .22, -1]), front: unit([0, 1, .22]), feet: [{ x: sleeper.x + 56, y: hipsAt + 385, z: bed.z + 6 }, { x: sleeper.x - 56, y: hipsAt + 385, z: bed.z + 6 }], hands: [{ x: sleeper.x + 140, y: hipsAt - 70, z: bed.z + 14 }, { x: sleeper.x - 140, y: hipsAt - 70, z: bed.z + 14 }] },
  { at: 1.9, hips: { x: sleeper.x, y: hipsAt, z: bed.z + 60 }, down: unit([.06, .02, -1]), front: unit([-.35, 1, .02]), feet: [{ x: sleeper.x + 56, y: hipsAt + 380, z: bed.z + 6 }, { x: sleeper.x - 60, y: hipsAt + 370, z: bed.z + 6 }], hands: [{ x: sleeper.x + 90, y: hipsAt + 190, z: bed.z + 150 }, { x: sleeper.x - 50, y: hipsAt + 110, z: bed.z + 330 }] },
  { at: 3.3, hips: { x: bed.x0 + 70, y: stands.y, z: bed.z + 60 }, down: unit([.18, 0, -1]), front: unit([-1, 0, -.18]), feet: [{ x: stands.x - 40, y: stands.y + 50, z: 0 }, { x: stands.x - 40, y: stands.y - 50, z: 0 }], hands: [{ x: bed.x0 + 60, y: stands.y + 150, z: bed.z + 14 }, { x: bed.x0 + 60, y: stands.y - 150, z: bed.z + 14 }] },
  { at: 3.9, hips: { x: bed.x0 + 10, y: stands.y, z: bed.z + 82 }, down: unit([.85, 0, -1]), front: unit([-1, 0, -.85]), feet: [{ x: stands.x - 40, y: stands.y + 50, z: 0 }, { x: stands.x - 40, y: stands.y - 50, z: 0 }], hands: [{ x: stands.x - 60, y: stands.y + 90, z: 235 }, { x: stands.x - 60, y: stands.y - 90, z: 235 }] },
  { at: giantRules.wakes + giantRules.rises, hips: { ...stands, z: tall }, down: unit([.5, 0, -1]), front: unit([-1, 0, -.5]), feet: [{ x: stands.x - 40, y: stands.y + 50, z: 0 }, { x: stands.x - 40, y: stands.y - 50, z: 0 }], hands: [{ x: stands.x - 260, y: stands.y + 110, z: 330 }, { x: stands.x - 260, y: stands.y - 110, z: 330 }] },
]
function rising(time: number, gaze: Spot): GiantBody {
  let i = 0
  while (i < keys.length - 2 && keys[i + 1].at <= time) i++
  const a = keys[i], b = keys[i + 1], k = smooth((time - a.at) / (b.at - a.at)), down = towards(a.down, b.down, k), heading = Math.PI / 2 * (1 + smooth((time - 1.9) / 1.4))
  const foot = (n: 0 | 1) => ({ ...between(a.feet[n], b.feet[n], k), heading })
  // The legs swing out over the edge and not through it.
  const over = i === 2 ? 46 * Math.sin(Math.PI * k) : 0, feet: GiantBody['feet'] = [foot(0), foot(1)]
  for (const each of feet) if (over && each.x > bed.x0 - 40) each.z = Math.max(each.z, bed.z + 6 + over)
  return { hips: between(a.hips, b.hips, k), down, front: towards(a.front, b.front, k), feet, hands: [between(a.hands[0], b.hands[0], k), between(a.hands[1], b.hands[1], k)], grip: [.25, .25], flat: [0, 0], gaze }
}

export function giant({ car, ease, support, ahead, left, home, moment, say }: Table) {
  const { wakes, rises, speed, grab, clock } = giantRules, up = wakes + rises
  let time = 0, seconds = 0, slips = Number(ease), stage: 'waking' | 'after' | 'caught' = 'waking', since = 0, told = false
  let x = stands.x, y = stands.y, heading = Math.PI, pace = 0, lean = .46, low = tall, looksAt = 0, far = new Uint32Array(0)
  let hold: Spot = { x: stands.x - 260, y: stands.y, z: 330 }, over: Outcome | undefined
  const feet: (Spot & { heading: number; from: Spot & { heading: number }; to: Spot & { heading: number }; t: number })[] = [1, -1].map(side => { const spot = { x: stands.x - 40, y: stands.y + side * 50, z: 0, heading: Math.PI }; return { ...spot, from: spot, to: spot, t: 1 } })
  /** A hand on its way down: `spot` is where, `t` s since it was marked, and `hand` which of the two. */
  let going: { spot: Spot; t: number; hand: 0 | 1; done: boolean } | undefined, rests = .5
  const hands: [Spot, Spot] = [{ x: stands.x - 260, y: stands.y + 110, z: 330 }, { x: stands.x - 260, y: stands.y - 110, z: 330 }], grip: [number, number] = [.25, .25], flat: [number, number] = [0, 0]
  let body = rising(0, { x: sleeper.x, y: 400, z: 600 })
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
    const to = middle(aim), dx = to.x - x, dy = to.y - y, off = Math.hypot(dx, dy), most = Math.min(speed.most, speed.from + speed.gains * (time - up)) * (ease ? speed.eased : 1)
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
    const c = Math.cos(heading), s = Math.sin(heading), gaze = going && stage === 'after' ? going.spot : { x: car.x, y: car.y, z: car.z }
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
    if (slips > 0 && seconds > 0) { slips--; say('Slipped away! Not twice.', 2.2); moment('grab'); return }
    stage = 'caught'
    since = 0
    going ??= { spot: { x: car.x, y: car.y, z: car.z }, t: grab.warns, hand: 0, done: true }
    moment('grab')
  }
  function step() {
    time += fixedStep
    if (time < up) {
      const wakeful = { x: sleeper.x + 60, y: 300, z: 500 }
      body = rising(time, time < 2.2 ? wakeful : between(wakeful, car, smooth((time - 2.2) / .5)))
      if (time - fixedStep < .05 && time >= .05) moment('yawn')
    }
    if (stage === 'waking') {
      if (time < wakes) return
      stage = 'after'
      seconds = left() / clock.pace + clock.extra + (ease ? clock.eased : 0)
      say('Get to the finish line!', 3)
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
      if (since >= giantRules.caught) over = { stars: 0, line: seconds > 0 ? 'Got you! Back in the toy box.' : 'Out of time. They picked you up on the way back to bed.' }
      return
    }
    if (home()) { over = { stars: 1, line: 'They woke up, and you got away!' }; return }
    const before = seconds
    seconds = Math.max(0, seconds - fixedStep)
    if (seconds < 5 && Math.ceil(seconds) < Math.ceil(before)) moment('warn')
    if (time < up) { if (!seconds) seize(); return }
    if (!seconds && car.phase !== 'crashed') return seize()
    const off = Math.hypot(car.x - x, car.y - y), hidden = covered(car)
    if (going) {
      going.t += fixedStep
      if (!going.done && going.t >= grab.warns) {
        going.done = true
        moment('slam')
        if (car.phase !== 'crashed' && !covered(car) && Math.abs(car.z - going.spot.z) < 60 && Math.hypot(car.x - going.spot.x, car.y - going.spot.y) < grab.radius) seize()
        else if (!covered(car) && justMissed(car, going.spot, grab.radius, 60)) closeCall(car, moment)
      }
      if (stage === 'after' && going.t > grab.warns + grab.lies) { going = undefined; rests = ease ? grab.eased : grab.rests }
    } else if ((rests -= fixedStep) <= 0 && !hidden && car.phase !== 'crashed' && off < reaches(car.z)) {
      const spot = ahead(Math.hypot(car.vx, car.vy) * grab.warns * grab.leads)
      if (!covered(spot) && Math.hypot(spot.x - x, spot.y - y) < reaches(spot.z) + 40) {
        const side = -(spot.x - x) * Math.sin(heading) + (spot.y - y) * Math.cos(heading)
        going = { spot, t: 0, hand: side > 0 ? 1 : 0, done: false }
        moment('warn')
        if (!told) { told = true; say('Mind the hand!', 1.8) }
      }
    }
    walk(!!going && going.t > .25)
    bend(going?.spot ?? car)
    reach()
    body = stand()
  }
  return {
    step,
    /** The car waits while they wake, and once they have it. */
    get scene() { return stage !== 'after' },
    /** 0 while they lie there, and 1 once they are out from under the duvet. */
    get risen() { return smooth(time / .8) },
    get seconds() { return seconds },
    get stage() { return stage },
    get body() { return body },
    /** Where the picture looks instead of at the car. */
    look: (): Spot | undefined => stage === 'waking' ? { x: sleeper.x - 40, y: -900, z: bed.z } : stage === 'caught' ? { x: car.x, y: car.y, z: car.z } : undefined,
    outcome: () => over,
    threat: (): Spot | undefined => stage === 'after' && time > up ? { x, y, z: 0 } : undefined,
    marks: (): Mark[] => going && !going.done && stage === 'after' ? [{ ...going.spot, z: going.spot.z + 1.5, radius: grab.radius + 6, tone: going.t > grab.warns * .55 ? 'hot' : 'warn' }] : [],
    /** Where the hand is about to come down. */
    spot: (): Spot | undefined => going && !going.done && stage === 'after' ? going.spot : undefined,
    /** What a driver who knows the rules would do: stop short of the hand, or be past it. */
    advice(): { brake: boolean; boost: boolean } | undefined {
      if (!going || going.done) return
      const { spot, t } = going, dx = spot.x - car.x, dy = spot.y - car.y, on = dx * Math.cos(car.heading) + dy * Math.sin(car.heading), gets = Math.hypot(car.vx, car.vy) * (grab.warns - t), safe = grab.radius + 30
      return { brake: on > 0 && on - gets < safe && gets - on < safe, boost: on <= 0 || gets - on > safe - 25 }
    },
  }
}
export type Giant = ReturnType<typeof giant>
