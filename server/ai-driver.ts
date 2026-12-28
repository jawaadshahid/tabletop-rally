// A computer driver for a room. It is given what a driver sees, its own car and how far round the road it is, and answers with the
// same controls a person's hands send: steering, gas and brake. The race moves its car exactly as it moves anyone's.
// It holds a lane of the road, wanders a little, slows for bends, goes round a slower car in front instead of pushing it along, and
// backs out when it has come to a stop. It looks out for nothing else: what a track throws at a driver catches it too.
import { maxRoadSpeed } from '../src/driving.ts'
import type { Controls, CarState } from '../src/driving.ts'
import type { GarageCourse } from '../src/garage/garage-physics.ts'

const idle: Controls = { left: false, right: false, gas: false, brake: false }
const turned = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const limit = (value: number) => Math.max(-1, Math.min(1, value))

const bends = [[1.5, 240], [1, 310], [.6, 385]] // how far the road turns ahead, in radians, and the units/s to take it at
const wander = 25                 // units either side of the middle of the road
const aim = 70, aimPerSpeed = .16 // units ahead it steers for, and more of them the faster it goes
const look = 120, lookPerSpeed = .45 // units ahead it reads the road for bends
const stopped = 25                // units/s: slower than this for a second, and it is stuck
const beside = 30                 // units: a car this far to the side or less is in the way. Cars are about 24 wide
const sight = 60, sightPerSpeed = .5 // units ahead it looks for a car in the way, and more of them the faster it goes
const closing = 15                // units/s: gaining on it by less than this, it is not in the way
const bumper = 52                  // units ahead, middle to middle: nose to tail
const swerve = 1.1                // how hard it steers round, 0 to this, the nearer the harder
const stuckFor = 120              // steps, at 120 a second

export type AiDriver = ReturnType<typeof aiDriver>
type Other = { x: number; y: number; z?: number; vx: number; vy: number; phase?: string }

/** `seed` gives each computer driver a line of its own, the same every time for the same seed. `pace` is how quick it is: 1 takes
 *  every bend as fast as it dares and never lifts on a straight, and less than 1 is that much slower at both. */
export function aiDriver(course: GarageCourse | { open: true; pose(x: number): { x:number; y:number; heading:number } }, seed = 1, pace = 1) {
  let state = seed * 7919 + 13
  const random = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296
  // How far apart the road's points are, to turn a distance ahead into a place on the road.
  const open = 'open' in course
  const spacing = open ? 1 : course.points.reduce((sum, point, i) => {
    const next = course.points[(i + 1) % course.n]
    return sum + Math.hypot(next.x - point.x, next.y - point.y)
  }, 0) / course.n
  let off = 0, wish = 0, back = 0, slow = 0, steer = 0, steps = 0

  return {
    /** On the grid, or put back on the road: forget being stuck. */
    rest() { back = slow = 0 },
    /** `surface` is what the car's wheels are on. `others` are the cars it shares the road with. */
    drive({ car, sample, surface }: { car: CarState & { phase?: string }; sample: number; surface?: string }, others: readonly Other[] = []): Controls {
      const speed = Math.hypot(car.vx, car.vy)
      if (steps++ % 60 === 0) wish = (random() * 2 - 1) * wander
      if (!open) off += (wish - off) * .02
      if (back-- > 0) return { ...idle, brake: true, steering: steer }
      slow = speed < stopped && car.phase !== 'crashed' ? slow + 1 : 0
      if (slow > stuckFor) {
        slow = 0
        back = 40 + random() * 70
        steer = random() * 2 - 1
      }
      const ahead = course.pose(sample + (aim + speed * aimPerSpeed) / spacing)
      const turn = turned(Math.atan2(ahead.y + Math.cos(ahead.heading) * off - car.y, ahead.x - Math.sin(ahead.heading) * off - car.x) - car.heading)
      const bend = Math.abs(turned(course.pose(sample + (look + speed * lookPerSpeed) / spacing).heading - car.heading))
      // The quickest are flat out on a straight, and the slower ones still quick enough for the ramps and jumps. A belt running the other way is not a bend to slow for either: it
      // takes all the car has.
      const most = surface === 'treadmill' ? Infinity : (bends.find(([turn]) => bend > turn)?.[1] ?? (pace < 1 ? maxRoadSpeed : Infinity)) * pace
      // A slower car in front: steer for the side it is not on, and lift when about to run into the back of it.
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading), reach = sight + speed * sightPerSpeed
      let round = 0, lift = false
      for (const other of others) {
        if (other === car || other.phase === 'crashed' || Math.abs((other.z ?? 0) - (car.z ?? 0)) > 20) continue
        const dx = other.x - car.x, dy = other.y - car.y, ahead = dx * cos + dy * sin, side = dy * cos - dx * sin
        const gaining = speed - (other.vx * cos + other.vy * sin)
        if (ahead <= 0 || ahead > reach || Math.abs(side) > beside) continue
        // Nose to tail it would push the other car along, so it counts as in the way unless that car is pulling clear.
        const touching = ahead < bumper && Math.abs(side) < beside * .7 && gaining > -5
        if (!touching && gaining < closing) continue
        const near = touching ? 1 : 1 - ahead / reach
        if (Math.abs(near) > Math.abs(round)) round = (side > 0 ? -1 : 1) * near
        if (touching || ahead < bumper + gaining * .3 && Math.abs(side) < beside * .7) lift = true
      }
      return { ...idle, steering: limit(turn * 2.6 + round * swerve), gas: speed < most && !lift, brake: speed > most + 60 }
    },
  }
}
