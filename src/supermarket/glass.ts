// The freezers' glass. A pane is all reflection and whatever has settled on it, so each is one face with a shader: the strip lights and the
// ceiling's panels are found exactly, along the reflected ray, so they slide over the glass as the camera goes by. Under it is condensation:
// a mist that comes when a lid has let warm air in and clears in patches, and beads of water that stay a while after it.
import { ADDRESS_REPEAT, BLEND_PREMULTIPLIED, CULLFACE_NONE, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { lidAt } from './hazards.ts'

const vertex = `
attribute vec4 vertex_position;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 vOn;
varying vec3 vAt;
void main(void) { vOn = vertex_texCoord0; vec4 at = matrix_model * vec4(vertex_position.xyz, 1.0); vAt = at.xyz; gl_Position = matrix_viewProjection * at; }`
// vOn is where on the pane, in metres from its middle. uDoor is 1 for a door and 0 for a lid. uMist: how much mist lies all over the pane, how
// much along its left and right edges, and how many beads of water there are.
const fragment = `
precision highp float;
varying vec2 vOn;
varying vec3 vAt;
uniform sampler2D uWater;
uniform vec3 view_position;
uniform vec2 uHalf;
uniform vec4 uMist;
uniform float uDoor;
uniform float uSeed;
float box(vec2 p, vec2 side, float blur) { vec2 q = smoothstep(side + blur, side - blur, abs(p)); return q.x * q.y; }
float lines(vec2 p, float every, float wide, float blur) { vec2 q = abs(mod(p, every) - every * .5); q = smoothstep(every * .5 - wide - blur, every * .5 - wide + blur, q); return max(q.x, q.y); }
// The ceiling 3.4 m up: panels in a grid, and four rows of three strip lights (lamps() in art/supermarket/fixtures.py).
vec3 above(vec3 ray, float rough) {
  vec2 p = vAt.xz + ray.xz * (3.4 - vAt.y) / max(ray.y, .1);
  float blur = .012 + rough + 1.1 * length(fwidth(p));
  vec3 seen = vec3(.62, .66, .69) * (1.0 - .35 * lines(p, .6, .012, blur) / (1.0 + 14.0 * blur));
  float x = p.x - 3.0 * clamp(floor(p.x / 3.0 + .5), -1.0, 1.0), lit = 0.0, halo = 0.0;
  for (int i = 0; i < 4; i++) {
    float row = i == 0 ? -2.35 : i == 1 ? -.45 : i == 2 ? 1.4 : 2.9;
    vec2 q = vec2(x, p.y - row);
    lit += box(q, vec2(1.2, .085), blur);
    halo += exp(-dot(q * vec2(.55, 2.2), q * vec2(.55, 2.2)));
  }
  return seen + vec3(.95, 1.0, 1.05) * (lit * 7.5 + halo * .55);
}
// What a door shows from up here is the floor in front of it: pale tiles, with the strip lights smeared along them.
vec3 below(vec3 ray, float rough) {
  vec2 p = vAt.xz + ray.xz * vAt.y / max(-ray.y, .1);
  float blur = .01 + rough + length(fwidth(p));
  vec3 floors = vec3(.60, .63, .65) * (1.0 - .22 * lines(p, .3, .003, blur));
  float x = p.x - 3.0 * clamp(floor(p.x / 3.0 + .5), -1.0, 1.0);
  floors += vec3(.9, .95, 1.0) * box(vec2(x, p.y + 2.05), vec2(.9, .05), .11 + rough) * .8;
  floors = mix(floors, vec3(.95, .82, .12), .8 * box(vec2(0.0, p.y + 1.98), vec2(9.0, .012), blur));
  return floors * mix(.55, 1.0, smoothstep(-2.72, -2.3, p.y));
}
void main(void) {
  vec2 edge = uHalf - abs(vOn), q = vOn / uHalf;
  float rim = min(edge.x, edge.y);
  vec4 cloud = texture2D(uWater, vOn * .9 + uSeed), fine = texture2D(uWater, vOn * vec2(2.7, 3.1) + uSeed * 1.7);
  float patches = cloud.a * .72 + fine.a * .28;
  // Mist lies thickest by the frame, where the glass is coldest, and goes from the middle first.
  float cold = exp(-rim / .055), side = uMist.y * exp(-(q.x + 1.0) * uHalf.x / .13) + uMist.z * exp(-(1.0 - q.x) * uHalf.x / .13);
  float foot = uDoor * exp(-(vOn.y + uHalf.y) / .34);
  float much = clamp(uMist.x * (.72 + .55 * cold) + side + foot * .95 + cold * mix(.30, .24, uDoor), 0.0, 1.25);
  float mist = smoothstep(.0, .42, much - patches * .95) * clamp(much * 1.1, 0.0, 1.0);
  // The seal that a lid runs under has combed it.
  mist *= mix(.86 + .28 * texture2D(uWater, vec2(vOn.x * .12, vOn.y * 2.3) + uSeed).a, 1.0, uDoor);
  // Beads: the ones that have grown together stay longest. Round each the mist is gone, drunk up by it.
  vec2 on = vOn * 3.5 + uSeed * 3.1;
  vec4 bead = texture2D(uWater, on);
  float damp = smoothstep(.30, .68, cloud.a * .8 + fine.a * .2);                      // they gather in places
  float wet = clamp(uMist.w * (.25 + .62 * damp + .5 * cold) + side * .8 * (.4 + damp) + foot * .75, 0.0, 1.0);
  float here = smoothstep(.0, .10, wet - (1.0 - bead.b) * .92 - .06) * smoothstep(.12, .3, bead.b);
  vec2 lean = (bead.rg - .5) * 2.0 * here;
  // On a door the heaviest have run down and left clean lines behind them.
  if (uDoor > .5) {
    float column = floor(vOn.x / .045), pick = fract(sin(column * 91.7 + uSeed * 40.0) * 4375.85), from = -uHalf.y + .10 + .5 * pick * pick;
    float path = (fract(vOn.x / .045) - .5) * .045 - .0016 * sin(vOn.y * 21.0 + pick * 20.0) * pick - .010 * (pick - .5);
    float run = step(.45, pick) * smoothstep(from + .01, from - .02, vOn.y);
    float line = run * smoothstep(.0034, .0004, abs(path));
    mist *= 1.0 - .42 * line;
    lean.x += line * path * 60.0;
    here = max(here, line * .3);
  }
  mist *= 1.0 - .82 * here;
  vec3 up = uDoor > .5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), across = vec3(1.0, 0.0, 0.0), along = uDoor > .5 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  // Glass is never quite flat: the lights in it bend a little.
  vec2 bend = vec2(sin(vOn.y * 9.0 + vOn.x * 3.0 + uSeed * 9.0), sin(vOn.x * 7.0 - vOn.y * 4.0 + uSeed * 5.0)) * .0035;
  vec3 flatly = normalize(up + across * bend.x + along * bend.y), look = normalize(vAt - view_position);
  float facing = clamp(abs(dot(look, flatly)), 0.0, 1.0), mirror = .085 + .80 * pow(1.0 - facing, 4.2);
  vec3 ray = reflect(look, flatly);
  vec3 seen = uDoor > .5 && ray.y < 0.0 ? below(ray, 0.0) : above(ray, .0);
  // Hands and boxes leave a film that catches the light and dulls it.
  float smear = smoothstep(.52, .80, texture2D(uWater, vOn * vec2(.55, 1.6) + .37 + uSeed).a);
  vec3 colour = seen * mirror * (1.0 - .35 * smear) + vec3(.9, .95, 1.0) * smear * .030;
  // A bead is a tiny lens: dark on the side that the light comes from, bright on the other, with one hard spark.
  float tilt = dot(lean, normalize(vec2(-.35, uDoor > .5 ? .9 : -.8)));
  float spark = here * smoothstep(.42, .62, tilt) * smoothstep(.95, .70, length(lean));
  colour += vec3(.95, 1.0, 1.0) * (spark * .75 + here * .16 * smoothstep(.05, -.7, tilt));
  float dark = here * .30 * smoothstep(.15, .95, length(lean)) * clamp(.75 - tilt, .0, 1.5) * 1.1 + mix(.13, .07, uDoor);
  // The cut edge of the pane is green.
  float cut = smoothstep(.0085, .0045, rim) * (1.0 - uDoor * .6);
  colour = mix(colour, vec3(.40, .62, .56), cut * .55);
  float veil = clamp(mist * .80, 0.0, .84);
  vec3 breath = vec3(.80, .87, .91);
  float cover = 1.0 - (1.0 - veil) * (1.0 - dark) * (1.0 - .5 * cut);
  gl_FragColor = vec4(min(breath * veil + colour * (1.0 - veil * .55), vec3(1.0)), cover);
}`

/** One picture for all of it, which repeats: r and g are which way a bead's side leans, b is how long it stays (0 where there is none), and a is clouds. */
function water(app: AppBase) {
  const size = 512, dots = new Uint8Array(size * size * 4), chance = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
  const grids = [4, 9, 19, 41].map((n, o) => ({ n, part: [.5, .27, .15, .08][o], values: Float32Array.from({ length: n * n }, (_, i) => chance(i + o * 977)) }))
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let sum = 0
    for (const { n, part, values } of grids) {
      const x = i / size * n, y = j / size * n, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), nx = (ix + 1) % n, ny = (iy + 1) % n
      sum += part * ((values[iy * n + ix] * (1 - u) + values[iy * n + nx] * u) * (1 - v) + (values[ny * n + ix] * (1 - u) + values[ny * n + nx] * u) * v)
    }
    const k = (j * size + i) * 4
    dots[k] = dots[k + 1] = 128
    dots[k + 3] = 255 * Math.max(0, Math.min(1, (sum - .5) * 1.75 + .5))
  }
  // A few big beads first, and then ever more small ones in the room between them.
  const laid: [number, number, number][] = []
  for (let n = 0; n < 2600; n++) {
    const r = n < 34 ? 7.5 + 5 * chance(n + 1e4) : n < 260 ? 4 + 2.5 * chance(n + 1e4) : 1.9 + 1.7 * chance(n + 1e4), x = chance(n + 2e4) * size, y = chance(n + 3e4) * size
    const apart = (a: number, b: number) => { const d = Math.abs(a - b); return Math.min(d, size - d) }
    if (laid.some(([lx, ly, lr]) => Math.hypot(apart(x, lx), apart(y, ly)) < (r + lr) * 1.12)) continue
    laid.push([x, y, r])
    const stays = Math.min(1, .35 + r / 16 + .3 * chance(n + 4e4)), squash = .88 + .24 * chance(n + 5e4), turn = chance(n + 6e4) * Math.PI, cos = Math.cos(turn), sin = Math.sin(turn)
    for (let j = Math.floor(y - r - 2); j <= y + r + 2; j++) for (let i = Math.floor(x - r - 2); i <= x + r + 2; i++) {
      const dx = i - x, dy = j - y, a = (dx * cos + dy * sin) * squash / r, b = (dy * cos - dx * sin) / squash / r, d = Math.hypot(a, b)
      if (d >= 1.05) continue
      const k = ((j + size) % size * size + (i + size) % size) * 4, steep = Math.min(1, d) ** 1.5 / Math.max(d, .001)
      dots[k] = 128 + 127 * Math.max(-1, Math.min(1, dx / r * steep))
      dots[k + 1] = 128 + 127 * Math.max(-1, Math.min(1, dy / r * steep))
      dots[k + 2] = 255 * stays * Math.min(1, (1.05 - d) * r * .8)
    }
  }
  return new Texture(app.graphicsDevice, { name: 'Condensation', width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR,
    addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT, anisotropy: 4, levels: [dots] })
}

