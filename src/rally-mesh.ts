import { Color, CULLFACE_NONE, Mesh as PCMesh, StandardMaterial } from 'playcanvas'
import type { GraphicsDevice } from 'playcanvas'
import { rallyCar } from '../art/rally-car.mjs'
import type { DeskMaterial } from './desk-drop-materials.ts'
type Point = readonly [number, number, number]
type Colour = readonly number[]
export const paint = (hex: number): Colour => [hex >> 16, hex >> 8 & 255, hex & 255].map(c => c / 255)
export class Mesh {
  readonly data: number[] = []
  readonly uv: number[] = []
  readonly alpha: number[] = []
  readonly normals: number[] = []
  constructor(private readonly texture?: DeskMaterial, private readonly worldLight = false, private readonly lit = false) {}

  triangle(a: Point, b: Point, c: Point, colour: Colour, alpha: readonly number[] = [255, 255, 255],
    vertexNormals?: readonly number[][]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const magnitude = Math.hypot(...normal) || 1
    const light = Math.abs((-.45 * normal[0] + .82 * normal[1] - .35 * normal[2]) / magnitude)
    const tint = [.53 + light * .52, .58 + light * .45, .66 + light * .31]
    const axes = normal.map(Math.abs)
    const face = axes.indexOf(Math.max(...axes))
    for (const [i, p] of [a, b, c].entries()) {
      const local = this.worldLight ? 1.02 + .12 * Math.cos((p[0] + p[2] * .8) / 600) : 1
      this.data.push(...p, ...(this.lit ? colour : colour.map((value, channel) => Math.min(1, value * tint[channel] * local))))
      this.alpha.push(alpha[i])
      if (this.lit) this.normals.push(...(vertexNormals?.[i] ?? normal.map(n => n / magnitude)))
      if (this.texture) {
        const u = face === 0 ? p[2] : p[0], v = face === 1 ? p[2] : p[1]
        this.uv.push(u / (this.texture === 'wood' ? 540 : 155), v / (this.texture === 'wood' ? 156 : 155))
      }
    }
  }

  quad(a: Point, b: Point, c: Point, d: Point, colour: Colour) {
    this.triangle(a, b, c, colour)
    this.triangle(a, c, d, colour)
  }

  feather(inner: readonly Point[], outer: readonly Point[], colour: Colour, alpha = 255) {
    for (let i = 0; i < inner.length; i++) {
      const next = (i + 1) % inner.length
      this.triangle(inner[i], inner[next], outer[next], colour, [alpha, alpha, 0])
      this.triangle(inner[i], outer[next], outer[i], colour, [alpha, 0, 0])
    }
  }

  block(x0: number, x1: number, y0: number, y1: number, base: number, top: number, colour: Colour, rise = 0) {
    const a: Point = [x0, top, y0], b: Point = [x1, top + rise, y0]
    const c: Point = [x1, top + rise, y1], d: Point = [x0, top, y1]
    const e: Point = [x0, base, y0], f: Point = [x1, base, y0]
    const g: Point = [x1, base, y1], h: Point = [x0, base, y1]
    this.quad(a, d, c, b, colour)
    this.quad(e, f, g, h, colour)
    this.quad(a, b, f, e, colour)
    this.quad(b, c, g, f, colour)
    this.quad(c, d, h, g, colour)
    this.quad(d, a, e, h, colour)
  }

}

export function shapedShadow(points: Point[], mesh = new Mesh(), blur = 2.4, alpha = 255, clip = (point: Point) => point) {
  const vertices = points.sort((a, b) => a[0] - b[0] || a[2] - b[2])
  const halfHull = (points: readonly Point[]) => {
    const result: Point[] = []
    for (const c of points) {
      while (result.length > 1) {
        const a = result[result.length - 2], b = result[result.length - 1]
        if ((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]) > 0) break
        result.pop()
      }
      result.push(c)
    }
    return result.slice(0, -1)
  }
  const outline = [...halfHull(vertices), ...halfHull(vertices.reverse())]
  const centre: Point = [outline.reduce((sum, p) => sum + p[0], 0) / outline.length,
    outline[0][1], outline.reduce((sum, p) => sum + p[2], 0) / outline.length]
  const outer = outline.map(([x, , z], i): Point => {
    const a = outline[(i + outline.length - 1) % outline.length], b = outline[(i + 1) % outline.length]
    const dx = b[2] - a[2], dz = a[0] - b[0]
    const length = Math.hypot(dx, dz) || 1
    return clip([x + dx / length * blur, centre[1], z + dz / length * blur])
  })
  const colour = paint(0x24201e)
  for (const [i, p] of outline.entries()) mesh.triangle(centre, p, outline[(i + 1) % outline.length], colour, [alpha, alpha, alpha])
  mesh.feather(outline, outer, colour, alpha)
  return mesh
}

