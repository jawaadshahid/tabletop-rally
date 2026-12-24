// Where the camera looks. It stays with the car through the air: the road here jumps gaps and drops off desks, and a
// camera that waits, or looks for the floor far below, makes every jump feel like a crash.
import type { GarageCar } from '../garage/garage-physics.ts'

/** The spot in the middle of the picture, and how fast it is rising. */
export type Follower = { x: number; y: number; z: number; rise: number }
type Followed = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'vx' | 'vy'> & { phase?: string }

const settle = 130            // milliseconds to come most of the way, along the ground
const settleUp = 95           // ...and up or down, twice over: it also takes its time to start and stop

export const followerOf = ({ x, y, z }: { x: number; y: number; z: number }): Follower => ({ x, y, z, rise: 0 })

/** The same for a view that rooms and solo play keep: call it with every picture. `reset` is a new round or a recovery. */
export function officeFollower() {
  const own = followerOf({ x: 0, y: 0, z: 0 })
  return (view: { x: number; y: number; z: number }, car: Followed, delta: number, reset = false) => {
    if (reset) {
      const ahead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      Object.assign(own, { x: car.x + Math.cos(car.heading) * ahead, y: car.y + Math.sin(car.heading) * ahead, z: car.z, rise: 0 })
    } else follow(Object.assign(own, { x: view.x, y: view.y, z: view.z }), car, Math.min(50, delta))
    view.x = own.x
    view.y = own.y
    view.z = own.z
  }
}

/** One picture later, `delta` milliseconds on. A wreck is watched from where it happened. */
export function follow(view: Follower, car: Followed, delta: number) {
  const height = car.phase === 'crashed' ? view.z : car.z
  if (car.phase !== 'crashed') {
    const part = 1 - Math.exp(-delta / settle), ahead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
    view.x += (car.x + Math.cos(car.heading) * ahead - view.x) * part
    view.y += (car.y + Math.sin(car.heading) * ahead - view.y) * part
  }
  // A spring that never swings past: no jolt when the car leaves the ground or comes down on it.
  const w = 1 / settleUp, away = view.z - height, push = (view.rise + w * away) * delta, left = Math.exp(-w * delta)
  view.z = height + (away + push) * left
  view.rise = (view.rise - w * push) * left
}
