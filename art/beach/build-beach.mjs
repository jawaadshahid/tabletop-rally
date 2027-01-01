// The Beach track (grey-box): writes src/assets/beach/beach-track.json, everything the game needs to drive and draw it.
// Run: node art/beach/build-beach.mjs
//
// Everything here is in metres: x to the right, y from the dunes towards the player and the sea, z up, 0 being the sand. The game's
// unit is 1/545 m. The camera looks from the front right, so tall things stand along the back and on the left: the dune's fence,
// the windbreak, the parasol and the high groyne. The sea, the rocks and the old groyne on the right are all low.
import { writeFileSync } from 'node:fs'

const metre = 545, beach = { x: 9.6, y: 7.2 }
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4
const X = x => (x - beach.x / 2) * metre, Y = y => (y - beach.y / 2) * metre, Z = z => z * metre
const place = p => `(${(p[0] / metre + beach.x / 2).toFixed(2)}, ${(p[1] / metre + beach.y / 2).toFixed(2)})`

/** Heights: the duckboards, the towel, the groyne's top where it is high and at its foot in the sea, the sandcastle's mound, the rocks. */
const boards = .03, pile = .008, top = .42, foot = .05, motte = .09, rock = .1
const half = .17, broad = .22, thin = .14, slim = .11
/** The road's own lines: along the back, the groyne, the water's edge, the rocks, the wrack line and the way back through the sand. */
const back = 1.0, pier = .35, shore = 5.3, east = 8.95, wrack = 3.45, loop = 2.3, turn = 6.7
/** Where the water's edge is when the sea has drawn right back, and how far up the sand a wave runs. */
const tide = { low: 5.95, high: 4.72 }
/** The sandcastle: its middle, the mound's edge, and the moat round it. */
const castle = { x: 3.5, y: 4.15, wall: .5, mound: .58, moat: .78, keep: .13 }

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right: T a line drawn in the sand, which a car may cross (soft sand lies beyond it), H a row of
// things, D a drop, O open: more of the same to drive on. `w` is the road's half width from there on.
const route = [
  // 1 The duckboards along the back, and 2 the towel, with a fold across it, where the gull is after the chips.
  [east, back, 0, 'TT', broad, .42], [8.42, back, 0, 'TT', broad], [8.3, back, boards, 'OO', broad], [5.72, back, boards, 'OO', broad], [5.6, back, 0, 'TT', broad],
  [5.4, back, 0, 'OH', half], [4.74, back, 0, 'OH', half], [4.6, back, .03, 'OH', half], [4.46, back, 0, 'OH', half], [3.2, back, 0, 'TT', half],
  // 3 Up a plank of driftwood on to two fish boxes, and 4 along the top of the groyne, down to its foot in the sea.
  [2.55, back, 0, 'DD', thin], [1.25, back, top, 'OO', thin], [pier, back, top, 'DD', thin, .22], [pier, 3.2, top, 'DD', thin], [pier, 5.0, foot, 'OO', half],
  // 5 Off its foot on to the wet sand, where the waves run, and up to the sandcastle.
  [pier, shore, foot, 'OO', half, .22], [1.05, shore, 0, 'TT', broad], [2.3, shore, 0, 'TT', half, .3], [2.3, castle.y, 0, 'TT', thin, .12],
  // 6 Up its bank, over the drawbridge, round the keep and out over a flat stone.
  [2.42, castle.y, 0, 'OO', thin], [2.72, castle.y, motte, 'DD', slim], [2.94, castle.y, motte, 'OO', slim], [3.22, castle.y, motte, 'OO', .13, .13], [3.22, 3.87, motte, 'OO', .13, .14],
  [3.78, 3.87, motte, 'OO', .13, .14], [3.78, castle.y, motte, 'OO', .13, .13], [4.06, castle.y, motte, 'DD', slim], [4.3, castle.y, motte, 'OO', slim], [4.44, castle.y, 0, 'TT', half], [4.6, castle.y, 0, 'TT', half, .2],
  // 7 The long straight along the water's edge, and 8 up a slab on to the rocks, between two pools.
  [4.6, shore, 0, 'TT', broad, .3], [6.85, shore, 0, 'OO', half], [7.3, shore, rock, 'DD', half], [8.5, shore, rock, 'OO', half], [east, shore, rock, 'OO', half, .3],
  // 9 Down off the rocks to the wrack line, and 10 a loop through the dry sand, where the wind blows the ball about.
  [east, 3.95, rock, 'OO', half], [east, 3.62, 0, 'TT', half], [east, wrack, 0, 'TT', half, .32], [turn, wrack, 0, 'TT', half, .35], [turn, loop, 0, 'TT', half, .35], [east, loop, 0, 'TT', half, .35],
]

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

