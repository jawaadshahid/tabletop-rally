import { AppBase, AppOptions, BLEND_NORMAL, CameraComponentSystem, Color, createGraphicsDevice,
  CULLFACE_NONE, DEVICETYPE_WEBGL2, Entity, LightComponentSystem, MeshInstance, PROJECTION_ORTHOGRAPHIC, PROJECTION_PERSPECTIVE,
  Quat, RenderComponentSystem, StandardMaterial, Vec3 } from 'playcanvas'
import type { PropPose } from './desk-drop-playtest-protocol.ts'

import { assets, lampShadowComponents, scene as deskArt, transform } from '../art/desk-drop-geometry.mjs'
import { Mesh as BaseMesh, paint, rallyCarMesh, rallyCarEnamel, shapedShadow, uploadMesh } from './rally-mesh.ts'
import { cameraPitch } from './isometric.ts'
import { deskCameraDistance, deskSharedView } from './desk-drop-camera.ts'
import { labSurface, laneWidth, surfaces, waypoints } from './desk-drop-lab-physics.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'
import { bridges, circuit, courseProps, decks, floorScale, heightScale, isLooseDeskAsset, looseDeskProps, propScale, ramp, soloSurface, soloTapeEdge } from './desk-drop-solo-physics.ts'
import { deskTexture } from './desk-drop-materials.ts'
import type { DeskMaterial } from './desk-drop-materials.ts'

type Point = readonly [number, number, number]
type Colour = readonly number[]
type Pose = { x: number; y: number; z: number; heading: number; pitch?: number; roll?: number }
export type LabDisplayCar = Pick<LabCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'>
type CameraStyle = { orbit: number; zoom: number }
class Mesh extends BaseMesh {
  prop(name: string, x: number, y: number, z: number, scale: number, heading = 0, body?: Colour) {
    const sin = Math.sin(heading), cos = Math.cos(heading)
    const point = ([a, b, c]: number[]): Point => [x + (a * cos - c * sin) * scale, z + b * scale, y + (a * sin + c * cos) * scale]
    for (const { p, color } of assets.get(name)!.faces) {
      const colour = body && color[0] > .6 && color[1] < .4 ? body : color
      this.triangle(point(p[0]), point(p[1]), point(p[2]), colour)
    }
  }
}

function deskShadow(mesh: Mesh, points: Point[], x: number, z: number, height: number, spread: number, alpha: number) {
  const deck = decks.find(d => height === d.height && x >= d.x0 && x <= d.x1 && z >= d.y0 && z <= d.y1)
  if (!deck) return
  const clip = ([x, y, z]: Point): Point => [
    Math.max(deck.x0, Math.min(deck.x1, x)), y, Math.max(deck.y0, Math.min(deck.y1, z)),
  ]
  const projection = points.map(([x, y, z]) => {
    const rise = y - height
    return clip([x + rise * .40, height + .29, z + rise * .27])
  })
  shapedShadow(projection, mesh, spread, alpha, clip)
  const sole = points.filter(([, y]) => y <= height + 4)
  if (sole.length > 2) shapedShadow(sole.map(([x, , z]) => clip([x, height + .27, z])), mesh, 5, 230, clip)
}

function propShadow({ asset }: typeof looseDeskProps[number]) {
  return shapedShadow(assets.get(asset)!.faces.flatMap(({ p }) => p.map(([x, , z]): Point => [
    x * propScale, 0, z * propScale,
  ])))
}

const surfacePaint = { oak: 0xbe875b, blue: 0x6b8791, sage: 0x7b8e72, ruler: 0xa9bab9, ramp: 0x31516a }

function sceneMesh() {
  const scene = new Mesh()
  scene.block(-1600, 2100, -1300, 1350, -10, -3, paint(0x4a403c))
  for (let x = -1590; x < 2100; x += 60) scene.block(x, x + 1.2, -1300, 1350, -3, -2, paint(0x403836))
  for (const surface of surfaces) {
    const { x0, x1, y0, y1, height, rise, kind } = surface
    const narrow = kind === 'ruler' || kind === 'ramp'
    scene.block(x0, x1, y0, y1, height - (narrow ? 3 : 14), height, paint(surfacePaint[kind]), rise)
    if (!narrow) {
      for (const x of [x0 + 22, x1 - 38]) for (const y of [y0 + 22, y1 - 38]) {
        scene.block(x, x + 16, y, y + 16, -3, height - 14, paint(surfacePaint[kind]))
      }
    }
  }
  for (let x = -61; x < 25; x += 5) {
    for (const y of [-55, 55]) {
      const end = y + Math.sign(y) * (x % 10 === -1 ? -8 : -4)
      scene.block(x, x + 1, Math.min(y, end), Math.max(y, end), 155, 155.2, paint(0x374b4f))
    }
  }
  for (const x of [421, 461, 501, 541]) {
    const z = labSurface(x, 0)!.height + .3
    scene.block(x, x + 4, -65, 65, z - 1, z, paint(0xe3c58c), 1.2)
  }
  for (const side of [-1, 1]) {
    const edges = waypoints.slice(0, 7).map(([x, y], i) => {
      const [px, py] = waypoints[Math.max(0, i - 1)], [nx, ny] = waypoints[i + 1]
      const incoming = Math.atan2(y - py, x - px), outgoing = Math.atan2(ny - y, nx - x)
      const heading = (incoming + outgoing) / 2
      const offset = side * laneWidth / (2 * Math.cos(outgoing - heading))
      return [x - Math.sin(heading) * offset, y + Math.cos(heading) * offset] as const
    })
    for (let i = 1; i < edges.length; i++) tape(scene, ...edges[i - 1], ...edges[i], 155.4)
  }
  for (const y of [-laneWidth / 2, laneWidth / 2]) {
    tape(scene, 25, y, 380, y, 155.4)
    tape(scene, 675, y, 1090, y, 125.4)
  }
  scene.prop('Felt-desk-mat', -380, -66, 155, 3.7, .1)
  scene.prop('Navy-hardback', -394, -57, 156, 3.9, .21)
  scene.prop('Ruled-notepad', -406, 219, 155, 3.5, -.22)
  scene.prop('Desk-lamp', -167, 192, 155, 4, .3)
  scene.prop('Open-ring-binder', 224, -151, 155, 4.4, .12)
  scene.prop('Red-pencil', 223, 147, 155, 5.3, -.55)
  scene.prop('Oxide-hardback', 919, -140, 125, 3.6, -.25)
  scene.prop('Ruled-notepad', 902, 156, 125, 3.5, -.18)
  return scene
}

