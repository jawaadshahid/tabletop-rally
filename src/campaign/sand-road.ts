// The Beach's own way of marking a road: lines and arrows drawn in the sand with a stick, and chalk on boards and rock. The race's are part
// of the beach's model (road_marks() in art/beach/beach_models.py). An event on a road of its own (layouts/beach.ts) is shown without them,
// and with its own in their place. Those are not laid on the sand but are in it: how far each spot of the beach is from the nearest stroke is
// worked out once, into a small picture, and the sand's shader lowers and darkens the sand there, with a ridge either side of what the stick
// pushed out. So they follow the sand's shape, lie in the same light and shade, and are wet where it is wet.
import { ADDRESS_CLAMP_TO_EDGE, FILTER_LINEAR, FILTER_NEAREST, INDEXFORMAT_UINT32, PIXELFORMAT_RG8, SEMANTIC_POSITION, Texture, Vec3 } from 'playcanvas'
import type { AppBase, RenderComponent, StandardMaterial } from 'playcanvas'
import { beach } from '../beach/beach-course.ts'
import { garageWorld } from '../garage/garage-physics.ts'
import { changeShader } from '../garage/room-light.ts'
import type { Paving } from './paving.ts'

type Spot = [x: number, y: number, z: number]
/** What can be drawn in with a stick. */
const loose = new Set(['sand', 'damp', 'track', 'wrack', 'castle', 'bank'])
/** Half as wide as a stroke, for an edge of the road and for an arrow (units). The race's are 8.5 and 10. */
const edgeHalf = 8.5, arrowHalf = 9.5
/** An arrow: how long its shaft is, and how far its barbs reach back and out. The race's, drawn two thirds as big and twice as often. */
const shaft = 100, barb = { back: 42, out: 40 }

let ground: ReturnType<typeof garageWorld>['support'] | undefined
const under = (x: number, y: number, z: number) => (ground ??= garageWorld(beach.track).support)(x, y, z + 14, 60)
/** Is a mark at this height on sand, and not on something that stands over it? */
const sandy = ([x, y, z]: readonly number[]) => { const on = under(x, y, z); return !!on && loose.has(on.kind) && Math.abs(z - on.height) < 9 }
const towel = ([x, y, z]: readonly number[]) => ['towel', 'fold'].includes(under(x, y, z)?.kind ?? '')

/** How something lies on the ground at a spot: which way is up from it there, whether that is sand, and how far up a book lifts it that lies there. */
export function lies(x: number, y: number, z: number) {
  const [e, w, n, s] = [[16, 0], [-16, 0], [0, 16], [0, -16]].map(([dx, dy]) => { const on = under(x + dx, y + dy, z); return on && Math.abs(on.height - z) < 14 ? on.height : z }), dx = (e - w) / 32, dy = (n - s) / 32, long = Math.hypot(dx, dy, 1)
  const book = (beach.track.loose ?? []).find(({ name, x: bx, y: by, heading, halfX, halfY }) => name.startsWith('Book') && Math.abs((x - bx) * Math.cos(heading) + (y - by) * Math.sin(heading)) < halfX + 8 && Math.abs((y - by) * Math.cos(heading) - (x - bx) * Math.sin(heading)) < halfY + 8)
  return { normal: [-dx / long, -dy / long, 1 / long] as Spot, sand: !book && sandy([x, y, z]), lift: book?.top ?? 0 }
}

