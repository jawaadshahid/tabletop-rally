// Whoever is asleep in the bed, and what that does to the duvet over them. They lie on their back or on either side, roll from one to
// another, draw one knee up, pull the duvet up to their chin and kick it down again. It all follows from a seed and the time since
// the start, so everyone in a room sees the same sleeper and nobody can learn them by heart. The phone's alarm keeps its own time: see `alarmAt`.
//
// The duvet is the road: `duvetOver` says how high it stands over the sheet at any spot, which hazards.ts makes the ground
// under a car there. Nothing a car does changes any of it.
type Way = [number, number]
/** The bed on the plan, the height cars drive at on it, and the corners of the duvet that has slid off its foot: two on the bed's edge, two where it ends on the floor. */
export type BedSpec = { x0: number; y0: number; x1: number; y1: number; z: number; spill: Way[] }
/** The line they lie along, and where their head, shoulders, hips, knees and ankles are down it. `hem` is where the top of the duvet lies: down, and pulled up. */
export type SleeperSpec = { x: number; head: number; shoulders: number; hips: number; knees: number; ankles: number; hem: [number, number] }

import heights from '../assets/bedroom/bedroom-duvet.json' with { type: 'json' }

const metre = 545
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }

// ---------------------------------------------------------------- what they do, and when
/** How they lie: -1 on their left side, facing the left of the room; 0 on their back; 1 on their right side. `up`: whether the duvet is pulled up. */
type Lying = { side: -1 | 0 | 1; up: 0 | 1 }
export type SleeperAct = { kind: 'rest' | 'roll' | 'knee' | 'tug' | 'kick'; from: number; long: number; a: Lying; b: Lying; warn: number }
/** s they stir before each thing, so that it can be seen coming; and s each then takes. */
export const stirs = { roll: 1, knee: .9, tug: .7, kick: .6 }
export const rollTakes = 1.1, kneeRises = .35, kneeFalls = .6, tugTakes = .5, kickTakes = .4

