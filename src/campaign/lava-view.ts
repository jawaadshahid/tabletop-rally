// The Living Room's floor as lava, and the cushions, books and games boxes to stand on (lava-boss.ts). The lava is one flat sheet over the
// whole floor that comes up through it, so whatever stands higher keeps its own outline: plates of dark crust that drift, crack and
// open on what glows underneath, with blisters that swell and burst. Embers fly off it. A car that it burns blackens and smokes as one does
// on the Kitchen's hob (../kitchen/burnt.ts), and sounds of lava (lava-sounds.ts).
import {
  ADDRESS_REPEAT, BLEND_PREMULTIPLIED, BoundingBox, BoxGeometry, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, SEMANTIC_POSITION,
  SEMANTIC_TEXCOORD0, ShaderMaterial, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import { hazardSounds, hazardVoices } from '../audio.ts'
import { wreckFade } from '../garage/garage-physics.ts'
import { burnsIn, toastPaint, toastSmoke } from '../kitchen/burnt.ts'
import { padSize, plump } from './lava-boss.ts'
import { lavaSounds } from './lava-sounds.ts'
import type { Lava, Pad } from './lava-boss.ts'

/** How many of the things in it glow round their foot at once, and how many dots its noise is across. */
const near = 10, grain = 128

const vertex = /* glsl */`
attribute vec3 aAt;
uniform mat4 matrix_viewProjection;
uniform float uLevel;
varying vec2 vAt;
void main(void) { vAt = aAt.xz; gl_Position = matrix_viewProjection * vec4(aAt.x, uLevel, aAt.z, 1.0); }`
const fragment = /* glsl */`
precision highp float;
varying vec2 vAt;
uniform float uTime;
uniform float uCover;          // how much of the floor it has
uniform vec4 uRound[${near}];  // x, y and how far out each thing in it reaches, and how much of it is left
uniform sampler2D uNoise;
vec4 dots(vec2 cell) { return texture2D(uNoise, (cell + .5) / ${grain}.0); }
float soft(vec2 p) { vec2 i = floor(p), f = p - i; return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + .5) / ${grain}.0).r; }
/** From cold crust to white hot. */
vec3 heat(float t) {
  vec3 c = mix(vec3(.030, .016, .016), vec3(.36, .022, .004), smoothstep(.10, .34, t));
  c = mix(c, vec3(.96, .19, .012), smoothstep(.30, .56, t));
  c = mix(c, vec3(1.0, .56, .07), smoothstep(.54, .78, t));
  return mix(c, vec3(1.0, .93, .58), smoothstep(.76, 1.02, t));
}
void main(void) {
  // Slow streams carry the plates along, each at its own pace, and bend them.
  float slow = uTime * .035;
  vec2 bend = vec2(soft(vAt * 4.2 + slow), soft(vAt * 4.2 + 31.0 - slow)) - .5;
  vec2 p = vAt * 9.6 + bend * 2.3 + vec2(slow * 1.3, slow * .8);
  // The nearest two plates.
  vec2 cell = floor(p), at = p - cell, to = vec2(0.0);
  float first = 9.0, second = 9.0;
  vec4 own = vec4(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec4 r = dots(cell + g);
    vec2 d = g + .5 + .40 * sin(uTime * (.10 + .16 * r.b) + 6.283 * r.rg) - at;
    float l = dot(d, d);
    if (l < first) { second = first; first = l; own = r; to = d; } else if (l < second) second = l;
  }
  float middle = sqrt(first), gap = sqrt(second) - middle;
  float rough = soft(vAt * 46.0 + own.rg * 9.0) * .55 + soft(vAt * 103.0) * .30 + soft(vAt * 211.0) * .15;
  float stream = soft(vAt * 2.3 - slow * 1.7) * .62 + soft(vAt * 5.9 + vec2(slow, -slow) * 2.0) * .38;

  // ---- What the floor still has: it comes through along the cracks first, and spreads from there.
  float field = clamp(gap * 1.25 + (rough - .5) * .22 + (stream - .5) * .75 + .10, 0.0, 1.4);
  float inside = uCover * 1.55 - field;
  if (uCover > .98) inside = 1.0;
  if (inside < -.12) discard;

  // ---- How hot it is: bright in the cracks, wide open where the stream runs hard, and thin crust elsewhere glows a dull red.
  float opened = smoothstep(.50, .80, stream), crack = 1.0 - smoothstep(.0, .11 + .30 * opened, gap + (rough - .5) * .20);
  float pulse = .90 + .10 * sin(uTime * 1.7 + stream * 17.0);
  float t = crack * (.60 + .38 * opened) * pulse + exp(-gap * 6.0) * .22 + opened * .24 * (1.0 - .6 * rough) + (stream - .45) * .16;
  // Finer veins across the bigger plates.
  float vein = 1.0 - abs(soft(p * 3.1 + own.ba * 20.0) * 2.0 - 1.0);
  t += pow(vein, 9.0) * (.20 + .30 * opened);
  // Where it is open a skin keeps forming on it, drawn out along the way it runs, and tearing.
  vec2 along = vAt * 15.0 + bend * 9.0;
  float torn = soft(along + vec2(uTime * .10, uTime * .06)) * .55 + soft(along * vec2(2.7, 2.1) - uTime * .09) * .30 + rough * .25;
  t -= smoothstep(.34, .66, torn) * (.20 + .34 * opened) * smoothstep(.30, .75, t);
  // A blister on some of them swells, bursts, and leaves a ring.
  float turn = uTime * (.13 + .15 * own.g) + own.r * 9.0, age = fract(turn), has = step(.66, fract(own.b * 7.3 + floor(turn) * .37));
  float size = .06 + .22 * smoothstep(0.0, .62, age), burst = smoothstep(.62, .66, age), gone = 1.0 - smoothstep(.70, .98, age);
  float dome = (1.0 - smoothstep(size * .82, size, middle)) * (1.0 - burst), ring = exp(-pow((middle - size - burst * (age - .62) * .55) * 22.0, 2.0)) * gone * (.35 + .65 * burst);
  t += has * (dome * (.10 + .34 * age) + ring * .34 + burst * gone * (1.0 - smoothstep(0.0, size, middle)) * .5);

  // ---- Round whatever stands in it, and at its own edge as it spreads, the crust is broken up.
  float foot = 9.0;
  for (int i = 0; i < ${near}; i++) if (uRound[i].w > 0.0) foot = min(foot, length(vAt - uRound[i].xy) - uRound[i].z);
  t += .46 * exp(-max(0.0, foot) / .022) * (.65 + .5 * rough);
  t = max(t, (1.0 - smoothstep(0.0, .16, inside)) * .92);

  // ---- The crust: rough rock, lit from the window, its edges turned up. It shows less the hotter it is.
  float lean = rough - soft((vAt + vec2(.0032, -.0045)) * 46.0 + own.rg * 9.0) * .55 - soft((vAt + vec2(.0032, -.0045)) * 103.0) * .30 - .075;
  vec3 rock = vec3(.105, .080, .076) * (.45 + .75 * rough + .25 * own.g) * clamp(1.0 + lean * 3.4, .25, 2.2);
  rock += vec3(.20, .055, .016) * smoothstep(.40, .10, gap) * .6;
  float cold = 1.0 - smoothstep(.16, .44, t);
  vec3 colour = heat(clamp(t, 0.0, 1.08)) + rock * cold;
  // Hot rock lights the air just over it.
  colour += vec3(.20, .040, .004) * (.35 + stream) * (1.0 - cold * .55);

  float solid = smoothstep(-.012, .012, inside), glow = (1.0 - solid) * exp(min(0.0, inside) * 26.0) * .62 * min(1.0, uCover * 9.0);
  solid *= min(1.0, uCover * 14.0);
  // Its glow on the boards ahead of it only adds light.
  gl_FragColor = vec4(min(colour, vec3(1.0)) * solid + vec3(1.0, .30, .05) * glow, solid);
}`

// aCorner: which corner of its quad; aSeed: four numbers of its own.
const emberVertex = /* glsl */`
attribute vec2 aCorner;
attribute vec4 aSeed;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
uniform float uTime;
uniform float uLevel;
uniform vec3 uMiddle;      // x, y, and how much there is
varying vec2 vCorner;
varying vec2 vLook;
void main(void) {
  float lasts = 1.1 + 1.9 * aSeed.x, turn = uTime / lasts + aSeed.y * 19.0, t = fract(turn), n = floor(turn);
  vec2 r = fract(sin(vec2(n * 12.9 + aSeed.z * 78.2, n * 39.3 + aSeed.w * 11.1)) * 43758.5) - .5;
  // Each has its own place on the floor, so they stay behind as the picture moves on.
  vec2 wide = vec2(2.6, 2.6), home = (aSeed.zw + r) * wide, on = uMiddle.xy + mod(home - uMiddle.xy + wide * .5, wide) - wide * .5;
  float up = t * (.10 + .34 * aSeed.x), sway = .030 * sin(t * 9.0 + aSeed.w * 6.3) * t;
  vec3 at = vec3(on.x + sway + .05 * t, uLevel + up, on.y + sway * .7);
  vec3 look = normalize(view_position - at), side = normalize(cross(vec3(0.0, 1.0, 0.0), look)), over = cross(look, side);
  float size = mix(.0022, .0052, aSeed.w * aSeed.w) * (1.0 - .6 * t);
  at += (side * aCorner.x + over * aCorner.y) * size * 2.2;
  vCorner = aCorner;
  vLook = vec2(1.0 - t, uMiddle.z * smoothstep(0.0, .06, t) * smoothstep(1.0, .55, t) * (.6 + .4 * sin(uTime * 23.0 + aSeed.y * 40.0)));
  gl_Position = vLook.y > .01 ? matrix_viewProjection * vec4(at, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`
const emberFragment = /* glsl */`
precision highp float;
varying vec2 vCorner;
varying vec2 vLook;
void main(void) {
  float r = length(vCorner), core = smoothstep(.46, .26, r), halo = pow(max(0.0, 1.0 - r), 2.4) * .5;
  gl_FragColor = vec4((mix(vec3(1.0, .22, .02), vec3(1.0, .82, .38), vLook.x) * core + vec3(1.0, .28, .04) * halo) * vLook.y, core * vLook.y * .7);
}`

type Pen = CanvasRenderingContext2D
/** A picture painted once: `draw` has a square of 256 to fill. */
function painted(app: AppBase, name: string, draw: (pen: Pen, size: number) => void) {
  const paper = document.createElement('canvas'), size = paper.width = paper.height = 256
  draw(paper.getContext('2d')!, size)
  const texture = new Texture(app.graphicsDevice, { name, width: size, height: size, format: PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT })
  texture.setSource(paper)
  return texture
}
/** The weave of cloth over whatever is under it. */
function weave(pen: Pen, size: number) {
  for (let i = 0; i < size; i += 3) {
    pen.fillStyle = i % 2 ? 'rgba(255,255,255,.055)' : 'rgba(0,0,0,.07)'
    pen.fillRect(i, 0, 1.4, size)
    pen.fillRect(0, i, size, 1.4)
  }
}
const cloths: ((pen: Pen, size: number) => void)[] = [
  // A red one with cream checks, a mustard one with stripes, and a teal one with diamonds.
  (pen, size) => { pen.fillStyle = '#b5323a'; pen.fillRect(0, 0, size, size); for (const [at, wide, c] of [[34, 30, 'rgba(255,240,214,.34)'], [84, 8, 'rgba(40,12,20,.4)'], [164, 8, 'rgba(40,12,20,.4)'], [192, 30, 'rgba(255,240,214,.34)']] as const) { pen.fillStyle = c; pen.fillRect(at, 0, wide, size); pen.fillRect(0, at, size, wide) } },
  (pen, size) => { pen.fillStyle = '#d99a2b'; pen.fillRect(0, 0, size, size); for (let i = 0; i < 6; i++) { pen.fillStyle = '#f6e6c4'; pen.fillRect(14 + i * 43, 0, 12, size); pen.fillStyle = '#7e4a1c'; pen.fillRect(30 + i * 43, 0, 3, size) } },
  (pen, size) => { pen.fillStyle = '#23747a'; pen.fillRect(0, 0, size, size); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const [r, c] of [[29, '#efe2c4'], [22, '#23747a'], [12, '#e58a4e']] as const) { pen.fillStyle = c; pen.beginPath(); const x = 32 + i * 64, y = 32 + j * 64; pen.moveTo(x, y - r); pen.lineTo(x + r, y); pen.lineTo(x, y + r); pen.lineTo(x - r, y); pen.fill() } },
]
const covers = [['#27406e', '#e8c76a', 'THE LONG', 'WAY ROUND'], ['#7c2430', '#f0dcae', 'A HOUSE', 'OF WHEELS'], ['#2d5a3d', '#f1e3bd', 'NINE LAPS', 'TO HOME']] as const
/** The front of a book, or the lid of a game: the way it is read is along the car's way. */
function cover(pen: Pen, size: number, [back, ink, one, two]: readonly [string, string, string, string], game: boolean) {
  pen.fillStyle = back
  pen.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) { pen.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)'; pen.fillRect((i * 97.3) % size, (i * 53.9) % size, 5, 2) }
  pen.strokeStyle = ink
  pen.lineWidth = 4
  pen.strokeRect(16, 16, size - 32, size - 32)
  if (game) for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) { pen.fillStyle = (i + j) % 2 ? ink : '#23272f'; pen.fillRect(24 + i * 26, 150 + j * 26, 26, 26) }
  else { pen.lineWidth = 3; pen.beginPath(); pen.arc(size / 2, 182, 32, 0, 7); pen.stroke(); pen.beginPath(); pen.arc(size / 2, 182, 13, 0, 7); pen.stroke() }
  pen.fillStyle = ink
  pen.textAlign = 'center'
  pen.font = '900 33px Georgia, serif'
  pen.fillText(one, size / 2, 76)
  pen.fillText(two, size / 2, 122)
}

