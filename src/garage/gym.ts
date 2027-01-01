// The home gym in the middle of the garage floor: a treadmill that runs against the cars, a kettlebell swinging
// across the lane, a shop vacuum that pulls them wide and a robot vacuum on its rounds. art/garage/build_garage_blend.py places them.
//
// All but the treadmill depend on one clock and nothing else, so everyone in a room sees the same thing.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { bodyHeight } from './tumble.ts'

/** x, y, z is the middle of the end where cars get on, and heading the way they drive. */
export type GarageTreadmill = { name: string; x: number; y: number; z: number; heading: number; length: number; half: number; tile: number }
/** x, y, z is the hook in the ceiling; drop is from there to the flat base, and reach how far it swings to either side along x. */
export type GarageKettlebell = { name: string; x: number; y: number; z: number; drop: number; radius: number; reach: number }
/** x, y, z is the warning lamp on its lid, and mouth where the nozzle pulls from, up to `reach` away. */
export type GarageVacuum = { name: string; x: number; y: number; z: number; mouth: [number, number]; reach: number }
/** A disc this wide and tall that drives round `path` for ever, turning on the spot at each corner. brush is where its side brush
 *  sits: ahead of the middle and to its right. */
export type GarageRobot = { name: string; radius: number; height: number; path: [number, number][]; brush: { name: string; ahead: number; right: number } }
/** The robot off its round and after somebody, which only the campaign does. `lit` is how brightly its light burns red, 0 to 1. */
export type RogueRobot = { x: number; y: number; z: number; heading: number; pitch: number; lit: number }
export type GarageGym = { treadmill: GarageTreadmill; kettlebell: GarageKettlebell; vacuum: GarageVacuum; robot: GarageRobot }
type GymCar = { x: number; y: number; z: number; heading: number; vx: number; vy: number; phase: string }

export const beltSpeed = 300        // units/s, against the way cars drive: a car flat out does 435
const beltEase = 40                 // units at each end over which the belt takes hold and lets go
const swingSeconds = 2.4            // there and back; a real one on a rope this long takes 3.2
export const vacuumCycle = 6.4
/** Everything repeats after this many seconds: once round for the robot, eight swings and three goes of the vacuum. */
export const gymCycle = 3 * vacuumCycle
const vacuumWarn = 1.6, vacuumOn = 2.6  // seconds into its cycle: the lamp flashes, then it pulls until its cycle ends
const vacuumPull = 5600             // units/s² at the mouth, falling to nothing at the end of its reach
// A knock from something heavy: how much springs back, the most it turns the car (radians), and how much of its speed a car
// keeps after one harder than a scrape.
const bounce = 1.1, twist = .9, scrape = 60, keeps = .4
const robotTurn = 4                 // rad/s, turning on the spot
const robotShove = 6                // units a step, the most it moves a car out of its way

export const onward = (clock: number, seconds: number) => (clock + seconds) % gymCycle
/** The clock part of the way from one snapshot to the next, which may have started the cycle again. */
export const between = (from: number, to: number, progress: number) => onward(from, ((to - from + gymCycle) % gymCycle) * progress)

export function rogueBetween(from: RogueRobot | undefined, to: RogueRobot | undefined, progress: number): RogueRobot | undefined {
  // Thrown back down the road, it is there at once.
  if (!from || !to || Math.hypot(to.x - from.x, to.y - from.y) > 60) return to ?? from
  const mix = (a: number, b: number) => a + (b - a) * progress, turn = to.heading - from.heading
  return { x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z), pitch: mix(from.pitch, to.pitch), lit: to.lit, heading: from.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * progress }
}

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
  clock %= vacuumCycle
  return { warning: clock >= vacuumWarn && clock < vacuumOn,
    pull: clock < vacuumOn ? 0 : Math.min(1, (clock - vacuumOn) / .25, (vacuumCycle - clock) / .25) }
}

/** Where the robot is on its round, the way it faces and drives, and whether it is turning on the spot. */
export function robotAt({ path }: GarageRobot, clock: number) {
  const legs = path.map(([x, y], i) => {
    const [nextX, nextY] = path[(i + 1) % path.length]
    return { x, y, length: Math.hypot(nextX - x, nextY - y), heading: Math.atan2(nextY - y, nextX - x), turn: 0 }
  })
  for (const [i, leg] of legs.entries()) {
    const turn = legs[(i + 1) % legs.length].heading - leg.heading
    leg.turn = Math.atan2(Math.sin(turn), Math.cos(turn))
  }
  // As fast as it takes to be back where it started when the clock is.
  const turning = legs.reduce((sum, leg) => sum + Math.abs(leg.turn), 0) / robotTurn
  const speed = legs.reduce((sum, leg) => sum + leg.length, 0) / (gymCycle - turning)
  let left = clock % gymCycle
  for (const leg of legs) {
    const cos = Math.cos(leg.heading), sin = Math.sin(leg.heading), drive = leg.length / speed, turn = Math.abs(leg.turn) / robotTurn
    if (left < drive) return { x: leg.x + cos * speed * left, y: leg.y + sin * speed * left, heading: leg.heading, vx: speed * cos, vy: speed * sin, turning: false }
    left -= drive
    if (left < turn) return { x: leg.x + cos * leg.length, y: leg.y + sin * leg.length, heading: leg.heading + leg.turn * left / turn, vx: 0, vy: 0, turning: true }
    left -= turn
  }
  return { x: legs[0].x, y: legs[0].y, heading: legs[0].heading, vx: 0, vy: 0, turning: true }
}