/** The strokes that mark a road: those in the sand, each a line of spots and how wide it is, and those on whatever stands on it or lies over it. */
export function strokesOf(paving: Pick<Paving, 'lines' | 'arrows' | 'starts'>) {
  const sand: { line: Spot[]; half: number }[] = [], chalk: { line: Spot[]; half: number }[] = []
  function stroke(line: Spot[], half: number, arrow = false, on = sandy) {
    let run: Spot[] = [], in_ = false
    const end = () => { if (run.length > 1) (in_ ? sand : chalk).push({ line: run, half: in_ ? half : half * (arrow ? .8 : .42) }) }
    for (const at of line) {
      const now = on(at)
      // The towel's own stripes show the way along it, as in the race: only the arrows are on it.
      if (!now && !arrow && towel(at)) { end(); run = []; continue }
      // Where it goes from one to the other each has the piece between, so that there is no gap.
      if (run.length && now !== in_) { const last = run.at(-1)!; end(); run = now ? [last] : [] }
      in_ = now
      run.push(at)
    }
    end()
  }
  for (const [k, { a, b }] of paving.lines.entries()) {
    // One sweep of the stick: the road's corners are taken a little round.
    let line: Spot[] = [], far = k * 37, left = 0
    a.forEach((side, i) => {
      const at = side.map((v, j) => (v + b[i][j]) / 2) as Spot, was = i ? a[i - 1].map((v, j) => (v + b[i - 1][j]) / 2) as Spot : at, long = Math.hypot(at[0] - was[0], at[1] - was[1])
      if (!i || i === a.length - 1) return void line.push(at)
      for (; left <= long && long > 0; left += 10) line.push(was.map((v, j) => v + (at[j] - v) * left / long) as Spot)
      left -= long
    })
    for (let round = 0; round < 6; round++) line = line.map((at, i) => i && i < line.length - 1 ? at.map((v, j) => (line[i - 1][j] + 2 * v + line[i + 1][j]) / 4) as Spot : at)
    // Nobody draws a line quite straight.
    stroke(line.map((at, i): Spot => {
      const from = line[Math.max(0, i - 1)], to = line[Math.min(line.length - 1, i + 1)], long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, off = i && i < line.length - 1 ? 1.7 * Math.sin(far * .041) + .9 * Math.sin(far * .105) : 0
      far += 10
      return [at[0] - (to[1] - from[1]) / long * off, at[1] + (to[0] - from[0]) / long * off, at[2]]
    }), edgeHalf)
  }
  paving.arrows.forEach(({ x, y, z, heading, climb }, k) => {
    if (k % 2) return
    const at = (along: number, out: number): Spot => [x + Math.cos(heading) * along - Math.sin(heading) * out, y + Math.sin(heading) * along + Math.cos(heading) * out, z + Math.tan(climb) * along]
    // All of an arrow is drawn the way its middle is.
    const inIt = sandy([x, y, z]), pull = (a: Spot, b: Spot) => stroke(Array.from({ length: 9 }, (_, j) => a.map((v, i) => v + (b[i] - v) * j / 8) as Spot), arrowHalf, true, () => inIt), tip = shaft / 2
    pull(at(-tip, 0), at(tip - 3, 0))
    for (const side of [-1, 1]) pull(at(tip - barb.back, barb.out * side), at(tip, -side))
  })
  // Two lines across the road where the car starts, if that is on sand.
  for (const { x, y, z, heading, wide } of paving.starts) if (sandy([x, y, z])) for (const along of [-13, 13])
    sand.push({ half: arrowHalf, line: Array.from({ length: 11 }, (_, j): Spot => { const out = (j / 10 - .5) * (wide - 30); return [x + Math.cos(heading) * along - Math.sin(heading) * out, y + Math.sin(heading) * along + Math.cos(heading) * out, z] }) })
  return { sand, chalk, starts: paving.starts.filter(({ x, y, z }) => !sandy([x, y, z])) }
}

// ---------------------------------------------------------------- in the sand
/** The picture covers the beach on the plan, in metres: as `wide` and `deep` in src/beach/beach-sand.ts. */
const wide = 9.6, deep = 7.2, across = 1536, down = 1152
const units = beach.track.unitsPerMetre, step = wide * units / across
/** As far from a stroke as the picture says anything, in half widths of it. */
const reach = 2.8

/** What there was of the race's: the corners on the plan of its triangles, two numbers each, and how far round it the baked light is darker. */
type Piece = { corners: number[]; round: number }
const coarse = { across: 768, down: 576 }, hidden = new WeakMap<AppBase, Piece[]>()

