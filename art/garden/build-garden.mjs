// The Garden track (grey-box): writes src/assets/garden/garden-track.json, everything the game needs to drive and draw it.
// Run: node art/garden/build-garden.mjs
//
// Everything here is in metres: x to the right, y from the back fence towards the player, z up, 0 being the lawn. The game's
// unit is 1/545 m. Not to be mixed up with the Garage Shed (art/garage, "garage").
import { writeFileSync } from 'node:fs'

const metre = 545, garden = { x: 8.75, y: 6.77 }
const r2 = v => Math.round(v * 100) / 100
const X = x => (x - garden.x / 2) * metre, Y = y => (y - garden.y / 2) * metre, Z = z => z * metre
const at = (x, y) => [r2(X(x)), r2(Y(y))]
/** Where a spot is, in metres, for what this script reports. */
const place = p => `(${(p[0] / metre + garden.x / 2).toFixed(2)}, ${(p[1] / metre + garden.y / 2).toFixed(2)})`

const patio = .08, bed = .06, nest = -.17, boards = .03, tree = 1.1, mat = .8, table = .62
const half = .17, broad = .22, thin = .15

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right: H hard objects (blocks fill what is left open), W a wall that follows the road,
// D a drop, O open: more of the same to drive on, L a painted line, with a little lawn behind it before anything solid. `w` is the road's half width from there on.
const route = [
  // 1 Patio, and 2 the long straight down the lawn, into 3 the goal, whose net turns the road.
  [7.9, 6.18, patio, 'LL', broad, .35], [6.25, 6.18, patio, 'HH', broad], [5.95, 6.18, 0, 'LH', broad], [3.6, 6.18, 0, 'LL', broad], [2.75, 6.18, 0, 'HL', broad], [2.3, 6.18, 0, 'HH', broad], [1.65, 6.18, 0, 'WH', broad], [.825, 6.18, 0, 'WH', half, .46], [.825, 5.19, 0, 'HH', half, .3],
  // 4 The flower bed: a firm path through soft soil.
  [1.25, 5.19, 0, 'HH', thin], [1.5, 5.19, bed, 'OO', thin], [1.95, 5.19, bed, 'OO', thin, .24], [2.05, 4.45, bed, 'OO', thin, .24], [2.7, 4.45, bed, 'OO', thin, .24], [2.82, 5.33, bed, 'OO', thin, .24], [3.35, 5.33, bed, 'HH', thin],
  // 5 Sweeps across the lawn.
  [3.6, 5.33, 0, 'HH', half], [4.05, 5.33, 0, 'HH', half, .3], [4.15, 4.3, 0, 'LL', half, .4], [4.95, 4.2, 0, 'LL', broad, .5], [5.5, 5.0, 0, 'HH', broad, .5], [6.45, 5.0, 0, 'HH', half, .5],
  // 6 Down into the ants' nest, round its chambers and out.
  [6.82, 3.85, 0, 'WW', half, .4], [6.325, 3.2, -.1, 'WW', half, .35], [6.325, 2.2, nest, 'WW', half, .3], [5.445, 2.2, nest, 'WW', half, .28], [5.445, 3.135, nest, 'WW', half, .28], [4.565, 3.135, nest, 'WW', half, .28], [4.565, 1.9, 0, 'HH', half, .28],
  // 7 Boards across the pond.
  [4.12, 1.85, 0, 'WW', half], [3.95, 1.84, boards, 'WW', thin], [3.82, 1.84, boards, 'DD', thin], [3.0, 1.84, boards, 'DD', thin, .35], [3.0, 3.0, boards, 'DD', thin, .35], [2.86, 3.18, .015, 'WH', half], [2.72, 3.36, 0, 'HH', half], [2.42, 3.76, 0, 'HH', half, .3],
  // 8 Up a log, a plank and a rope bridge, 9 round the tree.
  [2.0, 3.8, 0, 'WW', half], [1.4, 3.8, .2, 'DD', half], [.55, 3.8, .46, 'DD', half, .3], [.55, 2.75, .76, 'DO', half], [.55, 2.45, .85, 'DD', half], [.55, 1.93, tree, 'OO', half], [.55, .55, tree, 'OO', half, .35],
  // 10 A leap on to the trampoline, over to the picnic table and down the slide.
  [2.18, .55, tree, 'DD', half], [2.35, .55, mat, 'OO', half], [3.15, .55, mat, 'DD', half], [3.32, .55, table, 'DD', half], [5.0, .55, table, 'DD', half], [6.6, .55, 0, 'HH', half], [6.95, .55, 0, 'LL', half],
  // 11 Between the vegetable beds, back to the patio.
  [8.085, .55, 0, 'HH', half, .46], [8.085, 1.65, 0, 'LL', half, .35], [7.4, 2.3, 0, 'HH', half, .35], [7.4, 2.9, 0, 'LL', half, .35], [8.12, 3.52, 0, 'HH', half, .35], [8.12, 4.05, 0, 'LL', half, .35], [7.9, 4.7, 0, 'LL', half, .5], [7.9, 5.3, 0, 'HH', half], [7.9, 5.6, patio, 'HH', half],
]
/** The shortcut: on to the seesaw as the pigeon comes down on its far end, through the air, and along a bough into the climb. Whoever is
 *  not thrown tips it over, and comes down in the `pocket`: a bit of lawn, round spots with a radius, that leads back to the road. */