const seconds = (acts: SleeperAct[]) => acts.length ? acts.at(-1)!.from + acts.at(-1)!.long : 0
/** The whole of their sleep, made up as far as it is asked for. */
export function sleeperLife(seed: number) {
  let r = (seed ^ 0x2c1b3c6d) >>> 0
  const random = () => { r = r + 0x6d2b79f5 >>> 0; let t = Math.imul(r ^ r >>> 15, 1 | r); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const between = (a: number, b: number) => a + (b - a) * random()
  const acts: SleeperAct[] = []
  let at: Lying = { side: 0, up: 0 }, sinceKnee = 1
  const add = (kind: SleeperAct['kind'], long: number, to = at, warn = 0) => { acts.push({ kind, from: seconds(acts), long, a: at, b: to, warn }); at = to }
  add('rest', between(1.5, 3))
  function more() {
    const pick = random()
    // On their back the knee is what they do most: it is what the road over their legs is for. Never twice running, so that the bed is never the same for long.
    if (at.side === 0 && (sinceKnee > 1 || pick < .45 && sinceKnee > 0)) {
      add('knee', stirs.knee + kneeRises + between(3, 4.6) + kneeFalls, at, stirs.knee)
      sinceKnee = 0
    } else if (pick < .62) {
      // Off their back to either side; from a side mostly on to their back, now and then right over.
      const to = at.side === 0 ? (random() < .5 ? -1 : 1) : random() < .72 ? 0 : -at.side as -1 | 1
      add('roll', stirs.roll + rollTakes * (Math.abs(to - at.side) > 1 ? 1.6 : 1), { ...at, side: to }, stirs.roll)
      sinceKnee++
    } else {
      if (at.up) add('kick', stirs.kick + kickTakes, { ...at, up: 0 }, stirs.kick)
      else add('tug', stirs.tug + tugTakes, { ...at, up: 1 }, stirs.tug)
      sinceKnee++
    }
    add('rest', between(1.3, 2.8))
  }
  function actAt(time: number) {
    while (seconds(acts) <= time) more()
    let i = acts.length - 1
    while (i > 0 && acts[i].from > time) i--
    return { act: acts[i], t: time - acts[i].from }
  }
  return { actAt }
}
export type SleeperLife = ReturnType<typeof sleeperLife>

/** How they lie at a moment: `side` from -1 to 1, `knee` 0 to 1, `up` how far the duvet is pulled up, 0 to 1. `stir` is the twitch before
 *  something happens, 0 to 1, and `next` what that will be. `pull` is how fast the duvet is being drawn across the bed and along it (towards the head is below 0), in units a second. */
export type SleeperPose = { side: number; knee: number; up: number; stir: number; next: SleeperAct['kind']; pull: Way }
export const duvetSlides = { along: .18 * metre, across: .1 * metre }
export function poseAt(life: SleeperLife, time: number): SleeperPose {
  const at = (when: number) => {
    const { act, t } = life.actAt(when), { a, b, warn, kind, long } = act, doing = t - warn
    const stir = kind !== 'rest' && t < warn ? Math.sin(Math.PI * t / warn) ** 2 * (.6 + .4 * Math.sin(t * 31)) : 0
    const turn = kind === 'roll' ? smooth(doing / (long - warn)) : 1, slid = kind === 'tug' ? smooth(doing / tugTakes) : kind === 'kick' ? smooth(doing / kickTakes) : 1
    const knee = kind === 'knee' ? smooth(doing / kneeRises) * (1 - smooth((t - (long - kneeFalls)) / kneeFalls)) : 0
    return { side: a.side + (b.side - a.side) * turn, knee, up: a.up + (b.up - a.up) * slid, stir, next: kind }
  }
  const now = at(time), soon = at(time + 1 / 120)
  return { ...now, pull: [(soon.side - now.side) * duvetSlides.across * 120, -(soon.up - now.up) * duvetSlides.along * 120] }
}

// ---------------------------------------------------------------- the phone's alarm, and the hand that stops it
/** It goes off this often. It rings, an arm comes out from under the duvet and round to it, a hand comes down on it, lies there a moment and goes back the way it came. `raises`: how long before the hand falls the arm starts to come. */
export const alarmEvery = 15
export const alarm = { rings: 1.6, raises: .95, falls: .18, lies: 1.1, back: 1.1 }
/** How far round the arm is when it hangs over the phone, about to fall. */
export const poised = .8
/** `ringing`: the phone is lit and buzzing. `reach`: how far the arm is out, 0 to 1. `struck`: the hand has just come down. `down`: it lies on the phone. */
export function alarmAt(seed: number, time: number) {
  const t = ((time + 4 + seed % 7) % alarmEvery + alarmEvery) % alarmEvery - 5, { rings, raises, falls, lies, back } = alarm
  const out = t - rings, reach = out < 0 ? poised * smooth((out + raises) / (raises - .12)) : out < falls ? poised + (1 - poised) * (out / falls) ** 2 : out < falls + lies ? 1 : 1 - smooth((out - falls - lies) / back)
  return { ringing: t >= 0 && out < falls * .8, since: t, reach, struck: out >= falls && out < falls + 1 / 60, down: out >= falls && out < falls + lies }
}

// ---------------------------------------------------------------- their body under the duvet
/** A limb or part of their trunk: a rod with round ends from one spot to another, in the game's units, z being the height of its middle over the sheet. */
export type Limb = { ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number }
type Rod = [dx0: number, y0: number, z0: number, dx1: number, y1: number, z1: number, r: number]
/** How far a knee comes up: the angle of the thigh. */
const kneeLifts = .6
/** Their body, in metres, x from the line they lie along: on their back with one knee up by `knee`, and on their left side. In this order:
 *  two halves of the chest, the hips, the left arm (upper, fore), the right arm, the left leg (thigh, shin, foot), the right leg. */
function rods({ shoulders: ys, hips: yh, knees: yk, ankles: ya }: Record<'shoulders' | 'hips' | 'knees' | 'ankles', number>, knee: number): { back: Rod[]; left: Rod[] } {
  const thigh = yk - yh - .02, shin = ya - yk, a = knee * kneeLifts, ky = yh + .02 + thigh * Math.cos(a), kz = .075 + thigh * Math.sin(a), fy = ky + Math.sqrt(Math.max(0, shin * shin - (kz - .055) ** 2))
  const back: Rod[] = [
    [-.08, ys + .04, .105, -.07, yh - .08, .1, .105], [.08, ys + .04, .105, .07, yh - .08, .1, .105], [-.07, yh - .02, .1, .07, yh - .02, .1, .11],
    [-.21, ys + .02, .05, -.24, ys + .28, .05, .045], [-.24, ys + .28, .05, -.2, ys + .5, .045, .04],
    [.21, ys + .02, .05, .24, ys + .28, .05, .045], [.24, ys + .28, .05, .2, ys + .5, .045, .04],
    [-.09, yh + .02, .075, -.1, ky, kz, .075], [-.1, ky, kz, -.1, fy, .055, .055], [-.1, fy, .085, -.1, fy + .04, .1, .05],
    [.09, yh + .02, .075, .1, yk, .075, .075], [.1, yk, .075, .1, ya, .055, .055], [.1, ya, .085, .1, ya + .04, .1, .05],
  ]
  // On their side their legs are drawn up in front of them, the upper one further, and the upper arm lies over in front.
  const left: Rod[] = [
    [-.1, ys + .04, .11, -.08, yh - .08, .11, .11], [-.07, ys + .04, .24, -.06, yh - .08, .22, .1], [-.09, yh - .02, .12, -.07, yh, .19, .115],
    [-.14, ys + .02, .05, -.26, ys + .16, .05, .045], [-.26, ys + .16, .05, -.28, ys + .36, .045, .04],
    [-.06, ys + .04, .25, -.15, ys + .28, .19, .045], [-.15, ys + .28, .19, -.25, ys + .4, .07, .04],
    [-.08, yh + .02, .075, -.21, yh + .34, .075, .075], [-.21, yh + .34, .075, -.11, yh + .66, .055, .055], [-.11, yh + .66, .05, -.13, yh + .72, .05, .05],
    [-.07, yh + .02, .19, -.17, yh + .36, .17, .075], [-.17, yh + .36, .17, -.05, yh + .68, .12, .055], [-.05, yh + .68, .11, -.07, yh + .74, .1, .05],
  ]
  return { back, left }
}
/** On their right side they lie as on their left, the other way round: each arm and leg does what the other did. */
const mirrored = (left: Rod[]): Rod[] => [1, 0, 2, 5, 6, 3, 4, 10, 11, 12, 7, 8, 9].map(i => { const [a, b, c, d, e, f, r] = left[i]; return [-a, b, c, -d, e, f, r] })

export function bodyOf(spec: SleeperSpec, pose: Pick<SleeperPose, 'side' | 'knee'>): Limb[] {
  const part = (k: keyof SleeperSpec) => spec[k] as number / metre, { back, left } = rods({ shoulders: part('shoulders'), hips: part('hips'), knees: part('knees'), ankles: part('ankles') }, pose.knee)
  const to = pose.side < 0 ? left : mirrored(left), k = smooth(Math.abs(pose.side))
  // Half way over they are highest: they come up on to a shoulder and a hip before they settle.
  const rise = .035 * Math.sin(Math.PI * k) ** 2
  return back.map((from, i) => {
    const [ax, ay, az, bx, by, bz, r] = from.map((v, j) => v + (to[i][j] - v) * k)
    return { ax: spec.x + ax * metre, ay: ay * metre, az: (az + rise) * metre, bx: spec.x + bx * metre, by: by * metre, bz: (bz + rise) * metre, r: r * metre }
  })
}
/** Where a sculpted sleeper's joints are, as art/bedroom/sleeper.blend has them: lying on their back, in metres, x from the middle of the head towards the feet, y to
 *  their left and z up. `pivot` is how far up their chest the line is that they roll about. */
export const joints = { neck: [.105, 0, .074], shoulder: [.232, .168, .064], elbow: [.232, .452, .064], wrist: [.232, .702, .068], pivot: .06, face: .104 } as const
export const armLong = { upper: (joints.elbow[1] - joints.shoulder[1]) * metre, fore: (joints.wrist[1] - joints.elbow[1]) * metre, palm: 48 }
type Point = { x: number; y: number; z: number }

/** How their chest and head lie: where a spot on the model comes on the plan, by the line they roll about. Heights are over the sheet. The chest and the head turn
 *  towards the same side as the knees do, 0 being face up; the head turns a little further, and rests on the pillow. */
export function framesOf(spec: SleeperSpec, pose: Pick<SleeperPose, 'side'>, pillow = 65, reach = 0) {
  const k = smooth(Math.abs(pose.side)) * Math.sign(pose.side), lean = Math.abs(k), half = Math.sin(Math.PI * lean) ** 2
  // On a side they lie on a shoulder, so their spine is higher; half way over they come up on to it.
  // Reaching for the phone they turn some of the way back and slide over to it, all of their chest and not a shoulder by itself. Their head goes with it, or their neck would come out at one side of the collar.
  const chest = { x: spec.x - k * 14 + 16 * reach, y: spec.head - 16 * reach, z: 50 + 40 * lean + 12 * half - 14 * lean * reach, turn: k * 1.2 * (1 - .55 * reach) }
  const head = { x: spec.x + k * 10 + 16 * reach, y: spec.head + 15 - 4 * lean - 16 * reach, z: pillow * .56 + 62 - 16 * lean + 14 * half, turn: k * 1.32 }
  const spot = ([mx, my, mz]: readonly number[]): Point => {
    const cos = Math.cos(chest.turn), sin = Math.sin(chest.turn), across = my * metre, up = (mz - joints.pivot) * metre
    return { x: chest.x + across * cos + up * sin, y: chest.y + mx * metre, z: chest.z - across * sin + up * cos }
  }
  return { chest, head, spot }
}
/** Where their head lies on the pillow, and which way their face is turned: 0 up, towards a side as they turn on to it. `reach` is how far they lean over to the phone, as `armAt` says. */
export function headOf(spec: SleeperSpec, pose: Pick<SleeperPose, 'side'>, reach: number) {
  const { head } = framesOf(spec, pose, undefined, reach)
  return { x: head.x, y: head.y, turn: head.turn }
}
/** What shows of them above the duvet, as the duvet meets it: two shoulders with the tops of their arms, the chest, the neck and the head. The cloth is laid over these
 *  (art/bedroom/duvet_sim.py), so they stand where the model of them does. */
export function bustOf(spec: SleeperSpec, pose: Pick<SleeperPose, 'side'>): Limb[] {
  const { head, spot } = framesOf(spec, pose), rod = (a: readonly number[], b: readonly number[], r: number): Limb => { const p = spot(a), q = spot(b); return { ax: p.x, ay: p.y, az: p.z, bx: q.x, by: q.y, bz: q.z, r } }
  return [...[-1, 1].map(k => rod([.245, k * .165, .062], [.36, k * .178, .058], 35)), ...[-1, 0, 1].map(k => rod([.27, k * .075, .060], [.47, k * .072, .062], 53)),
    { ax: head.x, ay: head.y + 40, az: head.z - 10, bx: head.x, by: head.y + 105, bz: head.z - 24, r: 28 }, { ax: head.x, ay: head.y - 8, az: head.z, bx: head.x, by: head.y + 12, bz: head.z, r: 48 }]
}

// ---------------------------------------------------------------- the duvet over them
/** How steeply the duvet falls away from whatever holds it up, and how thick it lies on that. */
const drape = .95, thick = 5
/** The duvet's top edge is doubled over: a low ridge across the bed. And where it lies on the floor it has rucked up in two more. */
const hem = { high: 6, wide: 26 }, rucks = { high: 9, wide: 30, at: [.36, .72] }
/** How high the duvet stands over the sheet at a spot on the bed, with these limbs under it: the same anywhere, whether it covers that spot or not. */
export function tentOver(limbs: readonly Limb[], x: number, y: number) {
  // Worked out ten thousand times over whenever the duvet moves, so it makes nothing new and leaves out what cannot count.
  let most = -Infinity, sum = 0
  const n = limbs.length
  for (let i = 0; i < n; i++) {
    const { ax, ay, az, bx, by, bz, r } = limbs[i], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay
    let t = (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const dx = wx - ex * t, dy = wy - ey * t, round = .8 * r + 10
    const top = tops[i] = az + (bz - az) * t + r + thick - drape * (Math.sqrt(dx * dx + dy * dy + round * round) - round)
    if (top > most) most = top
  }
  if (most < -90) return 0
  // Rounded off where two of them meet, and where the duvet comes down to the sheet.
  for (let i = 0; i < n; i++) if (tops[i] > most - 80) sum += Math.exp((tops[i] - most) / 9)
  const over = most + 9 * Math.log(sum)
  return over > 60 ? over : 7 * Math.log1p(Math.exp(over / 7))
}
const tops = new Float64Array(24)

/** Everything that says where the duvet is at a moment. `shares` is how much it lies as it does in each of the ways it was laid (art/bedroom/duvet_sim.py):
 *  on their back, with a knee up, on their left and on their right, each with the duvet down and pulled up. */
export type Duvet = { spec: SleeperSpec; limbs: Limb[]; hem: number; slid: Way; pose: SleeperPose; shares: number[]; /** How flat it lies, 0 to 1, once nobody is under it any more. */ flat?: number; /** How far it has been thrown open, 0 to 1. */ open?: number }
/** How they leave it, in the campaign: `back`, how far they have rolled on to their back; `open`, how far they have thrown it open; and `flat`, how flat it lies where their legs were. Each 0 to 1. */
export type Leaving = { back: number; open: number; flat: number }
export const duvetLies = ['back0', 'back1', 'knee0', 'knee1', 'left0', 'left1', 'right0', 'right1']
export function duvetShares({ side, knee, up }: Pick<SleeperPose, 'side' | 'knee' | 'up'>) {
  const over = Math.abs(side), lying = [(1 - over) * (1 - knee), (1 - over) * knee, side < 0 ? over : 0, side > 0 ? over : 0]
  return lying.flatMap(share => [share * (1 - up), share * up])
}
export function duvetAt(bed: BedSpec, spec: SleeperSpec, life: SleeperLife, time: number, leaving?: Leaving): Duvet {
  const pose = poseAt(life, time)
  // They get up off their back, whichever way they lay.
  if (leaving) Object.assign(pose, { side: pose.side * (1 - leaving.back), knee: pose.knee * (1 - leaving.back), stir: 0, pull: [0, 0] })
  return { spec, ...leaving && { flat: leaving.flat, open: leaving.open }, limbs: bodyOf(spec, pose), hem: spec.hem[0] + (spec.hem[1] - spec.hem[0]) * pose.up, slid: [pose.side * duvetSlides.across, -pose.up * duvetSlides.along], pose, shares: duvetShares(pose) }
}
/** Is this spot on the plan on the duvet where it lies beyond the foot of the bed? Then how far down it, 0 at the bed to 1 at its end. */
export function downSpill({ spill: [a, b, c, d] }: BedSpec, x: number, y: number) {
  // Between the two long edges, a to d and b to c.
  const side = (p: Way, q: Way) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])
  if (side(a, d) > 0 || side(b, c) < 0) return
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ex = (c[0] + d[0]) / 2 - mx, ey = (c[1] + d[1]) / 2 - my, t = ((x - mx) * ex + (y - my) * ey) / (ex * ex + ey * ey)
  return t >= 0 && t <= 1 ? t : undefined
}
/** The heap beyond the foot reaches the floor this far down the duvet there, as art/bedroom/build-bedroom.mjs lays it. */
const heapEnds = .8
/** How high what the duvet lies on is at a spot: the sheet, or the heap beyond the foot of the bed. Nothing elsewhere. */
export function underDuvet(bed: BedSpec, x: number, y: number) {
  if (x >= bed.x0 && x <= bed.x1 && y >= bed.y0 && y <= bed.y1) return bed.z
  const down = downSpill(bed, x, y)
  return down === undefined ? undefined : bed.z * Math.max(0, 1 - down / heapEnds)
}
/** The cloth as it was laid in each way of lying: how far its top is over what it lies on, in a grid over the plan. Smoothed, so that cars
 *  feel the sleeper and the big folds and not every crease. */
