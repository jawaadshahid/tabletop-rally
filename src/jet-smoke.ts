// Draws the jets that lift a car (power-ups.ts): four plumes of white smoke, one from each wheel, icy at the front and red at the back,
// that burst on the ground beneath and roll away from it. Only the picture: nothing here touches a car.
import { wheels } from './garage/garage-physics.ts'

type Point = { x: number; y: number; z: number }
type Colour = readonly [r: number, g: number, b: number]
type Puff = { x: number; y: number; z: number; vx: number; vy: number; vz: number; floor: number; age: number; size: number; tint: Colour }
type Vertex = (p: Point, dx: number, dy: number, lift: number, colour: Colour, alpha: number) => void

const lasts = .95                    // s a puff is seen
const every = .022                   // s between puffs from each jet
const most = 420                     // puffs at once, over all the cars
const white: Colour = [246, 248, 255], under: Colour = [92, 98, 116]
const front: Colour = [120, 200, 255], rear: Colour = [255, 78, 66]
const corners = 8, round = Array.from({ length: corners + 1 }, (_, i) => [Math.cos(i * 2 * Math.PI / corners), Math.sin(i * 2 * Math.PI / corners)])
const towards = (a: Colour, b: Colour, t: number): Colour => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export function jetSmoke(ground: (x: number, y: number, z: number) => number | undefined, random = Math.random) {
  const puffs: Puff[] = [], due = new Map<number, number>()
  /** `firing`: the cars whose jets are on, by slot. `seconds` since the last picture. */
  return (firing: Map<number, Point & { heading?: number }>, seconds: number, vertex: Vertex) => {
    const dt = Math.min(.05, seconds)
    for (const slot of due.keys()) if (!firing.has(slot)) due.delete(slot)
    for (const [slot, car] of firing) {
      const cos = Math.cos(car.heading ?? 0), sin = Math.sin(car.heading ?? 0)
      const jets = wheels.map(([along, across]) => ({ x: car.x + along * cos - across * sin, y: car.y + along * sin + across * cos, tint: along > 0 ? front : rear }))
      const floor = ground(car.x, car.y, car.z + 4) ?? car.z - 60, high = Math.max(0, car.z - floor)
      let wait = (due.get(slot) ?? 0) - dt
      for (; wait <= 0; wait += every) for (const { x, y, tint } of jets) {
        if (puffs.length >= most) puffs.shift()
        puffs.push({ x, y, z: car.z - 2, vx: (random() - .5) * 60, vy: (random() - .5) * 60, vz: -330 - 90 * random(), floor, age: 0, size: 3 + 2 * random(), tint })
      }
      due.set(slot, wait)
      // The bright start of each plume.
      for (const { x, y, tint } of jets) {
        const long = Math.min(62, high), wide = 7
        for (let i = 0; i < corners; i++) {
          const [ax, ay] = round[i], [bx, by] = round[i + 1], at = { x, y, z: car.z }
          vertex(at, ax * 1.8, ay * 1.8, 1, white, .95); vertex(at, bx * 1.8, by * 1.8, 1, white, .95); vertex(at, bx * wide, by * wide, -long, tint, .42)
          vertex(at, ax * 1.8, ay * 1.8, 1, white, .95); vertex(at, bx * wide, by * wide, -long, tint, .42); vertex(at, ax * wide, ay * wide, -long, tint, .42)
        }
      }
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]
      if ((p.age += dt) >= lasts) { puffs.splice(i, 1); continue }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      if (p.z < p.floor + 3 && p.vz < 0) {
        // It bursts on the ground and rolls outwards.
        const turn = random() * 2 * Math.PI, out = 70 + 130 * random()
        p.z = p.floor + 3; p.vz = 14 + 22 * random()
        p.vx = Math.cos(turn) * out; p.vy = Math.sin(turn) * out
      }
      const slow = Math.exp(-2.6 * dt)
      p.vx *= slow; p.vy *= slow
    }
    // A grey one under each white one, so that smoke shows on a pale floor too. Those lowest first.
    puffs.sort((a, b) => a.z - b.z)
    const disc = (p: Puff, size: number, lift: number, colour: Colour, alpha: number) => {
      for (let i = 0; i < corners; i++) {
        vertex(p, 0, 0, lift, colour, alpha)
        vertex(p, round[i][0] * size, round[i][1] * size, lift, colour, 0)
        vertex(p, round[i + 1][0] * size, round[i + 1][1] * size, lift, colour, 0)
      }
    }
    for (const p of puffs) {
      const life = p.age / lasts, size = p.size + 27 * Math.sqrt(life), alpha = Math.min(1, life * 14) * (1 - life) ** 1.3
      disc(p, size * 1.18, 0, under, .2 * alpha)
      disc(p, size, .4, towards(p.tint, white, Math.min(1, .1 + life * 2)), .62 * alpha)
    }
  }
}
