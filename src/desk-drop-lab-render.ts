import { AppBase, AppOptions, BLEND_NORMAL, CameraComponentSystem, Color, createGraphicsDevice,
  CULLFACE_NONE, DEVICETYPE_WEBGL2, Entity, Mesh as PCMesh, MeshInstance, PROJECTION_ORTHOGRAPHIC, PROJECTION_PERSPECTIVE,
  Quat, RenderComponentSystem, StandardMaterial, Vec3 } from 'playcanvas'
import type { PropPose } from './desk-drop-playtest-protocol.ts'

import { assets, scene as deskArt, transform } from '../art/desk-drop-geometry.mjs'
import { cameraPitch } from './isometric.ts'
import { deskCameraDistance, deskSharedView } from './desk-drop-camera.ts'
import { labSurface, laneWidth, surfaces, waypoints } from './desk-drop-lab-physics.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'
import { circuit, courseProps, decks, floorScale, heightScale, isLooseDeskAsset, looseDeskProps, propScale, ramp, soloSurface, soloTapeEdge } from './desk-drop-solo-physics.ts'

type Point = readonly [number, number, number]
type Colour = readonly number[]
type Pose = { x: number; y: number; z: number; heading: number; pitch?: number; roll?: number }
export type LabDisplayCar = Pick<LabCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'>
const paint = (hex: number): Colour => [hex >> 16, hex >> 8 & 255, hex & 255].map(c => c / 255)

class Mesh {
  readonly data: number[] = []

  triangle(a: Point, b: Point, c: Point, colour: Colour) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const light = .69 + .31 * Math.abs((-.27 * normal[0] + .91 * normal[1] + .31 * normal[2]) / (Math.hypot(...normal) || 1))
    for (const p of [a, b, c]) this.data.push(...p, ...colour.map(value => value * light))
  }

  quad(a: Point, b: Point, c: Point, d: Point, colour: Colour) {
    this.triangle(a, b, c, colour)
    this.triangle(a, c, d, colour)
  }

  block(x0: number, x1: number, y0: number, y1: number, base: number, top: number, colour: Colour, rise = 0) {
    const a: Point = [x0, top, y0], b: Point = [x1, top + rise, y0]
    const c: Point = [x1, top + rise, y1], d: Point = [x0, top, y1]
    const e: Point = [x0, base, y0], f: Point = [x1, base, y0]
    const g: Point = [x1, base, y1], h: Point = [x0, base, y1]
    this.quad(a, b, c, d, colour)
    this.quad(e, h, g, f, colour)
    this.quad(a, e, f, b, colour)
    this.quad(b, f, g, c, colour)
    this.quad(c, g, h, d, colour)
    this.quad(d, h, e, a, colour)
  }

  prop(name: string, x: number, y: number, z: number, scale: number, heading = 0, body?: Colour) {
    const sin = Math.sin(heading), cos = Math.cos(heading)
    const point = ([a, b, c]: number[]): Point => [x + (a * cos - c * sin) * scale, z + b * scale, y + (a * sin + c * cos) * scale]
    for (const { p, color } of assets.get(name)!.faces) {
      const colour = body && color[0] > .6 && color[1] < .4 ? body : color
      this.triangle(point(p[0]), point(p[1]), point(p[2]), colour)
    }
  }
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

