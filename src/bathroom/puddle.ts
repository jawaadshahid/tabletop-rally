// The puddles that never dry. Water this thin is all surface, so each is drawn as a mirror with a shape: how far every spot lies from
// the edge is worked out once, and from it how the water rounds off there. The frosted light in the ceiling is found exactly, along
// the reflected ray, so it slides over the water as the car goes by and bends where the surface does; the sun sparks on the rim.
import {
  ADDRESS_CLAMP_TO_EDGE, BLEND_PREMULTIPLIED, CULLFACE_NONE, Entity, FILTER_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, Texture,
} from 'playcanvas'
import type { AppBase } from 'playcanvas'

type Spot = readonly [number, number]
type Box = { x: number; y: number; halfX: number; halfY: number; z1: number }
export const puddleCars = 4, puddleBoxes = 3
/** Metres: the widest the water's rounded edge is, how much room is left round it for drops, and the size of a dot of the picture. */
const rim = .020, room = .035, dot = .0013

const vertex = `
attribute vec4 vertex_position;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 vUv;
varying vec3 vAt;
void main(void) { vUv = vertex_texCoord0; vec4 at = matrix_model * vec4(vertex_position.xyz, 1.0); vAt = at.xyz; gl_Position = matrix_viewProjection * at; }`
/** What the Bathroom's water mirrors. It needs `soft`, a noise, `vAt`, where the spot is in metres, and `uTime`. */
export const ceilingShader = `// What hangs over the floor: a pale ceiling, and in it a long frosted light in a frame, brighter towards its middle.
vec3 above(vec3 ray) {
  vec2 p = vAt.xz + ray.xz * (2.4 - vAt.y) / max(ray.y, .12);
  float blur = .012 + .25 * length(fwidth(p));
  vec3 ceiling = vec3(.80, .84, .88) * (.62 + .38 * soft(p * 1.3 + 5.0));
  vec2 q = p - vec2(.44, .03), side = vec2(.86, .37);
  vec2 inside = smoothstep(side + blur, side - blur, abs(q));
  float frame = smoothstep(side.x + .06 + blur, side.x + .06 - blur, abs(q.x)) * smoothstep(side.y + .06 + blur, side.y + .06 - blur, abs(q.y));
  float bars = smoothstep(.014 - blur * .5, .014 + blur, abs(mod(q.x + .215, .43) - .215)) * smoothstep(.010 - blur * .5, .010 + blur, abs(q.y - .06));
  float cloud = soft(p * 2.1 + vec2(uTime * .012, 3.0)) * .65 + soft(p * 5.3 - vec2(uTime * .02, 0.0)) * .35;
  vec3 sky = mix(vec3(2.7, 3.7, 5.0), vec3(6.4, 6.7, 6.9), smoothstep(.30, .72, cloud)) * (1.0 - .30 * dot(q / side, q / side) * .5);
  return mix(mix(ceiling, vec3(.42, .45, .48), frame), sky, inside.x * inside.y * bars);
}
`
const fragment = `
precision highp float;
varying vec2 vUv;
varying vec3 vAt;
uniform sampler2D uShape;
uniform vec3 view_position;
uniform vec3 uSun;
uniform float uTime;
uniform vec4 uCars[${puddleCars}];
uniform vec4 uBoxes[${puddleBoxes}];
uniform float uTops[${puddleBoxes}];
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float swell(vec2 p) {
  float h = soft(p * 8.0 + vec2(uTime * .10, -uTime * .07)) + .35 * soft(p * 21.0 - vec2(uTime * .16, uTime * .11));
  for (int i = 0; i < ${puddleCars}; i++) { float d = length(p - uCars[i].xy); h += uCars[i].z * sin(d * 260.0 - uTime * 24.0) * exp(-d * 20.0) * smoothstep(.0, .03, d); }
  return h;
}
${ceilingShader}// 1 where the sun reaches this spot past the boxes beside the lane.
float sunny(vec3 way) {
  float lit = 1.0;
  for (int i = 0; i < ${puddleBoxes}; i++) {
    vec2 a = (uBoxes[i].xy - uBoxes[i].zw - vAt.xz) / way.xz, b = (uBoxes[i].xy + uBoxes[i].zw - vAt.xz) / way.xz;
    float near = max(max(min(a.x, b.x), min(a.y, b.y)), 0.0), far = min(max(a.x, b.x), max(a.y, b.y));
    lit *= 1.0 - smoothstep(-.004, .010, min(far, uTops[i] / way.y) - near);
  }
  return lit;
}
void main(void) {
  vec4 shape = texture2D(uShape, vUv);
  float inside = shape.b * ${rim};
  float fine = max(.0004, fwidth(inside));
  float cover = smoothstep(0.0, fine * 1.5, inside - .0002);
  if (cover <= 0.0) discard;
  vec2 root = (shape.rg * 255.0 - 128.0) / 127.0, lean = root * abs(root) * 1.1;                      // which way the rounded edge falls, and how steeply
  float e = .0016, h = swell(vAt.xz);
  vec2 wave = vec2(swell(vAt.xz + vec2(e, 0.0)) - h, swell(vAt.xz + vec2(0.0, e)) - h) / e * .0011;
  float calm = smoothstep(0.0, .012, inside);
  vec3 normal = normalize(vec3(lean + wave * calm, 1.0).xzy);
  vec3 look = normalize(vAt - view_position), ray = reflect(look, normal);
  ray.y = abs(ray.y);
  float facing = clamp(-dot(look, normal), 0.0, 1.0), mirror = .085 + .915 * pow(1.0 - facing, 5.0);
  vec3 way = normalize(uSun);
  float lit = sunny(way);
  vec3 seen = above(ray) * mirror * .72;
  // The sun itself, and the light the edge gathers: a bright thread inside the far side of the rim, a dark one where it was taken from.
  float spark = pow(max(0.0, dot(ray, way)), 900.0) * 5.0 + pow(max(0.0, dot(ray, way)), 60.0) * .28;
  float toSun = dot(lean, way.xz) / max(.001, length(way.xz));
  float gathered = smoothstep(.10, .55, -toSun) * smoothstep(.0, .0012, inside) * smoothstep(.0070, .0020, inside);
  float taken = smoothstep(.10, .70, toSun) * smoothstep(.0085, .0010, inside);
  float light = mix(.30, 1.0, lit);
  // Wet tiles are deeper and cooler than dry ones, most where the water is deepest.
  float through = mix(.86, .735, smoothstep(.0, .018, inside)) * (1.0 - .34 * taken * light) * (1.0 - .16 * smoothstep(.0022, .0, inside));
  vec3 colour = seen * mix(.62, 1.0, lit) + vec3(1.0, .97, .90) * (spark * lit + gathered * .42 * light) + vec3(.030, .052, .060) * (1.0 - through) * 2.0;
  colour = min(colour, vec3(1.0));
  gl_FragColor = vec4(colour * cover, (1.0 - through * (1.0 - mirror)) * cover);
}`

