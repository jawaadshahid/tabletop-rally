// A wrecked car as a solid box: it falls, spins, strikes the ground with whichever corner gets there first, and bounces, slides and
// rolls from there. Only for a crash that has already happened: driving, jumps and falls that a car survives know nothing of it.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { fixedStep } from '../driving.ts'

type Vector = [x: number, y: number, z: number]
type Turn = [w: number, x: number, y: number, z: number]
type Pose = { heading: number; pitch: number; roll: number }
type Ground = { height: number; gx: number; gy: number }

/** units/s². Twice and a half what a jumping car feels, which is slowed so that it can be steered at. A toy that drops off a table falls like this. */
export const fallGravity = 3200
const middle = 4.4                               // how high the weight sits above the bottom of the wheels: low, as in a real car
const springs = .3, springsFrom = 90            // the share of its speed a corner bounces back with, and the least speed it does that at
const rubs = .5                                  // how hard a corner drags as it slides along
const rounds = 6                                 // times the corners are gone over in a step, for they share the load
const airDrag = .25, turnDrag = .5               // 1/s
const fastest = 26                               // rad/s
const still = 9, stillTurn = .45, restsAfter = .12     // units/s and rad/s, and for how many seconds, before it counts as lying still
/** Its corners: the wheels, the bumpers and, further in, the roof. */
const corners: Vector[] = [-1, 1].flatMap(a => [-1, 1].flatMap((b): Vector[] => [
  [a * carHalfLength * .82, b * carHalfWidth, 0], [a * carHalfLength, b * carHalfWidth * .8, 5], [a * carHalfLength * .42, b * carHalfWidth * .72, 11]]))
  .map(([x, y, z]) => [x, y, z - middle])
// How hard a box this size is to turn about each of its own axes, for its weight; the wheels at its ends make it a little harder.
const inertia: Vector = [((2 * carHalfWidth) ** 2 + 11 ** 2) / 12 * 1.15, ((2 * carHalfLength) ** 2 + 11 ** 2) / 12 * 1.15, ((2 * carHalfLength) ** 2 + (2 * carHalfWidth) ** 2) / 12 * 1.15]

const times = ([aw, ax, ay, az]: Turn, [bw, bx, by, bz]: Turn): Turn => [aw * bw - ax * bx - ay * by - az * bz,
  aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw]
const about = (x: number, y: number, z: number, angle: number): Turn => [Math.cos(angle / 2), x * Math.sin(angle / 2), y * Math.sin(angle / 2), z * Math.sin(angle / 2)]
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
function turned([w, x, y, z]: Turn, v: Vector): Vector {
  const t = cross([x, y, z], v).map(n => 2 * n) as Vector, u = cross([x, y, z], t)
  return [v[0] + w * t[0] + u[0], v[1] + w * t[1] + u[1], v[2] + w * t[2] + u[2]]
}
const back = ([w, x, y, z]: Turn): Turn => [w, -x, -y, -z]

/** The turn that a car's heading, pitch and roll, and a lean of `angle` towards a direction on top of them, come to: as heightOf in tumble.ts has them. */
export const turnOf = ({ heading, pitch, roll }: Pose, towards = 0, angle = 0) =>
  times(about(-Math.sin(towards), Math.cos(towards), 0, angle), times(about(0, 0, 1, heading), times(about(0, 1, 0, -pitch), about(1, 0, 0, -roll))))
/** The same turn as a heading and how far it has gone over which way, on top of a pitch and roll that stay as they were when it struck.
 *  Of the ways to say it, the one nearest to the last, so that a picture between two moments turns no further than the car did. */
export function leanFrom(turn: Turn, last: Pose & { towards: number; angle: number }) {
  const [w, x, y, z] = times(turn, back(turnOf({ ...last, heading: 0 })))
  const upright = Math.hypot(w, z), over = Math.hypot(x, y), near = (a: number, b: number) => b + Math.atan2(Math.sin(a - b), Math.cos(a - b))
  const heading = near(upright > 1e-4 ? 2 * Math.atan2(z, w) : last.heading, last.heading)
  if (over < 1e-5) return { heading, towards: last.towards, angle: 2 * Math.PI * Math.round(last.angle / 2 / Math.PI) }
  // Undo the heading to find the axis it leans about.
  const [cw, cx, cy] = times([w, x, y, z], about(0, 0, 1, -heading)), sign = cw < 0 ? -1 : 1
  let towards = Math.atan2(-cx * sign, cy * sign), angle = 2 * Math.atan2(Math.hypot(cx, cy), Math.abs(cw))
  if (Math.cos(towards - last.towards) < 0) { towards += Math.PI; angle = -angle }
  return { heading, towards: near(towards, last.towards), angle: angle + 2 * Math.PI * Math.round((last.angle - angle) / 2 / Math.PI) }
}

export type CrashBody = { at: Vector; turn: Turn; speed: Vector; spin: Vector; calm: number }

