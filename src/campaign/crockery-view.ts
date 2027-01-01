// Plates, bowls and mugs that come down in the Kitchen and smash (crockery.ts). Each is turned on a wheel from a line down its middle, so
// it has an inside, an outside, a foot to stand on and a rounded rim. The same line makes its pieces: the dish is laid out flat, cracked
// into cells that are smallest where it lands, and bent back into shape, so that the pieces fit, curve and show raw clay where they
// broke. They then tumble, bounce, slide and settle on whatever is under them, and a car that drives through them sends them flying.
import {
  ADDRESS_CLAMP_TO_EDGE, BLEND_PREMULTIPLIED, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, Quat, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0,
  ShaderMaterial, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { dishPose, landing } from './crockery.ts'
import type { Crockery, Dish, DishKind } from './crockery.ts'

type V3 = [number, number, number]
type P2 = [number, number]
const { abs, cos, exp, floor, hypot, max, min, sin, sqrt, PI } = Math
const gravity = 1250, patterns = 2

// ---------------------------------------------------------------- the shapes
/** Down the middle of what it is made of: from its centre out, and up, in units. `thick` is how thick, and `foot` where its foot ring is. */
const turned: Record<DishKind, { line: P2[]; thick: number; foot: number; sites: number }> = {
  plate: { line: [[0, 3.4], [12, 3.4], [22, 3.5], [29, 3.9], [32.5, 5.2], [35, 6.8], [38, 7.8], [44, 9], [50, 10]], thick: 2.3, foot: 25, sites: 15 },
  bowl: { line: [[0, 4], [8, 4.1], [14, 5], [20, 7.6], [25.5, 11.6], [30, 16.6], [33.6, 22], [36, 27], [37, 30]], thick: 2.3, foot: 13, sites: 14 },
  mug: { line: [[0, 2.6], [8, 2.6], [13.5, 2.8], [17, 4.2], [18.7, 7.4], [19.2, 14], [19.4, 22], [19.6, 30], [20, 37]], thick: 2.2, foot: 12.5, sites: 12 },
}
/** Out to 1 along the line, as a smooth curve: where it is, and which way it runs. */
function curve(line: P2[]) {
  const dense: P2[] = [], at = (i: number) => line[max(0, min(line.length - 1, i))]
  for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < 12; k++) {
    const t = k / 12, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    dense.push([0, 1].map(m => .5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t ** 3)) as P2)
  }
  dense.push(line.at(-1)!)
  const far = [0]
  for (let i = 1; i < dense.length; i++) far.push(far[i - 1] + hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]))
  return (s: number) => {
    const want = max(0, min(1, s)) * far.at(-1)!
    let i = 1
    while (i < far.length - 1 && far[i] < want) i++
    const t = (want - far[i - 1]) / (far[i] - far[i - 1]), a = dense[i - 1], b = dense[i], l = far[i] - far[i - 1]
    return { r: max(0, a[0] + (b[0] - a[0]) * t), h: a[1] + (b[1] - a[1]) * t, dr: (b[0] - a[0]) / l, dh: (b[1] - a[1]) / l }
  }
}
/** Which half of its picture is the inside, where in that is this far out, and where the raw clay is. */
const pictureAt = (x: number, y: number, inside: boolean): P2 => [(inside ? .75 : .25) + .23 * x, .5 + .46 * y], raw: P2 = [.008, .015]