const shortcut = { half: .085, mouth: [.12, .15, .2], ramp: [[2.62, 3.22, 0], [1.75, 2.95, .48]], bough: [[1.56, 2.892, .45], [1.2, 2.781, .49], [.71, 2.63, .795]], join: [[2.88, .72], [2.30, .92]],
  pocket: [[1.72, 2.94, .17], [1.45, 2.98, .26], [1.32, 3.2, .27], [1.6, 3.33, .22], [1.9, 3.36, .17], [2.12, 3.45, .16], [2.2, 3.62, .15]] }

// ---------------------------------------------------------------- the middle of the road
const fine = []
{
  const n = route.length, corners = route.map((b, i) => {
    const a = route[(i + n - 1) % n], c = route[(i + 1) % n], to = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l, l] }
    const into = to(a, b), out = to(b, c), turn = Math.atan2(into[0] * out[1] - into[1] * out[0], into[0] * out[0] + into[1] * out[1])
    return { b, into, out, turn, back: Math.min((b[5] ?? .15) * Math.tan(Math.abs(turn) / 2), into[2] * .5, out[2] * .5) }
  })
  for (const [i, { b, into, out, turn, back }] of corners.entries()) {
    const next = corners[(i + 1) % n], r = back / Math.tan(Math.abs(turn) / 2 || 1), way = Math.sign(turn), steps = Math.abs(turn) < .02 ? 0 : 14
    const start = [b[0] - into[0] * back, b[1] - into[1] * back], centre = [start[0] - into[1] * way * r, start[1] + into[0] * way * r]
    const push = (x, y, z) => fine.push(Object.assign([X(x), Y(y), Z(z), b[4] * metre], { kind: b[3] }))
    if (!steps) push(b[0], b[1], b[2])
    else for (let k = 0; k <= steps; k++) {
      const a = turn * k / steps, dx = start[0] - centre[0], dy = start[1] - centre[1]
      push(centre[0] + dx * Math.cos(a) - dy * Math.sin(a), centre[1] + dx * Math.sin(a) + dy * Math.cos(a), b[2])
    }
    const length = out[2] - back - next.back
    for (let k = 1; k < 12 && length > 0; k++) push(b[0] + out[0] * (back + length * k / 12), b[1] + out[1] * (back + length * k / 12), b[2] + (next.b[2] - b[2]) * k / 12)
  }
}
const gap = 21.8, total = fine.reduce((sum, p, i) => sum + Math.hypot(p[0] - fine[(i + 1) % fine.length][0], p[1] - fine[(i + 1) % fine.length][1]), 0)
const count = Math.round(total / gap), points = [], edges = [], kinds = []
for (let i = 0, run = 0; i < fine.length && points.length < count; i++) {
  const a = fine[i], b = fine[(i + 1) % fine.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
  while (run <= length && points.length < count) {
    points.push([0, 1, 2].map(k => r2(a[k] + (b[k] - a[k]) * run / length)))
    edges.push(r2(a[3]))
    kinds.push(a.kind)
    run += total / count
  }
  run -= length
}
// The road widens and narrows little by little.
for (const way of [1, -1]) for (let k = 0; k < 2 * count; k++) {
  const i = (way * k + 2 * count) % count, last = (i - way + count) % count
  edges[i] = r2(Math.min(edges[i], edges[last] + 4))
}
const wrap = i => (i % count + count) % count
const along = i => { const a = points[wrap(i - 1)], b = points[wrap(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
/** A spot `off` units to one side of the road's middle: s is -1 on a driver's left, 1 on the right. */
const beside = (i, s, off) => { const [dx, dy] = along(i), p = points[wrap(i)]; return [p[0] - dy * s * off, p[1] + dx * s * off] }
/** The point of the road nearest to a spot in metres, of those near height z. */
const nearest = (x, y, z) => points.reduce((best, p, i) => { const d = Math.hypot(p[0] - X(x), p[1] - Y(y)) + 2.5 * Math.abs(p[2] - Z(z)); return d < best[0] ? [d, i] : best }, [Infinity, 0])[1]

/** How far a spot, in game units, is from the line between two others, in metres. */
const offLine = (x, y, [a, b]) => { const [ax, ay, bx, by] = [...at(a[0], a[1]), ...at(b[0], b[1])], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) }

// ---------------------------------------------------------------- what cars drive on
const surfaces = [], shapes = [], colliders = [], loose = []
/** Faces in game units. `draw: false` leaves them to something else to show. */
function faces(kind, list, c, { grip = 1, noRecover = false, g, draw = true, solid = true } = {}) {
  let group = surfaces.find(s => s.kind === kind && s.grip === grip && s.noRecover === noRecover)
  if (solid && !group) surfaces.push(group = { kind, grip, noRecover, tris: [] })
  for (const face of list) {
    const p = face.map(q => q.map(r2))
    if (solid) for (let i = 1; i + 1 < p.length; i++) group.tris.push(...p[0], ...p[i], ...p[i + 1])
    if (draw) shapes.push({ k: 'sheet', n: kind, p, c, g })
  }
}
const surface = (kind, list, c, more) => faces(kind, list.map(f => f.map(([x, y, z]) => [X(x), Y(y), Z(z)])), c, more)
const flat = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]
/** The road itself from one of its points to another, `more` units wider on each side and `up` units higher. */
function ribbon(kind, from, to, c, { wider = 0, up = 0, ...more } = {}) {
  const row = i => { const z = points[wrap(i)][2] + up, off = edges[wrap(i)] + wider; return [[...beside(i, -1, off), z], [...beside(i, 1, off), z]] }
  const list = []
  for (let i = from; i !== to; i = wrap(i + 1)) { const [a, b] = row(i), [d, e] = row(i + 1); list.push([a, b, e, d]) }
  faces(kind, list, c, more)
}
/** A box: its middle and its sizes. Cars hit it unless `solid` is false; `top` marks one whose top they drive on. */
function box(name, x, y, z, w, d, h, c, { heading = 0, g, roof, solid = true, top = false } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading }
  shapes.push({ k: 'box', n: name, ...item, c, g, roof })
  if (solid) colliders.push({ name, ...item, z1: item.z1 - (top ? 8 : 0) })
}
const span = (name, x0, y0, x1, y1, z, h, c, more) => box(name, (x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, h, c, more)
function can(name, x, y, z, radius, h, c, { g, solid = true } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g })
  if (solid) colliders.push({ name, ...item, outline: Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))]) })
}
/** A straight ramp between two spots, `wide` metres across. */
function ramp(kind, from, to, wide, c, more) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]), nx = -(to[1] - from[1]) / l * wide / 2, ny = (to[0] - from[0]) / l * wide / 2
  surface(kind, [[[from[0] - nx, from[1] - ny, from[2]], [to[0] - nx, to[1] - ny, to[2]], [to[0] + nx, to[1] + ny, to[2]], [from[0] + nx, from[1] + ny, from[2]]]], c, more)
}
/** A wall along one side of the road, piece by piece, from `low` up to `high` over the road, but `least` at least. */
function wall(name, from, to, s, c, { deep = 26, low = 0, high = 30, least = -Infinity, out = 0 } = {}) {
  for (let i = from; i !== to; i = wrap(i + 1)) {
    const off = deep / 2 + 3 + out, a = beside(i, s, edges[i] + off), b = beside(i + 1, s, edges[wrap(i + 1)] + off), l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const item = { x: r2((a[0] + b[0]) / 2), y: r2((a[1] + b[1]) / 2), z0: r2(low), z1: r2(Math.max(least, points[i][2] + high)), halfX: r2(l / 2 + 4), halfY: deep / 2, heading: r2(Math.atan2(b[1] - a[1], b[0] - a[0])) }
    shapes.push({ k: 'box', n: name, ...item, c })
    colliders.push({ name, ...item })
  }
}

