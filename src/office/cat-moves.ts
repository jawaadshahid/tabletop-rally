// How the cat moves. Each mood says where its hips, spine, head and paws should be; they get there as if on springs, its
// feet stay where they stand until they have to take a step, and its legs bend to reach them. So nothing slides.
// Everything here is square to the cat, in metres: x ahead, y to its left, z up. The joints are those of
// art/office/build_office_cat.py.
import { pawAt, swipeSeconds } from './cat.ts'
import type { officeCat } from './cat.ts'

export type Spot = [number, number, number]
export type Turn = [x: number, y: number, z: number, w: number]
type Cat = ReturnType<typeof officeCat>['cat']
type Side = 'left' | 'right'
const sides = ['left', 'right'] as const

// ------------------------------------------------------------------ turning
const rad = Math.PI / 180
const add = (a: Spot, b: Spot, by = 1): Spot => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by]
const less = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Spot, b: Spot) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Spot, b: Spot): Spot => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const long = (a: Spot) => Math.hypot(...a)
const unit = (a: Spot): Spot => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const times = ([ax, ay, az, aw]: Turn, [bx, by, bz, bw]: Turn): Turn => [
  aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
const back = ([x, y, z, w]: Turn): Turn => [-x, -y, -z, w]
export const turned = ([x, y, z, w]: Turn, v: Spot): Spot => {
  const t = cross([x, y, z], v).map(k => 2 * k) as Spot
  return add(add(v, t, w), cross([x, y, z], t))
}
/** Degrees to its left, then nose up, then left side up. */
const facing = (left: number, up: number, roll = 0): Turn => {
  const [l, u, r] = [left, up, roll].map(v => v * rad / 2)
  return times(times([0, 0, Math.sin(l), Math.cos(l)], [0, -Math.sin(u), 0, Math.cos(u)]), [Math.sin(r), 0, 0, Math.cos(r)])
}
/** The turn that takes x to `way` and z as near as it can to `side`. */
function along(way: Spot, side: Spot): Turn {
  const x = unit(way), y = unit(cross(side, x)), z = cross(x, y), trace = x[0] + y[1] + z[2]
  if (trace > 0) { const s = 2 * Math.sqrt(trace + 1); return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4] }
  if (x[0] > y[1] && x[0] > z[2]) { const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]); return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s] }
  if (y[1] > z[2]) { const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]); return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s] }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1])
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]
}
/** Two bones from `from` that end at `to`, or as near as they reach, bending towards `bend`. Where the joint between them goes. */
function bent(from: Spot, to: Spot, one: number, two: number, bend: Spot): { elbow: Spot; end: Spot } {
  const way = unit(less(to, from)), far = Math.max(Math.abs(one - two) + .002, Math.min(one + two - .0008, long(less(to, from))))
  const before = (one * one - two * two + far * far) / (2 * far), out = unit(add(bend, way, -dot(bend, way)))
  return { elbow: add(add(from, way, before), out, Math.sqrt(Math.max(0, one * one - before * before))), end: add(from, way, far) }
}
const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mixed = (a: number, b: number, t: number) => a + (b - a) * t

// ------------------------------------------------------------------ poses
/** Degrees, unless it says otherwise; all are turns from how it was sculpted, not from the part before. */
const still = {
  x: 0, y: 0, z: 0, hipsLeft: 0, hipsUp: 0, hipsRoll: 0, loinLeft: 0, loinUp: 0, chestLeft: 0, chestUp: 0, chestRoll: 0,
  /** how far the back is drawn out, and the left shoulder with it, in metres */ stretch: 0, shoulder: 0,
  neckLeft: 0, neckUp: 0, headLeft: 0, headUp: 0, headRoll: 0, earLeft: 0, earRight: 0, earsFlat: 0, tail: 0, tailTip: 0,
  /** 0 shut, 1 open */ eyes: 1, ballX: 0, ballY: 0, rock: 0,
}
type Pose = typeof still
const parts = Object.keys(still) as (keyof Pose)[]
/** How quickly each gets there, in radians a second; the rest take `usual`. */
const usual = 9
const quick: Partial<Record<keyof Pose, number>> = { headLeft: 17, headUp: 16, headRoll: 9, neckLeft: 14, neckUp: 14, earLeft: 26, earRight: 26, earsFlat: 24, eyes: 38, tail: 12, tailTip: 20, x: 8, stretch: 8, shoulder: 9, ballX: 14, ballY: 7, rock: 15 }
type Paw = { at: Spot; up: number; curl: number }