type Piece = { positions: number[]; normals: number[]; uvs: number[]; middle: V3; /** Points at its very ends, to touch the ground with. */ ends: V3[]; round: number }
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V3): V3 => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** The dish in one piece, or in as many as there are `sites`, each round one of them. */
function shaped(kind: DishKind, sites: P2[], seed: number): Piece[] {
  const { line, thick, foot } = turned[kind], on = curve(line), whole = sites.length < 2, edge = 1 - 2.2 / on(1).r / 1.4
  const rings = [0, .05, .11, .17, .23, .29, .35, .41, .47, .53, .59, .65, .71, .77, .83, .88, .92, edge, edge + (1 - edge) * .4, edge + (1 - edge) * .72, edge + (1 - edge) * .92, 1].sort((a, b) => a - b), around = 52
  /** A crack wanders. Neither the rim nor the middle moves. */
  const wander = ([x, y]: P2): P2 => { const s = hypot(x, y), a = .05 * max(0, 1 - s * s) * min(1, s * 5); return [x + a * (sin(y * 17 + seed) + .5 * sin(y * 41 + x * 13)), y + a * (sin(x * 19 + seed * 2) + .5 * sin(x * 37 - y * 11))] }
  function face(point: P2, inside: boolean) {
    const [x, y] = whole ? point : wander(point), s = min(1, hypot(x, y)), c = s > 1e-6 ? x / s : 1, d = s > 1e-6 ? y / s : 0, { r, h, dr, dh } = on(s)
    const k = max(0, (s - edge) / (1 - edge)), flat = sqrt(max(0, 1 - k * k)), side = inside ? 1 : -1, n = [-dh * side, dr * side]
    // The foot is a ring under it, bare where it stands.
    const under = inside ? 0 : 2 * exp(-(((r - foot) / 1.5) ** 2)), slope = inside ? 0 : under * 2 * (r - foot) / 2.25
    const out = r + n[0] * thick / 2 * flat, up = h + n[1] * thick / 2 * flat - under, m = [n[0] * flat + dr * k - slope * .8 * (dr > .5 ? 1 : 0), n[1] * flat + dh * k]
    return { at: [out * c, up, out * d] as V3, normal: unit([m[0] * c, m[1], m[0] * d]), uv: pictureAt(x, y, inside) }
  }
  const pieces: Piece[] = []
  for (const [own, site] of sites.entries()) {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = []
    const put = (at: V3, normal: V3, uv: P2) => { positions.push(...at); normals.push(...normal); uvs.push(...uv) }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < around; j++) {
      const a0 = j / around * 2 * PI, a1 = (j + 1) / around * 2 * PI, [p, q] = [rings[i], rings[i + 1]]
      // The part of this little patch that is nearer to its site than to any other. `crack` is the way over the edge that starts at a corner.
      let patch: { p: P2; crack?: P2 }[] = [{ p: [p * cos(a0), p * sin(a0)] }, { p: [q * cos(a0), q * sin(a0)] }, { p: [q * cos(a1), q * sin(a1)] }, ...i ? [{ p: [p * cos(a1), p * sin(a1)] as P2 }] : []]
      for (const [k, other] of sites.entries()) {
        if (k === own || !patch.length) continue
        const way: P2 = [other[0] - site[0], other[1] - site[1]], half = (other[0] ** 2 + other[1] ** 2 - site[0] ** 2 - site[1] ** 2) / 2, over = ({ p }: { p: P2 }) => p[0] * way[0] + p[1] * way[1] - half
        if (patch.every(corner => over(corner) <= 0)) continue
        const kept: typeof patch = []
        patch.forEach((from, n) => {
          const to = patch[(n + 1) % patch.length], a = over(from), b = over(to), t = a / (a - b), cut: P2 = [from.p[0] + (to.p[0] - from.p[0]) * t, from.p[1] + (to.p[1] - from.p[1]) * t]
          if (a <= 0) { kept.push(from); if (b > 0) kept.push({ p: cut, crack: way }) } else if (b <= 0) kept.push({ p: cut, crack: from.crack })
        })
        patch = kept
      }
      if (patch.length < 3) continue
      for (const inside of [true, false]) {
        const all = patch.map(({ p }) => face(p, inside))
        for (let n = 1; n < all.length - 1; n++) for (const corner of [all[0], all[n], all[n + 1]]) put(corner.at, corner.normal, corner.uv)
      }
      patch.forEach(({ p, crack }, n) => {
        if (!crack) return
        const to = patch[(n + 1) % patch.length].p, a = face(p, true).at, b = face(to, true).at, c = face(to, false).at, d = face(p, false).at, beyond = minus(face([p[0] + crack[0] * .01, p[1] + crack[1] * .01], true).at, a)
        let normal = unit(cross(minus(b, a), minus(d, a)))
        if (dot(normal, beyond) < 0) normal = [-normal[0], -normal[1], -normal[2]]
        for (const corner of [a, b, c, a, c, d]) put(corner, normal, raw)
      })
    }
    if (positions.length) pieces.push(finished(positions, normals, uvs))
  }
  if (kind === 'mug') {
    // Its handle: a strap from under the rim down to the belly, which comes off in two.
    const strap = (from: number, to: number) => {
      const positions: number[] = [], normals: number[] = [], uvs: number[] = [], long = 14, turn = 10, side = 1.5, tint = pictureAt(.2, .1, false)
      const spine = (t: number) => { const a = PI * (t - .5); return { at: [19 + 13.5 * max(-.02, cos(a)) ** .8, 21 - 10.5 * sin(a)] as P2, way: [cos(a), -sin(a)] as P2 } }
      const skin = (i: number, j: number) => {
        const { at, way } = spine(from + (to - from) * i / long), a = j / turn * 2 * PI, o = cos(a) * 1.7, w = sin(a) * 3.3, r = at[0] + way[0] * o, h = at[1] + way[1] * o, n: V3 = unit([way[0] * cos(a) / 1.7, way[1] * cos(a) / 1.7, sin(a) / 3.3])
        return { at: [r * cos(side) - w * sin(side), h, r * sin(side) + w * cos(side)] as V3, normal: [n[0] * cos(side) - n[2] * sin(side), n[1], n[0] * sin(side) + n[2] * cos(side)] as V3 }
      }
      const put = (c: { at: V3; normal: V3 }, uv: P2, normal = c.normal) => { positions.push(...c.at); normals.push(...normal); uvs.push(...uv) }
      for (let i = 0; i < long; i++) for (let j = 0; j < turn; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) put(skin(i + a, j + b), tint)
      for (const [i, way] of [[0, -1], [long, 1]]) for (let j = 1; j < turn - 1; j++) { const [a, b, c] = [skin(i, 0), skin(i, j), skin(i, j + 1)], n = unit(cross(minus(b.at, a.at), minus(c.at, a.at))); for (const corner of [a, b, c]) put(corner, raw, n.map(v => v * way) as V3) }
      return finished(positions, normals, uvs)
    }
    pieces.push(...whole ? [strap(0, 1)] : [strap(0, .56), strap(.56, 1)])
  }
  return pieces
  function finished(positions: number[], normals: number[], uvs: number[]): Piece {
    const low: V3 = [1e9, 1e9, 1e9], high: V3 = [-1e9, -1e9, -1e9]
    for (let i = 0; i < positions.length; i++) { low[i % 3] = min(low[i % 3], positions[i]); high[i % 3] = max(high[i % 3], positions[i]) }
    const middle = whole ? [0, 0, 0] as V3 : low.map((v, m) => (v + high[m]) / 2) as V3
    for (let i = 0; i < positions.length; i++) positions[i] -= middle[i % 3]
    const ends: V3[] = []
    for (let k = 0; k < 18; k++) {
      const y = 1 - 2 * (k + .5) / 18, r = sqrt(1 - y * y), a = k * 2.4, way: V3 = [r * cos(a), y, r * sin(a)]
      let best = -1e9, end: V3 = [0, 0, 0]
      for (let i = 0; i < positions.length; i += 3) { const d = positions[i] * way[0] + positions[i + 1] * way[1] + positions[i + 2] * way[2]; if (d > best) { best = d; end = [positions[i], positions[i + 1], positions[i + 2]] } }
      ends.push(end)
    }
    return { positions, normals, uvs, middle, ends, round: max(...ends.map(end => hypot(...end))) }
  }
}
/** Where it lands is at (.95, 0) of it laid flat: small pieces there, and big ones far off. */
function cracked(kind: DishKind, pattern: number) {
  let r = pattern * 7919 + kind.length * 1301 + 77
  const roll = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296, sites: P2[] = []
  for (let tries = 0; sites.length < turned[kind].sites && tries < 900; tries++) {
    const far = .06 + 1.85 * roll() ** 1.35, a = PI + (roll() - .5) * PI * 1.15, at: P2 = [.95 + far * cos(a), far * sin(a)]
    if (hypot(...at) < .97 && sites.every(site => hypot(site[0] - at[0], site[1] - at[1]) > .09 + far * .15)) sites.push(at)
  }
  return shaped(kind, sites, pattern * 3 + 1)
}