// ---------------------------------------------------------------- what cars drive on
const driveOver = new Set()
const surfaces = [], shapes = [], colliders = [], loose = []
/** Faces to drive on, in game units, drawn exactly where they are unless `draw` is false. */
function faces(kind, list, c, { grip = 1, noRecover = false, g, draw = true } = {}) {
  let group = surfaces.find(s => s.kind === kind && s.grip === grip && s.noRecover === noRecover)
  if (!group) surfaces.push(group = { kind, grip, noRecover, tris: [] })
  for (const face of list) {
    const p = face.map(q => q.map(r2))
    for (let i = 1; i + 1 < p.length; i++) group.tris.push(...p[0], ...p[i], ...p[i + 1])
    if (draw) shapes.push({ k: 'sheet', n: kind, p, c, g })
  }
}
const surface = (kind, list, c, more) => faces(kind, list.map(f => f.map(([x, y, z]) => [X(x), Y(y), Z(z)])), c, more)
const flat = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]
/** The road itself from one of its points to another, `wider` units wider on each side and `up` units higher. */
function ribbon(kind, from, to, c, { wider = 0, up = 0, ...more } = {}) {
  const row = i => { const z = points[wrap(i)][2] + up, off = edges[wrap(i)] + wider; return [[...beside(i, -1, off), z], [...beside(i, 1, off), z]] }
  const list = []
  for (let i = from; i !== to; i = wrap(i + 1)) { const [a, b] = row(i), [d, e] = row(i + 1); list.push([a, b, e, d]) }
  faces(kind, list, c, more)
}
/** Something loose that a car knocks about: its middle, its sizes and how high it stands. */
const knick = (name, x, y, z, w, d, h, c, heading = 0) =>
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c })
/** A box: its middle and its sizes. Cars hit it unless `solid` is false; `top` marks one whose top they drive on. */
function box(name, x, y, z, w, d, h, c, { heading = 0, g, solid = true, top: driven = false } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading }
  shapes.push({ k: 'box', n: name, ...item, c, g })
  if (solid) colliders.push({ name, ...item, z1: r2(item.z1 - (driven ? 8 : 0)) })
  if (driven) driveOver.add(name)
}
const span = (name, x0, y0, x1, y1, z, h, c, more) => box(name, (x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, h, c, more)
function can(name, x, y, z, radius, h, c, { g, solid = true } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g })
  if (solid) colliders.push({ name, ...item, outline: Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))]) })
}
/** Solid slices under a ramp, so that nobody drives in beneath it: what is drawn, and, cut much finer, what cars hit. The latter
 *  reaches as close under the slope as the nose of a car on it allows (noHeadroom in garage-physics.ts stops one lower than 14 units). */
