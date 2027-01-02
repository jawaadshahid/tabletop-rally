// How the baby moves. baby.ts says what it is doing; this turns that into where each of its joints is at any moment. Its bones keep
// their lengths: a hand goes where it is wanted only as far as the arm reaches, and hands and knees stay put on the mattress while
// they carry it. Only how it looks comes from here, so nothing in a race depends on it.
// Metres, x and z as on the plan with z up, y the other way about (so that left is left), which is also how it is modelled.
import { crawlRests, crossing, eachGo, getUp, go, handAt, lieDown, smooth, turnBy } from './baby.ts'
import type { BabyAct, BabyLife, BabyPlace, BabySpec, Over } from './baby.ts'
import shape from './baby-bones.json' with { type: 'json' }

export type V = [number, number, number]
export type Q = [number, number, number, number]
const metre = 545
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const sub = (a: V, b: V): V => add(a, b, -1), dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], size = (a: V) => Math.sqrt(dot(a, a))
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V): V => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const lerp = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
export const mul = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
export const about = (axis: V, angle: number): Q => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)] }
export const turned = (q: Q, v: V): V => { const u: V = [q[0], q[1], q[2]], t = cross(u, v), w = cross(u, t); return [v[0] + 2 * (q[3] * t[0] + w[0]), v[1] + 2 * (q[3] * t[1] + w[1]), v[2] + 2 * (q[3] * t[2] + w[2])] }
const slerp = (a: Q, b: Q, k: number): Q => {
  const same = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = same < 0 ? -1 : 1, q = a.map((v, i) => v * (1 - k) + b[i] * s * k), l = Math.hypot(...q)
  return q.map(v => v / l) as Q
}
/** Yaw to the left, then tipped forward, then rolled over to its left. */
const facing = (yaw: number, tip = 0, roll = 0) => mul(mul(about([0, 0, 1], yaw), about([0, 1, 0], tip)), about([1, 0, 0], -roll))
/** The turn that takes one direction, and what is at right angles to it, to another. */
function frames(d0: V, p0: V, d1: V, p1: V): Q {
  const axes = (d: V, p: V) => { const x = unit(d), z = unit(cross(x, p)), y = cross(z, x); return [x, y, z] }, a = axes(d0, p0), b = axes(d1, p1)
  const m = (r: number, c: number) => b[0][r] * a[0][c] + b[1][r] * a[1][c] + b[2][r] * a[2][c], t = m(0, 0) + m(1, 1) + m(2, 2)
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4] }
  const i = m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2) ? 0 : m(1, 1) > m(2, 2) ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(Math.max(1e-9, 1 + m(i, i) - m(j, j) - m(k, k))) * 2, q: Q = [0, 0, 0, (m(k, j) - m(j, k)) / s]
  q[i] = s / 4; q[j] = (m(j, i) + m(i, j)) / s; q[k] = (m(k, i) + m(i, k)) / s
  return q
}

type Arm = { wrist: V; elbow: V; fingers: V; back: V; curl: number }
/** `low`: how high what lies under the knee and under the foot is, where that is not the mattress. */
type Leg = { knee: V; ankle: V; toes: V; low?: [number, number] }
/** Everything a pose says. Points and directions are in the room; left first. `look` is which way the face is turned, `lids` 0 shut to 1 open, and `mouth` the same (open if not said: it is modelled open). */
type Pose = { hips: V; pelvis: Q; chest: Q; head: Q; arms: [Arm, Arm]; legs: [Leg, Leg]; lids: number; mouth?: number
  /** How free each arm is to go out between the bars: 1 for the one that reaches, and 0 if not said. */
  free?: [number, number] }
export type Joints = { at: V[]; turn: Q[] }

// ---------------------------------------------------------------- its bones
type Side = 'L' | 'R'
const { middle, sides, eye, jaw } = shape, spine = new Map(middle.map(b => [b.name, b]))
/** In the same order as art/nursery/baby.py has them. */
export const boneNames = [...middle.map(b => b.name), ...(['L', 'R'] as Side[]).flatMap(s => sides.map(b => b.name + s)), 'eyeL', 'eyeR', 'lidL', 'lidR', 'jaw']
const index = new Map(boneNames.map((n, i) => [n, i]))
const mirrored = (p: number[], side: Side): V => [p[0], side === 'L' ? p[1] : -p[1], p[2]]
const from = new Map<string, V>(), to = new Map<string, V>()
for (const b of middle) { from.set(b.name, b.at as V); to.set(b.name, b.to as V) }
for (const side of ['L', 'R'] as Side[]) {
  for (const b of sides) { from.set(b.name + side, mirrored(b.at, side)); to.set(b.name + side, mirrored(b.to, side)) }
  for (const n of ['eye', 'lid']) from.set(n + side, mirrored(eye.at, side))
}
from.set('jaw', jaw.at as V)
export const restAt = boneNames.map(n => from.get(n)!)
const long = (n: string) => size(sub(to.get(n)!, from.get(n)!)), way = (n: string) => unit(sub(to.get(n)!, from.get(n)!))
export const upper = long('upperArmL'), fore = long('foreArmL'), thigh = long('thighL'), shin = long('shinL')
/** How long a foot is from its ankle, and how thick at its toes. */
const foot = long('footL'), toe = .033
const palm = .040
/** How far from its shoulder the middle of its palm can get. */
export const armReach = upper + fore + palm
const limbs = (['L', 'R'] as Side[]).map((side, i) => {
  const fingers = unit(sub(to.get('tips' + side)!, from.get('hand' + side)!)), across = unit(cross([0, 0, 1], fingers)), back = unit(cross(fingers, across))
  return { side, k: i ? -1 : 1, fingers, back, elbow: [-.45, 0, -.9] as V, knee: [.8, 0, .6] as V, sole: [0, 0, 1] as V }
})

/** The end of a bone that points at this spot, but lies on the mattress rather than go into it, and then to the
 *  outside: a leg folds outwards, never in under the other. */
const resting = (from: V, spot: V, length: number, low: number, out: V): V => {
  const along = unit(sub(spot, from)), end = add(from, along, length), over = low - end[2]
  if (over <= 0) return end
  const sink = Math.max(-length, Math.min(length, low - from[2])), deep = Math.min(1, over / .03), side = along[0] * out[0] + along[1] * out[1], wide = deep * Math.max(0, .3 * deep - side), flat = unit([along[0] + out[0] * wide, along[1] + out[1] * wide, 0])
  return add([from[0], from[1], from[2] + sink], flat, Math.sqrt(length * length - sink * sink))
}
/** Where the crib ends for the baby, in metres with y the other way about: the near side of its bars, and of the bolster at the road's end. */
type Crib = { lo: [number, number]; hi: [number, number]; /** How high the bolster is. */ low: number }
/** The same crib with its sides this much further out. */
const wider = ({ lo, hi, low }: Crib, by: number): Crib => ({ low, lo: [lo[0] - by, lo[1] - by], hi: [hi[0] + by, hi[1] + by] })
/** How far along x a thing this thick at this height has to keep to: one that is high enough goes over the bolster. */
const bolster = (crib: Crib, high: number, thick: number) => crib.lo[0] - .25 * smooth((high - thick - crib.low) / .15)
const within = (v: number, lo: number, hi: number, thick: number) => Math.max(lo + thick, Math.min(hi - thick, v))
/** The end of a limb that starts at `from`, turned to where there is room for it between the sides of the crib. It keeps its length, and is turned
 *  on the plan; but one that `lifts` goes up instead, as a shin does, where it points straight at a side and could as well turn one way as the other. */