// ---------------------------------------------------------------- the glaze
/** Its outside on the left and its inside on the right, each laid flat, on the colour of the clay. Drawn for each kind and look. */
function glaze(kind: DishKind, look: number) {
  const paper = document.createElement('canvas')
  paper.width = 1024
  paper.height = 512
  const pen = paper.getContext('2d')!, deep = kind !== 'plate'
  let r = look * 131 + kind.length * 17 + 5
  const roll = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  pen.fillStyle = ['#cfc6b4', '#b07a55', '#c2ab8b'][look]
  pen.fillRect(0, 0, 1024, 512)
  for (const [at, inside] of [[256, false], [768, true]] as const) {
    const full = 512 * .46, ring = (s: number, wide: number, colour: string) => { pen.strokeStyle = colour; pen.lineWidth = wide * full; pen.beginPath(); pen.ellipse(at, 256, s * 1024 * .23, s * full, 0, 0, 7); pen.stroke() }
    pen.save()
    pen.beginPath()
    pen.rect(at - 246, 10, 492, 492)
    pen.clip()
    pen.fillStyle = ['#d9d8d2', '#d3c6aa', '#1f6f76'][look]
    pen.beginPath()
    pen.arc(at, 256, full * 1.06, 0, 7)
    pen.fill()
    const shown = !deep || !inside
    if (look === 0) {
      // White china with cobalt bands and a sprig that goes round.
      const blue = '#24458f', from = kind === 'mug' ? .72 : deep ? .74 : .82
      ring(.975, .022, blue)
      if (shown) {
        ring(from - .1, .012, blue)
        ring(.93, .008, blue)
        const n = kind === 'mug' ? 14 : 22
        for (let k = 0; k < n; k++) {
          pen.save()
          pen.translate(at, 256)
          pen.rotate(k / n * 2 * PI)
          pen.translate(from * full, 0)
          pen.fillStyle = pen.strokeStyle = blue
          pen.lineWidth = 2
          pen.beginPath(); pen.moveTo(-12, -14); pen.quadraticCurveTo(6, 0, -8, 18); pen.stroke()
          for (const [x, y, turn] of [[-8, -10, .5], [2, -4, -.7], [3, 6, .7], [-6, 12, -.4]]) { pen.beginPath(); pen.ellipse(x, y, 7, 2.8, turn, 0, 7); pen.fill() }
          pen.beginPath(); pen.arc(9, 0, 3.4, 0, 7); pen.fill()
          pen.restore()
        }
      }
    } else if (look === 1) {
      // Speckled stoneware, its rim burnt brown.
      for (let k = 0; k < 900; k++) { pen.fillStyle = `rgba(${70 + roll() * 40},${44 + roll() * 20},24,${.25 + roll() * .5})`; pen.beginPath(); pen.arc(at + (roll() - .5) * 480, 256 + (roll() - .5) * 480, .5 + roll() ** 4 * 2.6, 0, 7); pen.fill() }
      for (let k = 0; k < 9; k++) ring(.99 - k * .008, .012, `rgba(122,66,30,${.62 - k * .065})`)
      if (kind === 'mug' && !inside) for (let k = 0; k < 6; k++) ring(.62 + k * .018, .016, `rgba(150,92,48,${k === 0 || k === 5 ? .28 : .5})`)
    } else {
      // A teal that has run: darker where it pooled, thin and rusty at the rim.
      const pool = pen.createRadialGradient(at, 256, 0, at, 256, full)
      for (const [s, c] of [[0, '#123f4c'], [.4, '#1c6470'], [.62, '#2b8a8c'], [.84, '#3f9d97'], [.93, '#7fb49a'], [.965, '#a9804f'], [1, '#7a4a26']] as const) pool.addColorStop(s, c)
      pen.fillStyle = pool
      pen.beginPath()
      pen.arc(at, 256, full * 1.06, 0, 7)
      pen.fill()
      for (let k = 0; k < 340; k++) { const a = roll() * 7, s = .35 + roll() * .6; pen.strokeStyle = roll() < .5 ? 'rgba(12,48,60,.13)' : 'rgba(170,225,205,.12)'; pen.lineWidth = 1 + roll() * 3; pen.beginPath(); pen.moveTo(at + cos(a) * s * full, 256 + sin(a) * s * full); pen.lineTo(at + cos(a) * (s - .05 - roll() * .16) * full, 256 + sin(a) * (s - .05 - roll() * .16) * full); pen.stroke() }
    }
    pen.restore()
  }
  return paper
}