const home: Record<`${'front' | 'hind'} ${Side}`, Spot> = {
  'front left': [.176, .045, .0145], 'front right': [.182, -.043, .0145], 'hind left': [-.018, .056, .0145], 'hind right': [-.028, -.057, .0145],
}

/** What it wants to do now. `left` is where its left paw goes when that is off the floor. */
function wanted({ mood, since, bearing }: Cat, time: number) {
  const p: Pose = { ...still }, look = Math.max(-80, Math.min(80, bearing / rad))
  const breath = Math.sin(2 * Math.PI * time / (mood === 'ready' ? 1.5 : 2.9))
  let left: Paw | undefined, right: Paw | undefined, tread = 0
  // Gathered up: its back is drawn together and arched.
  p.x = .012
  p.z = -.046
  p.stretch = -.026
  p.hipsUp = 7
  p.loinUp = 3
  p.chestUp = -4 + .6 * breath
  // An ear turns now and then, by itself.
  const flick = (every: number, late: number) => ease(0, .05, (time + late) % every) * ease(.24, .10, (time + late) % every)
  p.earLeft = 24 * flick(5.3, 1)
  p.earRight = -24 * flick(7.1, 3.4)
  p.eyes = 1 - ease(0, .07, time % 4.7) * ease(.19, .11, time % 4.7)
  p.tail = 13 * Math.sin(2 * Math.PI * time / 5.2)
  p.tailTip = 24 * Math.sin(2 * Math.PI * time / 2.6) * ease(.2, .8, Math.sin(2 * Math.PI * time / 7.8))

  if (mood === 'play') {
    // Three quick pats that send the ball off, a look at it with the head on one side, then a hook that brings it back.
    const t = time % 7.2, pats = [.5, .92, 1.5]
    p.neckUp = -3
    p.headUp = -7
    p.headLeft = 5
    p.neckLeft = 2
    p.headRoll = 13 * ease(2.0, 2.4, t) * ease(3.9, 3.5, t) - 9 * ease(5.2, 5.5, t) * ease(6.8, 6.4, t)
    p.headLeft += 6 * ease(2.0, 2.3, t) * ease(4.2, 3.9, t)
    p.chestLeft = 2
    let reach = 0, high = 0
    for (const at of pats) {
      const hit = ease(at - .25, at - .05, t) * ease(at + .30, at + .08, t)
      high = Math.max(high, ease(at - .27, at - .12, t) * ease(at + .06, at - .07, t))
      reach = Math.max(reach, hit)
      p.ballX += .010 * ease(at - .02, at + .12, t)
      p.rock += 24 * ease(at - .02, at + .16, t)
    }
    const hook = ease(4.2, 4.5, t) * ease(5.2, 4.95, t), over = ease(4.2, 4.38, t) * ease(4.62, 4.48, t), home_ = ease(4.62, 5.0, t)
    p.ballX -= .030 * home_
    p.rock -= 72 * home_
    p.headUp -= 5 * Math.max(reach, hook)
    p.chestUp += 5 * ease(.1, .45, t) * ease(5.8, 5.3, t)
    p.chestLeft += 5 * reach
    p.headLeft -= 9 * Math.max(reach, hook)
    p.neckLeft -= 5 * Math.max(reach, hook)
    p.shoulder = .012 * Math.max(reach, hook)
    if (t > pats[0] - .30 && t < pats[2] + .36 || t > 4.1 && t < 5.3) left = {
      at: [.196 + (.052 + p.ballX) * reach + .050 * hook * (1 - home_), .058 - .008 * reach - .014 * hook, .020 + .034 * high + .030 * reach + .062 * over + .036 * hook], up: 18 * high - 20 * reach - 34 * hook * home_, curl: 0,
    }
  } else if (mood === 'watch') {
    // Up comes its head, straight at whatever it is.
    const up = ease(0, .22, since)
    p.z += .010 * up
    p.chestUp = -4 + 13 * up + .5 * breath
    p.chestLeft = look * .10
    p.neckLeft = look * .42
    p.neckUp = 12 * up
    p.headLeft = look * .92
    p.headUp = 7 * up
    p.earLeft = -14 + 10 * flick(2.3, 0)
    p.earRight = 14 - 10 * flick(3.1, 1)
    p.tail = 20 * Math.sin(2 * Math.PI * time / 2.9)
    p.tailTip = 34 * Math.sin(2 * Math.PI * time / 1.45)
  } else if (mood === 'ready') {
    // Down in front, rump up, treading with its hind feet; its head does not move at all. One paw comes off the floor.
    const wiggle = Math.sin(2 * Math.PI * since / .30) * ease(.16, .34, since), down = ease(0, .22, since)
    p.x = -.018
    p.y = .0065 * wiggle
    p.z = -.024
    p.hipsUp = -12
    p.hipsLeft = 4.5 * wiggle
    p.hipsRoll = 5 * wiggle
    p.loinUp = -9
    p.loinLeft = 1.5 * wiggle
    p.chestUp = 4
    p.chestLeft = look * .10
    p.neckLeft = look * .40
    p.neckUp = -16
    p.headLeft = look * .90
    p.headUp = 8
    p.earLeft = -18
    p.earRight = 18
    p.tail = 8 * Math.sin(2 * Math.PI * time / .9)
    p.tailTip = 42 * Math.sin(2 * Math.PI * time / .42)
    tread = wiggle
    // The ball rolls out of the way as it winds up.
    p.ballX = -.07 * ease(.08, .42, since)
    p.ballY = .200 * ease(.05, .42, since)
    left = { at: [.150 - .012 * down, .070, .030 + .032 * down], up: -46 * down, curl: 1 }
  } else if (mood === 'swipe') {
    // Its hind legs drive it forward over its feet and the paw comes round in front of it, from its left to its right.
    const out = ease(-.03, .155, since) * ease(swipeSeconds + .10, .32, since), across = ease(.09, .30, since)
    p.x = -.018 + .232 * out
    p.z = -.024 + .012 * Math.sin(Math.PI * Math.min(1, since / .2)) - .006 * out
    p.hipsUp = mixed(-10, 3, out)
    p.loinUp = mixed(-9, 4, out)
    p.chestUp = mixed(4, -4, out)
    p.chestLeft = out * mixed(17, -15, across)
    p.loinLeft = out * mixed(7, -7, across)
    p.chestRoll = out * mixed(-7, 9, across)
    p.stretch = .024 * out
    p.shoulder = .030 * out
    p.neckLeft = look * .40
    p.neckUp = -10
    p.headLeft = look * .85
    p.headUp = 4
    p.earsFlat = 1
    p.eyes = mixed(1, .62, out)
    p.tail = -26 * out
    p.tailTip = 10
    p.ballX = -.07
    p.ballY = .200
  } else {
    // Back it goes, and sees to that paw as if nothing had happened: a few licks, then over the ear with it, twice.
    const up = ease(.55, .95, since) * ease(3.95, 3.55, since), lick = Math.sin(2 * Math.PI * (since - .9) / .42), wiping = ease(2.35, 2.55, since) * ease(3.65, 3.45, since)
    const wipe = .5 - .5 * Math.cos(2 * Math.PI * (since - 2.45) / .55)
    p.z = -.045 + .012 * up
    p.hipsUp = 7 + 3 * up
    p.loinUp = 3 + 8 * up
    p.chestUp = -4 + 31 * up
    p.chestLeft = 4 * up
    p.neckLeft = 14 * up
    p.neckUp = up * mixed(-4 + 4 * lick, -8 - 5 * wipe, wiping)
    p.headLeft = up * mixed(30, 24 + 12 * wipe, wiping)
    p.headUp = up * mixed(-15 + 9 * lick, -18 - 11 * wipe, wiping)
    p.headRoll = up * mixed(-9, -20 - 8 * wipe, wiping)
    p.earLeft = -30 * wiping * wipe
    p.eyes = Math.min(p.eyes, 1 - .92 * up)
    p.tail = 15 * Math.sin(2 * Math.PI * time / 4.4)
    p.ballX = -.07 * ease(3.9, 2.9, since)
    p.ballY = .200 * ease(3.9, 2.9, since)
    if (up > 0 && since < 3.8) {
      const licked: Spot = [.190, .056 + .003 * lick, .134 + .009 * lick], ear: Spot = [.142 + .058 * wipe, .070 - .014 * wipe, .212 - .062 * wipe]
      left = { at: licked.map((v, i) => mixed(mixed(home['front left'][i], v, up), ear[i], wiping)) as Spot, up: mixed(38, 74, wiping) * up, curl: .6 * up }
    }
  }
  return { pose: p, left, right, tread, breath }
}