function inCrib(from: V, end: V, thick: number, crib?: Crib, lifts = false): V {
  if (!crib) return end
  const way = sub(end, from), all = dot(way, way)
  for (const k of [0, 1]) {
    const lo = k ? crib.lo[1] : bolster(crib, end[2], thick), far = Math.hypot(way[0], way[1]), most = Math.max(-far, Math.min(far, within(from[k] + way[k], lo, crib.hi[k], thick) - from[k]))
    if (most === way[k]) continue
    const o = 1 - k, spare = Math.max(0, far * far - most * most - way[o] * way[o]) * (lifts ? 1 - smooth(Math.abs(way[o]) / (far * .6)) : 0), up = Math.sqrt(way[2] * way[2] + spare)
    way[2] = way[2] < 0 ? way[2] + (up - way[2]) * smooth(spare / (.0012 + 4 * way[2] * way[2])) : up
    way[k] = most
    way[o] = (way[o] < 0 ? -1 : 1) * Math.sqrt(Math.max(0, all - most * most - way[2] * way[2]))
  }
  return add(from, way)
}

/** How far an ankle bends a foot up towards the shin, as an angle from the line of the shin: a third of a right angle past square. */
const mostFlexed = 2 * Math.PI / 3
/** The way these toes point, or as near to it as an ankle goes. */
function flexed(shinWay: V, toes: V): V {
  const c = dot(shinWay, toes)
  if (c >= Math.cos(mostFlexed)) return toes
  return add(shinWay.map(v => v * Math.cos(mostFlexed)) as V, unit(sub(toes, shinWay.map(v => v * c) as V)), Math.sin(mostFlexed))
}
/** The shortest turn from one direction to another. */
const swung = (a: V, b: V): Q => { const c = cross(a, b), q: Q = [...c, 1 + dot(a, b)], l = Math.hypot(...q) || 1; return q.map(v => v / l) as Q }
/** How a foot with its toes that way is turned, on this shin: bent at the ankle from where it is at rest and no more than that. Taken from
 *  its sole and its shin, as in the crib, it turns right over as a foot stretched out behind goes past the line of its shin. */
const footOn = (shinTurn: Q, side: Side, toes: V) => mul(swung(turned(shinTurn, way('foot' + side)), toes), shinTurn)
/** One leg from the hip down: where its knee and ankle come, and how its two long bones are turned. */
function legOf(hips: V, pelvis: Q, leg: Leg, i: number, floor: number, crib?: Crib) {
  const { side, k, knee } = limbs[i], [under, below] = leg.low ?? [floor, floor], hip = add(hips, turned(pelvis, sub(from.get('thigh' + side)!, from.get('hips')!)))
  // Over an edge a leg that hangs down goes straight back as it meets the ground: pushed outwards too, its foot would jump aside and back.
  const out: V = leg.low ? [0, 0, 0] : turned(pelvis, [0, k, 0])
  const wish = resting(hip, leg.knee, thigh, under + .039, out), kneeAt = inCrib(hip, wish, .045, crib), ankle = inCrib(kneeAt, resting(kneeAt, leg.ankle, shin, below + .035, out), .040, crib, true), thighWay = unit(sub(kneeAt, hip)), shinWay = unit(sub(ankle, kneeAt))
  // The knee points where the leg folds; a leg that is all but straight has it to the front.
  const foldOf = (thighWay: V, shinWay: V) => unit(add(sub(thighWay, shinWay), turned(pelvis, knee), .12)), fold = foldOf(thighWay, shinWay), shinTurn = frames(way('shin' + side), knee, shinWay, fold)
  // Where the bars turn its shin, its foot goes round with it: held where it was, it would be folded back against the shin.
  let toesTo = leg.toes
  if (crib) {
    const free = unit(sub(resting(wish, leg.ankle, shin, below + .035, out), wish)), was = frames(way('shin' + side), knee, free, foldOf(unit(sub(wish, hip)), free))
    toesTo = turned(mul(shinTurn, [-was[0], -was[1], -was[2], was[3]]), unit(toesTo))
  }
  // Its toes lie along the mattress rather than go into it.
  const least = Math.max(-.95, Math.min(.5, (below + toe - ankle[2]) / foot)), level = Math.hypot(toesTo[0], toesTo[1]), flat = Math.sqrt(1 - least * least), to = unit(toesTo), lie: V = to[2] >= least || level < 1e-6 ? to : [toesTo[0] / level * flat, toesTo[1] / level * flat, least], kept = crib ? unit(sub(inCrib(ankle, add(ankle, lie, foot), .030, crib, true), ankle)) : lie
  const toes = flexed(shinWay, kept)
  return { hip, kneeAt, ankle, shinWay, toes, thighTurn: frames(way('thigh' + side), knee, thighWay, fold), shinTurn }
}

/** m a shoulder can come forward after something. */
const shrug = .035
/** A hand and its fingers, kept between the sides of the crib. */
function handIn(arm: Arm, crib: Crib): Arm {
  const wrist: V = [within(arm.wrist[0], crib.lo[0], crib.hi[0], .030), within(arm.wrist[1], crib.lo[1], crib.hi[1], .030), arm.wrist[2]], long = .105 - .03 * arm.curl
  return { ...arm, wrist, fingers: unit(sub(inCrib(wrist, add(wrist, unit(arm.fingers), long), .018, crib), wrist)) }
}
/** Which way an elbow stands out, turned about the line from its shoulder to its wrist no further than it takes to have it between the sides of the crib. */
function elbowIn(middle: V, aim: V, square: V, off: number, crib: Crib): V {
  for (const k of [0, 1]) for (const s of [1, -1]) {
    // `n` is into the crib. Of that, what the elbow can turn to.
    const n: V = k ? [0, s, 0] : [s, 0, 0], room = s > 0 ? middle[k] - crib.lo[k] - .042 : crib.hi[k] - .042 - middle[k], level = sub(n, aim.map(v => v * dot(n, aim)) as V), can = size(level)
    if (can < .05 || off < 1e-4 || room + off * dot(square, n) >= 0) continue
    const inward = unit(level), least = Math.max(-1, Math.min(1, -room / (off * can))), aside = sub(square, inward.map(v => v * dot(square, inward)) as V)
    square = unit(add(inward.map(v => v * least) as V, unit(aside), Math.sqrt(1 - least * least)))
  }
  return square
}

/** A leg part of the way from one pose to another, on the floor outside the crib. Its foot goes back past its hip, or comes forward, round
 *  the outside and a little off the floor, and its knee stays bent on the way: turned at the hip and the knee alone it would go straight
 *  down through the floor, and kept out of that it flicks from before the knee to behind it. */