/** Red: how far a spot is from the middle of the nearest stroke, up to `reach`. Green: how much it is on the road. */
export function scored(strokes: { line: Spot[]; half: number }[], beds: Paving['lines']) {
  const data = new Uint8Array(across * down * 2)
  for (let i = 0; i < data.length; i += 2) data[i] = 255
  const col = (x: number) => (x / units / wide + .5) * across - .5, row = (y: number) => (y / units / deep + .5) * down - .5
  for (const { line, half } of strokes) for (let i = 1; i < line.length; i++) {
    const ax = col(line[i - 1][0]), ay = row(line[i - 1][1]), bx = col(line[i][0]), by = row(line[i][1]), dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1, far = half * reach / step
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - far)); y <= Math.min(down - 1, Math.max(ay, by) + far); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - far)); x <= Math.min(across - 1, Math.max(ax, bx) + far); x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long)), d = Math.hypot(x - ax - dx * t, y - ay - dy * t) / far
      if (d < 1) { const k = 2 * (y * across + x); data[k] = Math.min(data[k], Math.round(d * 255)) }
    }
  }
  // Between its two edges the road is smooth: from one pair of points to the next, a little at a time.
  for (const { a, b } of beds) for (let i = 1; i < a.length; i++) {
    const long = Math.max(Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]), Math.hypot(b[i][0] - b[i - 1][0], b[i][1] - b[i - 1][1]))
    for (let t = 0; t < 1; t += .6 * step / Math.max(long, step)) {
      const from = [0, 1].map(k => a[i - 1][k] + (a[i][k] - a[i - 1][k]) * t), to = [0, 1].map(k => b[i - 1][k] + (b[i][k] - b[i - 1][k]) * t), over = Math.hypot(to[0] - from[0], to[1] - from[1]), parts = Math.ceil(over / step / .7)
      for (let j = 0; j <= parts; j++) {
        const x = Math.round(col(from[0] + (to[0] - from[0]) * j / parts)), y = Math.round(row(from[1] + (to[1] - from[1]) * j / parts)), k = 2 * (y * across + x) + 1, edge = Math.min(j, parts - j) * over / parts / 30
        if (x >= 0 && x < across && y >= 0 && y < down) data[k] = Math.max(data[k], Math.round(255 * Math.min(1, edge)))
      }
    }
  }
  return data
}

/** For every spot where one of the race's marks was, how many cells off the nearest clean sand is, 128 being none; `pieces` are the marks. */
export function besides(pieces: readonly Piece[]) {
  const { across, down } = coarse, cell = wide * units / across, data = new Uint8Array(across * down * 2).fill(128), from = new Int32Array(across * down)
  for (let i = 0; i < from.length; i++) from[i] = i
  for (const { corners, round } of pieces) for (let k = 0; k < corners.length; k += 6) {
    const [ax, ay, bx, by, cx, cy] = [0, 1, 2, 3, 4, 5].map(j => (corners[k + j] / units / (j % 2 ? deep : wide) + .5) * (j % 2 ? down : across) - .5), far = round / cell
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) - far)); y <= Math.min(down - 1, Math.max(ay, by, cy) + far); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - far)); x <= Math.min(across - 1, Math.max(ax, bx, cx) + far); x++) from[y * across + x] = -1
  }
  // Outwards from the clean sand, a cell at a time.
  // The beach is in squares of 2.4 m, each baked by itself, so none is given another's light.
  const square = (i: number) => Math.floor(i % across / 192) + 4 * Math.floor(i / across / 192)
  let edge: number[] = []
  for (let i = 0; i < from.length; i++) if (from[i] >= 0 && [1, -1, across, -across].some(d => from[i + d] === -1)) edge.push(i)
  while (edge.length) {
    const next: number[] = []
    for (const i of edge) for (const d of [1, -1, across, -across]) if (from[i + d] === -1 && square(i) === square(i + d)) { from[i + d] = from[i]; next.push(i + d) }
    edge = next
  }
  for (let i = 0; i < from.length; i++) if (from[i] >= 0 && from[i] !== i) {
    const dx = from[i] % across - i % across, dy = Math.floor(from[i] / across) - Math.floor(i / across)
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 127) { data[2 * i] = 128 + dx; data[2 * i + 1] = 128 + dy }
  }
  return data
}

