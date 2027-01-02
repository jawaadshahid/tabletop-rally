// Where the opening's two halves meet. The race is on the Garden's road (opening.ts), and the last straight (last-straight.ts) on a field of its
// own: so the straight begins on a copy of the very bit of road where the mower comes (last-corner-view.ts), with Nine on it as it was, seen as a
// race is seen; and then the camera comes down in front of Nine and looks back (opening-page.ts). Where the Garden's road bends away to the left,
// behind the camera, what is mown goes straight on into the long grass. No drawing here, so that a test can hold it to both.
// As in last-straight.ts, x is along the straight and y to its left, in units from where it starts.
import { cameraPitch, yaw } from '../isometric.ts'
import { deskCameraDistance } from '../track-camera.ts'
import { apart, bendFrom, inGarden } from './finish-place.ts'
import type { Place } from './finish-place.ts'
import { opening } from './opening.ts'

/** The spot of the Garden's road that the straight starts from. */
export const corner = inGarden((opening.mower - bendFrom) * apart)
const c = Math.cos(corner.heading), s = Math.sin(corner.heading)
/** A spot of the Garden on the straight. */
export const onStraight = ({ x, y, heading }: Place): Place => ({ x: (x - corner.x) * c + (y - corner.y) * s, y: (y - corner.y) * c - (x - corner.x) * s, heading: heading - corner.heading })
/** Where the gravel ends and the mown grass begins. */
export const mownFrom = 240
/** The seven planks of the Garden's fence that are a gate, for the mower to come in by. */
export const gate = { x: -722, from: -182.5, middle: 29.5, to: 189.5 }

type Point = [number, number, number]
type Shot = { eye: Point; look: Point; fov: number }
/** s: how long the picture stays as the race's was, when the far side of the Garden is out of it, and when the camera is all the way down. */
export const down = { from: .1, past: .9, to: 1.35 }
const ease = (s: number) => { const t = Math.max(0, Math.min(1, (s - down.from) / (down.to - down.from))); return t * t * (3 - 2 * t) }
/** Ace is this far on until then, and the mower this much further back, outside the gate: a race's picture on a wide screen shows neither. */
export const further = 650, rollsIn = (s: number) => 330 * (1 - ease(s))

/** Nine on the straight where it is on the road, going the way it goes, as fast as the film has it. In the grass or facing back is no way to start. */
export function comesOn(car: Place, speed: number) {
  const { y, heading } = onStraight(car), on = Math.max(-.6, Math.min(.6, Math.atan2(Math.sin(heading), Math.cos(heading))))
  return { y: Math.max(-70, Math.min(70, y)), heading: on, vx: Math.cos(on) * speed, vy: Math.sin(on) * speed }
}
/** From what a race is seen from (garden-render.ts), over `middle`, down to where `to` is seen from. `high` is how much a race's picture takes in
 *  from top to bottom, in degrees. */
export function comesDown(middle: { x: number; y: number }, s: number, high: number, to: Shot): Shot {
  const k = ease(s), turned = yaw - corner.heading, away = Math.cos(cameraPitch) * deskCameraDistance, mix = (a: Point, b: Point) => a.map((v, i) => v + (b[i] - v) * k) as Point
  return { eye: mix([middle.x + Math.cos(turned) * away, middle.y + Math.sin(turned) * away, Math.sin(cameraPitch) * deskCameraDistance], to.eye), look: mix([middle.x, middle.y, 0], to.look), fov: high + (to.fov - high) * k }
}