function legRound(a: Pose, b: Pose, i: number, k: number, hips: V, pelvis: Q, floor: number): Leg {
  const { side, k: out } = limbs[i], [p, q] = [a, b].map(pose => {
    const leg = legOf(pose.hips, pose.pelvis, pose.legs[i], i, floor), reach = sub(leg.ankle, leg.hip), aim = unit(reach), bend = sub(leg.kneeAt, leg.hip)
    return { ...leg, reach, far: size(reach), bent: unit(add(bend, aim, -dot(bend, aim))) }
  })
  const hip = add(hips, turned(pelvis, sub(from.get('thigh' + side)!, from.get('hips')!))), round = Math.sin(Math.PI * k) ** 2, aside = turned(pelvis, [0, out, 0])
  const wish = add(lerp(p.reach, q.reach, k), aside, .09 * round)
  wish[2] = p.ankle[2] + (q.ankle[2] - p.ankle[2]) * k + .03 * round - hip[2]
  const far = Math.max(Math.min(p.far, q.far, .1), Math.min(Math.max(p.far, q.far, .9 * (thigh + shin)), size(wish))), aim = unit(wish), along = (thigh ** 2 - shin ** 2 + far * far) / (2 * far)
  const bent = lerp(p.bent, q.bent, k), square = unit(add(bent, aim, -dot(bent, aim))), knee = add(add(hip, aim, along), square, Math.sqrt(Math.max(0, thigh ** 2 - along ** 2))), ankle = add(hip, aim, far)
  const low = a.legs[i].low || b.legs[i].low ? [0, 1].map(j => { const [x, y] = [a, b].map(pose => pose.legs[i].low?.[j] ?? floor); return x + (y - x) * k }) as [number, number] : undefined
  return { knee, ankle, low, toes: unit(add(lerp(p.toes, q.toes, k), aside, round)) }
}

/** From a pose to every joint, bone by bone from the hips out. */
function jointsOf(pose: Pose, gaze: [number, number], floor: number, crib?: Crib, loose = false): Joints {
  const at: V[] = [], turn: Q[] = []
  const put = (name: string, p: V, q: Q) => { const i = index.get(name)!; at[i] = p; turn[i] = q; return p }
  const out = (name: string, parent: string): V => { const i = index.get(parent)!; return add(at[i], turned(turn[i], sub(from.get(name)!, from.get(parent)!))) }
  put('hips', pose.hips, pose.pelvis)
  put('spine', out('spine', 'hips'), slerp(pose.pelvis, pose.chest, .5))
  put('chest', out('chest', 'spine'), pose.chest)
  put('neck', out('neck', 'chest'), slerp(pose.chest, pose.head, .5))
  put('head', out('head', 'neck'), pose.head)
  limbs.forEach(({ side, k, fingers, back, elbow, sole }, i) => {
    const free = pose.free?.[i] ?? 0, bars = crib && wider(crib, free * .4), arm = bars ? handIn(pose.arms[i], bars) : pose.arms[i], socket = out('upperArm' + side, 'chest')
    // After something it can only just get to, its shoulder comes forward between the bars.
    const shoulder = put('upperArm' + side, free ? add(socket, unit(sub(arm.wrist, socket)), free * Math.max(0, Math.min(shrug, size(sub(arm.wrist, socket)) - (upper + fore) * .985))) : socket, pose.chest)
    // Two bones to the wrist: how far the elbow stands out is all there is to choose.
    const wish = sub(arm.wrist, shoulder), d = Math.max(.07, Math.min((upper + fore) * .997, size(wish))), aim = unit(wish)
    const along = (upper ** 2 - fore ** 2 + d * d) / (2 * d), off = Math.sqrt(Math.max(0, upper ** 2 - along ** 2)), plain = unit(sub(arm.elbow, aim.map(v => v * dot(arm.elbow, aim)) as V)), square = bars ? elbowIn(add(shoulder, aim, along), aim, plain, off, bars) : plain
    const bend = add(add(shoulder, aim, along), square, off), wrist = add(shoulder, aim, d), plane = bars ? square : arm.elbow
    turn[index.get('upperArm' + side)!] = frames(way('upperArm' + side), elbow, sub(bend, shoulder), plane)
    const palmTurn = frames(fingers, back, arm.fingers, arm.back), bare = frames(way('foreArm' + side), elbow, sub(wrist, bend), plane)
    // A forearm rolls over with its hand, as the two bones in one do: it takes half of the twist between them, so that neither
    // its wrist nor its elbow is wrung.
    const shaft = unit(sub(wrist, bend)), between = mul(palmTurn, [-bare[0], -bare[1], -bare[2], bare[3]]), twist = 2 * Math.atan2(between[0] * shaft[0] + between[1] * shaft[1] + between[2] * shaft[2], between[3])
    const rolled = Math.atan2(Math.sin(twist), Math.cos(twist)), foreTurn = mul(about(shaft, Math.max(-1.1, Math.min(1.1, rolled * .5))), bare)
    put('foreArm' + side, bend, foreTurn)
    put('hand' + side, wrist, palmTurn)
    // Fingers close towards the palm; the thumb across to meet them.
    const hinge = unit(cross(back, fingers)), close = (a: number) => mul(palmTurn, about(hinge, a))
    put('fingers' + side, out('fingers' + side, 'hand' + side), close(arm.curl * 1.05))
    put('tips' + side, out('tips' + side, 'fingers' + side), close(arm.curl * 2.2))
    put('thumb' + side, out('thumb' + side, 'hand' + side), mul(palmTurn, mul(about(fingers, -k * arm.curl * .75), about(hinge, arm.curl * .4))))
    const { hip, kneeAt, ankle, shinWay, toes, thighTurn, shinTurn } = legOf(pose.hips, pose.pelvis, pose.legs[i], i, floor, crib)
    put('thigh' + side, hip, thighTurn)
    put('shin' + side, kneeAt, shinTurn)
    put('foot' + side, ankle, loose ? footOn(shinTurn, side, toes) : frames(way('foot' + side), sole, toes, [-shinWay[0], -shinWay[1], -shinWay[2]]))
  })
  const open = Math.max(0, Math.min(1, pose.lids))
  for (const side of ['L', 'R']) {
    put('eye' + side, out('eye' + side, 'head'), mul(pose.head, mul(about([0, 0, 1], gaze[0]), about([0, 1, 0], gaze[1]))))
    put('lid' + side, out('lid' + side, 'head'), mul(pose.head, about([0, 1, 0], .60 - 1.12 * open + gaze[1] * .5 * open)))
  }
  // Its chin comes up to shut its mouth.
  put('jaw', out('jaw', 'head'), mul(pose.head, about([0, 1, 0], -.15 * (1 - Math.max(0, Math.min(1, pose.mouth ?? 1))))))
  return { at, turn }
}

// ---------------------------------------------------------------- its poses
/** Somewhere on the mattress, as the baby has it: x ahead of it, y to its left. */
const placed = (p: BabyPlace, floor: number) => {
  const yaw = -p.heading, c = Math.cos(yaw), s = Math.sin(yaw), x = p.x / metre, y = -p.y / metre
  return { yaw, at: (v: V): V => [x + v[0] * c - v[1] * s, y + v[0] * s + v[1] * c, floor + v[2]], way: (v: V): V => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]] }
}
const both = <T>(make: (k: 1 | -1, i: 0 | 1) => T): [T, T] => [make(1, 0), make(-1, 1)]
const wave = (t: number, every: number, shift = 0) => Math.sin((t / every + shift) * 2 * Math.PI)
/** A number from 0 to 1 that depends only on n. */
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }

