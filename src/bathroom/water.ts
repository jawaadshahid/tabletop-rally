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

// A film of water on something: a puddle, the wet shower tray, what stands in the basin. Seen from above, clear water on a pale
// floor hardly shows: what gives it away is its edge, a bead that is dark on one side and bright on the side towards the window,
// a slight cool darkening, the pale ceiling mirrored in it, and sparks wherever it is disturbed. uBlob makes the outline wander
// (0 keeps the mesh's own), uSquare is the power of the outline's superellipse, uRain strews rings of falling drops, and
// uJump is where a stream lands and how far the thin fast sheet round it runs before it piles up: x, y, radius, strength.
const filmFragment = `
precision highp float;
varying vec2 at; varying vec4 tint;
uniform float uTime;
uniform float uSwirl;
uniform float uStrength;
uniform float uBlob;
uniform float uSquare;
uniform float uRain;
uniform vec2 uSize;
uniform vec4 uRings[4];
uniform vec4 uJump;
uniform float uFroth;
uniform float uBead;
uniform float uShine;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float rain(vec2 p) {
  vec2 g = p * 38.0, c0 = floor(g); float sum = 0.0;
  for (int dx = -1; dx <= 1; dx++) for (int dy = -1; dy <= 1; dy++) {
    vec2 c = c0 + vec2(float(dx), float(dy)); float r = hash(c), t = fract(uTime * (1.3 + r * 1.3) + r * 7.0);
    // Not every spot is hit every time, and big drops are few.
    float big = step(.74, hash(c + floor(uTime * (1.3 + r * 1.3) + r * 7.0))) * (.35 + .65 * hash(c + 1.7));
    float d = length(g - c - .5 - 1.3 * (vec2(hash(c + 3.1), hash(c + 7.7)) - .5)) - t * (.5 + .7 * big);
    sum += big * (1.0 - t) * (1.0 - t) * exp(-d * d * 70.0);
  }
  return sum;
}
float high(vec2 p) {
  float h = .5 * soft(p * 9.0 + vec2(uTime * .10, -uTime * .07)) + .25 * soft(p * 23.0 - vec2(uTime * .17, uTime * .12));
  for (int i = 0; i < 4; i++) { vec4 k = uRings[i]; float d = length(p - k.xy) - k.z; h += k.w * 1.6 * exp(-d * d * 1400.0) * cos(d * 150.0); }
  if (uRain > 0.0) h += uRain * .9 * rain(p);
  if (uJump.w > 0.0) {
    // Round a stream the water runs out thin and fast, in fine streaks, then piles up in a ring that never keeps still.
    vec2 v = p - uJump.xy; float d = length(v), a = atan(v.y, v.x), edge = uJump.z * (1.0 + .07 * sin(a * 5.0 + uTime * 7.0) + .05 * sin(a * 9.0 - uTime * 11.0));
    h += uJump.w * (.75 * smoothstep(-.004, .003, d - edge) * (1.0 - .6 * smoothstep(.0, .05, d - edge)) + .10 * exp(-max(0.0, d - edge) * 60.0) * sin((d - edge) * 300.0 - uTime * 20.0)
      + .05 * smoothstep(edge, .0, d) * sin(a * 34.0 + soft(v * 90.0) * 5.0) * smoothstep(.004, .012, d));
  }
  if (uSwirl > 0.0) { float r = length(p / uSize); h += uSwirl * .8 * sin(atan(p.y, p.x) * 3.0 + r * 9.0 - uTime * 9.0) * smoothstep(1.0, .3, r) * smoothstep(.04, .28, r); }
  return h;
}
void main(void) {
  vec2 q = abs(at / uSize);
  float round_ = pow(pow(q.x, uSquare) + pow(q.y, uSquare), 1.0 / uSquare);
  float wander = soft(at * 11.0 + 3.7) * .62 + soft(at * 31.0) * .28 + soft(at * 83.0) * .10;
  float edge = round_ + uBlob * (.12 + .88 * wander);
  // How far in from the edge, in metres or near enough.
  float inside = (1.0 - edge) * min(uSize.x, uSize.y);
  if (inside <= 0.0) discard;
  float e = .003, h = high(at);
  vec2 slope = vec2(high(at + vec2(e, 0.0)) - h, high(at + vec2(0.0, e)) - h) / e * .010;
  // The bead round the edge: its outward slope adds to the ripples'.
  vec2 out2 = normalize(at / (uSize * uSize) + 1e-5);
  float bead = smoothstep(.0, .001, inside) * smoothstep(.006, .002, inside), faces = dot(out2, vec2(.27, -.96));
  float toWindow = dot(slope, vec2(.27, -.96));
  // Sparks where a ripple leans to the window, a bright line along the side of the bead that does, and a dark one opposite.
  float glint = smoothstep(.55, .9, toWindow) + uBead * bead * smoothstep(.1, .7, faces) * .9;
  float dark = uBead * bead * smoothstep(.2, -.6, faces) * .5 + .25 * smoothstep(-.35, -.8, toWindow);
  float sheen = soft(at * 4.0 + slope * 6.0 + vec2(uTime * .03, 0.0));
  float body = tint.a * (.8 + .4 * sheen) * smoothstep(.0, .003, inside);
  // Still water on the floor mirrors the window, which the ripples pull about.
  // Four panes with a cross between them, slanting as the window's light does.
  vec2 w = at + slope * .012 + .012 * (vec2(soft(at * 14.0 + uTime * .12), soft(at * 14.0 + 9.0 - uTime * .10)) - .5);
  vec2 pane = vec2(w.x + w.y * .28, w.y + .015);
  float mirror = uShine * smoothstep(.004, .008, abs(pane.x)) * smoothstep(.004, .009, abs(pane.y)) * smoothstep(.066, .058, abs(pane.x)) * smoothstep(.130, .118, abs(pane.y)) * smoothstep(.002, .010, inside);
  float white = clamp(glint + mirror + .07 * smoothstep(.45, .8, sheen) * smoothstep(.0, .01, inside), 0.0, 1.0);
  if (uSwirl > 0.0) {
    // A flush: threads of froth wind in to a dark hole in the middle, drawn out along the way they run.
    float r = length(at / uSize), turn = 4.2 * log(r + .10) + uTime * 6.5, c = cos(turn), s = sin(turn);
    vec2 w2 = mat2(c, s, -s, c) * (at / uSize);
    float arm = sin(atan(w2.y, w2.x) * 2.0) * .5 + .5;
    float froth = smoothstep(.50, 1.0, .50 * arm + .62 * soft(w2 * 5.0 + 3.0) + .34 * (soft(w2 * 17.0) - .5)) * smoothstep(.10, .34, r);
    froth = max(froth, .8 * smoothstep(.86, 1.0, r + .16 * (soft(at * 90.0 + uTime * 3.0) - .5)));
    float hole = uSwirl * smoothstep(.24, .06, r);
    dark = max(dark, .85 * hole);
    white *= 1.0 - hole;
    white = clamp(white + uFroth * uSwirl * froth, 0.0, 1.0);
  }
  float alpha = clamp(body + dark, 0.0, 1.0);
  vec3 colour = mix(tint.rgb * (1.0 - dark * .6), vec3(1.0), white);
  gl_FragColor = vec4(colour, clamp(alpha + white * .9, 0.0, 1.0) * uStrength);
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
export function pool(app: AppBase, name: string, outline: readonly (readonly [number, number])[], z: number, scale: number, colour: Color, alpha: number, { foam = 0, film = false, blob = 0, square = 2, froth = 0, bead = 1, shine = 0, dry = [] as readonly { x: number; y: number; halfX?: number; halfY?: number; radius?: number }[] } = {}) {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2
  const mesh = new Mesh(app.graphicsDevice), n = outline.length
  mesh.setPositions([0, 0, 0, ...outline.flatMap(p => [(p[0] - x) * scale, 0, (p[1] - y) * scale])])
  mesh.setUvs(0, [0, 0, ...outline.flatMap(p => [(p[0] - x) * scale, (p[1] - y) * scale])])
  mesh.setColors32(Array.from({ length: n + 1 }, () => [colour.r * 255, colour.g * 255, colour.b * 255, alpha * 255]).flat())
  mesh.setIndices(outline.flatMap((_, i) => [0, 1 + (i + 1) % n, 1 + i]))
  mesh.update()
  const material = new ShaderMaterial({ uniqueName: dry.length ? 'BathroomBath' : film ? 'BathroomFilm' : 'BathroomWater', vertexGLSL: vertex, fragmentGLSL: dry.length ? bathFragment : film ? filmFragment : fragment,
    attributes: { vertex_position: SEMANTIC_POSITION, vertex_color: SEMANTIC_COLOR, vertex_texCoord0: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_NORMAL
  material.cull = CULLFACE_NONE
  material.depthWrite = false
  const rings = new Float32Array(16)
  const set = (time: number, { swirl = 0, strength = 1, rain = 0, jump = undefined as { x: number; y: number; radius: number; strength: number } | undefined, splashes = [] as { x: number; y: number; age: number }[] } = {}) => {
    rings.fill(0)
    splashes.slice(-4).forEach((s, i) => rings.set([(s.x - x) * scale, (s.y - y) * scale, s.age * .28, Math.max(0, 1 - s.age / 1.1)], i * 4))
    material.setParameter('uTime', time)
    material.setParameter('uSwirl', swirl)
    material.setParameter('uStrength', strength)
    if (film) {
      material.setParameter('uRain', rain)
      material.setParameter('uJump', jump ? [(jump.x - x) * scale, (jump.y - y) * scale, jump.radius * scale, jump.strength] : [0, 0, 0, 0])
    }
    material.setParameter('uRings[0]', rings)
    node.enabled = strength > .01
  }
  material.setParameter('uFoam', foam)
  if (film) { material.setParameter('uBlob', blob); material.setParameter('uSquare', square); material.setParameter('uFroth', froth); material.setParameter('uBead', bead); material.setParameter('uShine', shine) }
  if (dry.length) material.setParameter('uDry[0]', new Float32Array(Array.from({ length: bathDry }, (_, i) => dry[i] ?? dry[0]).flatMap(d => [(d.x - x) * scale, (d.y - y) * scale, (d.halfX ?? 0) * scale, (d.halfY ?? d.radius ?? 0) * scale])))
  material.setParameter('uSize', [(Math.max(...xs) - x) * scale, (Math.max(...ys) - y) * scale])
  const node = new Entity(name, app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false })
  node.setPosition(x * scale, z * scale, y * scale)
  app.root.addChild(node)
  set(0)
  return { node, set }
}

// Water running down the inside of something round. across: once round, 0 to 1. down: from the top, 0, to the bottom, 1.
const curtainFragment = `
precision highp float;
varying vec2 at; varying vec4 tint;
uniform float uTime;
uniform float uStrength;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Comes round to where it began after round_ steps.
float soft(vec2 p, float round_) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = mod(i.x, round_), b = mod(i.x + 1.0, round_);
  return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y); }