const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }

/** How far inside the outline a spot is, in its own units; less than nothing outside. */
function depthIn(outline: readonly Spot[], x: number, y: number) {
  let near = Infinity, odd = false
  for (let i = 0, k = outline.length - 1; i < outline.length; k = i++) {
    const [ax, ay] = outline[k], [bx, by] = outline[i], dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    near = Math.min(near, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2)
    if ((ay > y) !== (by > y) && x < dx * (y - ay) / dy + ax) odd = !odd
  }
  return Math.sqrt(near) * (odd ? 1 : -1)
}

/** One puddle from its outline (game units), with a few drops that broke away from it. `boxes` are what may keep the sun off it. */
export function puddle(app: AppBase, index: number, outline: readonly Spot[], z: number, scale: number, sun: readonly number[], boxes: readonly Box[]) {
  const edge = outline.map(([x, y]) => [x * scale, y * scale] as const), xs = edge.map(p => p[0]), ys = edge.map(p => p[1])
  const x0 = Math.min(...xs) - room, x1 = Math.max(...xs) + room, y0 = Math.min(...ys) - room, y1 = Math.max(...ys) + room
  const wide = Math.ceil((x1 - x0) / dot), high = Math.ceil((y1 - y0) / dot), deep = new Float32Array(wide * high)
  // Drops lie just off the edge, big ones nearest.
  const drops = Array.from({ length: 7 }, (_, i) => {
    const [x, y] = edge[Math.floor(hash(i, 40 + index) * edge.length)], mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = Math.hypot(x - mx, y - my), r = .0048 + .0050 * hash(i, 50 + index) ** 2, off = r + .004 + .016 * hash(i, 60 + index)
    return { x: x + (x - mx) / l * off, y: y + (y - my) / l * off, r, long: .8 + .5 * hash(i, 70 + index), turn: hash(i, 80) * 3 }
  })
  // The edge creeps along the tiles unevenly.
  const uneven = (x: number, y: number) => .0022 * Math.sin(x * 62 + 1.3 * Math.sin(y * 47 + index)) + .0014 * Math.sin(y * 104 + 1.1 * Math.sin(x * 71 + index * 2))
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
    const x = x0 + (i + .5) * dot, y = y0 + (j + .5) * dot
    let d = depthIn(edge, x, y) + uneven(x, y)
    for (const drop of drops) {
      const dx = x - drop.x, dy = y - drop.y, c = Math.cos(drop.turn), s = Math.sin(drop.turn)
      d = Math.max(d, drop.r - Math.hypot((dx * c + dy * s) * drop.long, (dy * c - dx * s) / drop.long))
    }
    deep[j * wide + i] = d
  }
  // Water draws its edge in smooth: the corners of the outline are rounded off.
  for (let pass = 0; pass < 3; pass++) for (const step of [1, wide]) {
    const was = deep.slice()
    for (let k = 3 * step; k < deep.length - 3 * step; k++) deep[k] = (was[k - 3 * step] + 2 * was[k - 2 * step] + 3 * was[k - step] + 4 * was[k] + 3 * was[k + step] + 2 * was[k + 2 * step] + was[k + 3 * step]) / 16
  }
  const at = (i: number, j: number) => deep[Math.max(0, Math.min(high - 1, j)) * wide + Math.max(0, Math.min(wide - 1, i))]
  const dots = new Uint8Array(wide * high * 4)
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
    const d = at(i, j), gx = (at(i + 1, j) - at(i - 1, j)) / (2 * dot), gy = (at(i, j + 1) - at(i, j - 1)) / (2 * dot)
    const steep = Math.exp(-Math.max(0, d) / .0042) * .85, k = (j * wide + i) * 4                    // the water falls away outwards
    // Kept as roots, which are finest where the water is nearly level: a mirror shows every step.
    for (const [n, slope] of [gx * steep, gy * steep].entries()) dots[k + n] = 128 - Math.sign(slope) * Math.min(127, 127 * Math.sqrt(Math.abs(slope) / 1.1))
    dots[k + 2] = 255 * Math.max(0, Math.min(1, d / rim))
    dots[k + 3] = 255
  }
  const shape = new Texture(app.graphicsDevice, { name: 'Puddle ' + index, width: wide, height: high, format: PIXELFORMAT_RGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
    addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, levels: [dots] })
  const mesh = new Mesh(app.graphicsDevice)
  mesh.setPositions([x0, z * scale, y0, x1, z * scale, y0, x1, z * scale, y1, x0, z * scale, y1])
  mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
  mesh.setIndices([0, 2, 1, 0, 3, 2])
  mesh.update()
  const material = new ShaderMaterial({ uniqueName: 'BathroomPuddle', vertexGLSL: vertex, fragmentGLSL: fragment, attributes: { vertex_position: SEMANTIC_POSITION, vertex_texCoord0: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_PREMULTIPLIED
  material.cull = CULLFACE_NONE
  material.depthWrite = false
  material.setParameter('uShape', shape)
  material.setParameter('uSun', [sun[0], sun[1], sun[2]])
  const near = Array.from({ length: puddleBoxes }, (_, i) => boxes[i] ?? { x: 1e5, y: 1e5, halfX: 1, halfY: 1, z1: 0 })
  material.setParameter('uBoxes[0]', new Float32Array(near.flatMap(b => [b.x, b.y, b.halfX, b.halfY].map(v => v * scale))))
  material.setParameter('uTops[0]', new Float32Array(near.map(b => b.z1 * scale)))
  const node = new Entity('Puddle', app), cars = new Float32Array(puddleCars * 4)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false })
  app.root.addChild(node)
  /** Cars stir it as they go through. */
  const set = (time: number, driven: readonly { x: number; y: number; z: number; vx?: number; vy?: number }[]) => {
    cars.fill(0)
    driven.filter(c => c.z < 12 && c.x * scale > x0 && c.x * scale < x1 && c.y * scale > y0 && c.y * scale < y1).slice(0, puddleCars)
      .forEach((c, i) => cars.set([c.x * scale, c.y * scale, Math.min(1, Math.hypot(c.vx ?? 0, c.vy ?? 0) / 260) * .22, 0], i * 4))
    material.setParameter('uTime', time % 3600)
    material.setParameter('uCars[0]', cars)
  }
  set(0, [])
  return { node, set }
}