const f = (v: number) => v.toFixed(5)
/** Across a stroke, in half widths of it: dark in the middle where the damp sand under it shows, paler up the side, a ridge, and the sand. */
const score = /* glsl */`
    uniform sampler2D scoredSand;
    uniform float scoredOn;
    vec2 scoredLean = vec2(0.0);
    float scoredTone = 1.0;
    float scoredRoad = 0.0;
    void scoreSand(float rough, float damp) {
      if (scoredOn < .5) return;
      vec2 at = vPositionW.xz * vec2(${f(1 / wide)}, ${f(1 / deep)}) + .5;
      vec2 here = textureLod(scoredSand, at, 0.0).rg;
      // Only what lies level: not the side of a wall that a line goes by.
      float level = smoothstep(.6, .85, normalize(vNormalW).y);
      scoredRoad = here.g * level;
      if (here.r > .99) return;
      float from = here.r * ${f(reach)}, u = max(0.0, from + rough * (.35 + .4 * from) * smoothstep(0.0, .5, from));
      vec2 away = vec2(textureLod(scoredSand, at + vec2(${f(1 / across)}, 0.0), 0.0).r - textureLod(scoredSand, at - vec2(${f(1 / across)}, 0.0), 0.0).r,
        textureLod(scoredSand, at + vec2(0.0, ${f(1 / down)}), 0.0).r - textureLod(scoredSand, at - vec2(0.0, ${f(1 / down)}), 0.0).r);
      away /= max(length(away), .02);
      float up = smoothstep(.1, .5, u) * (1.0 - smoothstep(.8, 1.15, u)), over = smoothstep(1.1, 1.4, u) * (1.0 - smoothstep(1.55, 2.1, u));
      scoredLean = away * (over * .5 - up * .75) * (1.0 - .5 * damp) * level;
      scoredTone = mix(1.0, mix(mix(.40, .52, damp), 1.07, smoothstep(.15, 1.05, u)) * (1.0 - .07 * smoothstep(1.2, 2.0, u)), level * (1.0 - smoothstep(1.7, 2.3, u)));
    }
`
/** The beach's light is baked with the race's pressed shells and stones on it, so the sand under those is dark. There it takes the light of the clean sand
 *  beside it: `sandBeside` says, for each spot, how far off and which way that is. So does the sea's sheet, which is baked as well. Under the lines themselves nothing is dark. */
const clean = [
  { chunk: 'lightmapPS', from: 'void getLightMap() {', to: `
    uniform sampler2D sandBeside;
    uniform float scoredOn;
    vec2 besideUv = vec2(0.0);
    vec4 besideSlope = vec4(0.0);
    void getLightMap() {
      besideUv = {STD_LIGHT_TEXTURE_UV};
      besideSlope = vec4(dFdx(besideUv), dFdy(besideUv));
      {
        vec2 cells = vec2(${coarse.across}.0, ${coarse.down}.0), here = (vPositionW.xz * vec2(${f(1 / wide)}, ${f(1 / deep)}) + .5) * cells;
        vec2 off = floor(texelFetch(sandBeside, ivec2(clamp(here, vec2(0.0), cells - 1.0)), 0).rg * 255.0 + .5) - 128.0;
        vec2 gx = dFdx(vPositionW.xz), gy = dFdy(vPositionW.xz);
        float det = gx.x * gy.y - gx.y * gy.x;
        if (scoredOn > .5 && dot(off, off) > .5 && abs(det) > 1e-12) {
          off *= ${f(wide / coarse.across)};
          besideUv += besideSlope.xy * ((off.x * gy.y - off.y * gy.x) / det) + besideSlope.zw * ((gx.x * off.y - gx.y * off.x) / det);
        }
      }` },
  { chunk: 'lightmapPS', from: 'texture2DBias({STD_LIGHT_TEXTURE_NAME}, {STD_LIGHT_TEXTURE_UV}, {STD_TEXTURE_BIAS})', to: 'textureGrad({STD_LIGHT_TEXTURE_NAME}, besideUv, besideSlope.xy, besideSlope.zw)' },
  { chunk: 'lightmapPS', from: 'texture2D(gamesShade, {STD_LIGHT_TEXTURE_UV})', to: 'textureGrad(gamesShade, besideUv, besideSlope.xy, besideSlope.zw)' },
] as const
const inGrain = [
  { chunk: 'diffusePS', from: 'void sandLies() {', to: score + '    void sandLies() {' },
  // The road's sand is as smooth as the race's own, whatever it was there.
  { chunk: 'diffusePS', from: '      // The ridges wander', to: `      scoreSand((trod.b - .5) * 1.1, zone.r);
      zone.b *= 1.0 - .8 * scoredRoad;
      zone.g *= 1.0 - .75 * scoredRoad;
      // The ridges wander` },
  { chunk: 'diffusePS', from: 'sandDamp = zone.r;', to: 'sandDamp = zone.r; sandLean += scoredLean; sandTone *= scoredTone * (1.0 - .05 * scoredRoad);' },
] as const
/** Sand that has been patted down, as in the castle, has no grain of its own to be changed. */
const inPatted = [
  { chunk: 'diffusePS', from: 'void getAlbedo() {', to: score + '    void getAlbedo() {\n      scoreSand(0.0, .4);' },
  { chunk: 'diffusePS', from: 'dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});', to: 'dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL}) * scoredTone;' },
  { chunk: 'normalMapPS', from: 'void getNormal() {', to: 'void plainNormal();\n    void getNormal() {\n      plainNormal();\n      dNormalW = normalize(dNormalW + vec3(scoredLean.x, 0.0, scoredLean.y));\n    }\n    void plainNormal() {' },
] as const