function tape(mesh: Mesh, x0: number, y0: number, x1: number, y1: number, z: number) {
  const dx = x1 - x0, dy = y1 - y0, length = Math.hypot(dx, dy)
  const t = Math.ceil(length / 58)
  const ox = -dy / length * 1.6, oy = dx / length * 1.6
  for (let i = 0; i < t; i++) {
    const start = (i + .04) / t, end = (i + .96) / t
    const ax = x0 + dx * start, ay = y0 + dy * start, bx = x0 + dx * end, by = y0 + dy * end
    mesh.quad([ax - ox, z, ay - oy], [bx - ox, z, by - oy],
      [bx + ox, z, by + oy], [ax + ox, z, ay + oy], paint(i % 3 === 0 ? 0xd8bb87 : 0xf2d9a4))
  }
}

function bridgeProps(mesh: Mesh, textureMesh: (kind: DeskMaterial) => Mesh) {
  const styles = [
    { top: 0xb88d63, edge: 0x947052, detail: 0x73888a }, // clipboard
    { top: 0xd9cda7, edge: 0x58705d, detail: 0xb0a47e }, // graph notebook
    { top: 0x67798f, edge: 0x414f62, detail: 0xc1a46d }, // document portfolio
  ]
  bridges.forEach((b, i) => {
    const { top, edge, detail } = styles[i]
    const half = b.width / 2
    const point = (along: number, cross: number, lift = 0): Point => [
      b.x + b.dx * along - b.dy * cross, b.height + b.slope * along + lift,
      b.y + b.dy * along + b.dx * cross,
    ]
    textureMesh((['wood', 'paper', 'canvas'] as const)[i])
      .quad(point(0, -half), point(b.run, -half), point(b.run, half), point(0, half), paint(top))
    for (const side of [-half, half]) {
      mesh.quad(point(0, side), point(b.run, side), point(b.run, side, -11), point(0, side, -11), paint(edge))
      const accent = Math.sign(side) * (half - 4)
      mesh.quad(point(3, accent, .55), point(b.run - 3, accent, .55),
        point(b.run - 3, accent - Math.sign(side) * 2, .55), point(3, accent - Math.sign(side) * 2, .55), paint(detail))
    }
    if (i === 0) {
      // The spring clip wraps the long edge, clear of both driving approaches.
      const steel = paint(0xc1cecf), recess = paint(0x536668)
      const inner = half, outer = half + 18
      mesh.quad(point(17, inner, 3), point(65, inner, 3), point(58, outer, 9), point(23, outer, 9), steel)
      mesh.quad(point(23, outer, 9), point(58, outer, 9), point(58, outer, -6), point(23, outer, -6), recess)
      mesh.quad(point(23, outer, 9), point(23, outer, -6), point(17, inner, -6), point(17, inner, 3), steel)
      mesh.quad(point(58, outer, 9), point(65, inner, 3), point(65, inner, -6), point(58, outer, -6), steel)
      mesh.quad(point(28, half + 10, 6.8), point(51, half + 10, 6.8),
        point(51, half + 14, 8.2), point(28, half + 14, 8.2), recess)
    }
    if (i === 1) for (let line = 18; line < b.run - 12; line += 19) {
      mesh.quad(point(line, -half + 8, .5), point(line + 1.3, -half + 8, .5),
        point(line + 1.3, half - 8, .5), point(line, half - 8, .5), paint(detail))
    }
    if (i === 1) for (let cross = -half + 15; cross < half - 10; cross += 19) {
      mesh.quad(point(10, cross, .56), point(b.run - 10, cross, .56),
        point(b.run - 10, cross + .8, .56), point(10, cross + .8, .56), paint(detail))
    }
    if (i === 2) {
      const tab = b.run * .57
      for (const side of [-1, 1]) {
        const spine = side * (half - 6)
        const thread = paint(0xbfb5a4)
        for (let stitch = 7; stitch < b.run - 10; stitch += 10) {
          mesh.quad(point(stitch, spine, .46), point(stitch + 5.5, spine, .46),
            point(stitch + 6.5, spine + side * 1.5, .46), point(stitch + 1, spine + side * 1.5, .46), thread)
        }
      }
      mesh.quad(point(8, -half + 11, .4), point(b.run - 8, -half + 11, .4),
        point(b.run - 8, -half + 16, .4), point(8, -half + 16, .4), paint(0x515f75))
      mesh.quad(point(tab, -half + 8, .55), point(tab + 24, -half + 8, .55),
        point(tab + 24, -half + 23, .55), point(tab, -half + 23, .55), paint(0xe6d8bb))
      // A dark fold under the panel and a contrasting edge make the envelope shape legible at race zoom.
      mesh.quad(point(14, half - 9, .62), point(b.run - 14, half - 9, .62),
        point(b.run * .74, half - 35, .62), point(b.run * .26, half - 35, .62), paint(0x414e61))
      mesh.quad(point(14, half - 9, .84), point(b.run - 14, half - 9, .84),
        point(b.run * .74, half - 31, .84), point(b.run * .26, half - 31, .84), paint(0x8b97a9))
      mesh.quad(point(b.run * .26, half - 28, 1), point(b.run * .74, half - 28, 1),
        point(b.run * .74, half - 30, 1), point(b.run * .26, half - 30, 1), paint(0xc1b49d))
      mesh.quad(point(tab - 7, half - 16, 1.25), point(tab + 9, half - 16, 1.25),
        point(tab + 9, half - 40, 1.25), point(tab - 7, half - 40, 1.25), paint(0xc6a77b))
      const snap = tab + 1
      mesh.quad(point(snap - 4, half - 31, 1.5), point(snap, half - 26, 1.5),
        point(snap + 4, half - 31, 1.5), point(snap, half - 36, 1.5), paint(0xe5d6b0))
    }
  })
}

