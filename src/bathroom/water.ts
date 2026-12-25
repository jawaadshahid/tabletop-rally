// The Bathroom's water: no simulation, only flat sheets with moving patterns, and drops. One small shader draws every pool, and
// all drops, bubbles and steam are one mesh of soft dots, so all the water together costs a handful of draw calls.
import { BLEND_NORMAL, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, SEMANTIC_COLOR, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { plain, softDot } from '../garage/washer-spray.ts'

const vertex = `
attribute vec4 vertex_position;
attribute vec4 vertex_color;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 at; varying vec4 tint;
void main(void) { at = vertex_texCoord0; tint = vertex_color; gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position.xyz, 1.0); }`
// Two sets of ripples sliding over each other make the light that plays on the water; swirl winds them round the middle.
const fragment = `
precision highp float;
varying vec2 at; varying vec4 tint;
uniform float uTime;
uniform float uSwirl;
uniform float uFoam;
uniform float uStrength;
uniform vec2 uSize;
uniform vec4 uRings[4];
float net(vec2 p) { vec2 q = p + vec2(sin(p.y * 1.7 + uTime * .9), cos(p.x * 1.5 - uTime * .7)) * .55; return abs(sin(q.x * 2.1) + sin(q.y * 2.3 + q.x * .6)); }
void main(void) {
  float r = length(at / uSize), turn = uSwirl * (3.0 + 5.0 * max(0.0, 1.0 - r)) + uSwirl * uTime * 5.0, c = cos(turn), s = sin(turn);
  vec2 p = mix(at, mat2(c, s, -s, c) * at, step(.001, uSwirl)) * 22.0;
  float light = pow(max(0.0, 1.0 - net(p) * .8), 3.0) + .6 * pow(max(0.0, 1.0 - net(p * 1.7 + 4.0) * .8), 3.0);
  float arms = uSwirl * smoothstep(.55, .95, sin(atan(at.y, at.x) * 3.0 + r * 9.0 - uTime * 9.0)) * smoothstep(1.05, .3, r);
  float edge = uFoam * smoothstep(.93, 1.0, max(abs(at.x) / uSize.x, abs(at.y) / uSize.y) + .02 * net(p * .5));
  float ring = 0.0;
  for (int i = 0; i < 4; i++) { vec4 k = uRings[i]; float d = length(at - k.xy); ring += k.w * smoothstep(.012, .0, abs(d - k.z)); }
  float white = clamp(light * .5 + arms * .8 + edge + ring, 0.0, 1.0);
  gl_FragColor = vec4(mix(tint.rgb, vec3(1.0), white), tint.a * uStrength + white * .35 * uStrength);
}`

// The bath: clear water over white enamel. Ripples bend the light into a net on the bottom and catch the window; the boards and
// rafts shade it, and suds gather round them and along the sides. uDry: the middle and half size of each of them, in metres; a round
// one has its radius last, and nothing before it.
export const bathDry = 6
const bathFragment = `
precision highp float;
varying vec2 at; varying vec4 tint;
uniform float uTime;
uniform vec2 uSize;
uniform vec4 uRings[4];
uniform vec4 uDry[${bathDry}];
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float high(vec2 p) {
  float h = soft(p * 13.0 + vec2(uTime * .55, uTime * .35)) + .55 * soft(p * 27.0 - vec2(uTime * .6, uTime * .9)) + .22 * soft(p * 61.0 + uTime * 1.3);
  for (int i = 0; i < 4; i++) { vec4 k = uRings[i]; float d = length(p - k.xy) - k.z; h += k.w * 1.6 * exp(-d * d * 1400.0) * cos(d * 150.0); }
  return h;
}
float net(vec2 p) { vec2 q = p + vec2(sin(p.y * 1.7 + uTime * .9), cos(p.x * 1.5 - uTime * .7)) * .55; return abs(sin(q.x * 2.1) + sin(q.y * 2.3 + q.x * .6)); }
float outside(vec2 p, vec4 r) { if (r.z == 0.0) return length(p - r.xy) - r.w; vec2 d = abs(p - r.xy) - r.zw; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void main(void) {
  float e = .004, h = high(at);
  vec2 slope = vec2(high(at + vec2(e, 0.0)) - h, high(at + vec2(0.0, e)) - h) / e * .011;
  vec2 side = uSize - abs(at);
  float near = min(side.x, side.y), shaded = 1.0;
  for (int i = 0; i < ${bathDry}; i++) {
    near = min(near, outside(at, uDry[i]));
    shaded = min(shaded, smoothstep(-.012, .014, outside(at - vec2(-.030, .100), uDry[i])));
  }
  shaded = min(shaded, smoothstep(.060, .085, at.y + uSize.y));
  vec2 p = (at + slope * .10) * 22.0;
  float light = pow(max(0.0, 1.0 - net(p) * .8), 3.0) + .6 * pow(max(0.0, 1.0 - net(p * 1.7 + 4.0) * .8), 3.0);
  vec3 water = mix(vec3(.07, .45, .56), vec3(.22, .70, .78), .35 + .65 * shaded) + vec3(.55, .62, .55) * light * (.12 + .50 * shaded);
  // Ripples that lean towards the window mirror it; the rest mirror the pale ceiling a little.
  float leans = dot(slope, vec2(.35, .94));
  float glint = smoothstep(.17, .34, leans);
  water = mix(water, vec3(.86, .95, .97), .10 + .22 * clamp(leans * 2.0 + .3, 0.0, 1.0));
  // Suds: bubbles in a lacy edge, and loose islands that drift.
  float cell = soft(at * 85.0 + slope * 2.0) * .6 + soft(at * 190.0) * .4;
  float drift = soft(at * 7.0 + vec2(uTime * .035, -uTime * .02)) * .65 + soft(at * 19.0 - uTime * .03) * .35;
  float suds = max(smoothstep(.013, .001, near + .020 * (cell - .5) - .007 * drift), smoothstep(.66, .80, drift + .22 * (cell - .5)));
  suds *= .62 + .38 * smoothstep(.30, .55, cell);
  vec3 colour = mix(water, mix(vec3(.80, .89, .91), vec3(1.0), .35 + .65 * shaded), clamp(suds, 0.0, 1.0));
  gl_FragColor = vec4(min(vec3(1.0), colour + glint * .85), mix(.72, .96, clamp(suds + glint + light * .3, 0.0, 1.0)));
}`

/** A flat sheet of water in this outline (game units, x and y on the plan). */
export function pool(app: AppBase, name: string, outline: readonly (readonly [number, number])[], z: number, scale: number, colour: Color, alpha: number, { foam = 0, dry = [] as readonly { x: number; y: number; halfX?: number; halfY?: number; radius?: number }[] } = {}) {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2
  const mesh = new Mesh(app.graphicsDevice), n = outline.length
  mesh.setPositions([0, 0, 0, ...outline.flatMap(p => [(p[0] - x) * scale, 0, (p[1] - y) * scale])])
  mesh.setUvs(0, [0, 0, ...outline.flatMap(p => [(p[0] - x) * scale, (p[1] - y) * scale])])
  mesh.setColors32(Array.from({ length: n + 1 }, () => [colour.r * 255, colour.g * 255, colour.b * 255, alpha * 255]).flat())
  mesh.setIndices(outline.flatMap((_, i) => [0, 1 + (i + 1) % n, 1 + i]))
  mesh.update()
  const material = new ShaderMaterial({ uniqueName: dry.length ? 'BathroomBath' : 'BathroomWater', vertexGLSL: vertex, fragmentGLSL: dry.length ? bathFragment : fragment,
    attributes: { vertex_position: SEMANTIC_POSITION, vertex_color: SEMANTIC_COLOR, vertex_texCoord0: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_NORMAL
  material.cull = CULLFACE_NONE
  material.depthWrite = false
  const rings = new Float32Array(16)
  const set = (time: number, { swirl = 0, strength = 1, splashes = [] as { x: number; y: number; age: number }[] } = {}) => {
    rings.fill(0)
    splashes.slice(-4).forEach((s, i) => rings.set([(s.x - x) * scale, (s.y - y) * scale, s.age * .28, Math.max(0, 1 - s.age / 1.1)], i * 4))
    material.setParameter('uTime', time)
    material.setParameter('uSwirl', swirl)
    material.setParameter('uStrength', strength)
    material.setParameter('uRings[0]', rings)
    node.enabled = strength > .01
  }
  material.setParameter('uFoam', foam)
  if (dry.length) material.setParameter('uDry[0]', new Float32Array(Array.from({ length: bathDry }, (_, i) => dry[i] ?? dry[0]).flatMap(d => [(d.x - x) * scale, (d.y - y) * scale, (d.halfX ?? 0) * scale, (d.halfY ?? d.radius ?? 0) * scale])))
  material.setParameter('uSize', [(Math.max(...xs) - x) * scale, (Math.max(...ys) - y) * scale])
  const node = new Entity(name, app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false })
  node.setPosition(x * scale, z * scale, y * scale)
  app.root.addChild(node)
  set(0)
  return { node, set }
}

/** Every drop, bubble and puff of steam. `put` adds one for this frame: where (game units), how big, how white and how solid. */
export function droplets(app: AppBase, scale: number, most = 640) {
  const mesh = new Mesh(app.graphicsDevice), positions = new Float32Array(most * 18), colours = new Uint8Array(most * 24)
  mesh.clear(true, false, most * 6)
  mesh.setPositions(positions)
  mesh.setColors32(colours)
  mesh.setUvs(0, Array.from({ length: most }, () => [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]).flat())
  mesh.update()
  const material = plain('Bathroom drops')
  material.opacityMap = softDot(app)
  material.opacityMapChannel = 'a'
  material.update()
  const instance = new MeshInstance(mesh, material), node = new Entity('Bathroom drops', app)
  instance.cull = false
  instance.drawBucket = 90       // after every sheet of water, whatever lies nearer
  node.addComponent('render', { meshInstances: [instance], castShadows: false })
  app.root.addChild(node)
  const corners = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]
  let count = 0, before = 0
  function put(x: number, y: number, z: number, wide: number, alpha: number, long = wide, red = 236, green = 246, blue = 255) {
    if (count >= most || alpha <= 0) return
    for (let k = 0; k < 6; k++) {
      const at = (count * 6 + k)
      positions[at * 3] = (x + corners[k][0] * wide) * scale
      positions[at * 3 + 1] = z * scale
      positions[at * 3 + 2] = (y + corners[k][1] * long) * scale
      colours[at * 4] = red; colours[at * 4 + 1] = green; colours[at * 4 + 2] = blue; colours[at * 4 + 3] = alpha
    }
    count++
  }
  function show() {
    node.enabled = count > 0
    if (count || before) {
      positions.fill(0, count * 18, Math.max(count, before) * 18)
      colours.fill(0, count * 24, Math.max(count, before) * 24)
      mesh.setPositions(positions)
      mesh.setColors32(colours)
      mesh.update()
    }
    before = count
    count = 0
  }
  return { put, show }
}