const lawn = '#5f8f45', mown = '#9cc46c', mown2 = '#8fb95f', soil = '#6b4930', earth = '#7d5a3c', path = '#cdb48a', slab = '#c9c1b0', wood = '#b98a5a', bark = '#6a4c33', white = '#f2f2ee', blue = '#3f7fbf', red = '#c8483c', yellow = '#e8b83a', dark = '#2b2f38'

// Where the road runs underground, and the pond: holes in the lawn.
const down = points.map((p, i) => i).filter(i => points[i][2] < -1), pond = { x: 3.3, y: 2.42, rx: .88, ry: 1.0 }
const inNest = (x, y, more) => down.some(i => Math.hypot(points[i][0] - X(x), points[i][1] - Y(y)) < edges[i] + more)
const inPond = (x, y) => ((x - pond.x) / pond.rx) ** 2 + ((y - pond.y) / pond.ry) ** 2 < 1
/** Runs of small squares that pass `test`, as [x0, y0, x1, y1]. */
function squares(test, x0 = 0, y0 = 0, x1 = garden.x, y1 = garden.y, cell = .05) {
  const out = [], nx = Math.round((x1 - x0) / cell), ny = Math.round((y1 - y0) / cell), w = (x1 - x0) / nx, h = (y1 - y0) / ny
  let open = []
  for (let j = 0; j < ny; j++) {
    const row = []
    for (let i = 0, from = -1; i <= nx; i++) {
      const yes = i < nx && test(x0 + (i + .5) * w, y0 + (j + .5) * h)
      if (yes && from < 0) from = i
      if (!yes && from >= 0) { row.push([from, i]); from = -1 }
    }
    // A run just like the one above it makes that one deeper.
    open = row.map(([a, b]) => { const up = open.find(o => o.a === a && o.b === b); if (up) { up.y1 = y0 + (j + 1) * h; return up } const o = { a, b, y0: y0 + j * h, y1: y0 + (j + 1) * h }; out.push(o); return o })
  }
  return out.map(o => [x0 + o.a * w, o.y0, x0 + o.b * w, o.y1])
}
surface('grass', squares((x, y) => !inNest(x, y, 12) && !inPond(x, y)).map(q => flat(...q, 0)), lawn)
for (const [name, x0, y0, x1, y1] of [['Fence back', -.06, -.06, garden.x + .06, 0], ['Fence left', -.06, 0, 0, garden.y]]) span(name, x0, y0, x1, y1, 0, 1.2, '#94704a')
for (const [name, x0, y0, x1, y1] of [['Fence right', garden.x, 0, garden.x + .06, garden.y], ['Fence front', -.06, garden.y, garden.x + .06, garden.y + .06]]) span(name, x0, y0, x1, y1, 0, .12, '#94704a')

// ---- The road over the lawn, mown in stripes, and gravel between the vegetable beds, each a kind of ground (src/garden/hazards.ts says how they feel).
const lines = (kind, from, to, c1, c2, each = 8) => { for (let i = from; i !== to; i = wrap(i + 1)) ribbon(kind, i, wrap(i + 1), Math.floor(i / each) % 2 ? c1 : c2, { up: .4 }) }
const iPatioEnd = nearest(5.95, 6.18, 0), iBedIn = nearest(1.25, 5.19, 0), iBedOut = nearest(3.6, 5.33, 0), iDown = down[0], iUp = down.at(-1) + 1
const iBoards = nearest(4.12, 1.85, 0), iBank = nearest(2.72, 3.36, 0), iLog = nearest(2, 3.8, 0), iTree = nearest(.55, 1.84, tree), iFoot = nearest(6.6, .55, 0), iPatio = nearest(7.9, 5.3, 0)
lines('mown', iPatioEnd, iBedIn, mown, mown2)
lines('mown', iBedOut, iDown, mown, mown2)
lines('mown', iUp, iBoards, mown, mown2)
lines('mown', iBank, iLog, mown, mown2)
lines('gravel', iFoot, iPatio, '#b7ab97', '#afa38e')