// A breath of dust. aCorner: which corner of its quad; aSeed: four numbers of its own.
const dustVertex = /* glsl */`
attribute vec2 aCorner;
attribute vec4 aSeed;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
uniform vec3 uAt;
uniform float uAge;
uniform float uUnit;
varying vec2 vCorner;
varying float vLeft;
void main(void) {
  float t = uAge / (.45 + .5 * aSeed.x), out_ = 1.0 - exp(-3.2 * t), way = aSeed.y * 6.283;
  vec3 at = uAt + vec3(cos(way), .28 + .5 * aSeed.z, sin(way)) * (18.0 + 62.0 * aSeed.w) * out_ * uUnit;
  vec3 look = normalize(view_position - at), side = normalize(cross(vec3(0.0, 1.0, 0.0), look)), over = cross(look, side);
  at += (side * aCorner.x + over * aCorner.y) * (9.0 + 30.0 * out_ * (.5 + aSeed.x)) * uUnit;
  vCorner = aCorner;
  vLeft = max(0.0, 1.0 - t);
  gl_Position = matrix_viewProjection * vec4(at, 1.0);
}`
const dustFragment = /* glsl */`
precision highp float;
varying vec2 vCorner;
varying float vLeft;
void main(void) { float a = pow(max(0.0, 1.0 - length(vCorner)), 1.6) * vLeft * vLeft * .20; gl_FragColor = vec4(vec3(.93, .90, .84) * a, a); }`

