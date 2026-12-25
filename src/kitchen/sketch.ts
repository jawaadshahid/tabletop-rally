// Plain shapes for the Kitchen preview, gathered into flat-shaded meshes.
import { kitchen } from './kitchen-course.ts'

export type Point = readonly [number, number, number]
type Block = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
const metres = 1 / kitchen.track.unitsPerMetre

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
  /** Something with this outline (anticlockwise on the plan, x to y) from z0 to z1. */
  prism(outline: [number, number][], z0: number, z1: number) {
    this.face(...outline.map(([x, y]): Point => [x, y, z1]))
    outline.forEach(([x, y], i) => {
      const [nx, ny] = outline[(i + 1) % outline.length]
      this.face([x, y, z0], [nx, ny, z0], [nx, ny, z1], [x, y, z1])
    })
  }
  box({ x, y, z0, z1, halfX, halfY, heading }: Block) {
    const cos = Math.cos(heading), sin = Math.sin(heading)
    this.prism([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * halfX * cos - b * halfY * sin, y + a * halfX * sin + b * halfY * cos]), z0, z1)
  }
  can(x: number, y: number, z0: number, z1: number, r: number, sides = 24) {
    this.prism(Array.from({ length: sides }, (_, i) => [x + r * Math.cos(i * 2 * Math.PI / sides), y + r * Math.sin(i * 2 * Math.PI / sides)]), z0, z1)
  }
  ball(r: number) {
    const at = (i: number, j: number): Point => {
      const up = Math.PI * i / 12, round = Math.PI * j / 12
      return [r * Math.sin(up) * Math.cos(round), r * Math.sin(up) * Math.sin(round), r * Math.cos(up)]
    }
    for (let i = 0; i < 12; i++) for (let j = 0; j < 24; j++) {
      if (i === 11) this.face(at(i, j), at(i + 1, j), at(i, j + 1))
      else this.face(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))
    }
  }
  /** A pointed flame, standing at x, y. */
  flame(x: number, y: number, r: number, high: number, sides = 6) {
    const at = (i: number): Point => [x + r * Math.cos(i * 2 * Math.PI / sides), y + r * Math.sin(i * 2 * Math.PI / sides), high * .22]
    for (let i = 0; i < sides; i++) {
      this.face(at(i), at(i + 1), [x, y, high])
      this.face(at(i + 1), at(i), [x, y, 0])
    }
  }
}