function circuitMesh() {
  const mesh = new Mesh()
  for (const prop of deskArt) {
    const { asset, extras } = prop
    if (isLooseDeskAsset(asset) || extras.role === 'scale only' || extras.role === 'visual route markings' ||
        asset === 'Start-tape' || asset === 'Launch-book-ramp' || asset === 'Landing-taper') continue
    const scenery = extras.role === 'drive surface' || extras.role === 'drivable bridge' || extras.role === 'context'
    const point = (vertex: number[]): Point => {
      const [x, y, z] = transform(vertex, prop)
      if (scenery) return [x * floorScale, y * heightScale, z * floorScale]
      return [prop.x * floorScale + (x - prop.x) * propScale,
        prop.y * heightScale + (y - prop.y) * propScale, prop.z * floorScale + (z - prop.z) * propScale]
    }
    for (const { p, color } of assets.get(asset)!.faces) mesh.triangle(point(p[0]), point(p[1]), point(p[2]), color)
  }
  for (const prop of courseProps) drawCourseProp(mesh, prop)
  const { x0, x1, y0, y1, height, rise } = ramp
  const a: Point = [x0, height, y0], b: Point = [x1, height, y0]
  const c: Point = [x1, height + rise, y1], d: Point = [x0, height + rise, y1]
  const e: Point = [x0, height, y1], f: Point = [x1, height, y1]
  const navy = paint(surfacePaint.ramp)
  mesh.quad(a, b, c, d, navy)
  mesh.quad(d, c, f, e, navy)
  mesh.triangle(a, d, e, navy)
  mesh.triangle(b, f, c, navy)
  for (let i = 1; i <= 4; i++) {
    const y = y0 + (y1 - y0) * i / 5
    const h = (z: number) => soloSurface((x0 + x1) / 2, z)!.height + .4
    mesh.quad([x0 + 15, h(y), y], [x1 - 15, h(y), y],
      [x1 - 15, h(y + 3), y + 3], [x0 + 15, h(y + 3), y + 3], paint(0xe3c58c))
  }
  const half = circuit.widthAt(0)
  for (const side of [-1, 1] as const) {
    const edges = soloTapeEdge(side)
    for (let i = 0; i < edges.length; i++) {
      const from = edges[i], to = edges[(i + 1) % edges.length]
      const pieces = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 52)
      for (let j = 0; j < pieces; j++) {
        const at = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
        const a = at((j + .035) / pieces), b = at((j + .965) / pieces)
        const sa = soloSurface(a.x, a.y), sb = soloSurface(b.x, b.y)
        if (sa?.kind === 'desk' && sb?.kind === 'desk' && sa.height === sb.height) {
          tape(mesh, a.x, a.y, b.x, b.y, sa.height + .5)
        }
      }
    }
  }
  const finish = circuit.finish
  for (let row = 0; row < 2; row++) for (let col = 0; col < 12; col++) {
    if ((row + col) % 2) continue
    const x = finish.x - half + col * half / 6, y = finish.y + row * 8
    const top = soloSurface(x, y)?.height
    if (top !== undefined) mesh.block(x, x + half / 6 - .6, y, y + 7.5, top + .45, top + .55, paint(0xf0daa5))
  }
  return mesh
}

function roomShadows() {
  const mesh = new Mesh()
  const colour = paint(0x22221e)
  for (const { x0, x1, y0, y1, height } of decks) {
    const dx = height * .32, dy = height * .21
    mesh.quad([x0 + dx, 1, y0 + dy], [x1 + dx, 1, y0 + dy],
      [x1 + dx, 1, y1 + dy], [x0 + dx, 1, y1 + dy], colour)
  }
  return mesh
}

function drawTrayRuler(mesh: Mesh, x: number, y: number, base: number) {
  const width = 7, end = 43, top = base + 2.4
  const metal = paint(0xbfc8c2), ink = paint(0x344246)
  const surface = (left: number, right: number, from: number, to: number, colour: Colour) =>
    mesh.quad([x + left, top, y + from], [x + right, top, y + from],
      [x + right, top, y + to], [x + left, top, y + to], colour)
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
  const { x, y, height, halfWidth: w, halfDepth: d } = prop
  const block = (inset: number, base: number, top: number, colour: number) =>
    mesh.block(x - w + inset, x + w - inset, y - d + inset, y + d - inset, height + base, height + top, paint(colour))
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
  const skin = prop.kind === 'pencil case' ? 0x3b655e : prop.kind === 'drafting rack' ? 0x455a67 : 0x79574c
  block(0, 0, 8, skin)
  const wallHeight = prop.kind === 'pencil case' ? 18 : 28
  for (const side of [-1, 1]) {
    const dx = x + side * (w - 4), dy = y + side * (d - 4)
    mesh.block(dx - 4, dx + 4, y - d, y + d, height + 7, height + wallHeight, paint(skin))
    mesh.block(x - w + 8, x + w - 8, dy - 4, dy + 4, height + 7, height + wallHeight, paint(skin))
  }
  if (prop.kind === 'pencil case') {
    mesh.prop('Red-pencil', x, y - 6, height + 8, 5, Math.PI / 2)
    mesh.prop('Graphite-pencil', x, y + 9, height + 8, 5, Math.PI / 2)
  } else if (prop.kind === 'drafting rack') {
    drawTrayRuler(mesh, x - 9, y - 3, height + 8)
    mesh.prop('Red-pencil', x + 10, y + 3, height + 8, 5)
  } else {
    mesh.prop('Ruled-notepad', x, y, height + 8, 4.2, .05)
  }
}