/** Longer grass along both sides of the mown road: it slows a car down. */
const verge = 24
function longGrass(from, to) {
  for (const s of [-1, 1]) {
    const list = []
    for (let i = from; i !== to; i = wrap(i + 1)) list.push([[i, -verge], [i, 22], [i + 1, 22], [i + 1, -verge]].map(([k, out]) => [...beside(k, s, edges[wrap(k)] + out), points[wrap(k)][2] + .6]))
    faces('longgrass', list, '#4f8238', { grip: .9 })
  }
}
longGrass(iPatioEnd + 2, nearest(1.75, 6.18, 0))
longGrass(nearest(4.1, 5.0, 0), iDown - 12)

// ---- 1: the patio, a step up from the lawn.
surface('paving', [flat(6.25, 5.6, garden.x, garden.y, patio)], slab)
span('Patio step', 6.25, 5.6, garden.x, garden.y, 0, patio - .004, '#a59c8b', { top: true })
ribbon('paving', nearest(6.25, 6.18, patio), iPatioEnd, slab, { wider: 10, up: .2 })
ribbon('paving', iPatio, nearest(7.9, 5.62, patio), slab, { wider: 10, up: .2 })

for (const s of [-1, 1]) {
  wall('Patio kerb', nearest(6.3, 6.18, patio), nearest(5.88, 6.18, 0), s, slab, { deep: 20 })
  wall('Patio kerb', nearest(7.9, 5.22, 0), nearest(7.9, 5.68, patio), s, slab, { deep: 20 })
}

// ---- 3: the goal. Its net follows the bend; the side towards the flower bed is open.
{
  const from = nearest(1.65, 6.18, 0), to = nearest(.825, 5.3, 0)
  wall('Goal net', from, to, -1, '#dfe6ea', { deep: 12, high: 120, out: 12 })
  for (const y of [5.915, 6.445]) can('Goal post', 1.65, y, 0, .018, .34, white)
  span('Crossbar', 1.635, 5.9, 1.665, 6.46, .34, .03, white, { solid: false })
}

// ---- 4: the flower bed: soft soil, a step up, with a firm path a hair above it.
surface('soil', [flat(1.5, 4.12, 3.35, 5.66, bed)], soil, { grip: .85 })
span('Flower bed', 1.5, 4.12, 3.35, 5.66, 0, bed - .004, soil, { top: true })
ribbon('path', iBedIn, iBedOut, path, { up: .4 })
{
  // Logs round it, but for the way in and the way out.
  const log = (x0, y0, x1, y1) => span('Bed log', x0, y0, x1, y1, 0, bed + .06, bark)
  log(1.44, 4.06, 3.41, 4.12); log(1.44, 5.66, 3.41, 5.72)
  log(1.44, 4.12, 1.5, 5.19 - thin - .015); log(1.44, 5.19 + thin + .015, 1.5, 5.66); log(3.35, 4.12, 3.41, 5.33 - thin - .015); log(3.35, 5.33 + thin + .015, 3.41, 5.66)
}
for (const s of [-1, 1]) {
  wall('Bed kerb', nearest(1.14, 5.19, 0), nearest(1.48, 5.19, bed), s, bark, { deep: 20 })
  wall('Bed kerb', nearest(3.37, 5.33, bed), nearest(3.72, 5.33, 0), s, bark, { deep: 20 })
}
// A thick row of flowers along the back, taller than the low one in front.
span('Flower row', 1.56, 4.13, 3.30, 4.22, bed, .16, '#4f9a63'); span('Flower row', 1.56, 5.58, 3.30, 5.655, bed, .09, '#4f9a63')
// Stems, labels and stones stand in the soil inside each bend.
for (const [x, y] of [[1.66, 4.35], [1.68, 4.72], [2.36, 4.8], [2.28, 5.06], [2.44, 5.3], [2.98, 4.36], [3.16, 4.72], [2.2, 5.52], [2.55, 5.5],
  [1.58, 4.54], [1.78, 4.52], [1.88, 4.3], [1.58, 4.92], [1.76, 4.88], [1.94, 5.42], [2.1, 5.3], [2.62, 5.34], [2.24, 4.68], [2.5, 4.68], [2.52, 4.9], [2.78, 4.3], [3.0, 4.58], [3.02, 4.82], [3.26, 4.9], [3.26, 5.1]]) can('Flower stem', x, y, bed, .025, .16, '#4f9a63')
for (const [x, y, h] of [[2.36, 4.98, .3], [3.08, 5.0, 1.2], [1.72, 5.5, .2]]) box('Plant label', x, y, bed, .07, .014, .1, white, { heading: h })
for (const [x, y, r] of [[2.44, 5.08, .05], [3.2, 4.44, .06], [2.3, 5.36, .04]]) can('Bed stone', x, y, bed, r, .05, '#9a9a94')

