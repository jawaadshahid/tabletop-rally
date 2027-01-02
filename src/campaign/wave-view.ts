// The water that comes after the car: the Bathroom's breaker, which follows the road and curls over at its front, and the Beach's big
// wave, which comes in from the sea over all the low sand and drains back. Both are one sheet whose corners are worked out here for
// each picture, with one shader: it mirrors what the Bathroom's puddles mirror (puddle.ts) and froths as the sea does (beach-sea.ts).
import { BLEND_PREMULTIPLIED, BoundingBox, CULLFACE_NONE, Entity, FILTER_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, SEMANTIC_NORMAL, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, Texture, Vec3 } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { ceilingShader } from '../bathroom/puddle.ts'
import { frothShader, ripples } from '../beach/beach-sea.ts'
import type { Spot, Water } from './rules.ts'

/** How many dry places it can go round at once. */
const dryMost = 6
/** How many dots the noise is across. */
const grain = 128
type Kind = Water['kind']
type Ground = (x: number, y: number) => number | undefined

const vertex = /* glsl */`
attribute vec4 aAt;        // where it is, in metres, and how thick the water is there; less than nothing is that far ahead of it
attribute vec3 aFacing;
attribute vec4 aWave;      // across, -1 to 1; metres behind the front; how much froth; how much of the wave's lip it is
uniform mat4 matrix_viewProjection;
varying vec3 vAt;
varying vec3 vFacing;
varying vec4 vWave;
varying float vThick;
void main(void) { vAt = aAt.xyz; vThick = aAt.w; vFacing = aFacing; vWave = aWave; gl_Position = matrix_viewProjection * vec4(vAt, 1.0); }`