// Lay one strip per straight. Overlap the ends at bends, then trim to the
// desktop so tape never spans an air gap or hangs over a desk edge.
function maskingTape(mesh: Mesh) {
  type XY = { x: number; y: number }
  function clip(polygon: XY[], axis: keyof XY, limit: number, sign: number) {
    const result: XY[] = []
    for (const [i, current] of polygon.entries()) {
      const previous = polygon.at(i - 1)!
      const inside = (current[axis] - limit) * sign >= 0
      if (inside !== ((previous[axis] - limit) * sign >= 0)) {
        const t = (limit - previous[axis]) / (current[axis] - previous[axis])
        result.push({ x: previous.x + t * (current.x - previous.x), y: previous.y + t * (current.y - previous.y) })
      }
      if (inside) result.push(current)
    }
    return result
  }
  const half = 6.5
  const colour = paint(0xe7c993)
  for (const side of [-1, 1] as const) {
    const edge = soloTapeEdge(side).map((p, i) => {
      const centre = circuit.points[i]
      const deck = decks.find(d => centre.x >= d.x0 && centre.x <= d.x1 && centre.y >= d.y0 && centre.y <= d.y1)
      if (!deck) return p
      // Keep the outer tape on the tabletop around the tight perimeter bends.
      return {
        x: Math.max(deck.x0 + half, Math.min(deck.x1 - half, p.x)),
        y: Math.max(deck.y0 + half, Math.min(deck.y1 - half, p.y)),
      }
    })
    for (const [i, a] of edge.entries()) {
      const b = edge[(i + 1) % edge.length]
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      if (length < 1) continue
      const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length
      const at = (along: number, across: number) => ({
        x: a.x + along * dx - across * dy,
        y: a.y + along * dy + across * dx,
      })
      const strip = [at(-half, -half), at(-half, half), at(length + half, half), at(length + half, -half)]
      for (const deck of decks) {
        let polygon = clip(strip, 'x', deck.x0, 1)
        polygon = clip(polygon, 'x', deck.x1, -1)
        polygon = clip(polygon, 'y', deck.y0, 1)
        polygon = clip(polygon, 'y', deck.y1, -1)
        // The cutting mats rise just over one unit above the desk surface.
        const points = polygon.map(({ x, y }): Point => [x, deck.height + 1.35, y])
        for (let j = 2; j < points.length; j++) mesh.triangle(points[0], points[j-1], points[j], colour)
      }
    }
  }
}