type Round = { x: number; y: number; vx: number; vy: number; radius: number }
/** Knocks a car off something round that is moving, and turns it a little. Says how hard, how deep it was in and which way is out. */
export function knockOff(car: GymCar, { x, y, vx, vy, radius }: Round) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  // The spot on the car nearest the middle of it.
  const dx = x - car.x, dy = y - car.y
  const u = Math.max(-carHalfLength, Math.min(carHalfLength, dx * cos + dy * sin))
  const v = Math.max(-carHalfWidth, Math.min(carHalfWidth, dy * cos - dx * sin))
  const armX = u * cos - v * sin, armY = u * sin + v * cos
  const away = Math.hypot(armX - dx, armY - dy)
  if (away >= radius) return
  // Straight on: it is over the car already, so the car goes the way it does.
  const speed = Math.hypot(vx, vy)
  const nx = away > .01 ? (armX - dx) / away : speed ? vx / speed : 1, ny = away > .01 ? (armY - dy) / away : speed ? vy / speed : 0
  const knock = Math.max(0, -(1 + bounce) * ((car.vx - vx) * nx + (car.vy - vy) * ny))
  const left = knock > scrape ? keeps : 1
  car.vx = (car.vx + nx * knock) * left
  car.vy = (car.vy + ny * knock) * left
  car.heading += Math.max(-twist, Math.min(twist, (armX * ny - armY * nx) * knock * .00026))
  return { knock, depth: radius - away, nx, ny }
}

/** Could a car standing here be knocked or pulled at some point in the cycle? */
export function inHarmsWay({ kettlebell: bell, vacuum, robot }: GarageGym, { x, y, z }: GymCar) {
  const near = Math.hypot(carHalfLength, carHalfWidth)
  if (z < 2 * bell.radius && Math.abs(x - bell.x) < bell.reach + bell.radius + near && Math.abs(y - bell.y) < bell.radius + near) return true
  if (z < 20 && Math.hypot(x - vacuum.mouth[0], y - vacuum.mouth[1]) < vacuum.reach) return true
  return z < robot.height && robot.path.some(([fromX, fromY], i) => {
    const [toX, toY] = robot.path[(i + 1) % robot.path.length], legX = toX - fromX, legY = toY - fromY
    const along = Math.max(0, Math.min(1, ((x - fromX) * legX + (y - fromY) * legY) / (legX ** 2 + legY ** 2)))
    return Math.hypot(x - fromX - legX * along, y - fromY - legY * along) < robot.radius + near
  })
}

/** The kettlebell and both vacuums, once per fixed step with every car. `hit` hears about a knock. */
export function stepHazards(gym: GarageGym, clock: number, cars: GymCar[], seconds: number, hit: (name: string, speed: number, car: object) => void) {
  const bell = kettlebellAt(gym.kettlebell, clock), { radius } = gym.kettlebell
  const { mouth, reach } = gym.vacuum, { pull } = vacuumAt(clock)
  const robot = robotAt(gym.robot, clock)
  for (const car of cars) {
    if (car.phase === 'crashed') continue
    if (car.z < bell.height + 2 * radius && car.z + bodyHeight > bell.height) {
      // Only its speed changes: moving the car itself could jam it between two of the weight plates.
      const struck = knockOff(car, { ...bell, vy: 0, radius })
      if (struck?.knock) hit('Kettlebell', struck.knock, car)
    }
    if (car.z < gym.robot.height) {
      const struck = knockOff(car, { ...robot, radius: gym.robot.radius })
      if (struck) {
        // It keeps going, so the car has to move over. Its round leaves room for that everywhere (see ROBOT in build_garage_blend.py).
        const shove = Math.min(robotShove, struck.depth)
        car.x += struck.nx * shove
        car.y += struck.ny * shove
        if (struck.knock) hit('Robot', struck.knock, car)
      }
    }
    if (pull && car.z < 20 && (car.phase === 'surface' || car.phase === 'landed')) {
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      const dx = mouth[0] - car.x, dy = mouth[1] - car.y, far = Math.hypot(dx, dy)
      if (far < reach && far > 20) {
        // Sideways it drags the tyres across the floor. Along the car it hardly helps or holds, so a parked car can still leave.
        const force = vacuumPull * pull * (1 - far / reach) / far * seconds
        const along = (dx * cos + dy * sin) * force * .2, across = (dy * cos - dx * sin) * force
        car.vx += along * cos - across * sin
        car.vy += along * sin + across * cos
      }
    }
  }
}