/** What each of them mirrors, and its colours: thin, deep, and with the light coming through it. */
const places: Record<Kind, string> = {
  surge: `${ceilingShader}
const vec3 thin = vec3(.30, .62, .64), deep = vec3(.03, .33, .40), through = vec3(.34, .86, .82);`,
  tide: `
vec3 above(vec3 ray) {
  vec2 p = vAt.xz * .9 + ray.xz / max(ray.y, .2) * 2.0;
  float cloud = soft(p * 1.2 + uTime * .01) * .6 + soft(p * 2.9 - uTime * .014) * .4;
  return mix(vec3(.42, .56, .74), vec3(1.7, 1.64, 1.5), smoothstep(.5, .85, cloud)) * 1.5;
}
const vec3 thin = vec3(.30, .42, .36), deep = vec3(.025, .24, .27), through = vec3(.26, .66, .55);`,
}
const fragment = (kind: Kind) => /* glsl */`
precision highp float;
varying vec3 vAt;
varying vec3 vFacing;
varying vec4 vWave;
varying float vThick;
uniform vec3 view_position;
uniform vec3 uSun;
uniform float uTime;
uniform float uLeft;       // 1, down to 0 as it goes
uniform vec4 uDry[${dryMost}];     // round these it leaves the ground dry: x, y and how far
uniform sampler2D uNoise;
uniform sampler2D uRipples;
// The noise that the puddles and the sea work out: looked up, since this may fill a phone's whole screen.
float soft(vec2 p) { vec2 i = floor(p), f = p - i; return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + .5) / ${grain}.0).r; }
#define seaNoise soft
#define seaTime uTime
${frothShader}
${places[kind]}
void main(void) {
  vec2 p = vAt.xz;
  float behind = vWave.y, side = 1.0 - abs(vWave.x), torn = soft(p * 26.0) * .6 + soft(p * 71.0) * .4;
  // How far in from where the water ends, in metres: at its front, at its sides, where it runs out thin, and round what stands dry.
  float inside = min(vThick * 2.2, side * ${kind === 'surge' ? '.20' : '2.0'}) + .020 * (torn - .62);
  for (int i = 0; i < ${dryMost}; i++) if (uDry[i].z > 0.0) inside = min(inside, length(p - uDry[i].xy) - uDry[i].z + .05 * (torn - .5));
  if (inside <= 0.0) {
    // The floor just ahead of it is in its shadow.
    float dark = vThick < 0.0 ? .46 * exp(vThick / .030) * smoothstep(0.0, .16, side) * uLeft : 0.0;
    if (dark < .01) discard;
    gl_FragColor = vec4(0.0, 0.0, 0.0, dark);
    return;
  }
  float thick = max(0.0, vThick);
  vec2 a = texture2D(uRipples, p / .37 + uTime * vec2(.05, -.09)).rg - .5, b = texture2D(uRipples, vec2(p.y, -p.x) / .19 + uTime * vec2(-.11, -.08)).rg - .5;
  vec2 slope = (a + vec2(-b.y, b.x)) * (.22 + .40 * smoothstep(.01, .08, thick));
  vec3 look = normalize(vAt - view_position), way = normalize(uSun), face = normalize(vFacing);
  if (dot(face, look) > 0.0) face = -face;
  vec3 normal = normalize(face - vec3(slope.x, 0.0, slope.y));
  if (dot(normal, look) > -.05) normal = normalize(normal - look * (dot(normal, look) + .05));
  float facing = clamp(-dot(look, normal), 0.0, 1.0), mirror = .085 + .915 * pow(1.0 - facing, 5.0);
  vec3 ray = reflect(look, normal);
  ray.y = abs(ray.y);
  float lit = clamp(dot(normal, way), 0.0, 1.0);

  // ---- The water: clear where it is thin, and it hides the floor where it stands high. The sun comes through the top of the wave.
  float body = 1.0 - exp(-thick * 24.0);
  float glow = vWave.w * (.35 + .65 * pow(clamp(1.0 - abs(dot(face, way)), 0.0, 1.0), 1.5));
  vec3 water = mix(thin, deep, smoothstep(.05, .85, body)) * (.50 + .75 * lit);
  water = mix(water, through * (.70 + .45 * lit), clamp(glow * .85, 0.0, 1.0));
  // The net of light the sun draws on the floor under it.
  vec2 q = (p + slope * .10) * 22.0;
  q += vec2(sin(q.y * 1.7 + uTime * 1.9), cos(q.x * 1.5 - uTime * 1.7)) * .55;
  float net = pow(max(0.0, 1.0 - abs(sin(q.x * 2.1) + sin(q.y * 2.3 + q.x * .6)) * .8), 3.0) * smoothstep(.004, .02, thick) * exp(-thick * 18.0);
  float alpha = clamp(.24 + .74 * body, 0.0, 1.0);
  vec3 seen = above(ray) * mirror;
  float spark = pow(max(0.0, dot(ray, way)), 500.0) * 3.5 + pow(max(0.0, dot(ray, way)), 40.0) * .20;

  // ---- Froth. It is left behind on the water, so it stays where it is on the floor, but for what the wave's front carries with it.
  float much = clamp(vWave.z * (.62 + .76 * soft(p * 5.0 + 3.0)), 0.0, 1.0);
  much = max(much, exp(-inside / .010) * .95);
  float froth = seaFroth(p, much) * smoothstep(.02, .16, much);
  // It has a thickness: lit on the side the sun is on, and darker on the other.
  float lump = froth < .02 ? 0.0 : soft(p * 60.0) * .6 + soft(p * 140.0) * .4, lean = froth < .02 ? 0.0 : lump - soft((p + way.xz * .006) * 60.0) * .6 - soft((p + way.xz * .006) * 140.0) * .4;
  vec3 white = vec3(.93, .965, .975) * clamp(.80 + .24 * lit + lean * .55, .58, 1.06);
  froth *= .80 + .20 * smoothstep(.2, .7, much);

  vec3 colour = water * alpha + vec3(1.0, .98, .90) * net * .30 + seen * (1.0 - froth) + vec3(1.0, .97, .90) * spark * (1.0 - froth);
  colour = mix(colour, white, froth);
  alpha = max(mix(alpha + (1.0 - alpha) * mirror, 1.0, froth), net * .3);
  float cover = smoothstep(0.0, .003, inside) * uLeft;
  gl_FragColor = vec4(min(colour, vec3(1.0)) * cover, alpha * cover);
}`