export async function labRenderer(canvas: HTMLCanvasElement, sceneType: 'lab' | 'circuit' = 'lab',
  colours = [0xefa74a, 0x65c7ff]) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new AppBase(canvas)
  const options = new AppOptions()
  options.graphicsDevice = device
  options.componentSystems = [CameraComponentSystem, RenderComponentSystem]
  app.init(options)
  const camera = new Entity('Desk Drop camera', app)
  const perspective = sceneType === 'circuit'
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

  function model(name: string, data: Mesh, style = material) {
    const mesh = new PCMesh(device)
    const points: number[] = [], colours: number[] = []
    for (let i = 0; i < data.data.length; i += 6) {
      points.push(...data.data.slice(i, i + 3))
      // The authored palette is sRGB. PlayCanvas expects linear vertex colours.
      const linear = data.data.slice(i + 3, i + 6).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
      colours.push(...linear.map(c => Math.round(c * 255)), 255)
    }
    mesh.setPositions(points)
    mesh.setColors32(colours)
    mesh.update()
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, style)] })
    app.root.addChild(node)
    return node
  }
  const surfaceAt = sceneType === 'circuit' ? soloSurface : labSurface
  model('Furniture and floor', sceneType === 'circuit' ? circuitMesh() : sceneMesh())
  const looseModels = perspective ? looseDeskProps.map(({ asset }) => {
    const mesh = new Mesh()
    mesh.prop(asset, 0, 0, 0, propScale)
    return model(asset, mesh)
  }) : []
  const cars = colours.map((tint, i) => {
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
  const shadows = cars.map((_, i) => model('Shadow ' + i, shadow, shade))
  if (perspective) {
    const floorShade = shade.clone()
    floorShade.opacity = .27
    floorShade.update()
    model('Desk shadows on floor', roomShadows(), floorShade)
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
  const cameraOffset = new Vec3(Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch),
    Math.cos(cameraPitch) * Math.SQRT1_2).mulScalar(cameraDistance)
  const centre = new Vec3(), eye = new Vec3()
  let width = 0, height = 0
  let shared = false
  function resize() {
    // setResolution accepts physical pixels. resizeCanvas applies a second pixel ratio.
    const density = Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2)
    width = Math.round(canvas.clientWidth * density)
    height = Math.round(canvas.clientHeight * density)
    if (!width || !height) return
    if (canvas.width !== width || canvas.height !== height) device.setResolution(width, height)
    const halfHeight = shared ? deskSharedView.height / 2 : Math.min(455 * height / width, 650 / 1.5)
    camera.camera!.orthoHeight = halfHeight
    if (perspective) camera.camera!.fov = 2 * Math.atan(halfHeight / cameraDistance) * deg
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  return (view: { x: number; y: number; z: number }, drivers: (LabDisplayCar | undefined)[], prop?: PropPose,
    loose?: readonly { x: number; y: number; height: number; heading: number; fallen: boolean }[], sharedView = false) => {
    if (shared !== sharedView) {
      shared = sharedView
      resize()
    }
    if (!width || !height) return
    centre.set(view.x, view.z, view.y)
    camera.setPosition(eye.add2(centre, cameraOffset))
    camera.lookAt(centre)
    for (const [i, car] of drivers.entries()) {
      if (!car) continue
      const surface = surfaceAt(car.x, car.y)
      const above = surface && car.z + .5 >= surface.height
      const grade = !above ? 0 : 'slope' in surface ? surface.slope
        : surface.riseX * Math.cos(car.heading) + surface.riseY * Math.sin(car.heading)
      place(shadows[i], { ...car, z: above ? surface.height + .42 : .1, pitch: Math.atan(grade), roll: 0 })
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
      entity.enabled = !!item && !item.fallen
      if (item && entity.enabled) place(entity, { ...item, z: item.height })
    })
    app.render()
  }
}