let laid: { x0: number; y0: number; cell: number; nx: number; ny: number; lifts: Float32Array[]; tops: Float32Array[] } | undefined
function lay(bed: BedSpec) {
  const { x0, y0, cell, nx, ny, scale, poses } = heights as { x0: number; y0: number; cell: number; nx: number; ny: number; scale: number; poses: Record<string, string> }
  /** Its edge is no kerb: over three cells it comes down to what it lies on. But where it hangs higher than `most`, it stays the wall it is. */
  const eased = (from: Float32Array, high: Uint16Array, most = Infinity) => {
    const to = new Float32Array(from)
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      if (!from[k] || from[k] > most) continue
      let near = 3
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        const q = (j + b) * nx + i + a
        if (i + a >= 0 && i + a < nx && j + b >= 0 && j + b < ny && !high[q]) near = Math.min(near, Math.max(Math.abs(a), Math.abs(b)))
      }
      to[k] = from[k] * near / 3
    }
    return to
  }
  const lifts = duvetLies.map(name => {
    const raw = Uint8Array.from(atob(poses[name]), c => c.charCodeAt(0)), high = new Uint16Array(raw.buffer), lift = new Float32Array(nx * ny)
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      const under = underDuvet(bed, x0 + i * cell, y0 + j * cell)
      lift[k] = under === undefined || !high[k] ? 0 : Math.max(0, high[k] / scale - under)
    }
    return eased(lift, high)
  })
  // Past the foot of the bed it lies wider than the road: there, how high it is over the floor.
  const tops = duvetLies.map(name => {
    const raw = Uint8Array.from(atob(poses[name]), c => c.charCodeAt(0)), high = new Uint16Array(raw.buffer), top = new Float32Array(nx * ny)
    for (let k = 0; k < top.length; k++) if (y0 + Math.floor(k / nx) * cell > bed.y1 - cell) top[k] = high[k] / scale
    return eased(top, high, 30)
  })
  return laid = { x0, y0, cell, nx, ny, lifts, tops }
}
/** How high over the floor the duvet's top is at a spot past the foot of the bed, wherever it lies there, on the road or beside it: 0 where there is none. */
export function duvetTop(bed: BedSpec, duvet: Duvet, x: number, y: number) {
  const { x0, y0, cell, nx, ny, tops } = laid ?? lay(bed), u = (x - x0) / cell, v = (y - y0) / cell
  if (y <= bed.y1 || u < 0 || v < 0 || u >= nx - 1 || v >= ny - 1) return 0
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * nx + i
  let high = 0
  for (let n = 0; n < tops.length; n++) {
    const share = duvet.shares[n], top = tops[n]
    if (share) high += share * ((top[k] * (1 - a) + top[k + 1] * a) * (1 - b) + (top[k + nx] * (1 - a) + top[k + nx + 1] * a) * b)
  }
  return high
}
/** Thrown open, it turns over along a line across the bed, which comes down it from its top edge to their shins, a little further on the side they get out at.
 *  How far a spot is on the head's side of that line: above 0 it has been picked up. `n` is the way it is thrown. */