// ---- 6: the ants' nest. Earth all round it; the turf on top fades while a car is below.
ribbon('nest', iDown - 7, iUp + 7, '#a07a52', { wider: 6, up: 0 })
wall('Nest wall', iDown - 11, iUp + 5, -1, earth, { low: -130, least: 1.5, high: 24, deep: 30 })
wall('Nest wall', iDown - 11, iUp + 5, 1, earth, { low: -130, least: 1.5, high: 24, deep: 30 })
{
  const deep = points.map((p, i) => i).filter(i => points[i][2] < -45)
  const under = (x, y) => inNest(x, y, 34) && deep.some(i => Math.hypot(points[i][0] - X(x), points[i][1] - Y(y)) < edges[i] + 34) && !down.some(i => points[i][2] > -38 && Math.hypot(points[i][0] - X(x), points[i][1] - Y(y)) < edges[i] + 10)
  for (const q of squares(under, 4.1, 1.5, 7.1, 4.1)) span('Turf', ...q, .004, .03, '#547f3d', { solid: false, roof: true, g: 'nest' })
  // Two stones mark the way in and the way out.
  for (const [i, s] of [[iDown, -1], [iDown, 1], [iUp, -1], [iUp, 1]]) { const [x, y] = beside(i, s, edges[i] + 48); can('Nest stone', x / metre + garden.x / 2, y / metre + garden.y / 2, 0, .06, .09, '#8d8a80') }
}

// ---- 7: the pond, with boards across. A car that goes in is put back on them.
surface('pit', squares((x, y) => inPond(x, y), pond.x - pond.rx - .05, pond.y - pond.ry - .05, pond.x + pond.rx + .05, pond.y + pond.ry + .05).map(q => flat(...q, -.06)), '#4d93b0', { noRecover: true })
ribbon('boards', iBoards, iBank, wood, { up: .5 })
for (const s of [-1, 1]) wall('Pond kerb', iBoards - 5, nearest(3.8, 1.84, boards), s, '#9a9a94', { deep: 20 })
wall('Pond kerb', nearest(2.95, 3.06, boards), nearest(2.68, 3.4, 0), -1, '#9a9a94', { deep: 20 })
for (const [x, y, r] of [[3.55, 2.3, .1], [3.75, 2.7, .08], [3.4, 2.95, .07], [2.62, 2.35, .06], [3.5, 1.58, .06]]) can('Lily pad', x, y, -.058, r, .006, '#6fa84f', { solid: false })

// The landing: the boards cross the seesaw's foot at a slant, so more boards fill the corner between them, wider at the road than at the
// seesaw. They end a little way on under its foot, where that is higher, so a car rolls over no step and no gap. A rail over the water
// leads whoever cuts the corner on to the seesaw.
const landing = []
{
  const [foot, far] = shortcut.ramp.map(([x, y]) => [X(x), Y(y)]), l = Math.hypot(far[0] - foot[0], far[1] - foot[1]), ux = (far[0] - foot[0]) / l, uy = (far[1] - foot[1]) / l
  const spot = (on, off) => [foot[0] + ux * on - uy * off, foot[1] + uy * on + ux * off], half = shortcut.half * metre, [, right, long] = shortcut.mouth.map(v => v * metre)
  const last = nearest(2.72, 3.36, 0) - 1, first = last - 8
  for (let i = first; i <= last; i++) {
    const part = (i - first) / (last - first), [x, y] = beside(i, 1, edges[i] - 4)
    landing.push([[x, y, points[i][2] + .5], [...spot(18, right + 6 - (right + 40) * part), 5.5]].map(q => q.map(r2)))
  }
  faces('boards', landing.slice(1).map((b, k) => [landing[k][0], landing[k][1], b[1], b[0]]), wood, { draw: false })
  const line = [beside(first, 1, edges[first] + 12), spot(12, right + 12), spot(long * .75, half + 20)]
  for (const [k, pieces] of [[0, 3], [1, 1]]) for (let j = 0; j < pieces; j++) {
    const [a, b] = [j, j + 1].map(n => [0, 1].map(c => line[k][c] + (line[k + 1][c] - line[k][c]) * n / pieces))
    const item = { x: r2((a[0] + b[0]) / 2), y: r2((a[1] + b[1]) / 2), z0: 0, z1: 36, halfX: r2(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 2), halfY: 5, heading: r2(Math.atan2(b[1] - a[1], b[0] - a[0])) }
    shapes.push({ k: 'box', n: 'Landing rail', ...item, c: bark })
    colliders.push({ name: 'Landing rail', ...item })
  }
}

// ---- 8: the climb: a log with banks at first, a plank, and the rope bridge.
ribbon('climb', iLog, iTree, wood, { up: .3 })
{
  const banked = nearest(1.4, 3.8, .2)
  wall('Log pile', iLog, banked, -1, bark, { deep: 20, high: 26 })
  wall('Log pile', iLog, banked, 1, bark, { deep: 20, high: 26 })
}
for (const [x, y, z] of [[1.0, 3.8, .26], [.55, 3.6, .4], [.55, 2.9, .62], [.55, 2.2, .84]]) box('Climb post', x, y, 0, .05, .05, z, bark)
const inPocket = (x, y, more = 0) => shortcut.pocket.some(([px, py, r]) => Math.hypot(px - x, py - y) < r + more)
// The border inside the climb: whoever falls into its bushes is put back.
surface('pit', squares((x, y) => x > .76 && x < 2.8 && y > 1.95 && y < 3.58 && offLine(X(x), Y(y), [[2.9, 3.31], shortcut.ramp[0]]) > 62 && !inPond(x, y) && !inPocket(x, y) && points.every((p, i) => p[2] > 60 || Math.hypot(p[0] - X(x), p[1] - Y(y)) > edges[i] + 42), .7, 1.9, 2.85, 3.6).map(q => flat(...q, .004)), '#3f6d3a', { noRecover: true })
// Cars land on its first, nearly level piece: one that is still rising would fly through a steeper one.
ramp('bough', shortcut.bough[0], shortcut.bough[1], shortcut.half * 2, bark, { noRecover: true })
// From there it widens into a fan of boards that ends all along the bridge's edge, at the bridge's own height. The bridge climbs across its
// mouth, so a level end would leave a lip there that a car cannot get over: it would go in under the bridge and fall.
const join = []
{
  const [a, b] = shortcut.bough, l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * shortcut.half, ny = (b[0] - a[0]) / l * shortcut.half
  const [low, high] = shortcut.join.map(([y, z]) => nearest(.55, y, z))
  for (let i = low; i <= high; i++) {
    const part = 1 - 2 * (i - low) / (high - low), [x, y] = beside(i, 1, edges[i] - 4)
    join.push([[X(b[0] - nx * part), Y(b[1] - ny * part), Z(b[2])], [x, y, points[i][2] + .5]].map(q => q.map(r2)))
  }
  // Cut across as well: each piece is twisted, and in one go it would fold along its diagonal.
  const row = ([p, q]) => Array.from({ length: 9 }, (_, k) => p.map((v, c) => v + (q[c] - v) * k / 8)), rows = join.map(row)
  faces('bough', rows.slice(1).flatMap((r, i) => r.slice(1).map((_, k) => [rows[i][k], rows[i][k + 1], r[k + 1], r[k]])), wood, { noRecover: true, draw: false })
}
// Logs along the far side of the pocket, where cars come off the seesaw. They stop short of the bough overhead.
for (const [x, y, w, h] of [[1.42, 2.69, .5, .1], [1.12, 2.86, .32, 2.2], [1.03, 3.14, .34, 1.6], [1.1, 3.42, .3, .9]]) box('Pocket log', x, y, 0, w, .05, .07, bark, { heading: h })