function circuitMesh() {
  const mesh = new Mesh(undefined, true)
  const propShadows = new Mesh()
  const furniture = new Mesh(undefined, false, true)
  const cloth = new Mesh('canvas', false, true)
  const textures = new Map<DeskMaterial, Mesh>()
  const textureMesh = (kind: DeskMaterial) => {
    let target = textures.get(kind)
    if (!target) {
      target = new Mesh(kind, true)
      textures.set(kind, target)
    }
    return target
  }
  const surfaces: Partial<Record<string, DeskMaterial>> = {
    'Room-shell': 'wood', 'Desk-A': 'wood', 'Desk-B': 'laminate', 'Desk-C': 'paint', 'Desk-D': 'wood',
    'Felt-desk-mat': 'felt', 'Landing-cutting-mat': 'felt',
  }
  for (const prop of deskArt) {
    const { asset, extras } = prop
    if (isLooseDeskAsset(asset) || extras.role === 'scale only' || extras.role === 'visual route markings' || extras.role === 'drivable bridge' ||
        asset === 'Start-tape' || asset === 'Launch-book-ramp' || asset === 'Landing-taper') continue
    const scenery = extras.role === 'drive surface' || extras.role === 'context'
    const point = (vertex: number[]): Point => {
      const [x, y, z] = transform(vertex, prop)
      if (scenery) return [x * floorScale, y * heightScale, z * floorScale]
      return [prop.x * floorScale + (x - prop.x) * propScale,
        prop.y * heightScale + (y - prop.y) * propScale, prop.z * floorScale + (z - prop.z) * propScale]
    }
    const finish = surfaces[asset]
    const target = finish ? textureMesh(finish) : furniture
    const faces = assets.get(asset)!.faces
    for (const { p, color } of faces) target.triangle(point(p[0]), point(p[1]), point(p[2]), color)
    if (asset === 'Desk-lamp') {
      for (const [index, part] of lampShadowComponents.entries()) {
        deskShadow(propShadows, part.flatMap(({ p }) => p.map(point)), prop.x * floorScale,
          prop.z * floorScale, prop.y * heightScale, [3, 5, 7, 12][index], [230, 180, 165, 210][index])
      }
    } else if (!scenery) {
      deskShadow(propShadows, faces.flatMap(({ p }) => p.map(point)), prop.x * floorScale,
        prop.z * floorScale, prop.y * heightScale, 8, 200)
    }
  }
  bridgeProps(mesh, textureMesh)
  const draftingSurface = decks.find(deck => deck.id === 'B')!
  const gridX = [46 * floorScale, 87 * floorScale]
  const gridY = [-82 * floorScale, -69 * floorScale]
  const gridHeight = draftingSurface.height + .16
  const graphite = paint(0x759da2)
  mesh.block(gridX[0], gridX[1], gridY[0], gridY[1], draftingSurface.height, gridHeight, paint(0x395b68))
  for (let x = gridX[0] + 12; x < gridX[1] - 6; x += 24) {
    mesh.quad([x, gridHeight + .18, gridY[0] + 5], [x + 1, gridHeight + .18, gridY[0] + 5],
      [x + 1, gridHeight + .18, gridY[1] - 5], [x, gridHeight + .18, gridY[1] - 5], graphite)
  }
  for (let y = gridY[0] + 12; y < gridY[1] - 6; y += 24) {
    mesh.quad([gridX[0] + 5, gridHeight + .24, y], [gridX[1] - 5, gridHeight + .24, y],
      [gridX[1] - 5, gridHeight + .24, y + 1], [gridX[0] + 5, gridHeight + .24, y + 1], graphite)
  }
  for (const prop of courseProps) {
    const target = prop.kind === 'book stack' || prop.kind === 'drafting sketchbook' || prop.kind === 'drafting folder' ? furniture : cloth
    const start = target.data.length
    drawCourseProp(target, prop)
    const points: Point[] = []
    for (let i = start; i < target.data.length; i += 6) points.push([target.data[i], target.data[i + 1], target.data[i + 2]])
    deskShadow(propShadows, points, prop.x, prop.y, prop.height, 8, 205)
  }
  const { x0, x1, y0, y1, height, rise } = ramp
  const a: Point = [x0, height, y0], b: Point = [x1, height, y0]
  const c: Point = [x1, height + rise, y1], d: Point = [x0, height + rise, y1]
  const e: Point = [x0, height, y1], f: Point = [x1, height, y1]
  const navy = paint(surfacePaint.ramp)
  textureMesh('canvas').quad(a, b, c, d, navy)
  textureMesh('canvas').quad(d, c, f, e, navy)
  mesh.triangle(a, d, e, navy)
  mesh.triangle(b, f, c, navy)
  for (let i = 1; i <= 4; i++) {
    const y = y0 + (y1 - y0) * i / 5
    const h = (z: number) => soloSurface((x0 + x1) / 2, z)!.height + .4
    mesh.quad([x0 + 15, h(y), y], [x1 - 15, h(y), y],
      [x1 - 15, h(y + 3), y + 3], [x0 + 15, h(y + 3), y + 3], paint(0xe3c58c))
  }
  const launch = (x: number, y: number): Point => [x, height + rise * (y - y0) / (y1 - y0) + .55, y]
  const middle = (x0 + x1) / 2
  for (const offset of [-49, 0, 49]) {
    const x = middle + offset
    mesh.quad(launch(x - 20, y1 - 18), launch(x, y1 - 5), launch(x, y1 - 11), launch(x - 20, y1 - 24), paint(0xeab963))
    mesh.quad(launch(x, y1 - 5), launch(x + 20, y1 - 18), launch(x + 20, y1 - 24), launch(x, y1 - 11), paint(0xeab963))
  }
  const half = circuit.widthAt(0)
  maskingTape(textureMesh('paper'))
  const finish = circuit.finish
  for (let row = 0; row < 2; row++) for (let col = 0; col < 12; col++) {
    if ((row + col) % 2) continue
    const x = finish.x - half + col * half / 6, y = finish.y + row * 8
    const top = soloSurface(x, y)?.height
    if (top !== undefined) mesh.block(x, x + half / 6 - .6, y, y + 7.5, top + .45, top + .55, paint(0xf0daa5))
  }
  return { mesh, textures, furniture, cloth, propShadows }
}