// aCorner: which corner of its quad, and 1 for mist; aSeed: four numbers of its own.
const sprayVertex = /* glsl */`
attribute vec3 aCorner;
attribute vec4 aSeed;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
uniform float uTime;
uniform vec4 uFront;       // the middle of its front, and how high it stands there
uniform vec4 uWay;         // the way it goes, how far it reaches to each side, and how much spray there is
varying vec2 vCorner;
varying vec2 vLook;
void main(void) {
  float mist = aCorner.z, lasts = mix(.26 + .22 * aSeed.y, .7, mist), turn = uTime / lasts + aSeed.x * 17.0, t = fract(turn) * lasts;
  float n = floor(turn), across = fract(sin(n * 12.9 + aSeed.z * 78.2) * 43758.5) * 2.0 - 1.0, r = fract(sin(n * 39.3 + aSeed.w * 11.1) * 24634.6);
  vec3 way = vec3(uWay.x, 0.0, uWay.y), over = vec3(-uWay.y, 0.0, uWay.x);
  float low = step(.45, aSeed.y) * (1.0 - mist);                        // from where it strikes the floor, or off its top
  vec3 from = uFront.xyz + over * across * uWay.z + way * mix(-.05, .015, low) + vec3(0.0, uFront.w * mix(.9, .12, low), 0.0);
  vec3 speed = way * (.10 + .55 * r) + over * (aSeed.w - .5) * .5 + vec3(0.0, mix(.45, .75, low) + .75 * aSeed.z * r, 0.0);
  vec3 head = from + speed * t * mix(1.0, .25, mist) + vec3(0.0, -4.9 * t * t * (1.0 - mist), 0.0), tail = head - (speed + vec3(0.0, -9.8 * t, 0.0)) * .007;
  float wide = mix(.0016 + .0055 * aSeed.x * aSeed.w * r, .035 + .09 * t, mist), alpha = uWay.w * mix(1.0, .16, mist) * smoothstep(lasts, lasts * .6, t) * step(uFront.y - .004, head.y);
  vec3 look = normalize(view_position - head), along = head - tail;
  along -= look * dot(along, look);
  along = normalize(along + vec3(1e-6, 0.0, 0.0));
  vec3 at = (aCorner.x > 0.0 ? head + along * wide : mix(tail, head, mist) - along * wide) + cross(along, look) * aCorner.y * wide;
  vCorner = aCorner.xy;
  vLook = vec2(mist, alpha);
  gl_Position = alpha > .003 ? matrix_viewProjection * vec4(at, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`
const sprayFragment = /* glsl */`
precision highp float;
varying vec2 vCorner;
varying vec2 vLook;
void main(void) {
  float r = dot(vCorner, vCorner), a = pow(max(0.0, 1.0 - r), mix(.7, 1.6, vLook.x)) * vLook.y;
  vec3 colour = mix(vec3(.70, .84, .90), vec3(1.0), clamp(vCorner.x * .5 + .5 + vLook.x, 0.0, 1.0));
  gl_FragColor = vec4(colour * a, a);
}`

const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v))
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

/** The breaker cut through from its foot to its tail: units ahead of its front, how high (1 is its top), how much froth, how much of a lip.
 *  Where it curls it hangs over; where it has broken it tumbles down its face. */