function sitting(place: BabyPlace, floor: number, t: number, id: number, jolt?: number): Pose {
  const { yaw, at, way: to } = placed(place, floor), sway = .035 * wave(t, 3.1) + .02 * wave(t, 1.9, .3), nod = .03 * wave(t, 2.3)
  // Every couple of seconds its hands find something else to do.
  const every = 2.1, n = Math.floor(t / every), k = smooth((t - n * every) / .7), what = (m: number) => m < 0 ? 0 : Math.floor(chance(id * 17 + m) * 5)
  const hands = (which: number, i: 0 | 1, side: 1 | -1): Arm => {
    const rest: Arm = { wrist: at([.035, side * .118, .150]), elbow: to([-.5, side * .8, -.5]), fingers: to([.75, side * -.25, -.6]), back: to([.5, side * .2, .8]), curl: .35 }
    if (which === 1 && i === Math.floor(chance(id) * 2)) return { wrist: at([.03, side * (.175 + .02 * wave(t, .55)), .39]), elbow: to([-.2, side * .9, -.6]), fingers: to([.1, side * (.15 + .35 * wave(t, .55)), 1]), back: to([-1, 0, .1]), curl: .12 }
    if (which === 2) { const c = .5 + .5 * wave(t, .62); return { wrist: at([.105, side * (.0135 + .0865 * c), .235 + .012 * c]), elbow: to([-.55, side * .45, -.7]), fingers: to([.62, side * (-.015 + .1 * c), .68]), back: to([.25, side * 1, .05]), curl: .32 } }
    if (which === 3 && i === Math.floor(chance(id + 3) * 2)) return { wrist: at([.095, side * .055, .315]), elbow: to([.1, side * .8, -.8]), fingers: to([-.45, side * -.45, .8]), back: to([.85, side * .2, .4]), curl: .75 }
    if (which === 4) return { wrist: at([.115, side * .135, .085 + .035 * Math.max(0, wave(t, .7, i / 2))]), elbow: to([-.5, side * .8, -.2]), fingers: to([.9, side * -.05, -.35]), back: to([.35, 0, .95]), curl: .12 }
    return rest
  }
  // A bang beside it makes it jump: back it rocks with its hands up, and then it claps for more.
  const s = jolt === undefined ? -1 : t - jolt, start = s < 0 ? 0 : smooth(s / .09) * (1 - smooth((s - .25) / .55)), glad = s < 0 ? 0 : smooth((s - .55) / .4)
  const up = (side: 1 | -1): Arm => ({ wrist: at([.05, side * .175, .335]), elbow: to([-.25, side * .9, -.45]), fingers: to([.25, side * .25, .9]), back: to([.9, side * .1, .25]), curl: .02 })
  const mix = (i: 0 | 1, side: 1 | -1) => blendArm(blendArm(blendArm(hands(what(n - 1), i, side), hands(what(n), i, side), k), hands(2, i, side), glad), up(side), start)
  return {
    hips: at([-.10, 0, .080]), pelvis: facing(yaw, -.10, sway * .5), chest: facing(yaw + sway, .16 + nod - .24 * start, sway), head: facing(yaw + sway, .10 + nod - .30 * start, sway * .6), arms: both((side, i) => mix(i, side)),
    legs: both(side => ({ knee: at([.035, side * .150, .054]), ankle: at([.140, side * .062, .036]), toes: to([.55, side * (.25 + .12 * wave(t, 1.7, side / 4)), .75]) })), lids: 1,
  }
}
/** On its front, bottom in the air, one cheek on the mattress. */
function napping(place: BabyPlace, floor: number, t: number, id: number): Pose {
  // Its face is to the side the camera sees it from.
  const { yaw, at, way: to } = placed(place, floor), breath = .5 + .5 * wave(t, 2.9), side = Math.cos(yaw) < 0 ? 1 : -1, stir = Math.max(0, wave(t, 7, chance(id))) ** 12
  return {
    hips: at([-.175, 0, .139 + .004 * breath]), pelvis: facing(yaw, 1.80 - .03 * breath), chest: facing(yaw + side * .06, 1.68 - .035 * breath, side * -.05), head: mul(facing(yaw + side * .10, 1.52), about([0, 0, 1], side * (1.18 + .06 * stir))),
    arms: both(k => ({ wrist: at([.135 + (k === side ? .035 : -.05) + .015 * stir, k * (.165 + .012 * stir), .033]), elbow: to([-.35, k * .9, .15]), fingers: to([.9, k * -.35, -.05]), back: to([0, 0, 1]), curl: .62 - .2 * stir })),
    legs: both(k => ({ knee: at([-.085, k * .118, .054]), ankle: at([-.215, k * .085, .036]), toes: to([-.95, k * -.15, -.22]) })), lids: 0,
  }
}
/** m it crawls for each time round all four; what part of that each hand and knee is down for. */
const stride = .25, down = .64
type Crossing = NonNullable<BabyAct['path']>
function crawling(across: Crossing, floor: number, t: number): Pose {
  const { place, gone, going, ahead, settled } = across.at(t), { yaw, at, way: to } = placed(place, floor), phase = gone / stride
  /** Where a hand or knee is: it stays where it was put on the mattress until it is lifted, and is set down where the body will
   *  want it half way through its next turn. `home` is where it belongs under a body that stands still. */
  const planted = (shift: number, home: V) => {
    // Before it sets off and once it is there, it has each of them where it belongs.
    const here = stepping(shift, home), k = shift % 1 ? smooth(settled * 1.6) : smooth(settled * 1.6 - .6), own = at(home)
    return k > 0 ? add(lerp(here, own, k), [0, 0, 1], Math.sin(Math.PI * k) * Math.min(.02, size(sub(here, own)) * .2)) : here
  }
  const stepping = (shift: number, home: V) => {
    const turn = phase + shift, n = Math.floor(turn), p = turn - n, spot = (n: number) => placed(across.where((n + down / 2 - shift) * stride), floor).at(home)
    if (p < down) return spot(n)
    const k = (p - down) / (1 - down), a = spot(n), b = spot(n + 1)
    return add(lerp(a, b, smooth(k)), [0, 0, 1], Math.sin(Math.PI * k) * Math.min(1, size(sub(b, a)) / .08) * (home[0] > 0 ? .045 : .016))
  }
  const beat = phase * 2 * Math.PI, over = across.over?.(), roll = .06 * Math.sin(beat) * going, swing = .09 * Math.sin(beat + .6) * going
  const pose: Pose = {
    hips: at([-.170, .008 * Math.sin(beat) * going, .213 + .004 * Math.sin(beat * 2) * going]), pelvis: facing(yaw + swing, 1.50, roll), chest: facing(yaw - swing, 1.36, -roll), head: facing(yaw + ahead * .6, .32, -roll * .4),
    arms: both((k, i) => { const wrist = planted(i * .5, [.078, k * .088, .034]), up = wrist[2] - floor - .034; return { wrist, elbow: to([-.55, k * .75, .1]), fingers: to([1, k * .06, -.22 - 12 * up]), back: to([.2, 0, 1]), curl: .1 + 6 * up } }),
    legs: both((k, i) => { const knee = planted(i * .5 + .5, [-.150, k * .078, .048]); return { knee, ankle: add(knee, to([-.14, k * -.008, -.012])), toes: to([-.97, k * -.05, -.2]) } }), lids: 1,
  }
  return over ? overThings(pose, over, place, floor) : pose
}
/** The campaign's baby crawls over more than a mattress: all of it is tipped and raised as `over` says, and then no hand, knee or foot
 *  is lower than what is under it. */