function roomShadows(soft: boolean) {
  const mesh = new Mesh()
  const colour = paint(0x22221e)
  const footprint = (point: (x: number, y: number) => Point, x0: number, x1: number,
    y0: number, y1: number, spread: number) => {
    const corners = (edge: number) => {
      return [point(x0 - edge, y0 - edge), point(x1 + edge, y0 - edge),
        point(x1 + edge, y1 + edge), point(x0 - edge, y1 + edge)] as const
    }
    const inner = corners(0)
    mesh.quad(...inner, colour)
    if (soft) mesh.feather([...inner], [...corners(spread)], colour)
  }
  for (const { x0, x1, y0, y1, height } of decks) {
    const dx = height * .40, dy = height * .27, z = soft ? .8 : 1
    footprint((x, y) => [x + dx, z, y + dy], x0, x1, y0, y1, 47)
    if (soft) {
      // The feet touch the floor underneath the elevated desktop shadow.
      const inset = 7 * floorScale
      for (const x of [x0 + inset, x1 - inset]) for (const y of [y0 + inset, y1 - inset]) {
        footprint((a, b) => [x + a, .7, y + b], -20, 20, -20, 20, 11)
      }
    }
  }
  for (const b of bridges) {
    const half = b.width / 2
    const point = (along: number, cross: number): Point => {
      const height = b.height + along * b.slope
      return [b.x + b.dx * along - b.dy * cross + height * .40, soft ? .75 : .95,
        b.y + b.dy * along + b.dx * cross + height * .27]
    }
    footprint(point, 0, b.run, -half, half, 28)
  }
  return mesh
}

function drawTrayRuler(mesh: Mesh, x: number, y: number, base: number) {
  const width = 7, end = 43, top = base + 2.4
  const metal = paint(0xbfc8c2), ink = paint(0x344246)
  const surface = (left: number, right: number, from: number, to: number, colour: Colour) =>
    mesh.quad([x + left, top, y + from], [x + left, top, y + to],
      [x + right, top, y + to], [x + right, top, y + from], colour)
  // The markings share the top face with the metal, without overlapping it.
  let start = -end
  for (let i = 1; i <= 15; i++) {
    const mark = -end + i * 5.35
    const right = i % 5 === 0 ? -1 : -3
    surface(-width, width, start, mark, metal)
    surface(-width, right, mark, mark + .8, ink)
    surface(right, width, mark, mark + .8, metal)
    start = mark + .8
  }
  surface(-width, width, start, end, metal)
  const edge = paint(0x899793)
  for (const sign of [-1, 1]) {
    mesh.quad([x + width * sign, base, y - end], [x + width * sign, top, y - end],
      [x + width * sign, top, y + end], [x + width * sign, base, y + end], edge)
    mesh.quad([x - width, base, y + end * sign], [x + width, base, y + end * sign],
      [x + width, top, y + end * sign], [x - width, top, y + end * sign], edge)
  }
}