type Cut = readonly (readonly [ahead: number, high: number, froth: number, lip: number])[]
const tail: Cut = [[-128, .60, .52, .25], [-176, .40, .42, .1], [-240, .26, .36, 0], [-320, .15, .32, 0], [-420, .08, .30, 0], [-540, .02, .34, 0]]
const curls: Cut = [[14, 0, 1, 0], [6, .07, .95, 0], [-8, .12, .7, 0], [-24, .24, .3, .1], [-34, .42, .18, .5], [-35, .60, .2, .8], [-26, .76, .35, 1], [-8, .78, .8, 1], [4, .74, 1, .9], [4, .84, 1, .9], [-8, .94, .75, 1], [-28, 1, .3, 1], [-52, .97, .26, .8], [-86, .83, .42, .5], ...tail]
const breaks: Cut = [[18, 0, 1, 0], [15, .12, 1, 0], [9, .22, 1, 0], [3, .34, 1, 0], [-3, .46, 1, 0], [-9, .57, 1, .1], [-15, .67, 1, .1], [-21, .75, 1, .1], [-27, .82, 1, .2], [-34, .88, 1, .2], [-42, .92, 1, .3], [-54, .92, .9, .3], [-70, .87, .8, .3], [-94, .75, .66, .3], ...tail]
/** Rows of the sheet to each piece of the cut. */
const finer = 3
const rowsOf = (cut: Cut) => Array.from({ length: (cut.length - 1) * finer + 1 }, (_, i) => {
  const k = Math.min(cut.length - 2, Math.floor(i / finer)), t = i / finer - k, at = (j: number) => cut[clamp(j, 0, cut.length - 1)]
  const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)]
  return b.map((_, n) => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3))
})
const curl = rowsOf(curls), broken = rowsOf(breaks)
/** Units ahead of it that its shadow is drawn. */
const shadows = [70, 36, 14]

function noise(app: AppBase) {
  let r = 4021
  const dots = Uint8Array.from({ length: grain * grain * 4 }, () => (r = (r * 1664525 + 1013904223) % 4294967296) / 16777216)
  return new Texture(app.graphicsDevice, { name: 'Water noise', width: grain, height: grain, format: PIXELFORMAT_RGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, levels: [dots] })
}

/** One sheet that is laid afresh for each picture: `rows` from in front of the water to behind it, each `columns` across. */
function sheet(app: AppBase, kind: Kind, rows: number, columns: number, sun: readonly number[]) {
  const count = rows * columns, at = new Float32Array(count * 4), facing = new Float32Array(count * 3), wave = new Float32Array(count * 4), mesh = new Mesh(app.graphicsDevice)
  const order = new Uint16Array((rows - 1) * (columns - 1) * 6)
  let k = 0
  // From its foot to its tail, so that the lip goes over what lies under it.
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < columns - 1; c++) { const a = r * columns + c, b = a + columns; order.set([a, b, a + 1, a + 1, b, b + 1], k); k += 6 }
  mesh.clear(true, false, count, order.length)
  const material = new ShaderMaterial({ uniqueName: 'CampaignWater-' + kind, vertexGLSL: vertex, fragmentGLSL: fragment(kind), attributes: { aAt: SEMANTIC_POSITION, aFacing: SEMANTIC_NORMAL, aWave: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_PREMULTIPLIED
  material.cull = CULLFACE_NONE
  material.depthWrite = false
  material.setParameter('uSun', [...sun])
  material.setParameter('uNoise', noise(app))
  material.setParameter('uRipples', ripples(app.graphicsDevice))
  const node = new Entity('Campaign water', app)
  let instance: MeshInstance | undefined
  const dry = new Float32Array(dryMost * 4)
  return {
    /** Puts one corner of it, in metres. */
    put(r: number, c: number, x: number, up: number, y: number, thick: number, across: number, behind: number, froth: number, lip: number) {
      const i = (r * columns + c) * 4
      at[i] = x; at[i + 1] = up; at[i + 2] = y; at[i + 3] = thick
      wave[i] = across; wave[i + 1] = behind; wave[i + 2] = froth; wave[i + 3] = lip
    },
    show(time: number, left: number, round: readonly (Spot & { radius: number })[], metres: number) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
        const a = (r * columns + Math.max(0, c - 1)) * 4, b = (r * columns + Math.min(columns - 1, c + 1)) * 4, d = (Math.max(0, r - 1) * columns + c) * 4, e = (Math.min(rows - 1, r + 1) * columns + c) * 4
        const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2], vx = at[e] - at[d], vy = at[e + 1] - at[d + 1], vz = at[e + 2] - at[d + 2]
        const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux, l = Math.hypot(nx, ny, nz) || 1, i = (r * columns + c) * 3
        facing[i] = nx / l; facing[i + 1] = ny / l; facing[i + 2] = nz / l
      }
      mesh.setPositions(at, 4)
      mesh.setNormals(facing)
      mesh.setUvs(0, wave, 4)
      mesh.setIndices(order)
      mesh.update(undefined, false)
      if (!instance) {
        instance = new MeshInstance(mesh, material)
        instance.cull = false
        instance.drawBucket = 100        // after the puddles that it runs over
        node.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false })
        app.root.addChild(node)
      }
      dry.fill(0)
      round.slice(0, dryMost).forEach((spot, i) => dry.set([spot.x * metres, spot.y * metres, spot.radius * metres, 0], i * 4))
      material.setParameter('uDry[0]', dry)
      material.setParameter('uTime', time % 600)
      material.setParameter('uLeft', left)
      node.enabled = true
    },
    hide() { node.enabled = false },
  }
}