// ---- 9: the tree house: railings outside, the trunk through its floor.
surface('planks', [flat(.33, .33, 2.2, 1.88, tree)], '#c79a66')
span('Tree house floor', .33, .33, 2.2, 1.88, tree - .04, .036, '#8a6238', { solid: false })
span('Railing', .3, .3, .35, 1.88, tree, .09, bark); span('Railing', .35, .3, 1.75, .35, tree, .09, bark); span('Railing', .76, 1.83, 2.12, 1.88, tree, .09, bark); span('Railing', 2.07, .95, 2.12, 1.83, tree, .09, bark)
can('Tree trunk', 1.28, 1.2, 0, .27, tree + .4, '#5d4430')

// ---- 10: the trampoline, the picnic table and the slide.
const disc = Array.from({ length: 28 }, (_, i) => [2.76 + .46 * Math.cos(i * Math.PI / 14), .55 + .42 * Math.sin(i * Math.PI / 14), mat])
surface('mat', [disc], '#30353f', { noRecover: true })
for (const a of [.6, 2.5, 3.8, 5.6]) can('Trampoline leg', 2.76 + .42 * Math.cos(a), .55 + .38 * Math.sin(a), 0, .02, mat - .03, blue)
surface('table', [flat(3.3, .22, 5.0, .88, table)], '#cf9f68')
span('Picnic table', 3.3, .22, 5.0, .88, table - .04, .036, '#9a6d3f', { solid: false })
for (const x of [3.6, 4.8]) for (const y of [.32, .78]) box('Table leg', x, y, 0, .06, .06, table - .04, '#9a6d3f')
ribbon('slide', nearest(4.99, .55, table), iFoot, yellow, { wider: 4, up: .3 })

// Its sides turn up near the ground: a car that slid off there would land on the lawn unhurt, outside the road.
for (const s of [-1, 1]) wall('Slide edge', nearest(6.05, .55, .21), iFoot + 5, s, yellow, { deep: 16, high: 26 })

// ---------------------------------------------------------------- what gets in the way (src/garden/hazards.ts has the rules)
const spot = (x, y, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) })
const onLane = (x, y, z, side) => { const i = nearest(x, y, z), [px, py] = beside(i, Math.sign(side) || 1, Math.abs(side)); return { x: r2(px), y: r2(py), z: points[i][2] } }
const across = (x, y, z, reach) => { const i = nearest(x, y, z), a = beside(i, -1, reach), b = beside(i, 1, reach); return { from: a.map(r2), to: b.map(r2), z: points[i][2] } }
// All the places a mole may come up, along the whole lawn from the path's end to the flower bed: on either side at random, with the other
// side of the road left open. The rows that look random are the same each time.
let dug = 41
const luck = () => (dug = (dug * 1664525 + 1013904223) % 4294967296) / 4294967296
const digs = [nearest(3.75, 5.33, 0), nearest(6.68, 3.95, 0)], burrows = Array.from({ length: 48 }, (_, k) => {
  const i = Math.round(digs[0] + (digs[1] - digs[0]) * k / 47), [px, py] = beside(i, luck() < .5 ? -1 : 1, 28 + luck() * Math.min(26, edges[i] - 81))
  return { x: r2(px), y: r2(py), z: points[i][2] }
})
const hazards = {
  sprinkler: { ...spot(4.85, 5.5, 0), reach: r2(.95 * metre) },
  // The jet sends it over the straight, and the slope at the fence sends it back. `goal` is the little one it can be nudged into.
  ball: { from: spot(4.05, 5.73, 0), to: spot(2.5, 6.6, 0), radius: r2(.11 * metre), goal: { x: r2(X(2.3)), y: r2(Y(6.47)) } },
  moles: burrows,
  ants: [across(6.325, 2.65, -.15, 116), across(5.445, 2.66, nest, 116)],
  frog: { pads: [spot(2.5, 2.42, -.05), spot(3.5, 2.42, -.05)], land: [onLane(3.0, 2.42, boards, 36), onLane(3.0, 2.42, boards, -36)], z: r2(Z(boards)) },
  seesaw: { foot: spot(...shortcut.ramp[0]), far: spot(...shortcut.ramp[1]), half: r2(shortcut.half * metre), mouth: shortcut.mouth.map(v => r2(v * metre)), aim: spot(1.38, 2.836, .47) },
  trampoline: { ...spot(2.76, .55, mat), halfX: r2(.46 * metre), halfY: r2(.42 * metre) },
  bees: { hive: spot(8.5, .95, .3), from: nearest(8.085, 1.0, 0), to: nearest(7.92, 4.95, 0), shelter: [nearest(7.4, 2.22, 0), nearest(7.42, 2.98, 0)], side: -1, inner: 34 },
  net: { from: nearest(1.6, 6.18, 0), to: nearest(.825, 5.45, 0), side: -1 },
}
can('Sprinkler', 4.85, 5.5, 0, .035, .08, yellow)
span('Little goal', 1.98, 6.71, 2.22, 6.74, 0, .16, white); span('Little goal', 1.96, 6.47, 1.99, 6.74, 0, .16, white)
can('Hive post', 8.5, .95, 0, .025, .22, bark)
{
  // The netting: a strip of soil along the inside of the bend, under hoops.
  const { shelter: [from, to], side, inner } = hazards.bees, list = []
  for (let i = from; i < to; i++) list.push([[i, inner], [i, edges[i]], [i + 1, edges[wrap(i + 1)]], [i + 1, inner]].map(([k, off]) => [...beside(k, side, off), .7]))
  faces('soil', list, soil, { grip: .85 })
}