function overThings(pose: Pose, { tip, rise, under, holds }: Over, place: BabyPlace, floor: number): Pose {
  const hub: V = [place.x / metre, -place.y / metre, floor + 40 / metre], turn = about([Math.sin(place.heading), Math.cos(place.heading), 0], tip), up: V = [0, 0, rise / metre]
  const move = (v: V) => add(add(hub, turned(turn, sub(v, hub))), up), ground = (v: V) => floor + under(v[0] * metre, -v[1] * metre) / metre, least = (v: V, z: number): V => [v[0], v[1], Math.max(v[2], z)]
  return {
    ...pose, hips: move(pose.hips), pelvis: mul(turn, pose.pelvis), chest: mul(turn, pose.chest), head: mul(turn, pose.head),
    arms: both((_, i) => {
      const arm = pose.arms[i], free = move(arm.wrist), put = least(free, ground(free) + .034), ahead = turned(turn, arm.fingers)
      // Its fingers lie along what its hand is on.
      const fingers = unit([ahead[0], ahead[1], Math.max(ahead[2], (Math.max(ground(add(put, ahead, .09)), ground(put)) + .016 - put[2]) / .09)])
      if (!holds?.much) return { ...arm, wrist: put, fingers, elbow: turned(turn, arm.elbow), back: turned(turn, arm.back) }
      // It keeps hold of the edge behind it, and lets go upwards and outwards.
      const k = holds.much, edge: V = [arm.wrist[0], -holds.y / metre, floor + .036], wrist = lerp(put, edge, k)
      return { ...arm, wrist: [wrist[0], put[1] + (edge[1] - put[1]) * smooth(k * 1.7 - .7), put[2] + (edge[2] - put[2]) * smooth(k * 2.6)], fingers: unit(lerp(fingers, arm.fingers, k)), elbow: lerp(turned(turn, arm.elbow), arm.elbow, k), back: lerp(turned(turn, arm.back), arm.back, k) }
    }),
    legs: both((_, i) => {
      const leg = pose.legs[i], knee = move(leg.knee), ankle = move(leg.ankle), toes = turned(turn, leg.toes), low = [ground(knee), Math.max(ground(ankle), ground(lerp(knee, ankle, .5)), ground(add(ankle, toes, foot)))] as [number, number]
      return { knee, ankle, toes, low }
    }),
  }
}
/** On its front against the bars. The arm that reaches out is put where it should be by `reaching`. */
function stretched(place: BabyPlace, floor: number, t: number, arm: 1 | -1): Pose {
  const { yaw, at, way: to } = placed(place, floor), kick = (k: number) => Math.max(0, wave(t, 1.5, k / 4)) ** 2
  return {
    hips: at([-.222, 0, .110]), pelvis: facing(yaw, 1.56, -arm * .04), chest: facing(yaw, 1.36, arm * .08), head: facing(yaw - arm * .5, .22), lids: 1,
    arms: both(k => ({ wrist: at([.085, k * .145, .032]), elbow: to([-.5, k * .85, .1]), fingers: to([.95, k * -.3, -.12]), back: to([0, 0, 1]), curl: .25 })),
    legs: both(k => {
      // The leg by the bars has its foot in the air; the other is drawn up, and kicks.
      const by = (k < 0) === (arm === 1), up = kick(k) * (by ? .4 : 1)
      return { knee: at(by ? [-.38, k * .066, .050] : [-.325, k * .165, .050]), ankle: at([(by ? -.40 : -.44) + .035 * up, k * (by ? .058 : .115), (by ? .195 : .038) + .07 * up]), toes: to([-.95, k * .1, (by ? .35 : -.15) + .6 * up]) }
    }),
  }
}

const blendArm = (a: Arm, b: Arm, k: number): Arm => {
  const moved = size(sub(a.wrist, b.wrist)), wrist = lerp(a.wrist, b.wrist, k)
  return { wrist: add(wrist, [0, 0, Math.min(.05, moved * .3) * Math.sin(Math.PI * k)]), elbow: unit(lerp(a.elbow, b.elbow, k)), fingers: unit(lerp(a.fingers, b.fingers, k)), back: unit(lerp(a.back, b.back, k)), curl: a.curl + (b.curl - a.curl) * k }
}
function blend(a: Pose, b: Pose, k: number, floor: number, loose = false): Pose {
  if (k <= 0) return a
  if (k >= 1) return b
  // It gets its bottom up before its knees come under it, and has them out of the way before it comes down.
  const first = smooth(Math.min(1, k * 1.7)), after = smooth(Math.max(0, k * 1.7 - .7)), high = a.hips[2] + (b.hips[2] - a.hips[2]) * (b.hips[2] > a.hips[2] ? first : after)
  const hips: V = [a.hips[0] + (b.hips[0] - a.hips[0]) * k, a.hips[1] + (b.hips[1] - a.hips[1]) * k, high], pelvis = slerp(a.pelvis, b.pelvis, k)
  // Legs turn at the hip and fold at the knee, as legs do, rather than go straight from one place to the other.
  const undo = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]]
  const leg = (i: number): Leg => {
    const { side } = limbs[i], p = legOf(a.hips, a.pelvis, a.legs[i], i, floor), q = legOf(b.hips, b.pelvis, b.legs[i], i, floor)
    const thighTurn = mul(pelvis, slerp(mul(undo(a.pelvis), p.thighTurn), mul(undo(b.pelvis), q.thighTurn), k)), shinTurn = mul(thighTurn, slerp(mul(undo(p.thighTurn), p.shinTurn), mul(undo(q.thighTurn), q.shinTurn), k))
    const knee = add(add(hips, turned(pelvis, sub(from.get('thigh' + side)!, from.get('hips')!))), turned(thighTurn, way('thigh' + side)), thigh)
    return { knee, ankle: add(knee, turned(shinTurn, way('shin' + side)), shin), toes: unit(lerp(a.legs[i].toes, b.legs[i].toes, k)) }
  }
  return {
    hips, pelvis, chest: slerp(a.chest, b.chest, k), head: slerp(a.head, b.head, k), arms: both((_, i) => blendArm(a.arms[i], b.arms[i], k)),
    legs: both((_, i) => loose ? legRound(a, b, i, k, hips, pelvis, floor) : leg(i)), lids: a.lids + (b.lids - a.lids) * k, free: both((_, i) => (a.free?.[i] ?? 0) * (1 - k) + (b.free?.[i] ?? 0) * k),
  }
}

