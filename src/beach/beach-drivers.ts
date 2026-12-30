// Computer drivers, to try the Beach's races with: in its tests and on its preview page.
import { idleControls } from '../room-protocol.ts'
import type { Controls } from '../driving.ts'
import { garageCourse } from '../garage/garage-physics.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import { beach } from './beach-course.ts'

const route = garageCourse(beach.track), samples = beach.track.points.length
const turned = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = (v: number) => Math.max(-1, Math.min(1, v))

/** Someone who holds a lane, wanders a little, brakes for bends and backs out when stopped. They look out for nothing, but boost out of the
 *  jellyfish's hold. */
export function beachDriver(seed: number, { rough = 55, top = 435 } = {}) {
  let r = seed * 7919 + 13, tick = 0, off = 0, wish = 0, back = 0, slow = 0, steer = 0, caught = 0
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const own = top * (.8 + .2 * random())
  return (car: GarageCar, sample: number, racing = true): Controls => {
    if (!racing) { back = slow = 0; return idleControls }
    caught = car.caught ? caught + 1 : 0
    if (caught > 84) return { ...idleControls, gas: true, boost: true }
    const speed = Math.hypot(car.vx, car.vy), at = sample + (70 + speed * .16) / 21.8
    if (tick++ % 60 === 0) wish = (random() * 2 - 1) * rough
    off += (wish - off) * .02
    if (back-- > 0) return { ...idleControls, brake: true, steering: steer }
    slow = speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 120) { slow = 0; back = 40 + random() * 70; steer = random() * 2 - 1 }
    const p = route.pose(at), most = beach.edges[Math.floor(at) % samples] - 20, side = Math.max(-most, Math.min(most, off))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(route.pose(sample + (120 + speed * .45) / 21.8).heading - car.heading)), fastest = Math.min(own, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : own)
    return { ...idleControls, steering: limit(turn * 2.6), gas: speed < fastest, brake: speed > fastest + 60 }
  }
}