/** Makes panes, all with one material. `mist` is [all over, left edge, right edge, beads], each from 0 to 1. */
export function glazier(app: AppBase) {
  const material = new ShaderMaterial({ uniqueName: 'SupermarketGlass', vertexGLSL: vertex, fragmentGLSL: fragment, attributes: { vertex_position: SEMANTIC_POSITION, vertex_texCoord0: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_PREMULTIPLIED
  material.cull = CULLFACE_NONE
  material.depthWrite = false
  material.setParameter('uWater', water(app))
  /** A lid lies flat and a door stands facing the front of the shop: `wide` by `high` metres about the node's own middle. */
  return (name: string, wide: number, high: number, door: boolean, seed: number) => {
    const x = wide / 2, y = high / 2, mesh = new Mesh(app.graphicsDevice), node = new Entity(name, app)
    mesh.setPositions(door ? [-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0] : [-x, 0, -y, x, 0, -y, x, 0, y, -x, 0, y])
    mesh.setUvs(0, [-x, -y, x, -y, x, y, -x, y])
    mesh.setIndices([0, 1, 2, 0, 2, 3])
    mesh.update()
    const instance = new MeshInstance(mesh, material), mist = new Float32Array(4)
    instance.setParameter('uHalf', [x, y])
    instance.setParameter('uDoor', +door)
    instance.setParameter('uSeed', seed)
    instance.setParameter('uMist', mist)
    node.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false })
    return { node, mist: (...now: [number, number, number, number]) => { mist.set(now); instance.setParameter('uMist', mist) } }
  }
}

/** What settles under the lids as they open and shut. `bays` lids lie in each of two rows, and all but the last of a row slide to the right. */
export function condensation(bays: number) {
  const lids = Array.from({ length: 2 * bays }, () => ({ mist: 0, left: 0, right: 0, beads: 0 }))
  let last: number | undefined
  /** Moves on to `time`, on the hazards' clock, with lid `now` having its turn. */
  function settle(time: number, now: number) {
    const past = last === undefined || time < last || time - last > 1 ? 0 : time - last, { open } = lidAt(time)
    last = time
    const toward = (was: number, to: number, seconds: number) => was + (to - was) * (1 - Math.exp(-past / seconds))
    for (const [i, lid] of lids.entries()) {
      const mine = i === now ? open : 0, way = now % bays === bays - 1 ? -1 : 1, next = i === now + way && Math.floor(i / bays) === Math.floor(now / bays) ? open : 0
      // Cold glass out in the warm air mists over in a second or so. Shut again, it takes a few lids' turns to clear.
      lid.mist = toward(lid.mist, mine, mine > .1 ? .9 : 7)
      // So does the edge of the pane next to the hole.
      lid.left = toward(lid.left, way > 0 ? next : 0, next > .1 ? .8 : 6)
      lid.right = toward(lid.right, way < 0 ? next : 0, next > .1 ? .8 : 6)
      // Beads gather out of the mist, and are the last to go.
      lid.beads = toward(lid.beads, Math.max(mine, lid.mist > .45 ? lid.mist : 0), mine > .1 ? 1.8 : lid.mist > .45 ? 3 : 9)
    }
    return lids
  }
  return settle
}