function drawCourseProp(mesh: Mesh, prop: typeof courseProps[number]) {
  const { x, y, height, halfWidth: w, halfDepth: d, top } = prop
  const block = (inset: number, base: number, top: number, colour: number) =>
    mesh.block(x - w + inset, x + w - inset, y - d + inset, y + d - inset, height + base, height + top, paint(colour))
  if (prop.kind === 'drafting case') {
    // A long hinged metal case with brass clasps and a recessed handle.
    block(2, 0, top - 13, 0x263942)
    block(0, top - 13, top - 10, 0xbfa878)
    block(0, top - 10, top - 2, 0x365964)
    block(6, top - 2, top, 0x49727a)
    for (const offset of [-.72, .72]) {
      const along = y + offset * d
      mesh.block(x-w, x-w+16, along-11, along+11, height+top-14, height+top+2, paint(0xe4bb74))
      mesh.block(x-w+8, x+w-8, along-2, along+2, height+top, height+top+2, paint(0x28434d))
    }
    for (const side of [-1, 1]) {
      const end = y + side * 34
      mesh.block(x-9, x+9, end-6, end+6, height+top, height+top+8, paint(0xb1986a))
    }
    mesh.block(x-7, x+7, y-34, y+34, height+top+6, height+top+13, paint(0x252e32))
    return
  }
  if (prop.kind === 'sorting organiser' || prop.kind === 'pen compartment') {
    const base = height + top - 17
    const cedar = paint(0xae6541)
    block(0, 0, top - 17, 0x82422e)
    block(7, top - 17, top - 16, 0x512e25)
    for (const side of [-1, 1]) {
      const edge = x + side * (w - 4), end = y + side * (d - 4)
      mesh.block(edge-4, edge+4, y-d, y+d, base, height+top, cedar)
      mesh.block(x-w+8, x+w-8, end-4, end+4, base, height+top, cedar)
    }
    if (prop.kind === 'pen compartment') {
      for (const [i, colour] of [0x28586a, 0xe4b242, 0xa7312e, 0x314047].entries()) {
        const cx = x - 27 + i * 18, start = y - d + 20 + (i%3)*13
        mesh.block(cx-6, cx+6, start, start+256, base+1, base+13, paint(colour))
        mesh.block(cx-6, cx+6, start+256, start+295, base+1, base+13, paint(0xece0be))
      }
    } else {
      mesh.block(x-4, x+4, y-d+8, y+d-8, base, height+top, cedar)
      for (const side of [-1, 1]) {
        const cx = x + side * w/2
        for (const [i, colour] of [0xc3b28f, 0xe8dab8, 0xffedc7].entries()) {
          mesh.block(cx-60+i*2, cx+58+i*2, y-115+i*4, y+105+i*4, base+1+i*4, base+5+i*4, paint(colour))
        }
        for (let i=0; i<7; i++) {
          const line = y-59+i*19
          mesh.block(cx-40, cx+44, line, line+1.6, base+13, base+13.3, paint(0xb9b397))
        }
        mesh.block(cx-27, cx+27, y-117, y-87, base+13, base+14, paint(side<0 ? 0x367579 : 0xc78a42))
      }
    }
    return
  }
  if (prop.kind === 'book stack') {
    block(0, 0, 4, 0x963c30)
    block(3, 4, 20, 0xd6bb96)
    block(0, 20, 23, 0x963c30)
    block(4, 23, 27, 0x334f6b)
    block(8, 27, 45, 0xeee1bd)
    block(4, 45, 49, 0x334f6b)
    block(13, 49, 63, 0x445e50)
    mesh.block(x - 13, x + 13, y - 11, y + 11, height + 63, height + 63.4, paint(0xe6d1a8))
    return
  }
  if (prop.kind === 'drafting sketchbook') {
    block(0, 0, 4, 0x36595b)
    block(2, 4, 19, 0xd8cfb9)
    const left = x - w, right = x + w, front = y - d, seam = front + 7
    const cap = height + top, low = height + 4, cover = height + 19
    const spine = paint(0x294844)
    mesh.block(left, right, seam, y + d, cover, cap, paint(0x416c68))
    mesh.quad([left, cap, front], [left, cap, seam], [right, cap, seam], [right, cap, front], spine)
    mesh.quad([left, cap, front], [right, cap, front], [right, low, front], [left, low, front], spine)
    mesh.quad([left, cap, seam], [left, cap, front], [left, low, front], [left, low, seam], spine)
    mesh.quad([right, cap, front], [right, cap, seam], [right, low, seam], [right, low, front], spine)
    mesh.quad([right, cover, seam], [left, cover, seam], [left, low, seam], [right, low, seam], spine)
    mesh.block(x - 26, x + 30, y - 13, y + 13, height + top, height + top + .75, paint(0xd8cda8))
    for (let ring = x - w + 8; ring < x + w - 6; ring += 12) {
      mesh.block(ring, ring + 2.6, y - d + 1, y - d + 9, height + top, height + top + 2.5, paint(0xa9b4ad))
    }
    return
  }
  if (prop.kind === 'drafting folder') {
    block(0, 0, 3, 0x673e39)
    block(2, 3, top - 3, 0xcabd9b)
    block(0, top - 3, top, 0x94574a)
    mesh.block(x + w - 33, x + w - 12, y - d + 3, y - d + 11, height + top, height + top + .6, paint(0xd4bc91))
    return
  }
  if (prop.kind === 'writing supply box' || prop.kind === 'instrument case' ||
      prop.kind === 'sorting bin' || prop.kind === 'archive box') {
    const colours = {
      'writing supply box': [0x7f4937, 0xb3714e],
      'instrument case': [0x334952, 0x58777b],
      'sorting bin': [0x888460, 0xaaa481],
      'archive box': [0x655343, 0x8a745d],
    }
    const [body, lid] = colours[prop.kind]
    block(2, 0, top - 8, body)
    if (prop.kind === 'sorting bin') {
      block(9, top - 8, top - 7.4, 0x686b50)
      for (const side of [-1, 1]) {
        const wall = x + side * (w - 5)
        const end = y + side * (d - 5)
        mesh.block(wall - 5, wall + 5, y - d, y + d, height + top - 8, height + top, paint(lid))
        mesh.block(x - w + 10, x + w - 10, end - 5, end + 5, height + top - 8, height + top, paint(lid))
      }
      for (const divider of [-d / 3, d / 3]) {
        const z = y + divider
        mesh.block(x - w + 10, x + w - 10, z - 2, z + 2, height + top - 7.4, height + top - 2, paint(lid))
      }
      return
    }
    block(0, top - 8, top, lid)
    if (prop.kind === 'archive box') {
      mesh.block(x - w + 15, x + w - 15, y - d + 10, y + d - 8, height + top, height + top + 3, paint(0xb5a081))
      mesh.block(x - 19, x + 19, y + d - 6, y + d - 1, height + top, height + top + 2.5, paint(0x40362e))
    } else {
      for (const latch of [-d * .57, d * .57]) {
        mesh.block(x - w + 1, x - w + 8, y + latch - 5, y + latch + 5,
          height + top, height + top + 3, paint(0xc2ab81))
      }
    }
    for (const side of [-1, 1]) {
      const trim = x + side * (w - 5)
      mesh.block(trim - 1.2, trim + 1.2, y - d + 5, y + d - 5,
        height + top, height + top + .4, paint(body))
    }
    return
  }
  const skin = prop.kind === 'pencil case' ? 0x3b655e : prop.kind === 'drafting rack' ? 0x455a67 : 0x79574c
  block(0, 0, 8, skin)
  for (const side of [-1, 1]) {
    const dx = x + side * (w - 4), dy = y + side * (d - 4)
    mesh.block(dx - 4, dx + 4, y - d, y + d, height + 7, height + top, paint(skin))
    mesh.block(x - w + 8, x + w - 8, dy - 4, dy + 4, height + 7, height + top, paint(skin))
  }
  if (prop.kind === 'pencil case') {
    for (const side of [-1, 1]) {
      const seam = y + side * (d - 4)
      mesh.block(x - w + 12, x + w - 12, seam - 1, seam + 1, height + 18, height + 18.7, paint(0xb7a67b))
    }
    mesh.prop('Red-pencil', x, y - 6, height + 8, 5, Math.PI / 2)
    mesh.prop('Graphite-pencil', x, y + 9, height + 8, 5, Math.PI / 2)
  } else if (prop.kind === 'drafting rack') {
    drawTrayRuler(mesh, x - 9, y - 3, height + 8)
    mesh.prop('Red-pencil', x + 10, y + 3, height + 8, 5)
  } else {
    for (const [i, colour] of [0xd4b988, 0xd28f62, 0xc4c9a8, 0xe1cda4].entries()) {
      const card = y + (i - 1.5) * 25
      mesh.block(x - w + 9, x + w - 9, card - 8, card + 8, height + 8, height + 13 + i, paint(colour))
      mesh.block(x + 4, x + 17, card - 8, card - 3, height + 13 + i, height + 13.6 + i, paint(0xece1c3))
    }
  }
}

