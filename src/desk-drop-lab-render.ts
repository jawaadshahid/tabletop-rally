import { assets } from '../art/desk-drop-geometry.mjs'
import { cameraPitch } from './isometric.ts'
import { labSurface, laneWidth, surfaces, waypoints } from './desk-drop-lab-physics.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'

type Point = readonly [number, number, number]
type Colour = readonly number[]
type Pose = { x: number; y: number; z: number; heading: number; pitch?: number; roll?: number }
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

const vertexSource = `#version 300 es
in vec3 point;
in vec3 colour;
out vec3 tint;
uniform vec3 centre, rotation;
uniform vec2 target, scale, tilt;
vec2 rotate(vec2 point, float theta) {
  float c = cos(theta), s = sin(theta);
  return vec2(c * point.x - s * point.y, s * point.x + c * point.y);
}
void main() {
  vec3 p = point;
  p.yz = rotate(p.yz, rotation.z);
  p.xy = rotate(p.xy, rotation.y);
  p.xz = rotate(p.xz, rotation.x);
  p += centre;
  float u = (p.x - p.z) * .70710678;
  float v = (p.x + p.z) * .70710678;
  gl_Position = vec4((vec2(u, p.y * tilt.y - v * tilt.x) - target) * scale,
    -(v * tilt.y + p.y * tilt.x) / 2600., 1.);
  tint = colour;
}`

const fragmentSource = `#version 300 es
precision mediump float;
in vec3 tint;
out vec4 colour;
uniform float opacity;
void main() { colour = vec4(tint, opacity); }`

export function labRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
  if (!gl) throw new Error('WebGL 2 is required for the 3D prototype.')
  function shader(type: number, source: string) {
    const part = gl!.createShader(type)!
    gl!.shaderSource(part, source)
    gl!.compileShader(part)
    if (!gl!.getShaderParameter(part, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(part) ?? 'Shader failed')
    return part
  }
  const program = gl.createProgram()!
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexSource))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentSource))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Could not link shaders')
  gl.useProgram(program)
  const point = gl.getAttribLocation(program, 'point'), colour = gl.getAttribLocation(program, 'colour')
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const centre = uniform('centre'), rotation = uniform('rotation'), target = uniform('target')
  const scale = uniform('scale'), opacity = uniform('opacity')
  const sin = Math.sin(cameraPitch), cos = Math.cos(cameraPitch)
  gl.uniform2f(uniform('tilt'), sin, cos)
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(.12, .16, .17, 1)
  const ground = { x: 0, y: 0, z: 0, heading: 0 }
  function upload(mesh: Mesh) {
    const buffer = gl!.createBuffer()
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer)
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(mesh.data), gl!.STATIC_DRAW)
    return { buffer, vertices: mesh.data.length / 6 }
  }
  const scene = upload(sceneMesh())
  const cars = [0xefa74a, 0x65c7ff].map(tint => {
    const mesh = new Mesh()
    mesh.prop('Toy-car-scale-reference', 0, 0, 0, 5.35, Math.PI / 2, paint(tint))
    return upload(mesh)
  })
  const shadow = new Mesh()
  for (let i = 0; i < 24; i++) {
    const rim = (index: number): Point => [21 * Math.cos(index * Math.PI / 12), 0, 12 * Math.sin(index * Math.PI / 12)]
    shadow.triangle([0, 0, 0], rim(i), rim(i + 1), paint(0x14191a))
  }
  const shadowMesh = upload(shadow)
  function draw(mesh: ReturnType<typeof upload>, pose: Pose, alpha = 1) {
    gl!.uniform3f(centre, pose.x, pose.z, pose.y)
    gl!.uniform3f(rotation, pose.heading, pose.pitch ?? 0, pose.roll ?? 0)
    gl!.uniform1f(opacity, alpha)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, mesh.buffer)
    gl!.enableVertexAttribArray(point)
    gl!.enableVertexAttribArray(colour)
    gl!.vertexAttribPointer(point, 3, gl!.FLOAT, false, 24, 0)
    gl!.vertexAttribPointer(colour, 3, gl!.FLOAT, false, 24, 12)
    gl!.drawArrays(gl!.TRIANGLES, 0, mesh.vertices)
  }
  return (view: { x: number; y: number; z: number }, drivers: LabCar[]) => {
    const density = Math.min(devicePixelRatio, 2)
    const width = Math.round(canvas.clientWidth * density), height = Math.round(canvas.clientHeight * density)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    if (!width || !height) return
    gl.viewport(0, 0, width, height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const zoom = Math.max(2 / 910, 1.5 / (650 * width / height))
    gl.uniform2f(scale, zoom, zoom * width / height)
    gl.uniform2f(target, (view.x - view.y) * Math.SQRT1_2, view.z * cos - (view.x + view.y) * Math.SQRT1_2 * sin)
    draw(scene, ground)
    gl.depthMask(false)
    for (const car of drivers) {
      const surface = labSurface(car.x, car.y)
      const above = surface && car.z + .5 >= surface.height
      draw(shadowMesh, { ...car, z: above ? surface.height + .42 : -.25, pitch: above ? Math.atan(surface.slope) : 0, roll: 0 },
        Math.max(.12, .5 - Math.abs(car.z - (above ? surface.height : 0)) / 500))
    }
    gl.depthMask(true)
    drivers.forEach((car, i) => draw(cars[i], car))
  }
}