// ------------------------------------------------------------------ the cat itself
export const tailJoints = [1, 2, 3, 4, 5, 6].map(i => `tail ${i}`)
/** Where a joint is from the one it hangs from, as the model has it. */
export type CatBones = Record<string, Spot>
const hangsFrom: Record<string, string | undefined> = {
  hips: undefined, loin: 'hips', chest: 'loin', ribs: 'chest', neck: 'chest', head: 'neck', 'ear left': 'head', 'ear right': 'head', eyes: 'head',
  ...Object.fromEntries(sides.flatMap(s => [[`arm ${s}`, 'chest'], [`fore ${s}`, `arm ${s}`], [`paw ${s}`, `fore ${s}`], [`thigh ${s}`, 'hips'], [`shank ${s}`, `thigh ${s}`], [`foot ${s}`, `shank ${s}`]])),
  ...Object.fromEntries(tailJoints.map((name, i) => [name, i ? tailJoints[i - 1] : 'hips'])),
}
export const catJoints = Object.keys(hangsFrom)
/** From the wrist and from the heel to the pads the foot stands on, as sculpted. */
const pads: Record<string, Spot> = { front: [.034, 0, -.0125], hind: [.082, .003, -.0395] }
/** From the wrist to the end of the toes, which is what catches a car. */
export const toes: Spot = [.045, 0, -.013]
const tailLies: Spot[] = [[-.236, -.020, .050], [-.262, -.062, .022], [-.258, -.110, .017], [-.226, -.149, .0165], [-.180, -.168, .0155], [-.130, -.164, .0145]]

