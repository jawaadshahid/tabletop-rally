// What the Garden had on for last summer's final and has not today: bunting all along the road, and a banner over the finish.
import { CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageCourse } from '../garage/garage-physics.ts'

const high = 62, every = 6, hangs = 17        // units up, points of the road between poles, and how long a flag is
type Point = [number, number, number]

export function finalDay(app: AppBase, metres: number, course: GarageCourse, [from, to]: [number, number], { finish = true, off = 116, on = app.root as Entity } = {}) {
  const cloth = [0xc8202a, 0xfff1cf, 0x2f6fb0].map(() => [] as number[]), wood: number[] = [], dark: number[] = []
  const triangle = (to: number[], ...points: Point[]) => { for (const [x, y, z] of points) to.push(x * metres, z * metres, y * metres) }
  const quad = (to: number[], a: Point, b: Point, c: Point, d: Point) => { triangle(to, a, b, c); triangle(to, a, c, d) }
  const post = (x: number, y: number, z: number, top: number, wide = 1.6) => { quad(wood, [x - wide, y, z], [x + wide, y, z], [x + wide, y, z + top], [x - wide, y, z + top]); quad(wood, [x, y - wide, z], [x, y + wide, z], [x, y + wide, z + top], [x, y - wide, z + top]) }
  const beside = (sample: number, side: number): Point => { const { x, y, z, heading } = course.pose(sample); return [x - Math.sin(heading) * side, y + Math.cos(heading) * side, z] }
  for (const side of [-off, off]) for (let k = 0; k + every <= course.n; k += every) {
    if (k > from && k < to) continue
    const a = beside(k, side), b = beside(k + every, side)
    // Only out on the level lawn: not down in the ants' nest, nor up along the fence.
    if (a[2] < -2 || b[2] < -2 || a[2] > 60 || b[2] > 60 || Math.abs(a[2] - b[2]) > 12) continue
    post(a[0], a[1], a[2], high)
    const along = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + high - 18 * 4 * t * (1 - t) * .5]
    for (let i = 0; i < 5; i++) { const p = along((i + .12) / 5), q = along((i + .88) / 5); triangle(cloth[(i + k / every) % 3], p, q, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 - hangs]) }
  }
  // The finish: a chequered banner over the road.
  if (finish) {
    const left = beside(course.finishSample, 104), right = beside(course.finishSample, -104), mix = (t: number, z: number): Point => [left[0] + (right[0] - left[0]) * t, left[1] + (right[1] - left[1]) * t, left[2] + z]
    post(left[0], left[1], left[2], 122, 3)
    post(right[0], right[1], right[2], 122, 3)
    for (let i = 0; i < 16; i++) for (let row = 0; row < 3; row++) quad((i + row) % 2 ? dark : cloth[1], mix(i / 16, 84 + row * 12), mix((i + 1) / 16, 84 + row * 12), mix((i + 1) / 16, 96 + row * 12), mix(i / 16, 96 + row * 12))
  }

  const root = new Entity('Final day', app)
  for (const [points, colour] of [[cloth[0], 0xc8202a], [cloth[1], 0xfff1cf], [cloth[2], 0x2f6fb0], [wood, 0xd9c29a], [dark, 0x1b1712]] as [number[], number][]) {
    if (!points.length) continue
    const material = new StandardMaterial(), mesh = new Mesh(app.graphicsDevice)
    Object.assign(material, { useLighting: false, useSkybox: false, useFog: false, diffuse: new Color(0, 0, 0), emissive: new Color((colour >> 16 & 255) / 255, (colour >> 8 & 255) / 255, (colour & 255) / 255), cull: CULLFACE_NONE })
    material.update()
    mesh.setPositions(points)
    mesh.setNormals(points.map((_, i) => Number(i % 3 === 1)))
    mesh.setIndices(Array.from({ length: points.length / 3 }, (_, i) => i))
    mesh.update()
    const part = new Entity('Final day part', app)
    part.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false })
    root.addChild(part)
  }
  on.addChild(root)
}