/** What draws an event's road in the sand, and takes it out again. There is one picture, for whichever road is shown. */
export function sandRoad(app: AppBase) {
  const sands = new Set<StandardMaterial>()
  for (const render of app.root.findComponents('render') as RenderComponent[]) for (const { material } of render.meshInstances ?? []) if (['sand', 'packed', 'sea'].includes(material?.name ?? '')) sands.add(material as StandardMaterial)
  let picture: Texture | undefined, drawn = ''
  const paint = (name: string, width: number, height: number, filter: number) => new Texture(app.graphicsDevice, { name, width, height, format: PIXELFORMAT_RG8, mipmaps: false, minFilter: filter, magFilter: filter, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  const fill = (texture: Texture, data: Uint8Array) => { (texture.lock() as Uint8Array).set(data); texture.unlock() }
  return (paving: Paving | undefined, strokes?: { line: Spot[]; half: number }[]) => {
    if (paving && !picture) {
      picture = paint('Lines in the sand', across, down, FILTER_LINEAR)
      const beside = paint('Clean sand', coarse.across, coarse.down, FILTER_NEAREST)
      fill(beside, besides(hidden.get(app) ?? []))
      for (const sand of sands) {
        changeShader(app.graphicsDevice, sand, sand.name === 'sand' ? [...clean, ...inGrain] : sand.name === 'sea' ? clean : inPatted)
        sand.setParameter('scoredSand', picture)
        sand.setParameter('sandBeside', beside)
        sand.clearVariants()
        sand.update()
      }
    }
    if (paving && strokes) {
      // Each try at an event lays its road out again, always the same.
      const key = paving.starts.map(({ x, y }) => x + ',' + y).join(' ') + strokes.length
      if (key !== drawn) {
        drawn = key
        fill(picture!, scored(strokes, paving.beds))
      }
    }
    for (const sand of sands) if (picture) sand.setParameter('scoredOn', paving ? 1 : 0)
  }
}

// ---------------------------------------------------------------- the race's marks
/** Finds everything in the beach's model that marks its race's road, and gives back what hides it and shows it again: the lines and arrows in the
 *  sand, the shells and pale stones pressed into them beside the sea, the chequers on the duckboards and the chalked arrow on the groyne. All
 *  are small pieces of bigger meshes: each is told by where it lies and how high it stands, and drawn with no size. */
export function raceMarks(app: AppBase) {
  const { points, start } = beach.track, { edges } = beach, spot = new Vec3(), swaps: ((shown: boolean) => void)[] = [], pieces: Piece[] = []
  const cell = 130, near = new Map<string, number[]>()
  points.forEach(([x, y], i) => { const key = Math.floor(x / cell) + ',' + Math.floor(y / cell); (near.get(key) ?? near.set(key, []).get(key)!).push(i) })
  /** How far it is from the race's road's middle, and how wide that is there, for a spot on level sand beside it. */
  function beside(x: number, y: number) {
    let best = Infinity, edge = 0
    for (let cx = -1; cx <= 1; cx++) for (let cy = -1; cy <= 1; cy++) for (const i of near.get(Math.floor(x / cell + cx) + ',' + Math.floor(y / cell + cy)) ?? []) {
      const a = points[i], b = points[(i + 1) % points.length]
      if (Math.abs(a[2]) > 9) continue
      const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)
      if (d < best) { best = d; edge = edges[i] }
    }
    return { off: best, edge }
  }
  /** `lo` and `hi` are the corners of the box round a piece. */
  const marks: Record<string, (x: number, y: number, lo: number[], hi: number[]) => boolean> = {
    packed: (_x, _y, lo, hi) => hi[2] < 9 && hi[2] - lo[2] < 5,
    shell: (x, y, lo, hi) => { const { off, edge } = beside(x, y); return y > 330 && hi[2] < 24 && Math.max(hi[0] - lo[0], hi[1] - lo[1]) < 64 && Math.abs(off - edge) < 13 },
    chalk: (x, y) => Math.abs(y - start.y) < 125 && Math.abs(x - start.x + 161) < 40 || x < -2290 && y > 690 && y < 950,
  }
  marks.rock = (x, y, lo, hi) => Math.max(hi[0] - lo[0], hi[1] - lo[1]) < 24 && marks.shell(x, y, lo, hi)
  for (const render of app.root.findComponents('render') as RenderComponent[]) for (const { mesh, node, material } of render.meshInstances ?? []) {
    const its = marks[material?.name ?? '']
    if (!mesh || !its || !render.entity.name.startsWith('room.')) continue
    const at: number[] = [], order: number[] = [], where = node.getWorldTransform(), whole = mesh.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
    mesh.getPositions(at); mesh.getIndices(order)
    const spots = new Float32Array(at.length)
    for (let i = 0; i < at.length; i += 3) { const { x, y, z } = where.transformPoint(spot.set(at[i], at[i + 1], at[i + 2]).mulScalar(whole)); spots[i] = x * units; spots[i + 1] = z * units; spots[i + 2] = y * units }
    // Corners in the same place are one corner, and triangles that share one are one piece.
    const root = new Int32Array(spots.length / 3), same = new Map<number, number>()
    const of = (i: number) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
    for (let i = 0; i < root.length; i++) { const key = (Math.round(spots[3 * i] * 12) + 40000) * 2 ** 27 + (Math.round(spots[3 * i + 1] * 12) + 40000) * 2 ** 10 + (Math.round(spots[3 * i + 2] * 12) + 1000 & 1023); root[i] = same.get(key) ?? (same.set(key, i), i) }
    for (let k = 0; k < order.length; k += 3) { const a = of(order[k]); root[of(order[k + 1])] = a; root[of(order[k + 2])] = a }
    const boxes = new Map<number, { lo: number[]; hi: number[]; x: number; y: number; n: number }>()
    for (const i of order) {
      const key = of(i), p = [spots[3 * i], spots[3 * i + 1], spots[3 * i + 2]], box = boxes.get(key) ?? boxes.set(key, { lo: [...p], hi: [...p], x: 0, y: 0, n: 0 }).get(key)!
      p.forEach((v, j) => { box.lo[j] = Math.min(box.lo[j], v); box.hi[j] = Math.max(box.hi[j], v) })
      box.x += p[0]; box.y += p[1]; box.n++
    }
    const gone = new Set([...boxes].filter(([, { lo, hi, x, y, n }]) => its(x / n, y / n, lo, hi)).map(([key]) => key))
    // A line goes on round bends, with its middle nowhere near it: all of it has to be by the road.
    if (material!.name === 'packed') for (const i of order) if (gone.has(of(i))) { const { off, edge } = beside(spots[3 * i], spots[3 * i + 1]); if (off > edge + 26) gone.delete(of(i)) }
    const found: number[] = []
    for (let k = 0; k < order.length; k += 3) if (gone.has(of(order[k]))) found.push(k)
    if (!found.length) continue
    // What stands up out of the sand throws a shadow past its own edge.
    if (material!.name === 'shell' || material!.name === 'rock') pieces.push({ round: 12, corners: found.flatMap(k => [0, 1, 2].flatMap(j => [spots[3 * order[k + j]], spots[3 * order[k + j] + 1]])) })
    const buffer = mesh.indexBuffer[0]
    swaps.push(shown => {
      const kept = buffer.lock(), Whole = buffer.getFormat() === INDEXFORMAT_UINT32 ? Uint32Array : Uint16Array, into = ArrayBuffer.isView(kept) ? new Whole(kept.buffer as ArrayBuffer, kept.byteOffset, order.length) : new Whole(kept)
      for (const k of found) for (let j = 0; j < 3; j++) into[k + j] = order[shown ? k + j : k]
      buffer.unlock()
    })
  }
  hidden.set(app, pieces)
  let now = true
  return (shown: boolean) => { if (shown !== now) { now = shown; for (const swap of swaps) swap(shown) } }
}