export type CatFoot = { x: number; y: number; high: number; left: number }
export type CatPose = {
  /** Each joint's own turn, and where the hips, the chest and the left shoulder hang from what they hang from. */
  joints: Record<string, Turn>; places: Record<string, Spot>
  /** `round`: how much fuller its middle is than as sculpted. */
  breath: number; round: number; eyes: number; ball: [number, number]; rock: number
  /** For the shade under it: each paw, its belly, and how high that is. */
  feet: Record<string, CatFoot>; belly: { x: number; y: number; left: number }
}

/** Carries the cat along from one drawn frame to the next. `bones` is how its joints hang, from the model. */
export function catMoves(bones: CatBones) {
  const start = wanted({ spot: 0, mood: 'play', since: 0, bearing: 0 }, 0)
  const now = { ...start.pose }, speed = Object.fromEntries(parts.map(k => [k, 0])) as Pose
  const feet = Object.fromEntries(Object.entries(home).map(([name, at]) => [name, { at: [...at] as Spot, from: at, to: at, since: 9, takes: .16, turn: 0, up: 0, curl: 0 }])) as Record<string, { at: Spot; from: Spot; to: Spot; since: number; takes: number; turn: number; up: number; curl: number }>
  const tail: Spot[] = tailLies.map(p => [...p] as Spot), restAt: Record<string, Spot> = {}
  for (const name of catJoints) { const on = hangsFrom[name]; restAt[name] = on ? add(restAt[on], bones[name]) : bones[name] }
  let time = 0, mood = 'play', struck: Spot = home['front left'], struckUp = 0

  function spring(k: keyof Pose, to: number, seconds: number, rate = quick[k] ?? usual) {
    const d = now[k] - to, j = (speed[k] + rate * d) * seconds, fade = Math.exp(-rate * seconds)
    now[k] = to + (d + j) * fade
    speed[k] = (speed[k] - rate * j) * fade
  }

  return function move(cat: Cat, seconds: number): CatPose {
    time += seconds
    const { pose, left, tread, breath } = wanted(cat, time), pounce = cat.mood === 'swipe'
    if (cat.mood !== mood) {
      mood = cat.mood
      if (pounce) [struck, struckUp] = [[...feet['front left'].at], feet['front left'].up]
    }
    for (const k of parts) {
      if (!pounce) spring(k, pose[k], seconds, cat.mood === 'ready' ? Math.max(18, quick[k] ?? 0) : cat.mood === 'wash' && cat.since < .5 ? 7 : undefined)
      else {
        // This is over in a moment: it goes exactly as set, from wherever it was.
        const was = now[k], to = mixed(was, pose[k], k.startsWith('ball') ? 1 - Math.exp(-seconds * 16) : Math.min(1, ease(-.02, .07, cat.since) + seconds * 8))
        now[k] = to
        speed[k] = seconds ? Math.max(-400, Math.min(400, (to - was) / seconds)) * .4 : 0
      }
    }

    // Its trunk, from the hips forward.
    const joints: Record<string, Turn> = {}, places: Record<string, Spot> = {}, world: Record<string, Turn> = {}, at: Record<string, Spot> = {}
    const set = (name: string, turn: Turn, more?: Spot) => {
      const on = hangsFrom[name], hangs = more ? add(bones[name], more) : bones[name]
      world[name] = turn
      at[name] = on ? add(at[on], turned(world[on], hangs)) : hangs
      joints[name] = on ? times(back(world[on]), turn) : turn
      if (more) places[name] = hangs
    }
    set('hips', facing(now.hipsLeft, now.hipsUp, now.hipsRoll), [now.x, now.y, now.z])
    set('loin', facing(now.loinLeft + now.hipsLeft * .4, now.loinUp, now.hipsRoll * .5))
    set('chest', facing(now.chestLeft, now.chestUp, now.chestRoll), [now.stretch, 0, 0])
    set('ribs', world.chest)
    set('neck', facing(now.neckLeft, now.neckUp))
    set('head', facing(now.headLeft, now.headUp, now.headRoll))
    const flat = 34 * now.earsFlat
    set('ear left', times(world.head, facing(now.earLeft + flat, 0, -.9 * flat)))
    set('ear right', times(world.head, facing(now.earRight - flat, 0, .9 * flat)))
    set('eyes', world.head)

    // Its feet: each stays where it is until the pose has left it too far behind, and only one steps at a time.
    const paws = Object.entries(feet)
    for (const [name, foot] of paws) {
      const [end, side] = name.split(' ') as ['front' | 'hind', Side], free = name === 'front left' ? left : undefined
      const goal: Spot = [...home[name as keyof typeof home]]
      if (cat.mood === 'ready') { goal[0] += end === 'hind' ? -.030 : -.012; goal[1] *= 1.05 }
      if (pounce && cat.since > .02 && cat.since < .35 && name === 'front right') [goal[0], goal[1]] = [.345, -.072]
      // Its hind feet come along under it, one ahead of the other, and go back once the paw does.
      if (pounce && end === 'hind') goal[0] = cat.since > .40 ? -.02 : side === 'left' ? .075 : .125
      const hit = pounce && name === 'front left' ? pawAt(cat.since) : undefined
      if (pounce && name === 'front left') {
        // The paw goes where the game says it is, or it would hit cars it does not touch.
        const first = pawAt(.0831)!, before = ease(0, .083, cat.since), after = ease(.317, swipeSeconds, cat.since), last: Spot = [.36, -.050, .0145]
        const end_: Spot = hit ? [hit.ahead, hit.left, mixed(.052, .018, ease(.083, .20, cat.since))]
          : cat.since < .2 ? add(struck.map((v, i) => mixed(v, [first.ahead, first.left, .052][i], before)) as Spot, [0, .012, .030], Math.sin(Math.PI * before)) : [mixed(.475, last[0], after), mixed(-.128, last[1], after), .0145 + .02 * Math.sin(Math.PI * after)]
        foot.at = end_
        foot.up = cat.since < .083 ? mixed(struckUp, 8, before) : 8 * ease(.32, .2, cat.since)
        foot.curl = 0
        foot.turn = hit || cat.since > .2 ? mixed(24, -34, ease(.09, .28, cat.since)) * (1 - after) : 24 * before
        foot.since = 9
        continue
      }
      if (free) {
        const near = 1 - Math.exp(-seconds * (cat.mood === 'play' ? 24 : 15))
        for (let i = 0; i < 3; i++) foot.at[i] += (free.at[i] - foot.at[i]) * near
        foot.up += (free.up - foot.up) * near
        foot.curl += (free.curl - foot.curl) * near
        foot.turn += (0 - foot.turn) * near
        foot.since = 9
        continue
      }
      const settle = 1 - Math.exp(-seconds * 14)
      foot.curl += (0 - foot.curl) * settle
      foot.turn += (0 - foot.turn) * settle
      foot.since += seconds
      if (foot.since < foot.takes) {
        const t = foot.since / foot.takes, s = ease(0, 1, t), far = long(less(foot.to, foot.from))
        foot.at = foot.from.map((v, i) => mixed(v, foot.to[i], s)) as Spot
        foot.at[2] += Math.sin(Math.PI * t) * Math.min(.035, .008 + far * .16)
        foot.up = 26 * Math.sin(2 * Math.PI * t) * Math.min(1, far / .06)
      } else {
        foot.up += (0 - foot.up) * settle
        if (foot.since < 9) foot.at = [...foot.to]
        const off = long(less(goal, foot.at)), busy = paws.some(([, other]) => other !== foot && other.since < other.takes * .7)
        if (off > .010 && (!busy || pounce)) Object.assign(foot, { from: [...foot.at], to: goal, since: 0, takes: pounce ? .12 : Math.min(.26, .12 + off * .9) })
      }
      // While it winds up, its weight goes from one hind foot to the other.
      if (end === 'hind') foot.at[2] = Math.max(foot.at[2], .0145 + .007 * Math.max(0, tread * (side === 'left' ? 1 : -1)))
    }

    // Legs: the foot first, then the two bones above it fold to meet it.
    const leg = (names: [string, string, string], foot: Spot, turn: Turn, pad: Spot, points: 1 | -1, out: number, low: number, more?: Spot) => {
      const [one, two, three] = names, on = hangsFrom[one]!
      at[one] = add(at[on], turned(world[on], more ? add(bones[one], more) : bones[one]))
      const rest = [restAt[one], restAt[two], restAt[three]], to = add(foot, turned(turn, pad), -1)
      const upper = less(rest[1], rest[0]), lower = less(rest[2], rest[1]), straight = less(rest[2], rest[0])
      const restBend = add(upper, straight, -dot(upper, straight) / dot(straight, straight))
      // A knee points ahead of its leg and an elbow behind it, a little outwards; an elbow that would be in the floor turns out further.
      const toFoot = less(to, at[one]), ahead = unit(cross(toFoot, [0, 1, 0])), across: Spot = [0, out, 0]
      const folded = (by: number) => { const way = add([ahead[0] * points * Math.cos(by), ahead[1] * points * Math.cos(by), ahead[2] * points * Math.cos(by)], across, Math.sin(by)); return { way, ...bent(at[one], to, long(upper), long(lower), way) } }
      let found = folded(.14)
      if (found.elbow[2] < low) {
        let [under, over] = [.14, Math.PI / 2]
        for (let i = 0; i < 9; i++) { const half = (under + over) / 2; if (folded(half).elbow[2] < low) under = half; else over = half }
        found = folded(over)
      }
      const { way } = found
      // Both bones turn in the plane the leg bends in; that never flips over, however tightly it folds.
      const flat = cross(way, less(found.end, at[one])), restFlat = cross(restBend, straight)
      const hinge = (d: Spot, across: Spot) => along(d, cross(d, across))
      set(one, times(hinge(less(found.elbow, at[one]), flat), back(hinge(upper, restFlat))), more)
      set(two, times(hinge(less(found.end, found.elbow), flat), back(hinge(lower, restFlat))))
      set(three, turn)
    }
    const where: Record<string, CatFoot> = {}
    for (const side of sides) {
      const out = side === 'left' ? 1 : -1, arm = `arm ${side}`
      const front = feet[`front ${side}`], more: Spot = [side === 'left' ? now.shoulder : now.shoulder * .3, 0, 0]
      const point = pounce && side === 'left' ? toes : pads.front
      const inHead = facing(front.turn + (front.curl ? 6 * out : 0), front.up, 0)
      leg([arm, `fore ${side}`, `paw ${side}`], front.at, inHead, point, -1, out, .015, more)
      const hind = feet[`hind ${side}`], hip = add(at.hips, turned(world.hips, bones[`thigh ${side}`]))
      // Its heel is down when it lies, and comes up as the body goes on ahead of the foot.
      const ahead = hip[0] - hind.at[0], heel = mixed(24, 0, ease(-.088, -.050, ahead)) - 42 * ease(-.045, .125, ahead)
      leg([`thigh ${side}`, `shank ${side}`, `foot ${side}`], hind.at, facing(5 * out + hind.turn, heel - Math.abs(hind.up) * .4, 0), pads.hind, 1, out, .020)
      where[`front ${side}`] = { x: front.at[0], y: front.at[1], high: front.at[2] - .0145, left: front.turn * rad }
      where[`hind ${side}`] = { x: hind.at[0], y: hind.at[1], high: hind.at[2] - .0145, left: 0 }
    }

    // The tail lies along the floor from wherever the hips have taken its root; each part follows a little after the last.
    const root = add(at.hips, turned(world.hips, bones['tail 1']))
    let from = root
    tailJoints.forEach((name, i) => {
      const share = (i + 1) / 6, swing = (now.tail * share * share + now.tailTip * Math.max(0, share - .45) ** 1.5 * 2) * rad, lies = tailLies[i]
      const [px, py] = [lies[0] - tailLies[0][0], lies[1] - tailLies[0][1]], shift = [now.x * (1 - share) * .9, now.y * (1 - share)]
      const goal: Spot = [tailLies[0][0] + px * Math.cos(swing) - py * Math.sin(swing) + shift[0], tailLies[0][1] + px * Math.sin(swing) + py * Math.cos(swing) + shift[1], lies[2] + .022 * Math.max(0, share - .5) * Math.min(1, Math.abs(now.tailTip) / 30)]
      const near = 1 - Math.exp(-seconds * (15 - 1.3 * i))
      for (let k = 0; k < 3; k++) tail[i][k] += (goal[k] - tail[i][k]) * near
      const next = tailJoints[i + 1], rest = next ? bones[next] : [.046, .004, -.001] as Spot, way = less(tail[i], from)
      // As much of the way it lay as sculpted is kept as can be, or it would twist.
      const turn = times(along(way, [0, 0, 1]), back(along(rest, [0, 0, 1])))
      set(name, turn)
      from = add(at[name], turned(turn, rest))
    })
    const mid = add(at.hips, less(at.chest, at.hips), .45)
    return { joints, places, breath, round: 1 - 2.6 * now.stretch, eyes: now.eyes, ball: [now.ballX, now.ballY], rock: now.rock, feet: where,
      belly: { x: mid[0], y: mid[1], left: Math.atan2(at.chest[1] - at.hips[1], at.chest[0] - at.hips[0]) } }
  }
}