// ---- 5 and 11: big things to steer by, off the road.
span('Vegetable bed', 6.95, .95, 7.6, 1.72, 0, .12, soil); span('Vegetable bed', 7.85, 2.3, 8.6, 2.85, 0, .12, soil); span('Vegetable bed', 7.1, 3.6, 7.65, 4.5, 0, .12, soil)
box('Bench seat', 7.0, 5.72, patio, .5, .1, .12, wood)

// ---------------------------------------------------------------- the edges of the road
const triangles = surfaces.filter(s => s.kind !== 'pit').flatMap(s => Array.from({ length: s.tris.length / 9 }, (_, i) => s.tris.slice(i * 9, i * 9 + 9)))
function heights(x, y) {
  return triangles.flatMap(([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy), u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
    return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? [] : [u * az + v * bz + (1 - u - v) * cz]
  })
}
const stands = (x, y, z) => heights(x, y).some(h => h < z + 6 && h > z - 14)
/** Is there something solid within `near` units of this spot, at this height? */
const solidNear = (x, y, z, near) => colliders.some(c => {
  if (c.z1 < z + 8 || c.z0 > z + 10) return false
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY)) < near
})
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i]) || z < 5 && (offLine(x, y, [[2.8, 3.28], shortcut.ramp[1]]) < shortcut.half * metre + 14 || inPocket(x / metre + garden.x / 2, y / metre + garden.y / 2, .01))
{
  const paints = ['#8a6238', '#9a9a94', '#7d5a3c', '#a9a69b', '#6a4c33', '#b06a4a']
  let made = 0
  /** Each edge block lies on whatever the road lies on there. */
  const block = (x, y, long, deep, z, high, dx, dy) => {
    const base = z > 20 ? z : 0, spots = [-1, -.5, 0, .5, 1].flatMap(a => [-1, 0, 1].map(b => [x + dx * a * long / 2 - dy * b * deep / 2, y + dy * a * long / 2 + dx * b * deep / 2]))
    if (spots.some(([px, py]) => !stands(px, py, base) || onRoad(px, py, base))) return
    const item = { x: r2(x), y: r2(y), z0: r2(base), z1: r2(base + high), halfX: long / 2, halfY: deep / 2, heading: r2(Math.atan2(dy, dx)) }
    shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length] })
    colliders.push({ name: 'Garden edge', ...item })
    return true
  }
  const behind = (i, s) => kinds[wrap(i)][s < 0 ? 0 : 1] === 'L' ? 40 : 0          // what is solid stands this far behind a painted line
  const wants = (i, s) => 'HL'.includes(kinds[wrap(i)][s < 0 ? 0 : 1]) && points[wrap(i)][2] < 50 && points[wrap(i)][2] > -8
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    if (!wants(i, s)) continue
    for (const long of [110, 84, 56, 30]) {
      const deep = 30, i2 = i + Math.round(long / 2 / gap), [x, y] = beside(i2, s, edges[wrap(i2)] + deep / 2 + 3 + behind(i2, s)), z = points[wrap(i2)][2], [dx, dy] = along(i2)
      if (!wants(i2, s) || [-1, 0, 1].some(a => solidNear(x + dx * a * long / 2, y + dy * a * long / 2, z, deep / 2 + 3))) continue
      if (block(x, y, long, deep, z, [26, 38, 32, 46][made % 4], dx, dy)) break
    }
  }
  // Close whatever a car could still slip through with smaller ones, pushed up against their neighbours.
  for (const reach of [0, 14, 28]) for (const s of [-1, 1]) for (let i = 0; i < count * 2; i++) {
    const a = wrap(Math.floor(i / 2)), z = points[a][2], deep = 26
    if (!wants(a, s)) continue
    const p = beside(a, s, edges[a] + deep / 2 + 3 + behind(a, s) + reach), q = beside(a + 1, s, edges[a] + deep / 2 + 3 + behind(a, s) + reach), [x, y] = i % 2 ? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] : p
    if (!solidNear(x, y, z, 12.5)) block(x, y, 26, deep, z, [24, 34, 28][made % 3], ...along(a))
  }
  // Stones in the slits between them that are a little narrower than a car: one that keeps pushing gets through those.
  for (const [x, y, size = .034] of [[5.808, 5.862, .056], [6.06, 6.55], [6.11, 6.5], [6.16, 6.48, .044], [1.41, 4.04], [2.03, 4.04], [3.75, 5.02, .054], [7.79, 4.11], [.58, 5.165, .052], [8.24, 1.91], [8.33, 1], [7.25, 3.185], [7.672, 5.19, .05]]) {
    const item = { x: r2(X(x)), y: r2(Y(y)), z0: 0, z1: 26, halfX: r2(size * metre / 2), halfY: r2(size * metre / 2), heading: .4 }
    if (points.some((p, i) => Math.abs(p[2]) < 40 && Math.hypot(p[0] - item.x, p[1] - item.y) < edges[i] + size * metre / 2 + 3)) console.log('  a stone stands too near the road at', x, y)
    shapes.push({ k: 'box', n: 'Edge block', ...item, c: '#9a9a94' })
    colliders.push({ name: 'Garden edge', ...item })
  }
  console.log(made, 'edge blocks;', Object.entries({ hard: 'HW', painted: 'L', drop: 'D' }).map(([k, v]) => `${k} ${Math.round(kinds.reduce((sum, [a, b]) => sum + v.includes(a) + v.includes(b), 0) / count * 50)}%`).join(', '))
  for (const s of [-1, 1]) {
    let open = 0, safe = 0, tight = 0
    for (let i = 0; i <= count; i++) {
      const here = wrap(i), kind = kinds[here][s < 0 ? 0 : 1], z = points[here][2], name = `${s < 0 ? 'left' : 'right'} at ${place(points[here])}`
      if ('HW'.includes(kind) && !solidNear(...beside(here, s, edges[here] + 14), z, 24)) open++
      else { if (open > 1) console.log(`  hard edge open for ${Math.round(open * gap)} units, ending ${name}`); open = 0 }
      if (kind === 'L' && solidNear(...beside(here, s, edges[here] + 14), z, 12)) tight++
      else { if (tight > 2) console.log(`  a painted line with no room behind it for ${Math.round(tight * gap)} units, ending ${name}`); tight = 0 }
      if (kind === 'D' && [40, 75, 105].every(off => stands(...beside(here, s, edges[here] + off), z))) safe++
      else { if (safe > 2) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  // The middle of the road has to lie on something, but for the jumps.
  let air = 0
  for (let i = 0; i <= count; i++) {
    const p = points[wrap(i)]
    if (!stands(p[0], p[1], p[2] + 2)) air++
    else { if (air) console.log(`  a jump of ${Math.round(air * gap)} units, ending at ${place(p)}`); air = 0 }
  }
}

const zone = (name, x, y, w, d, z0, z1) => ({ name, x: r2(X(x)), y: r2(Y(y)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
const gate = (label, x, y, z, either = 160) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: either })
const track = {
  id: 'garden', name: 'Garden', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(7.0)), y: r2(Y(6.18)), z: r2(Z(patio)), heading: Math.PI },
  // None on the stretch the shortcut leaves out, from the pond to the rope bridge.
  gates: [gate('the lawn straight', 3.8, 6.18, 0), gate('the goal', .96, 6.05, 0), gate('the flower bed', 2.38, 4.45, bed), gate('the lawn sweeps', 5.0, 4.35, 0), gate('the way into the nest', 6.325, 2.9, -.12), gate('the ant nest', 5.0, 3.135, nest),
    gate('the pond', 3.0, 2.4, boards), gate('the tree house', .55, 1.2, tree), gate('the picnic table', 4.2, .55, table), gate('the slide', 7.2, .55, 0), gate('the first vegetable bed', 7.4, 2.6, 0), gate('the last vegetable bed', 8.12, 3.8, 0)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Leap', 2.12, .55, .3, .5, 1, 1.3), zone('Table landing', 3.5, .55, .3, .7, .5, .8)],
  toSun: [.5, .66, -.35], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
writeFileSync(new URL('../../src/assets/garden/garden-track.json', import.meta.url), JSON.stringify({ track, edges, hazards, roofs: shapes.filter(s => s.roof && s.k === 'box').map(({ x, y, z0, z1, halfX, halfY, heading }) => ({ x, y, z0, z1, halfX, halfY, heading })),
  shortcut: { half: r2(shortcut.half * metre), landing, join, pocket: shortcut.pocket.map(([x, y, r]) => [...at(x, y), r2(r * metre)]), path: [...shortcut.ramp, ...shortcut.bough].map(([x, y, z]) => [...at(x, y), r2(Z(z))]) } }) + '\n')
// Every shape, and what each edge of the road is (H hard objects, W a wall, D a drop, O open; left, then right): only the art scripts need these.
writeFileSync(new URL('garden-layout.json', import.meta.url), JSON.stringify({ kinds, shapes }) + '\n')
console.log(`lap ${(total / metre).toFixed(1)} m; ${points.length} points, ${shapes.length} shapes, ${colliders.length} colliders`)

// Anything solid standing in the road? `least` is what is left between it and the middle.
const least = 13
for (const c of colliders) {
  const near = points.reduce((best, p, i) => {
    if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) return best
    const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = p[0] - c.x, dy = p[1] - c.y
    const away = c.outline ? Math.hypot(dx, dy) - c.halfX : Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
    return away < best[0] ? [away, i] : best
  }, [Infinity, 0])
  if (near[0] < edges[near[1]] - 8) console.log(`  ${c.name} is ${Math.round(near[0])} units from the middle of the road at ${place(points[near[1]])}${near[0] < least ? '  IN THE WAY' : ''}`)
}