export function rallyCarEnamel() {
  const enamel = new StandardMaterial()
  enamel.diffuseVertexColor = true
  enamel.diffuse = Color.WHITE
  enamel.specular = new Color(.20, .20, .19)
  enamel.gloss = .58
  enamel.cull = CULLFACE_NONE
  enamel.update()
  return enamel
}

export function rallyCarMesh(tint: number, slot: number) {
  const warm = (tint >> 16) > (tint & 255)
  const shape = slot < 2 ? (warm ? 'coupe-amber' : 'coupe-blue') : (slot === 2 ? 'coupe-amber' : 'coupe-blue')
  const mesh = new Mesh(undefined, false, true)
  const footprint: Point[] = []
  const normals = new Map<string, number[]>()
  const faces = rallyCar(shape, tint).map(([polygon, colour, panel]) => {
    const points = polygon.map(([x, y, z]): Point => [x, z, -y])
    const axis = panel === 'deck' ? 1 : 2
    const outward = axis === 1 ? 1 : Math.sign(points[0][2])
    if (panel) {
      // Average adjacent panel normals while keeping the wheel lip and body seams crisp.
      const face = [0, 0, 0]
      for (let i = 1; i + 1 < points.length; i++) {
        const n = carFaceNormal(points[0], points[i], points[i + 1])
        n.forEach((value, j) => { face[j] += value })
      }
      const magnitude = Math.hypot(...face) || 1
      const sign = Math.sign(face[axis] * outward) || 1
      for (const p of points) {
        const key = panel + ':' + p.join(',')
        const sum = normals.get(key) ?? [0, 0, 0]
        face.forEach((value, j) => { sum[j] += value * sign / magnitude })
        normals.set(key, sum)
      }
    }
    return { points, colour: paint(colour), panel, axis, outward }
  })
  for (const { points, colour, panel, axis, outward } of faces) {
    for (const [x, , z] of points) footprint.push([x, 0, z])
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]]
      const normal = carFaceNormal(a, b, c)
      const centre = a.map((n, j) => (n + b[j] + c[j]) / 3 - (j === 1 ? 5.5 : 0))
      // Sprite baking is two-sided. Point the normals out from the shell for real-time lighting.
      const direction = panel ? normal[axis] * outward : normal.reduce((dot, n, j) => dot + n * centre[j], 0)
      const triangle = direction < 0 ? [a, c, b] as const : [a, b, c] as const
      const smooth = panel ? triangle.map(p => {
        const n = normals.get(panel + ':' + p.join(','))!
        return n.map(value => value / (Math.hypot(...n) || 1))
      }) : undefined
      mesh.triangle(...triangle, colour, undefined, smooth)
    }
  }
  return { mesh, shadow: shapedShadow(footprint) }
}

function carFaceNormal(a: Point, b: Point, c: Point) {
  const u = b.map((n, j) => n - a[j]), v = c.map((n, j) => n - a[j])
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
}


export function uploadMesh(device: GraphicsDevice, data: Mesh, scale = 1) {
  const mesh = new PCMesh(device)
  const points: number[] = [], colours: number[] = []
  for (let i = 0; i < data.data.length; i += 6) {
    points.push(data.data[i] * scale, data.data[i+1] * scale, data.data[i+2] * scale)
    // The authored palette is sRGB. PlayCanvas expects linear vertex colours.
    const linear = data.data.slice(i + 3, i + 6).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
    colours.push(...linear.map(c => Math.round(c * 255)), data.alpha[i / 6])
  }
  mesh.setPositions(points)
  mesh.setColors32(colours)
  if (data.normals.length) mesh.setNormals(data.normals)
  if (data.uv.length) mesh.setUvs(0, data.uv)
  mesh.update()
  return mesh
}