/** A car at x, y whose lowest corner is at z, turned like this. `spin` is in radians a second about x, y and up. */
export function crashBody(x: number, y: number, z: number, turn: Turn, speed: Vector, spin: Vector): CrashBody {
  const up = turned(turn, [0, 0, middle])
  const body = { at: [x + up[0], y + up[1], 0] as Vector, turn, speed, spin: spin.map(v => Math.max(-fastest, Math.min(fastest, v))) as Vector, calm: 0 }
  body.at[2] = z + lowest(body)
  return body
}
/** How far its lowest corner is below its middle. */
const lowest = ({ turn }: Pick<CrashBody, 'turn'>) => -Math.min(...corners.map(c => turned(turn, c)[2]))
/** Where the bottom of its wheels would be, straight under its middle: what it is drawn from. `low` is the height of its lowest corner. */
export function placeOf(body: CrashBody) {
  const [x, y, z] = turned(body.turn, [0, 0, -middle])
  return { x: body.at[0] + x, y: body.at[1] + y, z: body.at[2] + z, low: body.at[2] - lowest(body) }
}

/** One step. `support` finds the ground under a spot, no higher than so much above it. Gives back how hard it struck something, if it did. */
export function stepCrashBody(body: CrashBody, support: (x: number, y: number, z: number, reach: number) => Ground | undefined) {
  const { at, speed } = body
  speed[2] -= fallGravity * fixedStep
  const drag = Math.exp(-airDrag * fixedStep), slows = Math.exp(-turnDrag * fixedStep)
  speed[0] *= drag
  speed[1] *= drag
  body.spin = body.spin.map(v => v * slows) as Vector
  for (let k = 0; k < 3; k++) at[k] += speed[k] * fixedStep
  const rate = Math.hypot(...body.spin)
  if (rate > 1e-6) {
    const [x, y, z] = body.spin.map(v => v / rate), next = times(about(x, y, z, rate * fixedStep), body.turn), size = Math.hypot(...next)
    body.turn = next.map(v => v / size) as Turn
  }

  // Which corners are in the ground, and which way out is.
  const reach = 7 + Math.max(0, -speed[2]) * fixedStep * 1.5
  const touching = corners.flatMap(corner => {
    const arm = turned(body.turn, corner), x = at[0] + arm[0], y = at[1] + arm[1], z = at[2] + arm[2], ground = support(x, y, z, reach)
    if (!ground || ground.height <= z) return []
    const size = Math.hypot(ground.gx, ground.gy, 1), out: Vector = [-ground.gx / size, -ground.gy / size, 1 / size]
    const into = -dot(velocity(body, arm), out)
    return [{ arm, out, deep: (ground.height - z) / size, wants: into > springsFrom ? springs * into : 0, into, pushed: 0 }]
  })
  const struck = Math.max(0, ...touching.map(({ into }) => into))
  for (let round = 0; round < rounds; round++) for (const contact of touching) {
    const { arm, out, wants } = contact
    const push = Math.max(-contact.pushed, (wants - dot(velocity(body, arm), out)) / give(body, arm, out))
    contact.pushed += push
    knock(body, arm, out, push)
    // Then it drags along the ground, no harder than it is pressed on to it.
    const now = velocity(body, arm), through = dot(now, out), slide = now.map((v, k) => v - through * out[k]) as Vector, fast = Math.hypot(...slide)
    if (fast < .5 || contact.pushed <= 0) continue
    const against = slide.map(v => -v / fast) as Vector
    knock(body, arm, against, Math.min(fast / give(body, arm, against), rubs * contact.pushed / rounds))
  }
  // Lifted out of the ground by as much as its deepest corner is in it.
  const deepest = touching.reduce((most, { deep }) => Math.max(most, deep), 0)
  if (deepest) at[2] += deepest
  const spinning = Math.hypot(...body.spin)
  if (spinning > fastest) body.spin = body.spin.map(v => v * fastest / spinning) as Vector
  body.calm = touching.length > 2 && Math.hypot(...speed) < still + fallGravity * fixedStep && spinning < stillTurn ? body.calm + fixedStep : 0
  return struck
}
/** Has it come to rest? */
export const lies = (body: CrashBody) => body.calm > restsAfter

function velocity({ speed, spin }: CrashBody, arm: Vector): Vector {
  const [x, y, z] = cross(spin, arm)
  return [speed[0] + x, speed[1] + y, speed[2] + z]
}
/** What a push of one along `way` does to its spin. */
function twist({ turn }: CrashBody, arm: Vector, way: Vector): Vector {
  const own = turned(back(turn), cross(arm, way))
  return turned(turn, [own[0] / inertia[0], own[1] / inertia[1], own[2] / inertia[2]])
}
/** How readily the body moves there when it is pushed that way. */
const give = (body: CrashBody, arm: Vector, way: Vector) => 1 + dot(cross(twist(body, arm, way), arm), way)
function knock(body: CrashBody, arm: Vector, way: Vector, push: number) {
  const spin = twist(body, arm, way)
  for (let k = 0; k < 3; k++) {
    body.speed[k] += way[k] * push
    body.spin[k] += spin[k] * push
  }
}