function propped(name, from, to, across, base, c, { open = false, ...more } = {}) {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]), on = t => from.map((v, i) => v + (to[i] - v) * t), heading = r4(Math.atan2(to[1] - from[1], to[0] - from[0]))
  const slices = Math.max(3, Math.round(long / .06)), fineCut = Math.ceil(long / .02), under = 23 * Math.abs(to[2] - from[2]) / long
  for (let i = 0; i < slices; i++) {
    const a = on(i / slices), b = on((i + 1) / slices), low = Math.min(a[2], b[2]) - .004
    if (low - base > .014) box(name, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, base, long / slices + .002, across - .01, low - base, c, { heading, solid: false, ...more })
  }
  if (!open) for (let i = 0; i < fineCut; i++) {
    const a = on(i / fineCut), b = on((i + 1) / fineCut), z1 = Z(Math.min(a[2], b[2])) - under
    if (z1 - Z(base) > 2) colliders.push({ name, x: r2(X((a[0] + b[0]) / 2)), y: r2(Y((a[1] + b[1]) / 2)), z0: r2(Z(base)), z1: r2(z1), halfX: r2((long / fineCut + .002) * metre / 2), halfY: r2((across - .002) * metre / 2), heading })
  }
  driveOver.add(name)
}
/** Runs of small squares that pass `test`, as [x0, y0, x1, y1]. */
function squares(test, x0, y0, x1, y1, cell = .05) {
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

const sand = '#e6d3a8', damp = '#b89f74', sea = '#4fa3b5', timber = '#8a6a48', weathered = '#a39582', stone = '#8b8478', weedy = '#5a5a2c', white = '#f4f1e8', red = '#d9463c', blue = '#2f6fb0', yellow = '#f0c23a', teal = '#2e9c93', dark = '#2b2f38'

// ---- The groynes: a high one on the left, whose top is the road, and an old low one on the right, half buried.
const groyne = { x0: .12, x1: .58, level: 3.2, end: 5.52 }
// ---- The rocks at the right, with a pool on either side of the road.
const rocks = [[7.3, 4.4, beach.x, beach.y], [8.3, 3.9, beach.x, 4.4]]
const pools = [{ x: 7.9, y: 6.02, rx: .5, ry: .5 }, { x: 7.9, y: 4.75, rx: .42, ry: .34 }]
const onRocks = (x, y) => rocks.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1)
const inPool = (x, y) => pools.some(p => ((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2 < 1)
/** The water's edge with the sea drawn back: never a straight line. */
const lowWater = x => tide.low + .05 * Math.sin(x * 1.7 + .6) + .025 * Math.sin(x * 4.3 + 2)
const inSea = (x, y) => y > lowWater(x) + .08 && !onRocks(x, y) && !(x > groyne.x0 && x < groyne.x1)
const fromCastle = (x, y) => Math.hypot(x - castle.x, y - castle.y)
/** The two bridges lie over the moat: nothing of it is open under them. */
const inMoat = (x, y) => fromCastle(x, y) > castle.mound && fromCastle(x, y) < castle.moat
/** A hole somebody has dug, off the road: whoever drives into it is put back. */
const hole = { x: 5.25, y: 2.95, r: .2 }
const inHole = (x, y) => Math.hypot(x - hole.x, y - hole.y) < hole.r
/** Above this line the sand is dry and soft; below it the tide has left it damp and firm. */
const dryTo = 3.9
const plain = (x, y) => !onRocks(x, y) && !inSea(x, y) && fromCastle(x, y) >= castle.moat && !inHole(x, y) && x >= groyne.x1

surface('sand', squares((x, y) => plain(x, y) && y < dryTo, groyne.x1, 0, beach.x, dryTo, .1).map(q => flat(...q, 0)), sand, { grip: .8 })
surface('damp', squares((x, y) => plain(x, y), groyne.x1, dryTo, beach.x, beach.y, .05).map(q => flat(...q, 0)), damp)
// The sea, the far side of the high groyne, the moat, the pools and the hole: whoever goes in is put back.
surface('pit', squares(inSea, groyne.x0, 5.7, beach.x, beach.y).map(q => flat(...q, -.03)), sea, { noRecover: true })
surface('pit', [flat(-.5, 0, groyne.x0, beach.y, 0)], sea, { noRecover: true, draw: false })
surface('pit', squares((x, y) => inMoat(x, y), castle.x - .8, castle.y - .8, castle.x + .8, castle.y + .8, .04).map(q => flat(...q, -.04)), '#6fa9a8', { noRecover: true })
surface('pit', squares((x, y) => inHole(x, y), hole.x - .2, hole.y - .2, hole.x + .2, hole.y + .2, .04).map(q => flat(...q, -.12)), '#a88e62', { noRecover: true })
for (const p of pools) surface('pit', squares((x, y) => inPool(x, y), p.x - p.rx, p.y - p.ry, p.x + p.rx, p.y + p.ry, .04).map(q => flat(...q, rock - .06)), '#3e8f97', { noRecover: true })
surface('rock', squares((x, y) => onRocks(x, y) && !inPool(x, y), 7.3, 3.9, beach.x, beach.y).map(q => flat(...q, rock)), stone)
for (const [x0, y0, x1, y1] of rocks) span('Rock', x0, y0, x1, y1, 0, rock - .004, '#7d766b', { top: true })
// Boulders that have come away from them lie on the sand beside.
for (const [i, [x, y, r, h]] of [[7.08, 4.62, .11, .1], [7.16, 5.86, .09, .08], [8.05, 3.78, .1, .09], [7.0, 6.2, .13, .1]].entries()) can('Boulder.' + i, x, y, 0, r, h, '#857d70')

span('Dune fence', groyne.x1, .34, beach.x, .4, 0, .5, '#9a8463')
span('Groyne', groyne.x0, 0, groyne.x1, groyne.level, 0, top - .004, timber, { top: true })
// It comes down to the sea in steps, as its planks do; the road on it is one even slope.
for (let k = 0; k < 9; k++) {
  const y0 = groyne.level + (groyne.end - groyne.level) * k / 9, y1 = groyne.level + (groyne.end - groyne.level) * (k + 1) / 9
  span('Groyne', groyne.x0, y0, groyne.x1, y1, 0, Math.max(foot, top - (top - foot) * (y1 - groyne.level) / (5.0 - groyne.level)) - .012, timber, { top: true })
}
for (const y of [5.75, 6.2, 6.65, 7.1]) for (const x of [groyne.x0 + .08, groyne.x1 - .08]) can('Groyne post', x, y, -.03, .07, .2, '#6f5a44')
// The piles that hold it up stand along its side, on the sand: not at the fish boxes, nor where the road comes off its foot.
for (const y of [1.72, 2.6, 3.48, 4.36]) box('Groyne pile', groyne.x1 + .045, y, 0, .09, .09, .3, '#6f5a44')
span('Old groyne', beach.x, 0, beach.x + .12, beach.y, 0, .14, weathered)
colliders.push({ name: 'Groyne', x: r2(X(-.5) - 16), y: 0, halfX: 16, halfY: 2200, heading: 0, z0: -60, z1: 900 }, { name: 'Sea', x: 0, y: r2(Y(beach.y) + 16), halfX: 3000, halfY: 16, heading: 0, z0: -60, z1: 900 })

// ---- 1: the duckboards, a roll of slats over the soft sand, and the scraped road on to and off them.
const iBoardsOn = nearest(8.3, back, boards), iBoardsOff = nearest(5.72, back, boards)
surface('boards', [flat(5.72, back - broad - .04, 8.3, back + broad + .04, boards)], '#b79a72')
span('Duckboards', 5.72, back - broad - .04, 8.3, back + broad + .04, 0, boards - .004, '#a58a64', { top: true })
/** The road where it is scraped into dry sand: firm under the wheels. */
const scraped = (from, to) => ribbon('track', from, to, '#d3bd8e', { up: .4 })
scraped(nearest(east, 1.5, 0), wrap(iBoardsOn + 1))
scraped(iBoardsOff - 1, nearest(2.55, back, 0))
scraped(nearest(east, 3.62, 0), nearest(east, 1.5, 0))

// ---- 2: the towel, a hair above the sand, with a fold across the road.
const towel = { x0: 3.2, x1: 5.4, y0: .6, y1: 1.4 }
surface('towel', [flat(towel.x0, towel.y0, towel.x1, towel.y1, pile)], '#e8734a')
{
  const from = nearest(4.74, back, 0), ridge = nearest(4.6, back, .03), to = nearest(4.46, back, 0)
  ribbon('fold', from, ridge, '#d9653d', { wider: 60, up: pile * metre })
  ribbon('fold', ridge, to, '#d9653d', { wider: 60, up: pile * metre })
}

// ---- 3: the plank, the fish boxes and 4 the groyne's top. A plank leans from the sand up to the boxes.
const iPlank = nearest(2.55, back, 0), iBoxes = nearest(1.25, back, top), iLevel = nearest(pier, groyne.level, top), iFoot = nearest(pier, 5.0, foot), iSand = nearest(1.05, shore, 0)
ribbon('plank', iPlank, iBoxes, '#b89b78', { up: .3, noRecover: true })
propped('Plank', [2.5, back, 0], [1.27, back, top - .012], 2 * thin, 0, '#9c8262')
const boxes = { x0: groyne.x1, x1: 1.27, y0: .62, y1: 1.38 }
surface('crate', [flat(groyne.x0, boxes.y0, boxes.x1, boxes.y1, top)], blue)
span('Fish boxes', boxes.x0, boxes.y0, boxes.x1, boxes.y1, 0, top - .004, blue, { top: true })
surface('groyne', [flat(groyne.x0, boxes.y1, groyne.x1, groyne.level, top)], timber)
ribbon('groyne', iLevel, iFoot, timber, { wider: (groyne.x1 - groyne.x0) / 2 * metre - thin * metre, up: .2, noRecover: true })
surface('groyne', [flat(groyne.x0, 5.0, groyne.x1, groyne.end, foot)], timber)
// Sand has banked up against its foot: the way off it.
ribbon('bank', nearest(pier + .2, shore, foot), iSand, damp, { wider: 30, up: .2 })

// ---- 6: the sandcastle on its mound, inside a moat that the sea fills.
const iUp = nearest(2.42, castle.y, 0), iBridge = nearest(2.72, castle.y, motte), iGate = nearest(2.94, castle.y, motte), iOut = nearest(4.06, castle.y, motte), iDown = nearest(4.44, castle.y, 0)
surface('castle', squares((x, y) => fromCastle(x, y) < castle.mound, castle.x - .6, castle.y - .6, castle.x + .6, castle.y + .6, .04).map(q => flat(...q, motte)), '#c9ae7c')
ribbon('castle', iUp, iBridge, '#c9ae7c', { up: .2, wider: 4 })
ribbon('bridge', iBridge, iGate, '#e2c594', { up: .3, noRecover: true })
ribbon('slate', iOut - 1, iDown, '#6f7680', { up: .3, noRecover: true })
// Its walls go round the mound but for the two gates; a tower stands on each side of either gate, and the keep in the middle.
{
  const gates = [Math.PI, 0], n = 28, mid = (castle.wall + castle.mound) / 2
  for (let k = 0; k < n; k++) {
    const a = (k + .5) * 2 * Math.PI / n
    if (gates.some(g => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < .36)) continue
    box('Castle wall', castle.x + mid * Math.cos(a), castle.y + mid * Math.sin(a), motte, 2 * Math.PI * mid / n + .01, castle.mound - castle.wall, .09, '#c2a672', { heading: r4(a + Math.PI / 2) })
  }
  for (const g of gates) for (const s of [-1, 1]) can('Castle tower', castle.x + (mid - .005) * Math.cos(g + s * .47), castle.y + (mid - .005) * Math.sin(g + s * .47), motte, .075, .17, '#c9ae7c')
  can('Castle keep', castle.x, castle.y + .05, motte, castle.keep, .2, '#c9ae7c')
}
// The bank up to the drawbridge: heaped sand, that can be driven up from its sides as well as its foot. They slope as ramp_bank() in
// beach_models.py heaps it, which draws it. Nothing stands under it, since nobody can get there.
propped('Castle bank', [2.42, castle.y, 0], [2.72, castle.y, motte], 2 * thin + .04, 0, '#c2a672', { open: true })
{
  const sides = []
  for (let i = iUp; i < iBridge; i++) for (const s of [-1, 1]) {
    const row = k => { const p = points[wrap(k)], z = p[2] + .2, in_ = edges[wrap(k)] + 4, out = Math.max(in_ + 6, (thin + .032 + .8 * z / metre) * metre); return [[...beside(k, s, in_), z], [...beside(k, s, out), .2]] }
    const [a, b] = row(i), [d, e] = row(i + 1)
    sides.push(s < 0 ? [b, a, d, e] : [a, b, e, d])
  }
  faces('castle', sides, '#c9ae7c', { draw: false })
}

// ---- 8: the slabs up on to the rocks and down off them, and weed on the bend.
const iSlab = nearest(6.85, shore, 0), iRock = nearest(7.3, shore, rock), iOff = nearest(east, 3.95, rock), iDry = nearest(east, 3.62, 0)
ribbon('rock', iSlab, iRock, stone, { up: .2, wider: 8 })
ribbon('rock', iOff, iDry, stone, { up: .2, wider: 8 })
propped('Slab', [6.87, shore, 0], [7.3, shore, rock - .006], 2 * half + .03, 0, '#7d766b')
propped('Slab', [east, 3.62, 0], [east, 3.9, rock - .006], 2 * half + .03, 0, '#7d766b')
// Bladderwrack over the rock at the bend: wet, and slippery (src/beach/hazards.ts says how each ground feels).
ribbon('weed', nearest(8.62, shore, rock), nearest(east, 4.95, rock), weedy, { up: .5 })
// Heaps of it on the wrack line, one side of the road and then the other: soft, and slow to plough through.
for (const [x, s] of [[8.2, -1], [7.55, 1], [7.05, -1]]) {
  const i = nearest(x, wrack, 0), list = []
  for (let k = i - 4; k < i + 4; k++) list.push([[k, s * 8], [k, s * (edges[wrap(k)] + 30)], [k + 1, s * (edges[wrap(k + 1)] + 30)], [k + 1, s * 8]].map(([j, off]) => [...beside(j, 1, off), .8]))
  faces('wrack', list, '#4b4a25', { grip: .7 })
}

// ---- Big things to steer by, none of them twice: the family's pitch on the dry sand.
span('Windbreak', 1.45, .42, 3.05, .46, 0, .85, '#3f8fb0')
can('Parasol', 6.2, .26, 0, .025, 1.5, white)
span('Cool box', 2.0, 1.95, 2.45, 2.27, 0, .34, teal)
span('Beach bag', 8.32, 1.36, 8.66, 1.58, 0, .24, '#e7b34b')
box('Deckchair', 7.7, 1.68, 0, .56, .5, .3, '#c94f45')
span('Lilo', 6.98, 2.62, 8.28, 3.14, 0, .12, yellow)
can('Bucket', 5.0, 2.2, 0, .095, .17, red)
for (const [i, [x, y, r]] of [[4.72, 2.02, .09], [4.78, 2.38, .085], [5.16, 2.46, .08]].entries()) can('Sand pie.' + i, x, y, 0, r, .13, '#d0b684')
box('Flip-flop', 5.72, 1.84, 0, .26, .1, .022, '#2f9fb0', { heading: .5 })
box('Flip-flop.right', 5.95, 2.0, 0, .26, .1, .022, '#2f9fb0', { heading: 1.3 })
box('Bodyboard', 3.25, .5, 0, 1.0, .06, .5, '#e85d9a', { heading: .12 })
box('Driftwood log', 1.5, 3.82, 0, 1.1, .12, .11, '#b3a48c', { heading: .16 })
box('Fishing net', 6.2, 4.3, 0, .5, .05, .04, '#3f8f5a', { heading: -.5 })
can('Jellyfish', 5.55, 4.45, 0, .1, .035, '#c9b6e6')
box('Spade', hole.x + .3, hole.y - .1, 0, .08, .4, .03, blue, { heading: .4 })
can('Spoil heap', hole.x - .18, hole.y + .3, 0, .13, .08, '#d6c092')

// ---- Loose things: shells on the wet sand and pebbles by the rocks, which a car knocks about.
for (const [i, [x, y]] of [[4.4, 4.82], [5.7, 4.9], [6.3, 5.72], [1.5, 4.85], [2.9, 5.6]].entries()) knick('Shell.' + i, x, y, 0, .04, .034, .014, i % 2 ? '#f1e3cf' : '#d9b8a2', i * 1.7)
for (const [i, [x, y]] of [[6.72, 4.86], [6.9, 5.68], [8.3, 3.72]].entries()) knick('Pebble.' + i, x, y, 0, .045, .036, .022, ['#8d8a80', '#b9b3a6', '#6f6c66'][i], i)

// ---------------------------------------------------------------- hazards (src/beach/hazards.ts)
const spot = (x, y, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) }), m = v => r2(v * metre)
const zone = (name, x0, y0, x1, y1, z0, z1) => ({ name, x: r2(X((x0 + x1) / 2)), y: r2(Y((y0 + y1) / 2)), halfX: r2((x1 - x0) * metre / 2), halfY: r2((y1 - y0) * metre / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
// Where a razor clam may squirt: on one half of the road or the other along the water's edge, the same each time this is run.
let luck = 23
const dice = () => (luck = (luck * 1664525 + 1013904223) % 4294967296) / 4294967296
const squirts = [...Array.from({ length: 11 }, (_, k) => 4.92 + k * .17), 1.3, 1.62, 1.94].map(x => {
  const i = nearest(x, shore, 0), [px, py] = beside(i, dice() < .5 ? -1 : 1, 30 + dice() * 60)
  return { x: r2(px), y: r2(py), z: 0 }
})
// Where a wave may leave the jellyfish: on the seaward half of the road, so that there is always a way by along the top of it.
const stranded = [[5.04, 5.38], [5.33, 5.41], [5.62, 5.38], [5.91, 5.41], [6.2, 5.38], [6.49, 5.41], [6.72, 5.42], [1.4, 5.4], [1.7, 5.41], [2, 5.44]].map(([x, y]) => spot(x, y, 0))
const hazards = {
  // The sea: where its edge is when it has drawn back and when a wave is right up, which way that is, and the foot of the groyne,
  // where each wave throws spray across the road.
  sea: { low: r2(Y(tide.low)), high: r2(Y(tide.high)), from: r2(X(groyne.x1)), to: r2(X(7.3)), spray: zone('Spray', groyne.x0, 4.55, groyne.x1, groyne.end, 0, .5) },
  squirts,
  // The jellyfish: how big its bell is, how far from it a tentacle can take hold of a car, and how far out it goes with the sea, which is
  // well past where the bed drops away.
  jelly: { spots: stranded, radius: m(.075), reach: m(.22), out: r2(Y(tide.low + .4)) },
  // The gull pecks at whoever drives over the towel, or at a chip if nobody does: on this half of the road or that, all along. It
  // stands off the towel to reach each, behind it for the half nearer the dune and in front for the other (beach-things.ts).
  gull: { ...spot(4.05, .34, 0), radius: m(.05), spots: [[5.16, 1.12], [4.86, .9], [4.5, 1.12], [4.22, .9], [3.94, 1.12], [3.7, .9], [3.44, 1.1], [5.1, .9], [4.8, 1.12], [4.5, .9], [4.22, 1.12], [3.96, .9], [3.68, 1.12], [3.42, .9]].map(([x, y]) => spot(x, y, pile)) },
  // The crab goes from one pool to the other across the road, and back again the next time.
  crab: { from: spot(7.88, 5.09, rock), to: spot(7.94, 5.51, rock), radius: m(.065) },
  // The wind: where it blows, which way, and the ball it rolls across the road and lets roll back.
  wind: { ...zone('Wind', 6.9, 1.7, 9.4, 2.95, 0, .5), way: [0, -1] },
  // Boards across the road, that cars rattle over: as many as duckboards() in beach_models.py lays, and the groyne's, which are cut to all
  // lengths there, at their usual width.
  boards: [{ ...zone('Duckboards', 5.72, back - broad - .04, 8.3, back + broad + .04, boards - .02, boards + .03), every: r2(m(2.58 / 42)), along: 'x', loose: true },
    { ...zone('Groyne', groyne.x0, boxes.y1, groyne.x1, groyne.end, foot - .01, top + .03), every: r2(m(.128)), along: 'y', loose: false }],
  ball: { from: spot(8.36, 2.68, 0), to: spot(8.42, 1.94, 0), radius: m(.12) },
  // What only moves to be looked at: the flag on the keep, and where the sea runs up the channel to the moat.
  flag: spot(castle.x, castle.y + .05, motte + .2),
  channel: [[3.5, 4.9], [3.56, 5.35], [3.48, 5.85]].map(([x, y]) => [r2(X(x)), r2(Y(y))]),
}

// ---------------------------------------------------------------- the edges of the road
const triangles = surfaces.filter(s => s.kind !== 'pit').flatMap(s => Array.from({ length: s.tris.length / 9 }, (_, i) => s.tris.slice(i * 9, i * 9 + 9)))
function heights(x, y, list = triangles) {
  return list.flatMap(([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy), u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
    return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? [] : [u * az + v * bz + (1 - u - v) * cz]
  })
}
const stands = (x, y, z) => heights(x, y).some(h => h < z + 6 && h > z - 14)
const reaches = (c, x, y) => {
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return c.outline ? Math.hypot(dx, dy) - c.halfX : Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
}
/** Is there something solid within `near` units of this spot, at this height? */
const solidNear = (x, y, z, near) => colliders.some(c => c.z1 >= z + 8 && c.z0 <= z + 10 && reaches(c, x, y) < near)
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i])
{
  let made = 0
  const hard = (i, s) => kinds[wrap(i)][s < 0 ? 0 : 1] === 'H'
  /** What a hard edge stands on at this point of the road: the road's own level, or the sand at a ramp's foot. */
  const ground = (i, s) => {
    const road = points[wrap(i)][2], [x, y] = beside(i, s, edges[wrap(i)] + 16), z = stands(x, y, road) ? road : road < 125 && stands(x, y, 0) ? 0 : undefined
    return hard(i, s) && z !== undefined && !onRoad(x, y, road) && !solidNear(x, y, z, 6) ? z : undefined
  }
  // Every stretch of hard edge is a row of different things, each of them one of a kind: `lines` says which, and how many metres of
  // the stretch each takes, from where a driver meets it. The last takes what is left. No kind comes twice (the test checks).
  // [kind, metres, how high a car finds it in units]: beach_edges.py has a model for each kind, laid along its line.
  const lines = {
    R__towel: [['sun hat', .34, 40], ['paperback', .3, 28], ['chips', .36, 26], ['sunglasses', .28, 20], ['sun cream', .3, 34], ['snorkel', 0, 30]],
  }
  // The short stretches take one small thing each, named here for its place; `spare` plugs whatever is still open.
  const small = {}
  const spare = ['whelk', 'scallop', 'cuttlebone', 'crab claw', 'mussels', 'limpets', 'sea glass', 'cork float', 'razor shell', 'cockles', 'feather', 'bottle top']
  const used = new Set()
  const use = kind => { if (used.has(kind)) console.log('  TWICE:', kind); used.add(kind); return kind }
  const onTowel = i => { const [x, y] = [points[i][0] / metre + beach.x / 2, points[i][1] / metre + beach.y / 2]; return x > towel.x0 && x < towel.x1 && Math.abs(y - back) < .1 }
  for (const s of [-1, 1]) for (let i = 0, from = -1, z0; i <= count; i++) {
    const z = i < count ? ground(i, s) : undefined
    if (z !== undefined && from < 0) { from = i; z0 = z }
    if (z !== undefined || from < 0) continue
    const to = i - 1, name = (s < 0 ? 'L' : 'R') + (onTowel(from) ? '__towel' : from), off = k => edges[wrap(k)] + 16
    const steps = Array.from({ length: to - from }, (_, k) => { const a = beside(from + k, s, off(from + k)), b = beside(from + k + 1, s, off(from + k + 1)); return Math.hypot(b[0] - a[0], b[1] - a[1]) })
    const long = steps.reduce((sum, l) => sum + l, 0) / metre
    const want = lines[name]
    console.log(`  edge ${name}: ${long.toFixed(2)} m at ${place(points[from])} to ${place(points[to])}, height ${z0}: ${want ? want.map(w => w[0]).join(', ') : 'small things'}`)
    if (!want) {
      // A short stretch: one small thing, or two.
      const parts = Math.max(1, Math.round(long / .22))
      for (let k = 0; k < parts; k++) {
        const a = from + (to - from) * k / parts, b = from + (to - from) * (k + 1) / parts, mid = Math.round((a + b) / 2), [dx, dy] = along(mid), [x, y] = beside(mid, s, off(mid))
        const item = { x: r2(x), y: r2(y), z0: r2(z0), z1: r2(points[from][2] + [26, 34, 30][made % 3]), halfX: r2(Math.max(13, (b - a) * gap / 2 + (parts > 1 ? -2 : 6))), halfY: 13, heading: r2(Math.atan2(dy, dx)) }
        shapes.push({ k: 'box', n: 'Edge block', thing: use((small[name] ?? []).shift() ?? spare.shift()), ...item, c: red })
        colliders.push({ name: 'Edge block', ...item })
        made++
      }
      from = -1
      continue
    }
    let at = from
    for (const [n, [kind, metres, tall]] of want.entries()) {
      let end = at, run = 0
      if (n === want.length - 1 || !metres) end = to
      else while (end < to && run < metres * metre) run += steps[end++ - from]
      if (to - end < 4) end = to
      const path = []
      for (let k = at; k <= end; k++) path.push(beside(k, s, off(k)).map(r2))
      for (let k = at; k < end; k++) {
        const a = beside(k, s, off(k)), b = beside(k + 1, s, off(k + 1)), l = Math.hypot(b[0] - a[0], b[1] - a[1])
        colliders.push({ name: 'Edge ' + kind, x: r2((a[0] + b[0]) / 2), y: r2((a[1] + b[1]) / 2), z0: r2(z0), z1: r2(points[wrap(k)][2] + tall), halfX: r2(l / 2 + 9), halfY: 13, heading: r2(Math.atan2(b[1] - a[1], b[0] - a[0])) })
      }
      // The line is given with the road on a driver's-eye right of it, so that every model has one front.
      shapes.push({ k: 'run', n: 'Edge run', kind: use(kind), path: s > 0 ? path.reverse() : path, z0: r2(z0), high: tall, c: red })
      made++
      at = end
      if (end === to) break
    }
    from = -1
  }
  console.log(made, 'things along the edges')
  const lengths = { T: 0, H: 0, D: 0, O: 0 }
  for (const s of [-1, 1]) {
    let gone = 0, safe = 0
    for (let i = 0; i <= count; i++) {
      const here = wrap(i), kind = kinds[here][s < 0 ? 0 : 1], z = points[here][2], name = `${s < 0 ? 'left' : 'right'} at ${place(points[here])}`
      if (i < count) lengths[kind]++
      if (kind === 'H' && !solidNear(...beside(here, s, edges[here] + 14), z, 30)) gone++
      else { if (gone > 1) console.log(`  hard edge open for ${Math.round(gone * gap)} units, ending ${name}`); gone = 0 }
      if (kind === 'D' && [40, 75].every(off => stands(...beside(here, s, edges[here] + off), z))) safe++
      else { if (safe > 5) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  console.log('edges:', Object.entries(lengths).map(([k, v]) => k + ' ' + Math.round(v / 2 / count * 100) + '%').join(', '), '(T drawn line, H things, D drop, O open)')
  // The middle of the road has to lie on something.
  let air = 0
  for (let i = 0; i <= count; i++) {
    const p = points[wrap(i)]
    if (!stands(p[0], p[1], p[2] + 2)) air++
    else { if (air) console.log(`  nothing under the road for ${Math.round(air * gap)} units, ending at ${place(p)}`); air = 0 }
  }
}

const gate = (label, x, y, z, either = 160) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: either })
// Thin books and magazines left on the road, which a car shoves aside (src/garage/loose-books.ts): where, how long, wide and thick,
// and which way round. All are lower than a car's roof; a book that is part of the track stands higher and stays where it is.
for (const [i, [x, y, z, w, d, thick, turn]] of [[6.302, 1.088, 0.03, 0.19, 0.125, 0.024, 2.59], [8.382, 5.201, 0.1, 0.18, 0.12, 0.022, -0.36], [8.862, 4.611, 0.1, 0.2, 0.135, 0.026, -1.74],
  [8.475, 3.549, 0.0007, 0.175, 0.115, 0.021, 3.16], [7.355, 3.527, 0.0007, 0.19, 0.13, 0.025, 3.35]].entries())
  knick('Book.' + i, x, y, z, w, d, thick, '#d8cbb0', turn)

const track = {
  id: 'beach', name: 'Beach', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(7.5)), y: r2(Y(back)), z: r2(Z(boards)), heading: Math.PI },
  // Those of 300 are beside a line in the sand: running over it does not cost a lap. The sandcastle's is at its way out, past the
  // keep, so that a car may go round the keep on either side.
  gates: [gate('the duckboards', 6.6, back, boards, 300), gate('the towel', 4.2, back, 0, 300), gate('the fish boxes', .9, back, top), gate('the groyne', pier, 2.4, top), gate('the groyne’s foot', pier, 4.4, .18),
    gate('the shallows', 1.7, shore, 0, 300), gate('the drawbridge', 2.83, castle.y, motte), gate('the sandcastle', 4.18, castle.y, motte), gate('the water’s edge', 5.7, shore, 0, 300), gate('the rock pools', 7.9, shore, rock),
    gate('the rocks', east, 4.5, rock), gate('the wrack line', 7.8, wrack, 0, 300), gate('the dug hole', turn, 2.9, 0, 300), gate('the beach ball', 7.8, loop, 0, 300), gate('the deckchair', east, 1.6, 0, 300)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Spray', groyne.x0, 4.5, groyne.x1 + .5, groyne.end + .1, -.02, .5)],
  toSun: [.42, .62, -.52], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
writeFileSync(new URL('../../src/assets/beach/beach-track.json', import.meta.url), JSON.stringify({ track, edges, kinds, hazards, shapes,
  plan: { tide: { low: r2(Y(tide.low)), high: r2(Y(tide.high)) }, dryTo: r2(Y(dryTo)), castle: { ...spot(castle.x, castle.y, motte), wall: m(castle.wall), mound: m(castle.mound), moat: m(castle.moat) },
    pools: pools.map(p => ({ ...spot(p.x, p.y, rock - .06), rx: m(p.rx), ry: m(p.ry) })), hole: { ...spot(hole.x, hole.y, -.12), r: m(hole.r) }, towel: [towel.x0, towel.y0, towel.x1, towel.y1].map((v, i) => r2(i % 2 ? Y(v) : X(v))) } }) + '\n')
console.log(`lap ${(total / metre).toFixed(1)} m; ${points.length} points, ${shapes.length} shapes, ${colliders.length} colliders`)

// Anything solid standing in the road?
for (const c of colliders.filter(c => !driveOver.has(c.name))) {
  const near = points.reduce((best, p, i) => {
    if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) return best
    const away = reaches(c, p[0], p[1])
    return away < best[0] ? [away, i] : best
  }, [Infinity, 0])
  if (near[0] < edges[near[1]] - 8) console.log(`  ${c.name} is ${Math.round(near[0])} units from the middle of the road at ${place(points[near[1]])}`)
}
