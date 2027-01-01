// Seaweed and grass give way to cars: whatever a car is on is pushed down and aside, dragged a little the way the car goes, and springs
// back behind it, a little too far and back again. The bending itself is done on the graphics card (beach-look.ts); this only says where,
// how hard and which way.
import { smoothstep } from './hazards.ts'

/** How many places at once can be pressed down: the cars themselves, and where they have just been. */
export const presses = 16
const every = .06, springs = 1.2           // metres between the places a car leaves behind it, and s until one has sprung back
const lies = .1, swings = .62, settles = 3.2   // s that it stays down, s for it to swing over and back, and how fast that dies away, 1/s
type Spot = { x: number; y: number; z: number }
type Left = Spot & { dx: number; dy: number; age: number }

/** How hard a place is still pressed this long after the car has left it: 1 at first, below 0 while it swings past how it grew. */
export function pressedAfter(age: number) {
  const t = Math.max(0, age - lies)
  return Math.exp(-settles * t) * Math.cos(2 * Math.PI * t / swings) * (1 - smoothstep((age / springs - .7) / .3))
}
/** `grown` says whether anything that bends stands near here. All in metres on the plan, y towards the player. */
export function pressing(grown: (x: number, y: number) => boolean) {
  const left: Left[] = [], last: (Spot & { dx: number; dy: number } | undefined)[] = []
  const where = new Float32Array(presses * 4), ways = new Float32Array(presses * 4)
  /** `cars` are those on the ground. Gives back how many of the places in `where` and `ways` count. */
  function step(cars: (Spot | undefined)[], seconds: number) {
    for (const spot of left) spot.age += seconds
    while (left.length && left[0].age > springs) left.shift()
    let n = 0
    const put = ({ x, y, z }: Spot, hard: number, dx: number, dy: number) => {
      if (n === presses) return
      where.set([x, y, z, hard], n * 4)
      ways.set([dx, dy, 0, 0], n++ * 4)
    }
    for (const [i, car] of cars.entries()) {
      const was = last[i]
      if (!car || !grown(car.x, car.y)) { last[i] = undefined; continue }
      // Which way it goes, or went when it was last seen to move: what lies round a car that stops does not swing about.
      const gone = was ? Math.hypot(car.x - was.x, car.y - was.y) : 0, moved = was && gone > .004
      const dx = moved ? (car.x - was.x) / gone : was?.dx ?? 0, dy = moved ? (car.y - was.y) / gone : was?.dy ?? 0
      put(car, 1, dx, dy)
      if (!was || gone > .5) last[i] = { ...car, dx: 0, dy: 0 }
      else if (gone > every) {
        left.push({ x: was.x, y: was.y, z: was.z, dx, dy, age: 0 })
        last[i] = { ...car, dx, dy }
      }
    }
    // The newest first: the oldest have nearly sprung back, if there is no room for all.
    for (let i = left.length - 1; i >= 0 && n < presses; i--) {
      const { age, dx, dy } = left[i]
      put(left[i], pressedAfter(age), dx, dy)
    }
    if (left.length > 64) left.splice(0, left.length - 64)
    return n
  }
  return { step, where, ways }
}
