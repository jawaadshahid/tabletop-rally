// Water, drops, petals and shadows are simple enough to draw in code: triangles in game units, turned into the engine's metres.
import { garden } from './garden-course.ts'

export type Point = readonly [number, number, number]
const metres = 1 / garden.track.unitsPerMetre

/** Gathers triangles in game units (x, y on the plan, z up) and makes one flat-shaded mesh of them. */
export class Sketch {
  positions: number[] = []
  normals: number[] = []
  face(...p: Point[]) {
    const [a, b, c] = p
    const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], length = Math.hypot(...n) || 1
    for (let i = 1; i + 1 < p.length; i++) {
      // The plan's y runs towards the player, so the engine's axes are x, z, y and the winding turns over.
      for (const [x, y, z] of [p[0], p[i + 1], p[i]]) {
        this.positions.push(x * metres, z * metres, y * metres)
        this.normals.push(n[0] / length, n[2] / length, n[1] / length)
      }
    }
  }
}