const opens = { to: -640, tilt: .07, ends: 15, most: .62, curl: 15 }
export function foldAt(spec: SleeperSpec, hemAt: number, open: number, x: number, y: number) {
  const from = hemAt - 60, tilt = opens.tilt * open, n: Way = [Math.sin(tilt), Math.cos(tilt)], line = from + (opens.to - from) * open
  return { s: (line - y) * n[1] - (x - spec.x) * n[0], n }
}
/** Where a spot on the duvet has gone as it is thrown open: on the plan, how far over what it lies on, and how far it hangs past the foot of the bed. */
export function thrownOpen(bed: BedSpec, spec: SleeperSpec, hemAt: number, open: number, x: number, y: number) {
  const { s, n } = foldAt(spec, hemAt, open, x, y)
  if (!open || s <= 0) return { x, y, up: 0, hangs: 0 }
  // Round a roll and over the top of it. The roll is big while it is in the air.
  const r = opens.curl + 48 * Math.sin(Math.PI * open), round = Math.PI * r, turn = Math.min(Math.PI, s / r), past = Math.max(0, s - round)
  // There is more of it than there is bed beyond the line, so it lands rucked up.
  const landed = smooth((open - .55) / .45), short = 1 - (1 - opens.most) * landed
  const on = s < round ? -r * Math.sin(turn) : past * short, ruck = landed * smooth(past / 60) * (15 * (1 - Math.cos(past / 19 + x * .006)) + 5 * Math.sin(x * .021 + past * .03))
  const to = { x: x + n[0] * (s + on), y: y + n[1] * (s + on) }, over = to.y - (bed.y1 - opens.ends)
  return over > 0 ? { x: to.x, y: bed.y1 - opens.ends + 24 * smooth(over / 40) + over * .12, up: r * (1 - Math.cos(turn)) + ruck, hangs: over } : { ...to, up: r * (1 - Math.cos(turn)) + ruck, hangs: 0 }
}
/** What is left of its hills on the bed when they have got out from under it. Beyond the foot it lies as it did. */
export const emptied = (bed: BedSpec, { flat = 0 }: Pick<Duvet, 'flat'>, y: number) => flat ? 1 - .78 * flat * smooth((bed.y1 - y) / 140) : 1
/** How far the duvet lifts a car here above the sheet, or above the heap it has slid down over: nothing where it does not lie. */
export function duvetOver(bed: BedSpec, duvet: Duvet, x: number, y: number) {
  if (underDuvet(bed, x, y) === undefined) return 0
  if (duvet.open && foldAt(duvet.spec, duvet.hem, duvet.open, x, y).s > 0) return 0
  const empty = emptied(bed, duvet, y)
  const { x0, y0, cell, nx, ny, lifts } = laid ?? lay(bed), u = (x - x0) / cell, v = (y - y0) / cell
  const i = Math.max(0, Math.min(nx - 2, Math.floor(u))), j = Math.max(0, Math.min(ny - 2, Math.floor(v))), a = Math.max(0, Math.min(1, u - i)), b = Math.max(0, Math.min(1, v - j)), k = j * nx + i
  let high = 0
  for (let n = 0; n < lifts.length; n++) {
    const share = duvet.shares[n]
    if (!share) continue
    const lift = lifts[n]
    high += share * ((lift[k] * (1 - a) + lift[k + 1] * a) * (1 - b) + (lift[k + nx] * (1 - a) + lift[k + nx + 1] * a) * b)
  }
  return high * empty
}