void main(void) {
  // It starts down with the way the pool turns, and pulls out into threads as it speeds up.
  float u = at.x - .06 * at.y * at.y, v = at.y;
  float sheet = soft(vec2(u * 26.0, v * 1.4 - uTime * 3.2), 26.0), thread = soft(vec2(u * 74.0, v * 2.2 - uTime * 6.0), 74.0), fine = soft(vec2(u * 190.0, v * 5.0 - uTime * 11.0), 190.0);
  // The first of it runs down as a ragged front, and the last trickles in fewer and fewer threads.
  float front = smoothstep(v - .04, v + .12, uStrength * 1.35 - .25 * sheet);
  float body = smoothstep(.62 - .62 * uStrength, 1.0 - .55 * uStrength, .6 * sheet + .4 * thread);
  float lit = smoothstep(.62, .90, .55 * thread + .45 * fine) + .45 * smoothstep(.72, 1.0, v) * smoothstep(.35, .7, fine) + .55 * smoothstep(.05, .0, v);
  float shade = smoothstep(.45, .15, thread);
  vec3 colour = mix(tint.rgb * (1.0 - .25 * shade), vec3(1.0), clamp(lit, 0.0, 1.0));
  gl_FragColor = vec4(colour, front * body * clamp(tint.a + .22 * shade + .6 * lit, 0.0, 1.0));
}`

/** Water down the inside of a bowl: `rings` from the top to the bottom, each half as wide, half as deep, and how high (game units). */
export function curtain(app: AppBase, name: string, x: number, y: number, rings: readonly (readonly [number, number, number])[], scale: number, colour: Color, alpha = .34) {
  const round = 64, mesh = new Mesh(app.graphicsDevice), spots = rings.flatMap((ring, k) => Array.from({ length: round + 1 }, (_, i) => ({ ring, part: k / (rings.length - 1), i, a: i / round * Math.PI * 2 })))
  mesh.setPositions(spots.flatMap(({ ring, a }) => [Math.cos(a) * ring[0] * scale, ring[2] * scale, Math.sin(a) * ring[1] * scale]))
  mesh.setUvs(0, spots.flatMap(({ part, i }) => [i / round, part]))
  mesh.setColors32(spots.flatMap(() => [colour.r * 255, colour.g * 255, colour.b * 255, alpha * 255]))
  mesh.setIndices(rings.slice(1).flatMap((_, k) => Array.from({ length: round }, (_, i) => { const p = k * (round + 1) + i, q = p + round + 1; return [p, q, p + 1, p + 1, q, q + 1] }).flat()))
  mesh.update()
  const material = new ShaderMaterial({ uniqueName: 'BathroomCurtain', vertexGLSL: vertex, fragmentGLSL: curtainFragment, attributes: { vertex_position: SEMANTIC_POSITION, vertex_color: SEMANTIC_COLOR, vertex_texCoord0: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_NORMAL
  material.cull = CULLFACE_NONE
  material.depthWrite = false
  const node = new Entity(name, app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false })
  node.setPosition(x * scale, 0, y * scale)
  app.root.addChild(node)
  const set = (time: number, strength: number) => {
    material.setParameter('uTime', time)
    material.setParameter('uStrength', strength)
    node.enabled = strength > .01
  }
  set(0, 0)
  return { node, set }
}

/** Every drop, bubble and puff of steam. `put` adds one for this frame: where (game units), how big, how white and how solid. */
export function droplets(app: AppBase, scale: number, most = 960) {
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
  /** A streak from one spot to another, as wide as `wide` across the view: a jet of the shower, the stream from the tap. */
  function line(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, wide: number, alpha: number, red = 236, green = 246, blue = 255) {
    if (count >= most || alpha <= 0) return
    // Across both the streak and the way to the camera, which looks down from the front right (isometric.ts).
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, cx = .2418, cy = .2418, cz = .9397
    let sx = dy * cz - dz * cy, sy = dz * cx - dx * cz, sz = dx * cy - dy * cx
    const size = -wide / (Math.hypot(sx, sy, sz) || 1)     // the other way round, to face the camera
    sx *= size; sy *= size; sz *= size
    const ends = [[x0, y0, z0, -1], [x0, y0, z0, 1], [x1, y1, z1, -1], [x1, y1, z1, -1], [x0, y0, z0, 1], [x1, y1, z1, 1]]
    for (let k = 0; k < 6; k++) {
      const at = (count * 6 + k), [x, y, z, way] = ends[k]
      positions[at * 3] = (x + way * sx) * scale
      positions[at * 3 + 1] = (z + way * sz) * scale
      positions[at * 3 + 2] = (y + way * sy) * scale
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
  return { put, line, show }
}
