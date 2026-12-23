// The home gym in the middle of the garage floor: a treadmill that runs against the cars, a kettlebell swinging
// across the lane and a shop vacuum that pulls them wide. art/garage/build_garage_blend.py places all three.
//
// The kettlebell and the vacuum depend on one clock and nothing else, so everyone in a room sees the same swing.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { bodyHeight } from './tumble.ts'

/** x, y, z is the middle of the end where cars get on, and heading the way they drive. */
export type GarageTreadmill = { name: string; x: number; y: number; z: number; heading: number; length: number; half: number; tile: number }
/** x, y, z is the hook in the ceiling; drop is from there to the flat base, and reach how far it swings to either side along x. */
export type GarageKettlebell = { name: string; x: number; y: number; z: number; drop: number; radius: number; reach: number }
/** x, y, z is the warning lamp on its lid, and mouth where the nozzle pulls from, up to `reach` away. */
export type GarageVacuum = { name: string; x: number; y: number; z: number; mouth: [number, number]; reach: number }
export type GarageGym = { treadmill: GarageTreadmill; kettlebell: GarageKettlebell; vacuum: GarageVacuum }
type GymCar = { x: number; y: number; z: number; heading: number; vx: number; vy: number; phase: string }

export const beltSpeed = 300        // units/s, against the way cars drive: a car flat out does 435
const beltEase = 40                 // units at each end over which the belt takes hold and lets go
const swingSeconds = 3.2            // there and back, about what a real one on a rope this long takes
/** Everything repeats after this many seconds. */
export const gymCycle = 2 * swingSeconds
const vacuumWarn = 3, vacuumOn = 4  // seconds into the cycle: the lamp flashes, then it pulls until the cycle ends
const vacuumPull = 2600             // units/s² at the mouth, falling to nothing at the end of its reach
const bounce = .35, twist = .35     // of a knock from the kettlebell: how much springs back, and the most it turns the car (radians)

export const onward = (clock: number, seconds: number) => (clock + seconds) % gymCycle

/** How fast the belt carries a car back along x and y at this spot. */
export function beltAt(belt: GarageTreadmill, x: number, y: number): [number, number] {
  const cos = Math.cos(belt.heading), sin = Math.sin(belt.heading)
  const along = (x - belt.x) * cos + (y - belt.y) * sin
  const speed = beltSpeed * Math.max(0, Math.min(1, along / beltEase, (belt.length - along) / beltEase))
  return [-speed * cos, -speed * sin]
}

/** Where the kettlebell is: how far it leans (radians), the middle of its base, the height of the base, and its speed along x. */
export function kettlebellAt(bell: GarageKettlebell, clock: number) {
  const turn = 2 * Math.PI * clock / swingSeconds
  const aside = bell.reach * Math.sin(turn)
  return { lean: Math.asin(aside / bell.drop), x: bell.x + aside, y: bell.y,
    height: bell.z - Math.sqrt(bell.drop ** 2 - aside ** 2), vx: bell.reach * Math.cos(turn) * 2 * Math.PI / swingSeconds }
}

/** Is the vacuum about to start, and how hard is it pulling (0 to 1)? */
export function vacuumAt(clock: number) {
  return { warning: clock >= vacuumWarn && clock < vacuumOn,
    pull: clock < vacuumOn ? 0 : Math.min(1, (clock - vacuumOn) / .25, (gymCycle - clock) / .25) }
}

/** The kettlebell and the vacuum, once per fixed step with every car. `hit` hears about a knock. */
export function stepHazards(gym: GarageGym, clock: number, cars: GymCar[], seconds: number, hit: (name: string, speed: number) => void) {
  const bell = kettlebellAt(gym.kettlebell, clock), { radius } = gym.kettlebell
  const { mouth, reach } = gym.vacuum, { pull } = vacuumAt(clock)
  for (const car of cars) {
    if (car.phase === 'crashed') continue
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    if (car.z < bell.height + 2 * radius && car.z + bodyHeight > bell.height) {
      // The spot on the car nearest the middle of the bell.
      const dx = bell.x - car.x, dy = bell.y - car.y
      const u = Math.max(-carHalfLength, Math.min(carHalfLength, dx * cos + dy * sin))
      const v = Math.max(-carHalfWidth, Math.min(carHalfWidth, dy * cos - dx * sin))
      const armX = u * cos - v * sin, armY = u * sin + v * cos
      const away = Math.hypot(armX - dx, armY - dy)
      if (away < radius) {
        // Straight on: the bell is over the car already, so it goes the way the bell does.
        const nx = away > .01 ? (armX - dx) / away : Math.sign(bell.vx) || 1, ny = away > .01 ? (armY - dy) / away : 0
        // Only its speed changes: moving the car itself could jam it between two of the weight plates.
        const closing = (car.vx - bell.vx) * nx + car.vy * ny
        if (closing < 0) {
          const knock = -(1 + bounce) * closing
          car.vx += nx * knock
          car.vy += ny * knock
          const arm = armX * ny - armY * nx
          car.heading += Math.max(-twist, Math.min(twist, arm * knock * .0001))
          hit('Kettlebell', knock)
        }
      }
    }
    if (pull && car.z < 20 && (car.phase === 'surface' || car.phase === 'landed')) {
      const dx = mouth[0] - car.x, dy = mouth[1] - car.y, far = Math.hypot(dx, dy)
      if (far < reach && far > 20) {
        // Sideways it drags the tyres across the floor. Along the car it hardly helps or holds, so a parked car can still leave.
        const force = vacuumPull * pull * (1 - far / reach) / far * seconds
        const along = (dx * cos + dy * sin) * force * .15, across = (dy * cos - dx * sin) * force
        car.vx += along * cos - across * sin
        car.vy += along * sin + across * cos
      }
    }
  }
}