// ---------------------------------------------------------------- drawing them, and what the pieces do
type Body = { node: Entity; ends: V3[]; round: number; middle: V3; at: Vec3; turn: Quat; v: Vec3; w: Vec3; still: number; kicked: number }
type Broken = { key: string; whole: Entity; pieces: Body[]; smashed: boolean; age: number; puff: { node: Entity; material: ShaderMaterial } }

/** `support` is how high what lies under a place is, if anything does. All sums are in units: along, up, and across. */
export function crockeryView(app: AppBase, metres: number, support: (x: number, y: number, z: number) => number | undefined) {
  const { graphicsDevice: device } = app, root = new Entity('Crockery', app)
  app.root.addChild(root)
  let r = 4242
  const roll = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296, give = (most: number) => (roll() - .5) * 2 * most
  function meshOf({ positions, normals, uvs }: Pick<Piece, 'positions' | 'normals' | 'uvs'>) {
    const mesh = new Mesh(device)
    mesh.setPositions(positions.map(v => v * metres))
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.update()
    return mesh
  }
  const skins = new Map<string, StandardMaterial>()
  function skin(kind: DishKind, look: number) {
    const name = kind + look
    if (!skins.has(name)) {
      const paper = glaze(kind, look), material = new StandardMaterial(), dull = document.createElement('canvas')
      dull.width = 256
      dull.height = 128
      // Glaze shines and clay does not.
      const pen = dull.getContext('2d')!
      pen.fillStyle = '#2a2a2a'
      pen.fillRect(0, 0, 256, 128)
      pen.fillStyle = look === 1 ? '#b8b8b8' : '#ebebeb'
      for (const at of [64, 192]) { pen.beginPath(); pen.arc(at, 64, 62, 0, 7); pen.fill() }
      const picture = (source: HTMLCanvasElement, format: number) => {
        const texture = new Texture(device, { name: 'Glaze ' + name, width: source.width, height: source.height, format, mipmaps: true, anisotropy: 8, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
        texture.setSource(source)
        return texture
      }
      Object.assign(material, { diffuseMap: picture(paper, PIXELFORMAT_SRGBA8), glossMap: picture(dull, PIXELFORMAT_RGBA8), glossMapChannel: 'g', gloss: .97, useMetalness: true, metalness: 0, cull: CULLFACE_NONE })
      material.update()
      skins.set(name, material)
    }
    return skins.get(name)!
  }
  // Made once each: the dish, and the ways it breaks.
  const shapes = new Map<string, { whole: Mesh[]; broken: { mesh: Mesh; piece: Piece }[][] }>()
  for (const kind of ['plate', 'bowl', 'mug'] as const) shapes.set(kind, { whole: shaped(kind, [[0, 0]], 0).map(meshOf), broken: Array.from({ length: patterns }, (_, i) => cracked(kind, i).map(piece => ({ piece, mesh: meshOf(piece) }))) })
  // Painted before they are wanted, so that nothing waits for them in the middle of a lap.
  for (const kind of ['plate', 'bowl', 'mug'] as const) for (const look of [0, 1, 2]) skin(kind, look)
  /** A splinter: glazed on one side only. */
  const chips = [0, 1, 2].map(k => {
    const a: V3 = [3.4 - k * .6, 0, 0], b: V3 = [-1.8, 0, 2.2 + k * .5], c: V3 = [-1.4, .2, -2], d: V3 = [.1, 1.5, .1], positions: number[] = [], normals: number[] = [], uvs: number[] = []
    for (const [i, face] of [[a, b, c], [a, d, b], [b, d, c], [c, d, a]].entries()) { let n = unit(cross(minus(face[1], face[0]), minus(face[2], face[0]))); if ((n[1] > 0) === !i) n = n.map(v => -v) as V3; for (const at of face) { positions.push(...at); normals.push(...n); uvs.push(...i ? raw : pictureAt(.1, .1, false)) } }
    return { mesh: meshOf({ positions, normals, uvs }), ends: [a, b, c, d] }
  })
  const corners: number[] = [], seeds: number[] = [], order: number[] = [], cloud = new Mesh(device)
  for (let k = 0; k < 16; k++) { const own = [roll(), (k + roll()) / 16, roll(), roll()]; for (const corner of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corners.push(...corner); seeds.push(...own) } order.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3) }
  cloud.setVertexStream(SEMANTIC_POSITION, corners, 2)
  cloud.setUvs(0, seeds, 4)
  cloud.setIndices(order)
  cloud.update()

  const spare = new Map<string, Broken[]>(), out = new Map<number, Broken>()
  function drawn(mesh: Mesh | Mesh[], material: StandardMaterial, shadows = true) {
    const node = new Entity('Crockery', app)
    node.addComponent('render', { meshInstances: [mesh].flat().map(each => new MeshInstance(each, material)), castShadows: shadows, receiveShadows: true })
    root.addChild(node)
    node.enabled = false
    return node
  }
  const body = (node: Entity, ends: V3[], round: number, middle: V3): Body => ({ node, ends, round, middle, at: new Vec3(), turn: new Quat(), v: new Vec3(), w: new Vec3(), still: 0, kicked: 0 })
  function set({ kind, look, pattern }: Pick<Dish, 'kind' | 'look' | 'pattern'>): Broken {
    const key = [kind, look, pattern].join(), ready = spare.get(key)?.pop()
    if (ready) return Object.assign(ready, { smashed: false, age: 0 })
    const { whole, broken } = shapes.get(kind)!, material = skin(kind, look), dust = new ShaderMaterial({ uniqueName: 'CrockeryDust', vertexGLSL: dustVertex, fragmentGLSL: dustFragment, attributes: { aCorner: SEMANTIC_POSITION, aSeed: SEMANTIC_TEXCOORD0 } }), puff = new Entity('Dust', app), breath = new MeshInstance(cloud, dust)
    Object.assign(dust, { blendType: BLEND_PREMULTIPLIED, cull: CULLFACE_NONE, depthWrite: false })
    dust.setParameter('uUnit', metres)
    dust.setParameter('uAt', [0, 0, 0])
    dust.setParameter('uAge', 0)
    breath.setCustomAabb(new BoundingBox(new Vec3(), new Vec3(9, 3, 9)))
    puff.addComponent('render', { meshInstances: [breath], castShadows: false, receiveShadows: false })
    root.addChild(puff)
    puff.enabled = false
    return { key, smashed: false, age: 0, whole: drawn(whole, material), puff: { node: puff, material: dust }, pieces: [
      ...broken[pattern].map(({ mesh, piece }) => body(drawn(mesh, material), piece.ends, piece.round, piece.middle)),
      ...Array.from({ length: 12 }, (_, i) => { const { mesh, ends } = chips[i % 3], a = roll() * 7; return body(drawn(mesh, material, false), ends, 3.4, [turned[kind].line.at(-1)![0] * .93 + cos(a) * 3, turned[kind].line.at(-1)![1] * .8, sin(a) * 7]) })] }
  }

  const spin = new Quat(), tip = new Quat(), change = new Quat(), arm = new Vec3(), low = new Vec3(), way = new Vec3(), hit = new Vec3()
  /** How the dish is held: about up, then over towards the side that lands. */
  function hold(dish: Dish) {
    const pose = dishPose(dish)
    spin.setFromAxisAngle(Vec3.UP, pose.spin * 180 / PI)
    tip.setFromAxisAngle(Vec3.BACK, pose.tip * 180 / PI)
    return { turn: spin.clone().mul(tip), up: pose.up }
  }
  function smash({ pieces, whole }: Broken, dish: Dish) {
    const { turn, up } = hold({ ...dish, age: dish.due }), fast = landing(dish), rim = turned[dish.kind].line.at(-1)!
    turn.transformVector(hit.set(rim[0], rim[1], 0).mulScalar(dish.scale), hit)
    whole.enabled = false
    for (const piece of pieces) {
      const { at, v, w, middle, round, node } = piece, chip = round < 4
      turn.transformVector(at.set(...middle).mulScalar(dish.scale), at)
      way.set(at.x - hit.x, 0, at.z - hit.z)
      const far = way.length(), near = exp(-far / 26)
      if (far < 1) way.set(give(1), 0, give(1))
      way.normalize()
      // What strikes first bursts outwards, both ways; the rest is still coming down, and breaks its fall on it.
      const burst = chip ? 160 + 420 * roll() : 55 + 210 * near + 70 * roll()
      if (chip || roll() < near * .7) way.set(way.x + give(1.4), 0, way.z + give(1.4)).normalize()
      v.set(way.x * burst, chip ? 120 + 330 * roll() : near * (70 + 190 * roll()) - fast * .22 * (1 - near), way.z * burst)
      const roll_ = chip ? 18 : 1.5 + 7 * near + 3 * roll()
      w.set(way.z * roll_ + give(3), give(4), -way.x * roll_ + give(3))
      at.add(low.set(dish.x, dish.z + up, dish.y))
      piece.turn.copy(turn)
      piece.still = piece.kicked = 0
      node.enabled = true
      node.setLocalScale(dish.scale, dish.scale, dish.scale)
    }
  }
  /** One small step of one piece: it falls, and where its lowest end meets something it is pushed back there. */
  function move(piece: Body, step: number, scale: number) {
    const { at, v, w, turn, ends } = piece
    v.y -= gravity * step
    at.x += v.x * step
    at.y += v.y * step
    at.z += v.z * step
    const turning = w.length()
    if (turning > 1e-4) { change.setFromAxisAngle(arm.copy(w).mulScalar(1 / turning), turning * step * 180 / PI); turn.mul2(change, turn).normalize() }
    const ground = support(at.x, at.z, at.y + 6)
    if (ground === undefined || at.y - ground > piece.round * scale + 2) { piece.still = 0; return }
    low.set(0, 1e9, 0)
    for (const end of ends) { turn.transformVector(arm.set(...end), arm); if (arm.y < low.y) low.copy(arm) }
    low.mulScalar(scale)
    const deep = ground + .25 - (at.y + low.y)
    if (deep <= 0) return
    at.y += deep * .8
    const heavy = .3 * (piece.round * scale) ** 2, sx = v.x + w.y * low.z - w.z * low.y, sy = v.y + w.z * low.x - w.x * low.z, sz = v.z + w.x * low.y - w.y * low.x
    if (sy < 0) {
      const push = -sy * (1 + (sy < -110 ? .34 : 0)) / (1 + (low.x * low.x + low.z * low.z) / heavy), slip = hypot(sx, sz), drag = min(.38 * push, slip * .4), fx = slip ? -sx / slip * drag : 0, fz = slip ? -sz / slip * drag : 0
      v.x += fx
      v.y += push
      v.z += fz
      w.x += (low.y * fz - low.z * push) / heavy
      w.y += (low.z * fx - low.x * fz) / heavy
      w.z += (low.x * push - low.y * fx) / heavy
    }
    // Clay on a worktop loses what is left of it quickly.
    v.x *= .992
    v.z *= .992
    w.mulScalar(.975)
    piece.still = hypot(v.x, v.z) < 9 && abs(v.y) < 26 && w.length() < 1.6 ? piece.still + step : 0
  }

  let last = 0
  const draw = (now: Crockery | undefined, seconds: number) => {
    const past = max(0, min(.05, seconds - last))
    last = seconds
    root.enabled = !!now
    if (!now) return
    const { dishes, car } = now, here = new Set(dishes.map(({ id }) => id))
    for (const [id, gone] of out) if (!here.has(id)) {
      gone.whole.enabled = gone.puff.node.enabled = false
      for (const { node } of gone.pieces) node.enabled = false
      spare.set(gone.key, [...spare.get(gone.key) ?? [], gone])
      out.delete(id)
    }
    const fast = hypot(car.vx, car.vy)
    for (const dish of dishes) {
      const own = out.get(dish.id) ?? out.set(dish.id, set(dish)).get(dish.id)!, { whole, pieces, puff } = own, { scale } = dish
      if (dish.age < dish.due) {
        const { turn, up } = hold(dish)
        whole.enabled = true
        whole.setLocalPosition(dish.x * metres, (dish.z + up) * metres, dish.y * metres)
        whole.setLocalRotation(turn)
        whole.setLocalScale(scale, scale, scale)
        continue
      }
      if (!own.smashed) { own.smashed = true; smash(own, dish); puff.material.setParameter('uAt', [dish.x * metres, (dish.z + 4) * metres, dish.y * metres]) }
      own.age += past
      puff.node.enabled = own.age < 1
      puff.material.setParameter('uAge', own.age)
      const steps = max(1, Math.round(past * 240))
      for (const piece of pieces) {
        const { at, v, w, node } = piece, dx = at.x - car.x, dz = at.z - car.y, far = hypot(dx, dz)
        piece.kicked -= past
        if (fast > 60 && piece.kicked <= 0 && far < 15 + piece.round * scale * .6 && abs(at.y - car.z) < 22) {
          v.set(car.vx * .6 + dx / (far || 1) * fast * .3, 30 + 90 * roll(), car.vy * .6 + dz / (far || 1) * fast * .3)
          w.set(give(7), give(9), give(7))
          piece.kicked = .35
          piece.still = 0
        }
        if (piece.still < .12) for (let k = 0; k < steps && past; k++) move(piece, past / steps, scale)
        node.setLocalPosition(at.x * metres, at.y * metres, at.z * metres)
        node.setLocalRotation(piece.turn)
      }
    }
  }
  /** One of every dish there can be, whole and in pieces, so that none has to be made in the middle of a lap. */
  const warm = () => { for (const kind of shapes.keys() as Iterable<DishKind>) for (let look = 0; look < 3; look++) for (let pattern = 0; pattern < patterns; pattern++) if (!spare.has([kind, look, pattern].join())) { const made = set({ kind, look, pattern }); spare.set(made.key, [made]) } }
  return Object.assign(draw, { warm })
}
