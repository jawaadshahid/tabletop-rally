// How the cat moves: for each mood, how every joint is turned from the way it was sculpted (art/office/build_office_cat.py),
// in degrees: to its left, nose up, and left side up. The joints then ease from one mood's pose into the next.
import { swipeSeconds } from './cat.ts'
import type { officeCat } from './cat.ts'

export const catJoints = ['hips', 'chest', 'neck', 'head', 'ear left', 'ear right', 'arm left', 'fore left', 'paw left', 'arm right', 'fore right',
  'tail 1', 'tail 2', 'tail 3', 'tail 4'] as const
type Joint = typeof catJoints[number]
type Turn = [left: number, up: number, roll: number]
/** `body` and `ball` are how far they have moved, in metres ahead and to its left; `lift` how far off the floor; `rock` turns the ball where it lies. */
export type CatPose = { joints: Record<Joint, Turn>; body: [number, number]; lift: number; ball: [number, number]; rock: number }

const between = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function poseFor({ mood, since, bearing }: ReturnType<typeof officeCat>['cat'], time: number): CatPose {
  const joints = Object.fromEntries(catJoints.map(name => [name, [0, 0, 0]])) as unknown as Record<Joint, Turn>
  const pose: CatPose = { joints, body: [0, 0], lift: 0, ball: [0, 0], rock: 0 }
  const wave = (every: number, late = 0) => Math.sin(2 * Math.PI * (time / every - late))
  const look = Math.max(-75, Math.min(75, bearing * 180 / Math.PI))
  const tail = (most: number, every: number) => ([1, 2, 3, 4] as const).forEach(i => { joints[`tail ${i}`] = [most * (.2 + .2 * i) * wave(every, i * .1), 0, 0] })
  joints.chest = [0, .9 * wave(3.1), 0]                                                // breathing

  if (mood === 'play') {
    // Pats the ball a few times, then looks at it for a while.
    const busy = between(0, .2, time % 3.6) * between(2.2, 1.9, time % 3.6), pat = busy * Math.max(0, wave(.55))
    joints['arm left'] = [7 * pat, 17 * pat, 0]
    joints['fore left'] = [-14 * pat, 24 * pat, 0]
    joints['paw left'] = [0, -28 * pat, 0]
    joints.head = [5 * wave(3.6), -3 * pat, 9 * wave(7.2)]
    joints['ear left'] = [14 * Math.max(0, wave(1.8) - .8) * 5, 0, 0]
    pose.rock = 26 * busy * wave(.55, .12)
    pose.ball = [.010 * busy * wave(.55, .12), 0]
    tail(18, 4.4)
  } else if (mood === 'watch') {
    joints.neck = [look * .4, 8, 0]
    joints.head = [look * .55, 10, 0]
    joints['ear left'] = [-12, 4, 0]
    joints['ear right'] = [12, 4, 0]
    tail(22, 2.6)
  } else if (mood === 'ready') {
    // Low in front, rump up and wiggling, a paw drawn back.
    const wiggle = wave(.34)
    joints.hips = [5 * wiggle, -6, 3 * wiggle]
    joints.chest = [-5 * wiggle + look * .12, 1, -3 * wiggle]
    joints.neck = [look * .35, 2, 0]
    joints.head = [look * .45, 14, 0]
    joints['ear left'] = [-16, 0, 0]
    joints['ear right'] = [16, 0, 0]
    joints['arm left'] = [20, 42, 0]
    joints['fore left'] = [8, 34, 0]
    joints['paw left'] = [0, -34, 0]
    pose.body = [-.018, 0]
    tail(34, .62)
  } else if (mood === 'swipe') {
    // Springs forward and hooks the paw across in front of it, from its left to its right.
    const s = since / swipeSeconds, out = between(0, .24, s) * between(1, .55, s), sweep = 1 - 2 * between(.12, .52, s)
    joints.hips = [0, -1 * out, 0]
    joints.chest = [16 * sweep * out, -3 * out, 0]
    joints.neck = [look * .2, 4, 0]
    joints.head = [look * .3, 14, 0]
    joints['arm left'] = [34 * sweep, 58 * out, 0]
    joints['fore left'] = [16 * sweep, -88 * out, 0]
    joints['paw left'] = [0, 26 * out, 0]
    joints['arm right'] = [0, 6 * out, 0]
    joints['ear left'] = [10, 0, -14]
    joints['ear right'] = [-10, 0, 14]
    pose.body = [.300 * out, 0]
    pose.lift = .012 * out
    pose.ball = [.02, .125]
    tail(12, 1)
  } else {
    // Sits up a little and licks its paw.
    const lick = wave(.62), up = between(.1, .6, since) * between(4, 3.5, since)
    joints.hips = [0, 3 * up, 0]
    joints.chest = [4 * up, 9 * up, 0]
    joints['arm right'] = [0, -12 * up, 0]
    joints['arm left'] = [-8 * up, 24 * up, 0]
    joints['fore left'] = [-10 * up, (30 + 7 * lick) * up, 0]
    joints['paw left'] = [0, -34 * up, 0]
    joints.neck = [6 * up, -4 * up, 0]
    joints.head = [10 * up, (-12 + 9 * lick) * up, -10 * up]
    pose.ball = [.02, .125 * between(4, 3, since)]
    tail(14, 3.2)
  }
  return pose
}

/** Carries the cat's pose along from one drawn frame to the next. */
export function catMoves() {
  const now = poseFor({ spot: 0, mood: 'play', since: 0, bearing: 0 }, 2.6)
  let time = 0
  return function move(cat: ReturnType<typeof officeCat>['cat'], seconds: number) {
    time += seconds
    const to = poseFor(cat, time), near = 1 - Math.exp(-seconds * (cat.mood === 'swipe' ? 45 : cat.mood === 'ready' ? 13 : 9)), slow = 1 - Math.exp(-seconds * (cat.mood === 'swipe' ? 16 : 7))
    for (const name of catJoints) for (let i = 0; i < 3; i++) now.joints[name][i] += (to.joints[name][i] - now.joints[name][i]) * near
    for (let i = 0; i < 2; i++) {
      now.body[i] += (to.body[i] - now.body[i]) * near
      now.ball[i] += (to.ball[i] - now.ball[i]) * slow
    }
    now.lift += (to.lift - now.lift) * near
    now.rock += (to.rock - now.rock) * near
    return now
  }
}