export async function labRenderer(canvas: HTMLCanvasElement, sceneType: 'lab' | 'circuit' = 'lab',
  colours = [0xefa74a, 0x65c7ff]) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new AppBase(canvas)
  const options = new AppOptions()
  options.graphicsDevice = device
  options.componentSystems = [CameraComponentSystem, RenderComponentSystem, LightComponentSystem]
  app.init(options)
  const camera = new Entity('Desk Drop camera', app)
  const perspective = sceneType === 'circuit'
  if (perspective) {
    app.scene.ambientLight = new Color(.48, .50, .54)
    const light = (name: string, colour: Color, intensity: number, direction: Vec3) => {
      const node = new Entity(name, app)
      node.setRotation(new Quat().setFromDirections(Vec3.UP, direction.normalize()))
      node.addComponent('light', { type: 'directional', color: colour, intensity, castShadows: false })
      app.root.addChild(node)
    }
    light('Warm desk light', new Color(1, .89, .73), 1.12, new Vec3(-.40, 1, -.27))
    light('Cool room fill', new Color(.75, .87, 1), .48, new Vec3(.58, .38, .49))
  }
  const cameraDistance = perspective ? deskCameraDistance : 2100
  camera.addComponent('camera', { projection: perspective ? PROJECTION_PERSPECTIVE : PROJECTION_ORTHOGRAPHIC,
    nearClip: 15, farClip: 4500, clearColor: new Color(.12, .16, .17) })
  app.root.addChild(camera)
  const material = new StandardMaterial()
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveVertexColor = true
  material.useLighting = false
  material.cull = CULLFACE_NONE
  material.update()
  const satin = new StandardMaterial()
  satin.diffuseVertexColor = true
  satin.diffuse = Color.WHITE
  satin.specular = new Color(.21, .21, .20)
  satin.gloss = .42
  satin.cull = CULLFACE_NONE
  satin.update()
  const enamel = rallyCarEnamel()

  function model(name: string, data: BaseMesh, style = material) {
    const mesh = uploadMesh(device, data)
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, style)] })
    app.root.addChild(node)
    return node
  }
  const surfaceAt = sceneType === 'circuit' ? soloSurface : labSurface
  let furnitureShadows: Mesh | undefined
  if (perspective) {
    const { mesh, textures, furniture, cloth, propShadows } = circuitMesh()
    furnitureShadows = propShadows
    model('Furniture details', mesh)
    for (const [kind, data] of textures) {
      const style = material.clone()
      style.emissiveMap = deskTexture(device, kind)
      style.update()
      model('Desk Drop ' + kind, data, style)
    }
    const fabric = satin.clone()
    fabric.diffuseMap = deskTexture(device, 'canvas')
    fabric.specular = new Color(.1, .1, .1)
    fabric.update()
    model('Lit stationery', furniture, satin)
    model('Fabric cases and trays', cloth, fabric)
  } else model('Furniture and floor', sceneMesh())
  const looseModels = perspective ? looseDeskProps.map(({ asset }) => {
    const mesh = new Mesh(undefined, false, true)
    mesh.prop(asset, 0, 0, 0, propScale)
    return model(asset, mesh, asset === 'Loose-steel-ruler' ? enamel : satin)
  }) : []
  const rally = perspective ? colours.map(rallyCarMesh) : undefined
  const cars = colours.map((tint, i) => {
    if (rally) return model('Driver ' + (i + 1), rally[i].mesh, enamel)
    const mesh = new Mesh()
    mesh.prop('Toy-car-scale-reference', 0, 0, 0, 5.35, Math.PI / 2, paint(tint))
    return model('Driver ' + (i + 1), mesh)
  })
  const bookShape = new Mesh()
  bookShape.block(-24, 24, -16, 16, -5, 5, paint(0xae5751))
  bookShape.block(-22, 22, -14, 14, -3, 3, paint(0xefdfb8))
  bookShape.block(-10, 10, -5, 5, 5, 5.15, paint(0xeed8ae))
  const book = model('Movable book', bookShape)
  const shadow = new Mesh()
  for (let i = 0; i < 24; i++) {
    const rim = (n: number): Point => [21 * Math.cos(n * Math.PI / 12), 0, 12 * Math.sin(n * Math.PI / 12)]
    shadow.triangle([0, 0, 0], rim(i), rim(i + 1), paint(0x14191a))
  }
  const shade = material.clone()
  shade.opacity = .44
  shade.depthWrite = false
  shade.blendType = BLEND_NORMAL
  shade.update()
  const contactShade = shade.clone()
  contactShade.opacity = .43
  contactShade.opacityVertexColor = true
  contactShade.opacityVertexColorChannel = 'a'
  contactShade.update()
  if (furnitureShadows) model('Static prop contact and cast shadows', furnitureShadows, contactShade)
  const shadows = cars.map((_, i) => model('Shadow ' + i, rally?.[i].shadow ?? shadow, rally ? contactShade : shade))
  const looseShadows = perspective ? looseDeskProps.map(prop => model(prop.asset + ' shadow', propShadow(prop), contactShade)) : []
  if (perspective) {
    for (const soft of [true, false]) {
      const roomShade = shade.clone()
      roomShade.opacity = soft ? .21 : .18
      roomShade.opacityVertexColor = soft
      roomShade.opacityVertexColorChannel = 'a'
      roomShade.update()
      model(soft ? 'Room shadow penumbra' : 'Room contact shadows', roomShadows(soft), roomShade)
    }
  }
  const yaw = new Quat(), pitch = new Quat(), roll = new Quat()
  const deg = 180 / Math.PI
  function place(entity: Entity, pose: Pose) {
    entity.setPosition(pose.x, pose.z, pose.y)
    yaw.setFromAxisAngle(Vec3.UP, -pose.heading * deg)
    pitch.setFromAxisAngle(Vec3.FORWARD, -(pose.pitch ?? 0) * deg)
    roll.setFromAxisAngle(Vec3.RIGHT, (pose.roll ?? 0) * deg)
    entity.setRotation(yaw.mul(pitch).mul(roll))
  }
  const cameraOffset = new Vec3()
  const centre = new Vec3(), eye = new Vec3()
  const marker = new Vec3(), markerScreen = new Vec3()
  let width = 0, height = 0, halfHeight = 0
  let shared = false
  function resize() {
    // setResolution accepts physical pixels. resizeCanvas applies a second pixel ratio.
    const density = Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2)
    width = Math.round(canvas.clientWidth * density)
    height = Math.round(canvas.clientHeight * density)
    if (!width || !height) return
    if (canvas.width !== width || canvas.height !== height) device.setResolution(width, height)
    halfHeight = shared ? deskSharedView.height / 2 : Math.min(455 * height / width, 650 / 1.5)
    camera.camera!.orthoHeight = halfHeight
    if (perspective) camera.camera!.fov = 2 * Math.atan(halfHeight / cameraDistance) * deg
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  return (view: { x: number; y: number; z: number }, drivers: (LabDisplayCar | undefined)[], prop?: PropPose,
    loose?: readonly { x: number; y: number; height: number; heading: number; fallen: boolean }[], sharedView = false,
    cameraStyle?: CameraStyle, markerCar?: LabDisplayCar) => {
    if (shared !== sharedView) {
      shared = sharedView
      resize()
    }
    if (!width || !height) return
    const azimuth = Math.PI / 4 + (cameraStyle?.orbit ?? 0)
    cameraOffset.set(Math.cos(cameraPitch) * Math.cos(azimuth), Math.sin(cameraPitch),
      Math.cos(cameraPitch) * Math.sin(azimuth)).mulScalar(cameraDistance)
    if (perspective) camera.camera!.fov = 2 * Math.atan(halfHeight / (cameraDistance * (cameraStyle?.zoom ?? 1))) * deg
    centre.set(view.x, view.z, view.y)
    camera.setPosition(eye.add2(centre, cameraOffset))
    camera.lookAt(centre)
    for (const [i, car] of drivers.entries()) {
      if (!car) continue
      const surface = surfaceAt(car.x, car.y)
      const above = surface && car.z + .5 >= surface.height
      const grade = !above ? 0 : 'slope' in surface ? surface.slope
        : surface.riseX * Math.cos(car.heading) + surface.riseY * Math.sin(car.heading)
      const lift = above ? Math.max(0, car.z - surface.height) : 0
      const stretch = 1 + Math.min(.45, lift / 180)
      shadows[i].setLocalScale(stretch, 1, stretch)
      place(shadows[i], { ...car, x: car.x + Math.min(22, lift * .18), y: car.y + Math.min(15, lift * .12),
        z: above ? surface.height + .42 : .1, pitch: Math.atan(grade), roll: 0 })
      place(cars[i], car)
    }
    for (const [i, car] of cars.entries()) car.enabled = shadows[i].enabled = !!drivers[i]
    book.enabled = !!prop
    if (prop) {
      book.setPosition(prop[0], prop[1], prop[2])
      book.setRotation(prop[3], prop[4], prop[5], prop[6])
    }
    looseModels.forEach((entity, i) => {
      const item = loose?.[i]
      const contact = looseShadows[i]
      entity.enabled = !!item && !item.fallen
      contact.enabled = false
      if (item && entity.enabled) {
        place(entity, { ...item, z: item.height })
        const surface = soloSurface(item.x, item.y)
        if (surface?.kind === 'desk' && Math.abs(item.height - surface.height) < 10) {
          contact.enabled = true
          place(contact, { ...item, z: surface.height + .22 })
        }
      }
    })
    app.render()
    if (markerCar) {
      const w = canvas.clientWidth, h = canvas.clientHeight
      camera.camera!.worldToScreen(marker.set(markerCar.x, markerCar.z + 20, markerCar.y), markerScreen, w, h)
      if (markerScreen.z > 0 && markerScreen.x >= 12 && markerScreen.x <= w - 12 && markerScreen.y >= 16 && markerScreen.y <= h) {
        return { x: markerScreen.x, y: markerScreen.y }
      }
    }
  }
}