// ---------------------------------------------------------------- what it does, moment by moment
/** s from one look ahead at the sides of the crib to the next, and how many of them it takes to ease into giving way to them. */
const tick = .05, ticks = 5
/** Of what the sides of the crib ask for at each tick, the most they do for `ticks` either side of the n-th. */
function most(need: (n: number) => V, n: number): V {
  let [x0, x1, y0, y1] = [0, 0, 0, 0]
  for (let i = n - ticks; i <= n + ticks; i++) { const [x, y] = need(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  return [x0 + x1, y0 + y1, 0]
}
/** How far it gives way to them at this moment. What they ask for comes and goes from one moment to the next, which would have its body jerk; so it
 *  starts to give way a little before it has to and comes back a little after. Every one of the looks this is the mean of reaches as far as now, so it is never less than is asked for. */
function eased(most: (n: number) => V, time: number): V {
  const mid = time / tick
  let x = 0, y = 0, all = 0
  for (let n = Math.ceil(mid - ticks); n <= mid + ticks; n++) { const much = Math.cos((n - mid) / ticks * Math.PI / 2) ** 2, by = most(n); all += much; x += by[0] * much; y += by[1] * much }
  return [x / all, y / all, 0]
}
/** Keeps what was worked out for each of the last few acts. */
function kept<T>(make: (act: BabyAct) => T) {
  const all = new Map<BabyAct, T>()
  return (act: BabyAct): T => { let it = all.get(act); if (!it) { if (all.size > 3) all.delete(all.keys().next().value!); all.set(act, it = make(act)) } return it }
}

/** Its way across: where it is at any moment, how far it has gone, and whether it is on the move, 0 to 1. It bows its way towards the
 *  middle of the crib, so that it has room to turn, and keeps its ends off the bars. */
function onItsWay(act: BabyAct, spec: BabySpec) {
  const { a, b } = act, { far, first, last, setOff, arrive, over, all } = crossing(a, b), { pen } = spec, dx = b.x - a.x, dy = b.y - a.y, off = { x: (pen.x0 + pen.x1) / 2 - (a.x + b.x) / 2, y: (pen.y0 + pen.y1) / 2 - (a.y + b.y) / 2 }
  const bow = Math.min(1, (Math.abs(first) + Math.abs(last)) / 2) * .45
  const spun = (s: number) => [setOff ? smooth(s / setOff) : 1, arrive ? smooth((s - all + arrive) / arrive) : 1], run = (s: number) => { const u = Math.max(0, Math.min(1, (s - setOff / 2) / over)); return smooth(u) * .5 + u * .5 }
  const wanted = (s: number): BabyPlace => { const [f, l] = spun(s), r = run(s), out = Math.sin(Math.PI * r) ** 2 * bow; return { x: a.x + dx * r + off.x * out, y: a.y + dy * r + off.y * out, heading: a.heading + first * f + last * l } }
  const pushes = new Map<number, V>(), push = (n: number): V => { const p = wanted(Math.max(0, Math.min(all, n * tick))), q = keptIn(p, spec, 110, 215, 50, 80); return [q.x - p.x, q.y - p.y, 0] }, pushed = (n: number) => { let by = pushes.get(n); if (!by) pushes.set(n, by = most(push, n)); return by }
  const there = (s: number): BabyPlace => { const p = wanted(s), [x, y] = eased(pushed, s); return { ...p, x: p.x + x, y: p.y + y } }
  const goneBy = (s: number) => { const [f, l] = spun(s); return far * run(s) / metre + (Math.abs(first) * f + Math.abs(last) * l) * .14 }
  /** The other way about: where it is once it has gone this far. */
  const where = (gone: number) => { let lo = 0, hi = all; if (gone <= 0) return there(0); for (let i = 0; i < 14; i++) { const s = (lo + hi) / 2; if (goneBy(s) < gone) lo = s; else hi = s } return there(hi) }
  const at = (t: number) => { const s = Math.max(0, Math.min(all, t - crawlRests / 2)), [f, l] = spun(s); return { place: there(s), gone: goneBy(s), settled: Math.max(0, Math.min(1, t < crawlRests / 2 ? 1 - t / (crawlRests / 2) : (t - all - crawlRests / 2) / (crawlRests / 2))), going: smooth(s / .25) * smooth((all - s) / .25), ahead: -(first * f * (1 - f) * 2 + last * l * (1 - l) * 2) } }
  return { at, where }
}
/** Moves it in from the bars by as much as its head, its feet or its elbows, `side` to either side of it, would go through them. */
function keptIn(place: BabyPlace, { pen }: BabySpec, before: number, behind: number, edge = 46, side = 0): BabyPlace {
  const c = Math.cos(place.heading), s = Math.sin(place.heading), ends = [[place.x + c * before, place.y + s * before], [place.x - c * behind, place.y - s * behind], ...side ? [[place.x - s * side, place.y + c * side], [place.x + s * side, place.y - c * side]] : []]
  const push = (v: number[], lo: number, hi: number) => Math.max(0, lo + edge - Math.min(...v)) - Math.max(0, Math.max(...v) - hi + edge)
  return { ...place, x: place.x + push(ends.map(e => e[0]), pen.x0, pen.x1), y: place.y + push(ends.map(e => e[1]), pen.y0, pen.y1) }
}
/** How thick it is: the middle of each of these and how far its skin is from there, along, to the side and upwards, as its joints are at rest. */
const thick: [string, V, V][] = [['hips', [.005, 0, -.006], [.105, .118, .072]], ['spine', [.014, 0, .035], [.097, .122, .055]], ['chest', [.018, 0, .032], [.091, .128, .093]], ['head', [.012, 0, .117], [.106, .094, .111]]]
/** How far its body, its legs, its head and the elbows it leans on are into the sides of the crib, and so which way it has to move. `swing`, 0 to 1, is how much
 *  its feet and its elbows count, which is while they come round from one thing it does to the next; `free` is as for a pose. */
function crowded({ at, turn }: Joints, crib: Crib, swing: number, free?: [number, number], trunk = false): V {
  const most = [0, 0], least = [0, 0]
  for (const [name, middle, half] of thick) {
    const i = index.get(name)!, q = turn[i], c = add(at[i], turned(q, middle)), rail = name === 'head' ? .008 : 0
    for (const k of [0, 1]) {
      const n = turned([-q[0], -q[1], -q[2], q[3]], k ? [0, 1, 0] : [1, 0, 0]), r = Math.hypot(n[0] * half[0], n[1] * half[1], n[2] * half[2]) + rail
      // The bolster is low, and its head is over it.
      if (k || name !== 'head') most[k] = Math.max(most[k], crib.lo[k] + r - c[k])
      least[k] = Math.max(least[k], c[k] + r - crib.hi[k])
    }
  }
  if (trunk) return [most[0] - least[0], most[1] - least[1], 0]
  // For a leg it gives way only so far: the rest is for the leg to fold.
  const some = (v: number) => v > 0 ? v / (1 + v / .08) : v
  limbs.forEach(({ side }, i) => {
    for (const [name, r, much] of [['shin', .045, 1], ['foot', .040, swing]] as const) for (const k of [0, 1]) {
      const p = at[index.get(name + side)!]
      most[k] = Math.max(most[k], much * some((k ? crib.lo[1] : bolster(crib, p[2], r)) + r - p[k]))
      least[k] = Math.max(least[k], much * some(p[k] + r - crib.hi[k]))
    }
    // It takes more than that to move an elbow, as the hand stays where it is.
    const elbow = at[index.get('foreArm' + side)!], much = 1.5 * swing * (1 - (free?.[i] ?? 0))
    for (const k of [0, 1]) { most[k] = Math.max(most[k], much * (crib.lo[k] + .042 - elbow[k])); least[k] = Math.max(least[k], much * (elbow[k] + .042 - crib.hi[k])) }
  })
  return [most[0] - least[0], most[1] - least[1], 0]
}
/** All of it moved, but for a hand that is out. */
const shifted = (pose: Pose, by: V): Pose => ({
  ...pose, hips: add(pose.hips, by), arms: both((_, i) => ({ ...pose.arms[i], wrist: add(pose.arms[i].wrist, by, 1 - (pose.free?.[i] ?? 0)) })),
  legs: both((_, i) => ({ ...pose.legs[i], knee: add(pose.legs[i].knee, by), ankle: add(pose.legs[i].ankle, by) })),
})
/** How far open its fingers are round a car. */
const gripped = .30
const point = (p: { x: number; y: number; z: number }): V => [p.x / metre, -p.y / metre, p.z / metre]

export type Holding = { x: number; y: number; z: number; /** 0 for an open hand to 1 for one closed round a car. */ grip?: number }
/** The baby at one moment. `watching` is what it looks at if that is not far off, `holding` where its hand is when it has hold of a car, or is on its way to or from one. */
export function babyRig(spec: BabySpec, life: BabyLife) {
  const floor = spec.floor / metre, { pen, spots } = spec, end = spots.find(({ out }) => out[0] < 0)
  // The campaign's baby, once it is out, has the whole floor and no bars.
  const crib: Crib | undefined = spots.some(({ out, rail }) => out[1] < 0 && rail[1] === pen.y0) ? { lo: [(end ? end.rail[0] - 3 : pen.x0 + 11) / metre, -(pen.y1 - 11) / metre], hi: [(pen.x1 - 11) / metre, -(pen.y0 + 11) / metre], low: floor + .065 } : undefined
  /** As far as it has the mattress to itself: up to the bolster. */
  const own = crib ? { ...spec, pen: { ...pen, x0: crib.lo[0] * metre } } : spec
  const ways = kept(act => onItsWay(act, own))
  /** The pose for this act alone, `t` seconds into it. */
  function alone(act: BabyAct, t: number, time: number): Pose {
    const id = Math.round(act.from * 10)
    if (act.kind === 'sit') return sitting(keptIn(act.a, own, 60, 130, 46, 150), floor, t, id, act.jolt)
    if (act.kind === 'nap') return napping(keptIn(act.a, own, 130, 130), floor, t, id)
    if (act.kind === 'crawl' && act.path) return crawling(act.path, floor, t)
    if (act.kind === 'crawl') return crawling(ways(act), floor, t)
    const last = act.spots.length - 1, k = Math.max(0, Math.min(last, Math.floor((t - lieDown) / eachGo))), s = t - lieDown - k * eachGo, on = k < last ? smooth((s - go.in) / (eachGo - go.in)) : 0
    const { place } = act.spots[k], next = act.spots[Math.min(last, k + 1)].place, here = { x: place.x + (next.x - place.x) * on, y: place.y + (next.y - place.y) * on, heading: place.heading + turnBy(place.heading, next.heading) * on }
    const pose = stretched(here, floor, time, act.arm), hand = handAt(spec, life, act.from + Math.max(lieDown + 1e-6, Math.min(t, act.long - getUp - 1e-4)))!
    // Between one go and the next the hand slides along inside the bars with the rest of it.
    const slide: V = [(next.x - place.x) * on / metre, -(next.y - place.y) * on / metre, 0], [ox, oy] = hand.spot.out, out: V = [ox, -oy, 0]
    // It comes out between the bars once it has lain down, and is back in before it moves along or gets up.
    const inside = t < lieDown ? 1 - smooth((t / lieDown - .55) / .45) : Math.max(smooth((t - act.long + getUp) / getUp), next === place ? 0 : Math.sin(Math.PI * Math.max(0, Math.min(1, (s - go.in) / (eachGo - go.in)))) ** 2)
    // At the road's end it goes over the bolster.
    const over = ox < 0 ? .042 * smooth(1 - Math.abs(hand.x - hand.spot.rail[0] + 22) / 62) : 0
    const i = act.arm === 1 ? 1 : 0, lies = placed(here, floor), reached = reaching(pose, act.arm, add(add(point(hand), slide), [0, 0, 1], over), hand.open, out), arms = [...reached.arms] as [Arm, Arm], free: [number, number] = [0, 0]
    arms[i] = blendArm(reached.arms[i], { ...pose.arms[i], wrist: lies.at([.085, i ? -.145 : .145, .032]), elbow: lies.way([.3, i ? -.3 : .3, .9]) }, inside)
    free[i] = 1 - inside
    return { ...reached, arms, free }
  }
  /** Puts the middle of the reaching palm there, its fingers pointing out and down over the road. */
  function reaching(pose: Pose, arm: 1 | -1, spot: V, open: number, out: V, lifted = 0): Pose {
    // On the plan, right-handed is what a baby that faces up it has on its right: here that is the mirror.
    const i = arm === 1 ? 1 : 0, shoulder = add(pose.hips, turned(pose.chest, [0, i ? -.082 : .082, .231])), flat = unit([spot[0] - shoulder[0], spot[1] - shoulder[1], 0]), aim = unit(lerp(flat, out, .35)), low = Math.max(0, Math.min(1, (shoulder[2] - spot[2]) / .15))
    // As it lifts a car its elbow goes out along the road behind it, where it hides neither.
    const side = turned(pose.chest, [0, i ? -1 : 1, 0]), ahead = turned(pose.chest, [0, 0, 1]), drop = .25 + .55 * low, fingers = unit([aim[0], aim[1], -drop]), back = unit([aim[0] * drop, aim[1] * drop, 1]), arms = [...pose.arms] as [Arm, Arm]
    arms[i] = { wrist: add(add(spot, fingers, -palm), back, .006), elbow: unit(lerp(add([0, 0, .9], side, .5), add(add([0, 0, .25], side, .7), ahead, -1), lifted)), fingers, back, curl: .85 - .75 * open }
    return { ...pose, arms }
  }
  /** How far its head and its eyes are turned to what it watches. A head takes a moment to come round; eyes are quicker. */
  const turnedTo = { yaw: 0, tip: 0, eyeYaw: 0, eyeTip: 0, at: -9 }, headBone = boneNames.indexOf('head')
  /** Its pose at a moment before the sides of the crib have their say, and how much its feet and elbows count as it comes round to it (see `crowded`). */
  function wished(act: BabyAct, before: BabyAct | undefined, t: number, time: number, holding?: Holding): { pose: Pose; swing: number } {
    const turnInto = act.kind === 'crawl' ? (before?.kind === 'sit' ? 1.4 : 1) : act.kind === 'reach' ? lieDown : !crib && act.kind === 'nap' ? 1.5 : 1      // from sitting on to all fours takes a baby longer
    let pose = alone(act, t, time)
    if (before && t < turnInto) pose = blend(alone(before, before.long - 1e-4, time), pose, smooth(t / turnInto), floor, !crib)
    if (holding && act.kind === 'reach') {
      const { spot } = act.spots[Math.max(0, Math.min(act.spots.length - 1, Math.floor((t - lieDown) / eachGo)))]; const grip = holding.grip ?? 1, has = reaching(pose, act.arm, point(holding), .88 + (gripped - .88) * grip, [spot.out[0], -spot.out[1], 0], smooth((holding.z - 17 - spot.grab.z) / 40)), out = (i: 0 | 1) => Math.max(pose.free?.[i] ?? 0, (act.arm === 1) === (i === 1) ? grip : 0)
      // While it has hold of a car its hand is out with that, whatever it would be doing by now.
      pose = { ...has, arms: both((_, i) => blendArm(pose.arms[i], has.arms[i], out(i))), free: both((_, i) => out(i)) }
    }
    // All of it but the arm that reaches stays between the bars. It rocks along them after its hand, or that would be out of its reach.
    const arm = act.arm === 1 ? 1 : 0, freed = pose.free?.[arm] ?? 0
    if (crib && freed && act.kind === 'reach') {
      const { ahead } = act.spots[0].spot, along: V = [ahead[0], -ahead[1], 0], shoulder = add(pose.hips, turned(pose.chest, [0, arm ? -.082 : .082, .231]))
      pose = { ...pose, hips: add(pose.hips, along, dot(sub(pose.arms[arm].wrist, shoulder), along) * .5 * freed) }
    }
    const into = before ? Math.min(1, t / turnInto) : 1
    return { pose, swing: smooth(4 * into * (1 - into)) }
  }
  /** How far the sides of the crib would have it move at the n-th tick if it were at this act then, even where that is over by then. Kept for the last few acts: it follows from them alone. */
  const asked = kept(() => new Map<number, V>())
  function needAt(act: BabyAct, before: BabyAct | undefined, n: number): V {
    const known = asked(act), had = known.get(n)
    if (had) return had
    // Giving way lets its legs out further, which may ask for a little more.
    const { pose, swing } = wished(act, before, n * tick - act.from, n * tick), ask = (pose: Pose) => crowded(jointsOf(pose, [0, 0], floor), crib!, swing, pose.free), first = ask(pose), need = add(first, ask(shifted(pose, first)))
    known.set(n, need)
    return need
  }
  /** How far it moves in from the sides of the crib. Nobody knows yet what comes after this act (the campaign's baby makes up its mind by
   *  the car), so as far as this is concerned it goes on with it; and eases from that into what it does next. */
  function givesWay({ act, before, t }: ReturnType<BabyLife['actAt']>, time: number): V {
    const past = (n: number): V => { const was = life.actAt(Math.max(0, n * tick)); return needAt(was.act, was.before, Math.max(0, n)) }
    const now = eased(n => most(n => n * tick < act.from ? past(n) : needAt(act, before, n), n), time), known = smooth(t / (2 * ticks * tick))
    if (!before || known >= 1) return now
    const from = life.actAt(before.from).before
    return lerp(eased(n => most(n => n * tick < before.from ? past(n) : needAt(before, from, n), n), time), now, known)
  }
  function at(time: number, watching?: Holding, holding?: Holding) {
    const doing = life.actAt(time), { act, before, t } = doing, { x0, x1, y0, y1 } = pen, wish = wished(act, before, t, time, holding), { swing } = wish
    let pose = crib ? shifted(wish.pose, givesWay(doing, time)) : wish.pose
    // What is left is for the turn of its head and for a car it has hold of.
    const squeeze = () => { if (crib) pose = shifted(pose, crowded(jointsOf(pose, [0, 0], floor), crib, swing, pose.free, true)) }
    squeeze()
    // It looks at what goes by: first with its eyes, then with its head, no further round than a neck goes.
    let gaze: [number, number] = [.10 * wave(time, 5.3) * wave(time, 1.7), .04 * wave(time, 4.1)]
    const aim = { yaw: 0, tip: 0, eyeYaw: 0, eyeTip: 0 }
    if (watching && pose.lids > .5) {
      const neck = add(pose.hips, turned(pose.chest, [.03, 0, .37])), see = sub(point(watching), neck), far = size(see), forward = turned(pose.head, [1, 0, 0]), yaw0 = Math.atan2(forward[1], forward[0])
      const keen = (act.kind === 'reach' ? 1 : .9) * (1 - smooth((far - 1.1) / .7)) * (act.kind === 'crawl' ? .5 : 1), yaw = turnBy(yaw0, Math.atan2(see[1], see[0])), tip = Math.atan2(-see[2], Math.hypot(see[0], see[1]))
      const most = 1.05, wide = 1 - smooth((Math.abs(yaw) - 1.6) / .8), headYaw = Math.max(-most, Math.min(most, yaw * .8)) * keen * wide, was = act.kind === 'sit' ? .1 : .35, headTip = Math.max(-.5, Math.min(.45, tip * .7 - was)) * keen * wide
      Object.assign(aim, { yaw: headYaw, tip: headTip, eyeYaw: Math.max(-.5, Math.min(.5, yaw * keen * wide - headYaw)), eyeTip: Math.max(-.3, Math.min(.35, tip * keen * wide - headTip - was * keen * wide)) })
    }
    const since = time - turnedTo.at, ease = (a: number, b: number, quick: number) => since < 0 || since > .5 ? b : b + (a - b) * Math.exp(-since * quick)
    Object.assign(turnedTo, { yaw: ease(turnedTo.yaw, aim.yaw, 5), tip: ease(turnedTo.tip, aim.tip, 5), eyeYaw: ease(turnedTo.eyeYaw, aim.eyeYaw, 16), eyeTip: ease(turnedTo.eyeTip, aim.eyeTip, 16), at: time })
    // Its face stays inside the bars: by them it turns its head only as far as there is room, and looks the rest of the way with its eyes.
    const skull = add(pose.hips, turned(pose.chest, [.03, 0, .37])), lying = pose.head, headAt = (k: number) => mul(mul(about([0, 0, 1], turnedTo.yaw * k), lying), about([0, 1, 0], turnedTo.tip * k))
    const near = Math.min(skull[0] - x0 / metre, x1 / metre - skull[0], skull[1] + y1 / metre, -y0 / metre - skull[1]) < .26
    const roomAt = (head: Q) => { const nose = add(near ? jointsOf({ ...pose, head }, [0, 0], floor, crib).at[headBone] : skull, turned(head, [.105, 0, .02])); return Math.min(nose[0] - x0 / metre, x1 / metre - nose[0], nose[1] + y1 / metre, -y0 / metre - nose[1]) }, room = (k: number) => roomAt(headAt(k))
    let far = 1
    if (room(1) < .034) { let none = 0; for (let i = 0; i < 12; i++) { const mid = (none + far) / 2; if (room(mid) < .034) far = mid; else none = mid } far = none }
    // Lying up against them it has its cheek to the bars, not its nose through them.
    let aside = 0
    if (room(far) < .034) for (let e = .1; e <= 1.21 && !aside; e += .1) for (const k of [Math.sign(turnedTo.yaw) || 1, -(Math.sign(turnedTo.yaw) || 1)]) if (!aside && roomAt(mul(about([0, 0, 1], k * e), headAt(far))) >= .034) aside = k * e
    pose = { ...pose, head: mul(about([0, 0, 1], aside), headAt(far)) }
    squeeze()
    gaze = [gaze[0] * .4 + Math.max(-.6, Math.min(.6, turnedTo.eyeYaw + turnedTo.yaw * (1 - far) * .5)), gaze[1] * .4 + turnedTo.eyeTip]
    // A blink every few seconds, now and then two.
    const n = Math.floor(time / 3.4), s = time - n * 3.4 - 2.2 * chance(n), blink = (v: number) => Math.max(0, 1 - Math.abs(v - .09) / .09), shut = Math.max(blink(s), chance(n + .5) < .25 ? blink(s - .32) : 0)
    // Its mouth is shut asleep, and awake opens now and then as it babbles.
    // With its dummy in, it stays shut round that.
    const dummy = life.sucks === undefined ? 0 : smooth((time - life.sucks) / .15), babble = Math.max(0, Math.sin(time * 1.3) * Math.sin(time * .37 + 1)), mouth = Math.min(1, babble * 1.8) * Math.min(1, pose.lids * 2) * (1 - dummy)
    return jointsOf({ ...pose, lids: pose.lids * (1 - shut), mouth }, gaze, floor, crib, !crib)
  }
  return { at }
}