/** What flies off its front. */
function spray(app: AppBase, many: number, mists: number) {
  let r = 57
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const corners: number[] = [], seeds: number[] = [], order: number[] = []
  for (let k = 0; k < many + mists; k++) {
    const first = k * 4, own = [random(), random(), random(), random()]
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corners.push(x, y, k < many ? 0 : 1); seeds.push(...own) }
    order.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  const mesh = new Mesh(app.graphicsDevice)
  mesh.setPositions(corners)
  mesh.setUvs(0, seeds, 4)
  mesh.setIndices(order)
  mesh.update()
  const material = new ShaderMaterial({ uniqueName: 'CampaignSpray', vertexGLSL: sprayVertex, fragmentGLSL: sprayFragment, attributes: { aCorner: SEMANTIC_POSITION, aSeed: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_PREMULTIPLIED
  material.cull = CULLFACE_NONE
  material.depthWrite = false
  const node = new Entity('Campaign spray', app), instance = new MeshInstance(mesh, material)
  instance.cull = false
  instance.drawBucket = 90              // on top of the water
  node.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false })
  instance.setCustomAabb(new BoundingBox(new Vec3(), new Vec3(9, 3, 9)))
  app.root.addChild(node)
  return (time: number, at?: Spot & { wayX: number; wayY: number; half: number; high: number; much: number }, metres = 1) => {
    node.enabled = !!at && at.much > .02
    if (!at) return
    material.setParameter('uTime', time % 600)
    material.setParameter('uFront', [at.x * metres, at.z * metres, at.y * metres, at.high * metres])
    material.setParameter('uWay', [at.wayX, at.wayY, at.half * metres, at.much])
  }
}

type Surge = Extract<Water, { kind: 'surge' }>
/** s it takes to come down on a car. */
const crashes = .55
/** Water that follows the road. */
function surgeView(app: AppBase, metres: number, sun: readonly number[]) {
  const columns = 37, rows = curl.length + shadows.length, water = sheet(app, 'surge', rows, columns, sun), drops = spray(app, 420, 26)
  /** Having caught the car it is put back down the road (chase.ts). It crashes down where it was first, and then rises again there. */
  let last: Surge | undefined, crashed: Surge | undefined, since = 9, drawn = 0
  function draw(now: Surge, seconds: number) {
    if (last && now.front < last.front - 150 && now.time > last.time) { crashed = last; since = 0 }
    if (last && now.time < last.time) since = 9
    since += Math.min(.05, Math.max(0, seconds - drawn))
    drawn = seconds
    last = now
    if (since < crashes && crashed) lay({ ...crashed, time: crashed.time + since, left: crashed.left * (1 - smooth(.1, 1, since / crashes)), ahead: crashed.ahead - 150 * Math.sin(since / crashes * 1.5) }, seconds)
    else lay({ ...now, left: now.left * smooth(0, .5, since - crashes) }, seconds)
  }
  function lay({ spine, step, ahead, wide, high, left, time }: Surge, seconds: number) {
    if (left <= .02) { water.hide(); drops(seconds); return }
    // The road turns in short straights, and water does not.
    let line = spine.map(({ x, y, z }) => [x, y, z])
    for (let pass = 0; pass < 6; pass++) line = line.map((spot, i) => i && i < line.length - 1 ? spot.map((v, n) => (line[i - 1][n] + 2 * v + line[i + 1][n]) / 4) : spot)
    const ways = line.map((_, i) => { const a = line[Math.min(line.length - 1, i + 1)], b = line[Math.max(0, i - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] })
    /** The middle of the road so far ahead of the wave's front, and which way it goes there. */
    const on = (units: number) => { const v = clamp((ahead - units) / step, 0, line.length - 1.001), i = Math.floor(v), t = v - i, mix = (a: number, b: number) => a + (b - a) * t, l = line[i], m = line[i + 1], w = ways[i], n = ways[i + 1]
      return [mix(l[0], m[0]), mix(l[1], m[1]), mix(l[2], m[2]), mix(w[0], n[0]), mix(w[1], n[1])] }
    const half = wide / 2 * (.35 + .65 * left)
    for (let c = 0; c < columns; c++) {
      const across = c / (columns - 1) * 2 - 1, u = across * half
      // Part of it curls while the next part breaks, and that runs along it.
      const curling = smooth(.30, .75, .5 + .34 * Math.sin(u * .031 + time * 1.5) + .24 * Math.sin(u * .067 - time * 2.3 + 1))
      const top = high * left * (1 - .75 * Math.abs(across) ** 3) * (1 + .09 * Math.sin(u * .05 + time * 3.1) + .05 * Math.sin(u * .13 - time * 4.3))
      // Its middle is ahead, and its edge runs out in tongues.
      const lead = -34 * across * across + 9 * Math.sin(u * .043 + time * 1.9) + 5 * Math.sin(u * .11 - time * 3.3)
      for (let r = 0; r < rows; r++) {
        const k = r - shadows.length, a = curl[Math.max(0, k)], b = broken[Math.max(0, k)], mix = (n: number) => b[n] + (a[n] - b[n]) * curling
        const fade = clamp(1 + mix(0) / 300), off = k < 0 ? shadows[r] + mix(0) : mix(0), units = off * (off < 0 ? .3 + .7 * left : 1) + lead * fade
        const [x, y, z, wayX, wayY] = on(units), froth = clamp(mix(2)), behind = -off
        const wander = 1 + .07 * Math.sin((x + y) * .021 + across * 2) * (1 - fade)
        // Froth stands up in lumps; the rest heaves a little.
        const lumps = k < 1 ? 0 : froth * froth * 5 * (Math.sin(u * .19 + time * 9 + r) * Math.sin(r * .9 - time * 11) + .6 * Math.sin(u * .37 - time * 7 + r * 1.7)) * Math.min(1, mix(1) * 4)
        const up = k < 0 ? 0 : Math.max(0, mix(1)) * top + lumps * left
        water.put(r, c, (x - wayY * u * wander) * metres, (z + 2.2 + up) * metres, (y + wayX * u * wander) * metres, k < 0 ? -shadows[r] * metres : up * metres, across, behind * metres, froth * left, clamp(mix(3)))
      }
    }
    water.show(seconds, smooth(0, .25, left), [], metres)
    const [x, y, z, wayX, wayY] = on(-4), l = Math.hypot(wayX, wayY) || 1
    drops(seconds, { x, y, z, wayX: wayX / l, wayY: wayY / l, half: half * .86, high: high * left, much: left }, metres)
  }
  return { draw, hide() { water.hide(); drops(0); last = undefined; since = 9 } }
}

/** Units behind the front of the Beach's wave that its rows lie: close together where it is steep. */
const waveRows = [-90, -42, -16, 0, 6, 12, 18, 25, 33, 42, 53, 66, 82, 100, 122, 148, 178, 212, ...Array.from({ length: 34 }, (_, i) => 246 + i * 40)]
/** Water over all the low ground round the car. */
function tideView(app: AppBase, metres: number, sun: readonly number[], ground: Ground) {
  const columns = 61, reach = 980, water = sheet(app, 'tide', waveRows.length, columns, sun), drops = spray(app, 520, 40), cell = 24, known = new Map<number, number>()
  /** How high the sand is, from a grid that is filled in as it is asked for. */
  function corner(i: number, j: number) {
    const key = i * 4096 + j
    let high = known.get(key)
    if (high === undefined) known.set(key, high = ground(i * cell, j * cell) ?? 0)
    return high
  }
  function sand(x: number, y: number) {
    const u = x / cell, v = y / cell, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j
    return (corner(i, j) * (1 - s) + corner(i + 1, j) * s) * (1 - t) + (corner(i, j + 1) * (1 - s) + corner(i + 1, j + 1) * s) * t
  }
  function draw({ at, age, lasts, high, dry }: Extract<Water, { kind: 'tide' }>, seconds: number) {
    // It reaches the car as its time comes, runs on up the beach, and drains back the way it came.
    const drains = clamp((age - lasts) / tideDrains), front = at.y - (age < lasts ? Math.max(-1500, Math.min(900, age * 1150)) : 900 - 1500 * drains * drains), left = 1 - smooth(.05, .9, drains), running = 1 - smooth(.5, 1.1, age)
    const cx = Math.round(at.x / 32) * 32
    for (let c = 0; c < columns; c++) {
      const across = c / (columns - 1) * 2 - 1, x = cx + across * reach, lead = 26 * Math.sin(x * .0052 + 2.4) + 15 * Math.sin(x * .0153 + 1.3) + 6 * Math.sin(x * .041 + seconds * 2)
      const breaks = .5 + .5 * Math.sin(x * .013 + seconds * 1.3)
      for (let r = 0; r < waveRows.length; r++) {
        const behind = waveRows[r], y = front + lead + behind, floor = sand(x, y), wet = behind > 0
        const crest = wet ? running * high * (behind < 48 ? smooth(-6, 48, behind) : Math.exp(-(behind - 48) / 90)) * (.85 + .15 * Math.sin(x * .019 - seconds * 2)) : 0
        const film = wet ? (Math.min(1, behind / 30) * 9 + 1.8 * Math.sin(x * .023 + seconds * 2.1) * Math.sin(y * .031 + seconds * 2.7)) * left : 0
        const froth = wet ? clamp(running * (behind < 30 ? 1.1 : .30 + .8 * Math.exp(-(behind - 30) / 26) + .22 * breaks) + .20 + .22 * drains + .1 * breaks) : 1
        const lumps = wet && behind < 90 ? running * 4 * Math.sin(x * .17 + seconds * 8) * Math.sin(behind * .21 - seconds * 10) : 0
        // Ground that stands clear of it holds it back.
        const over = Math.max(0, film + crest + lumps) - Math.max(0, floor - 24) * 1.5
        water.put(r, c, x * metres, (floor + 1.5 + Math.max(0, over)) * metres, y * metres, wet ? over * metres : behind * metres, across, behind * metres, froth, running * smooth(14, 44, behind) * Math.exp(-Math.max(0, behind - 48) / 60))
      }
    }
    water.show(seconds, left, dry, metres)
    drops(seconds, { x: cx, y: front + 6, z: sand(cx, front), wayX: 0, wayY: -1, half: reach * .9, high: high * running, much: running }, metres)
  }
  return { draw, hide() { water.hide(); drops(0) } }
}
/** s before its time that the Beach's wave is first drawn, and that it takes to drain away afterwards. */
export const tideShows = 1.1, tideDrains = .75

/** Draws whichever of them the rules say there is. */
export function waveView(app: AppBase, metres: number, sun: readonly number[], ground: Ground) {
  let surge: ReturnType<typeof surgeView> | undefined, tide: ReturnType<typeof tideView> | undefined
  /** Makes the Beach's wave before it is needed, out of sight: it is some seconds before the first one comes, and the car is at speed by then. */
  const warm = (at: Spot & { z: number }) => { tide ??= tideView(app, metres, sun, ground); tide.draw({ kind: 'tide', at, age: 0, lasts: 1, high: 1, dry: [] }, 0); tide.hide() }
  return Object.assign((water: Water | undefined, seconds: number) => {
    if (water?.kind === 'surge' && water.left > .03) (surge ??= surgeView(app, metres, sun)).draw(water, seconds)
    else surge?.hide()
    if (water?.kind === 'tide' && water.age > -tideShows && water.age < water.lasts + tideDrains) (tide ??= tideView(app, metres, sun, ground)).draw(water, seconds)
    else tide?.hide()
  }, { warm })
}