export function lavaView(app: AppBase, metres: number) {
  const { graphicsDevice: device } = app, root = new Entity('Lava', app)
  app.root.addChild(root)
  let r = 9176
  const roll = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const noise = new Texture(device, { name: 'Lava noise', width: grain, height: grain, format: PIXELFORMAT_RGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT,
    levels: [Uint8Array.from({ length: grain * grain * 4 }, () => roll() * 256)] })

  // ---- The sheet, from wall to wall.
  const flat = new Mesh(device), wide = 2344 * metres, deep = 1800 * metres
  flat.setPositions([-wide, 0, -deep, wide, 0, -deep, wide, 0, deep, -wide, 0, deep])
  flat.setIndices([0, 2, 1, 0, 3, 2])
  flat.update()
  const lava = new ShaderMaterial({ uniqueName: 'CampaignLava', vertexGLSL: vertex, fragmentGLSL: fragment, attributes: { aAt: SEMANTIC_POSITION } })
  Object.assign(lava, { blendType: BLEND_PREMULTIPLIED, cull: CULLFACE_NONE, depthWrite: false })
  lava.setParameter('uNoise', noise)
  const sheet = new Entity('Lava sheet', app), surface = new MeshInstance(flat, lava)
  surface.cull = false
  surface.drawBucket = 100
  sheet.addComponent('render', { meshInstances: [surface], castShadows: false, receiveShadows: false })
  root.addChild(sheet)

  // ---- Embers.
  const corners: number[] = [], seeds: number[] = [], order: number[] = [], sparks = new Mesh(device)
  for (let k = 0; k < 150; k++) {
    const own = [roll(), roll(), roll(), roll()]
    for (const corner of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corners.push(...corner); seeds.push(...own) }
    order.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3)
  }
  sparks.setVertexStream(SEMANTIC_POSITION, corners, 2)
  sparks.setUvs(0, seeds, 4)
  sparks.setIndices(order)
  sparks.update()
  const fire = new ShaderMaterial({ uniqueName: 'CampaignEmbers', vertexGLSL: emberVertex, fragmentGLSL: emberFragment, attributes: { aCorner: SEMANTIC_POSITION, aSeed: SEMANTIC_TEXCOORD0 } })
  Object.assign(fire, { blendType: BLEND_PREMULTIPLIED, cull: CULLFACE_NONE, depthWrite: false })
  const flying = new Entity('Embers', app), swarm = new MeshInstance(sparks, fire)
  swarm.cull = false
  swarm.drawBucket = 90
  swarm.setCustomAabb(new BoundingBox(new Vec3(), new Vec3(9, 3, 9)))
  flying.addComponent('render', { meshInstances: [swarm], castShadows: false, receiveShadows: false })
  root.addChild(flying)

  // ---- What there is to stand on. A lit thing here has no light from the room's walls, so each shows some of its own colour.
  const skins = new Map<string, StandardMaterial>()
  function skin(name: string, make: () => { map?: Texture; colour?: string; gloss?: number }) {
    let made = skins.get(name)
    if (!made) {
      const { map, colour = '#ffffff', gloss = .25 } = make()
      made = new StandardMaterial()
      const c = new Color().fromString(colour)
      Object.assign(made, { diffuse: c, gloss, useSkybox: false, emissive: new Color(c.r * .5, c.g * .5, c.b * .5), ...map ? { diffuseMap: map, emissiveMap: map } : {} })
      made.update()
      skins.set(name, made)
    }
    return made
  }
  const block = Mesh.fromGeometry(device, new BoxGeometry())
  function box(on: Entity, material: StandardMaterial, size: [number, number, number], at: [number, number, number], turn = 0) {
    const node = new Entity('Part', app)
    node.addComponent('render', { meshInstances: [new MeshInstance(block, material)], castShadows: true, receiveShadows: true })
    node.setLocalScale(size[0] * metres, size[1] * metres, size[2] * metres)
    node.setLocalPosition(at[0] * metres, at[1] * metres, at[2] * metres)
    node.setLocalEulerAngles(0, turn, 0)
    on.addChild(node)
  }
  /** A stuffed cushion: its corners drawn in, a button in the middle, creases running to it, and piping round its seam. */
  let stuffed: Mesh | undefined, piping: Mesh | undefined
  function cushionMeshes() {
    const [half, , high] = padSize.cushion, n = 30, positions: number[] = [], uvs: number[] = [], indices: number[] = []
    const edge = (u: number, v: number) => [u * half * (1 - .10 * (1 - v * v)) * metres, v * half * (1 - .10 * (1 - u * u)) * metres]
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      // Closer together towards the seam, where it is steep.
      const u = Math.sin((i / n - .5) * Math.PI), v = Math.sin((j / n - .5) * Math.PI), far = Math.hypot(u, v), [x, z] = edge(u, v), a = Math.atan2(v, u)
      const crease = .55 * Math.sin(a * 8) * Math.exp(-((far - .28) ** 2) / .03) + .7 * Math.sin(a * 12 + 1) * Math.exp(-((far - 1.05) ** 2) / .03) * plump(u, v)
      positions.push(x, (.8 + Math.max(plump(u, v), .85 * (1 - u * u) ** .5 * (1 - v * v) ** .5) * high * .97 - 4.6 * Math.exp(-far * far / .012) + crease) * metres, z)
      uvs.push(u * .5 + .5, v * .5 + .5)
      if (i < n && j < n) { const at = i * (n + 1) + j; indices.push(at, at + 1, at + n + 1, at + 1, at + n + 2, at + n + 1) }
    }
    const top = new Mesh(device), normals = new Float32Array(positions.length)
    for (let k = 0; k < indices.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map(i => indices[k + i] * 3), p = (i: number, m: number) => positions[i + m]
      const ux = p(b, 0) - p(a, 0), uy = p(b, 1) - p(a, 1), uz = p(b, 2) - p(a, 2), vx = p(c, 0) - p(a, 0), vy = p(c, 1) - p(a, 1), vz = p(c, 2) - p(a, 2)
      for (const i of [a, b, c]) { normals[i] += uy * vz - uz * vy; normals[i + 1] += uz * vx - ux * vz; normals[i + 2] += ux * vy - uy * vx }
    }
    for (let i = 0; i < normals.length; i += 3) { const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1; for (let m = 0; m < 3; m++) normals[i + m] /= l }
    top.setPositions(positions)
    top.setNormals(normals)
    top.setUvs(0, uvs)
    top.setIndices(indices)
    top.update()
    // The piping: a cord round the seam.
    const cord: number[] = [], facing: number[] = [], turns: number[] = [], long = 96, sides = 7
    for (let i = 0; i <= long; i++) {
      const s = i / long * 4 % 4, k = Math.floor(s), t = (s - k) * 2 - 1, [u, v] = [[t, -1], [1, t], [-t, 1], [-1, -t]][k], [x, z] = edge(u, v), [ox, oz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][k]
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2, up = Math.sin(a), out = Math.cos(a)
        cord.push(x + ox * out * 2.1 * metres, (3 + up * 2.1) * metres, z + oz * out * 2.1 * metres)
        facing.push(ox * out, up, oz * out)
        if (i < long && j < sides) { const at = i * (sides + 1) + j; turns.push(at, at + 1, at + sides + 1, at + 1, at + sides + 2, at + sides + 1) }
      }
    }
    piping = new Mesh(device)
    piping.setPositions(cord)
    piping.setNormals(facing)
    piping.setIndices(turns)
    piping.update()
    return stuffed = top
  }

  type Made = { node: Entity; kind: Pad['kind']; look: number; cloth?: StandardMaterial; scorched: number }
  function build({ kind, look }: Pad): Made {
    const node = new Entity('To stand on: ' + kind, app), [halfX, halfY, high] = padSize[kind]
    root.addChild(node)
    if (kind === 'cushion') {
      // Its own cloth, since each is scorched by itself.
      const cloth = skin('cloth' + look, () => ({ map: painted(app, 'Cloth ' + look, (pen, size) => { cloths[look](pen, size); weave(pen, size) }), gloss: .12 })).clone(), top = stuffed ?? cushionMeshes(), body = new Entity('Cushion', app)
      cloth.cull = CULLFACE_NONE
      cloth.update()
      const cord = skin('cord' + look, () => ({ colour: ['#f3e3c4', '#7e4a1c', '#e58a4e'][look] }))
      body.addComponent('render', { meshInstances: [new MeshInstance(top, cloth), new MeshInstance(piping!, cord)], castShadows: true, receiveShadows: true })
      node.addChild(body)
      return { node, kind, look, cloth, scorched: 0 }
    }
    const paper = skin('paper', () => ({ map: painted(app, 'Pages', (pen, size) => { pen.fillStyle = '#efe4c8'; pen.fillRect(0, 0, size, size); for (let i = 0; i < size; i += 6) { pen.fillStyle = `rgba(110,84,48,${.14 + .16 * (i * 37 % 10) / 10})`; pen.fillRect(0, i, size, 2) } }) }))
    const front = (i: number, game: boolean) => skin((game ? 'lid' : 'cover') + i, () => ({ map: painted(app, 'Cover ' + i, (pen, size) => cover(pen, size, game ? [['#c8452e', '#fff1cf', 'CHECK', 'MATES'], ['#2f6fb0', '#fff1cf', 'LEDGE', 'RUNNERS'], ['#5b3b86', '#ffe39a', 'SNAKES &', 'SPANNERS']][i] as [string, string, string, string] : covers[i], game)), gloss: .5 }))
    const plain = (i: number) => skin('back' + i, () => ({ colour: covers[i][0], gloss: .4 }))
    if (kind === 'box') {
      const lid = front(look, true), side = skin('side' + look, () => ({ colour: ['#a63722', '#255a92', '#4a2f6e'][look], gloss: .4 }))
      box(node, side, [2 * halfX - 5, high - 6, 2 * halfY - 5], [0, (high - 6) / 2, 0])
      box(node, side, [2 * halfX, high * .62, 2 * halfY], [0, high * .62 / 2 + high * .37, 0])
      box(node, lid, [2 * halfX - .6, .6, 2 * halfY - .6], [0, high - .1, 0], 0)
      return { node, kind, look, scorched: 0 }
    }
    // Two books, the smaller on the bigger and not quite straight on it. Pages between boards, with a spine down one side.
    for (const [i, long, wideness, low, thick, turn] of [[(look + 1) % 3, 2 * halfX + 6, 2 * halfY + 8, 0, 8.6, -5], [look, 2 * halfX - 4, 2 * halfY - 2, 8.6, 8.4, 6]] as const) {
      const book = new Entity('Book', app)
      node.addChild(book)
      book.setLocalEulerAngles(0, turn, 0)
      box(book, plain(i), [long, 1.3, wideness], [0, low + .65, 0])
      box(book, paper, [long - 5, thick - 2.4, wideness - 6], [0, low + thick / 2, 1])
      box(book, plain(i), [long, 1.2, wideness], [0, low + thick - .7, 0])
      box(book, front(i, false), [long - .4, .3, wideness - .4], [0, low + thick, 0])
      box(book, plain(i), [long, thick, 2.4], [0, low + thick / 2, -wideness / 2 + .6])
    }
    return { node, kind, look, scorched: 0 }
  }
  let things: Made[] = [], laid: readonly Pad[] | undefined
  const rounds = new Float32Array(near * 4)
  /** The lava's light on what stands in it. */
  let warm = 0
  function light(cover: number) {
    const wish = Math.round(Math.min(1, cover * 1.2) * 5) / 5
    if (wish === warm) return
    warm = wish
    for (const skin of skins.values()) { const { r, g, b } = skin.diffuse; skin.emissive = new Color(r * (.5 + .4 * warm), g * (.5 + .1 * warm), b * (.5 - .06 * warm)); skin.update() }
  }

  // ---- The driver's own car, as the room draws it. Its smoke comes after the lava and the embers.
  const driven = app.root.findByName('Car 1') as Entity, smoke = toastSmoke(app, metres, 80), sounds = lavaSounds(hazardSounds(), hazardVoices())
  // None yet, whichever event is first.
  smoke(0, [])
  let body: unknown, paints: StandardMaterial[] = [], colours: Color[] = [], done = 0, soot = 0, seen = 0
  /** `done` is how burnt it is, and `soot` how much of that is left on it, each 0 to 1. */
  function burn(burnt: boolean, seconds: number) {
    const passed = Math.max(0, Math.min(.1, seconds - seen)), { x, y, z } = driven.getPosition(), at = { x: x / metres, y: z / metres, z: y / metres }
    seen = seconds
    if (!burnt && !done) { sounds(false, 0, seconds, at); return smoke(seconds, []) }
    done = burnt ? Math.min(1, done + passed / burnsIn) : done
    // The hob's car fades away at the end. This one is being driven, so it is the soot that goes, and as fast.
    soot = burnt ? 1 : Math.max(0, soot - passed / wreckFade)
    if (!soot) done = 0
    // It may be another car since the last picture: that one is clean.
    if (body !== driven.children.at(-1)) {
      body = driven.children.at(-1)
      paints = [...new Set((driven.findComponents('render') as RenderComponent[]).flatMap(({ meshInstances }) => meshInstances.map(({ material }) => material as StandardMaterial)))]
      colours = paints.map(({ diffuse }) => diffuse.clone())
    }
    toastPaint(paints, colours, done, soot)
    smoke(seconds, [{ ...at, done: done * soot }])
    sounds(burnt, soot, seconds, at)
  }
  const clean = () => { if (done) { soot = 0; burn(false, seen) } }

  return (now: Lava | undefined, seconds: number) => {
    root.enabled = !!now
    if (!now) return clean()
    const { cover, level, pads, at } = now
    if (laid !== pads) clean()
    burn(now.burnt, seconds)
    // So thin that it is not seen, in the first picture of all: a phone stops for a moment to get ready to draw it, and not as the car burns.
    if (!laid) smoke(seconds, [{ ...at, done: .121 }])
    if (laid !== pads) {
      // Another go: those that are there already are put where they are wanted.
      const spare = things
      things = pads.map(pad => { const i = spare.findIndex(({ kind, look }) => kind === pad.kind && look === pad.look); return i < 0 ? build(pad) : spare.splice(i, 1)[0] })
      for (const { node } of spare) node.destroy()
      laid = pads
    }
    pads.forEach((pad, i) => {
      const { node, cloth, kind } = things[i], high = padSize[kind][2]
      node.enabled = pad.sunk < 1
      if (!node.enabled) return
      const rock = pad.sunk ? 7 * Math.sin(seconds * 9) * (1 - pad.sunk) : 0
      node.setLocalPosition(pad.x * metres, (pad.z + .4 - pad.sunk * (high + 6)) * metres, pad.y * metres)
      // A title is the right way up in the picture, which always looks the same way.
      node.setLocalEulerAngles(rock, -pad.heading * 180 / Math.PI + (Math.cos(pad.heading + Math.PI / 4) < 0 ? 180 : 0), rock * .6)
      if (cloth && Math.abs(pad.hot - things[i].scorched) > .02 || cloth && !pad.hot && things[i].scorched) {
        // It chars from the colour it was to black, and starts to glow.
        const { hot } = pad, keep = 1 - .82 * hot
        things[i].scorched = hot
        cloth.diffuse = new Color(keep, keep, keep)
        cloth.emissive = new Color(.5 * keep + .85 * hot * hot, .5 * keep + .12 * hot * hot, .5 * keep)
        cloth.update()
      }
    })
    light(cover)
    sheet.enabled = cover > .002
    flying.enabled = cover > .1
    if (!sheet.enabled) return
    const time = seconds % 600
    rounds.fill(0)
    pads.map(pad => ({ pad, far: Math.hypot(pad.x - at.x, pad.y - at.y) })).filter(({ pad }) => pad.sunk < 1).sort((a, b) => a.far - b.far).slice(0, near)
      .forEach(({ pad }, i) => rounds.set([pad.x * metres, pad.y * metres, (padSize[pad.kind][0] + padSize[pad.kind][1]) / 2 * 1.02 * metres, 1], i * 4))
    lava.setParameter('uRound[0]', rounds)
    lava.setParameter('uTime', time)
    lava.setParameter('uCover', cover)
    lava.setParameter('uLevel', level * metres)
    fire.setParameter('uTime', time)
    fire.setParameter('uLevel', level * metres)
    fire.setParameter('uMiddle', [at.x * metres, at.y * metres, Math.min(1, cover * 1.5 - .15)])
  }
}
