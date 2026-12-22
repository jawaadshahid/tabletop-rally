// How a wrecked car goes over. It flips the way it was going, tilted towards the way it was turning, and the
// faster it went and the harder it came down, the more times.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'

/**
 * nose: end over end, straight on (tail first if it was reversing). shoulder: over a front corner, into the turn.
 * corkscrew: the same with a spin, when it hits hard. barrel: rolls sideways. tip: a small knock, up on edge and back down.
 */
export type TumbleKind = 'nose' | 'shoulder' | 'corkscrew' | 'barrel' | 'tip'
export type Tumble = {
  kind: TumbleKind
  towards: number      // the direction its roof goes over in, in the garage (radians, as a heading)
  halves: number       // half turns: an odd number ends on the roof, an even one on the wheels
  spin: number         // how far it also turns about its own height, radians
  seconds: number
}
type Moving = { x: number; y: number; heading: number; vx: number; vy: number; turn: number }

export const bodyHeight = 12
const fullTurn = 2.2        // rad/s of steering that counts as a hard turn
const mostHalves = 6
const tipAngle = 1.05       // how far over a tipped car gets before it drops back

const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value))

/** Which way the car would go over, from its nose: 0 straight on, positive to its right, half a turn for tail first. */
export function leanOf({ heading, vx, vy, turn }: Moving) {
  const forward = vx * Math.cos(heading) + vy * Math.sin(heading), sideways = vy * Math.cos(heading) - vx * Math.sin(heading)
  // In a turn a car slides a little to the outside, but it goes over towards the inside, the way it was steered.
  const steered = clamp(turn / fullTurn, 1)
  const side = Math.abs(steered) > .12 ? 1.3 * steered : Math.abs(sideways) > 25 ? sideways / 160 : 0
  return Math.atan2(side, forward < -20 ? forward / 220 : Math.max(.05, forward / 220))
}

/** Plan a crash for a car that comes down at `impact`. `stuck` is a car that has nowhere to go: it just turns over. */
export function planTumble(car: Moving, impact: number, stuck = false): Tumble {
  const speed = Math.hypot(car.vx, car.vy), lean = leanOf(car), side = Math.sign(lean) || 1
  // Not two alike, yet the same crash always plays out the same: a number from 0 to 1 out of where it happened.
  const wild = Math.sin(car.x * 12.9898 + car.y * 78.233) * 43758.5453, chance = wild - Math.floor(wild)
  const force = impact / 700 + speed / 150
  if (!stuck && force < 1.6) return { kind: 'tip', towards: car.heading + lean, halves: 0, spin: 0, seconds: .8 }
  const halves = stuck ? 1 : Math.max(1, Math.min(mostHalves, Math.round(force + 1.5 * (chance - .5))))
  const seconds = .6 + .24 * halves
  const over = (kind: TumbleKind, way: number, spin = 0): Tumble => ({ kind, towards: car.heading + way, halves, spin, seconds })
  const off = Math.abs(lean)
  if (off > .87 && off < 2.27) return over('barrel', side * Math.PI / 2)
  if (off < .22 || off > 2.9) return over('nose', lean + (chance - .5) * .3)
  return force > 3 ? over('corkscrew', lean, side * Math.PI * (.5 + .5 * chance)) : over('shoulder', lean)
}

/** Where a tumble has got to after so many seconds: how far over it is, and how much of its spin is done. */
export function tumbleAt({ kind, halves, spin, seconds }: Tumble, clock: number) {
  const done = Math.min(1, clock / seconds), left = (1 - done) ** 2   // fast at first, easing to a stop
  return { angle: kind === 'tip' ? tipAngle * Math.sin(Math.PI * Math.sqrt(done)) : halves * Math.PI * (1 - left), spun: spin * (1 - left), left }
}

type Pose = { heading: number; pitch: number; roll: number }
/** How high a point of the car's body is above its middle, once it has been tipped over by `angle` in a direction. */
export function heightOf(car: Pose, towards: number, angle: number, along: number, across: number, up: number) {
  const side = across * Math.cos(car.roll) + up * Math.sin(car.roll), above = up * Math.cos(car.roll) - across * Math.sin(car.roll)
  const ahead = along * Math.cos(car.pitch) - above * Math.sin(car.pitch), height = above * Math.cos(car.pitch) + along * Math.sin(car.pitch)
  const way = towards - car.heading
  return height * Math.cos(angle) - (ahead * Math.cos(way) + side * Math.sin(way)) * Math.sin(angle)
}

/** How high the car must ride so that its lowest corner rests on the ground instead of sinking in. */
export function restingLift(car: Pose, towards: number, angle: number) {
  let lowest = Infinity
  for (const along of [-carHalfLength, carHalfLength]) for (const across of [-carHalfWidth, carHalfWidth]) for (const up of [0, bodyHeight - 1]) {
    lowest = Math.min(lowest, heightOf(car, towards, angle, along, across, up))
  }
  return -lowest
}
