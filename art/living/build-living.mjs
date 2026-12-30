// The Living Room track (grey-box): writes src/assets/living/living-track.json, everything the game needs to drive and draw it.
// Run: node art/living/build-living.mjs
//
// Everything here is in metres: x to the right, y from the back wall towards the player, z up, 0 being the floorboards. The game's
// unit is 1/545 m. The camera looks from the front right, so tall things stand along the back wall and on the left.
import { writeFileSync } from 'node:fs'

const metre = 545, room = { x: 8.6, y: 6.6 }
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4
const X = x => (x - room.x / 2) * metre, Y = y => (y - room.y / 2) * metre, Z = z => z * metre
const place = p => `(${(p[0] / metre + room.x / 2).toFixed(2)}, ${(p[1] / metre + room.y / 2).toFixed(2)})`

/** Heights: the hearth's slab, the coffee table and the sofa's seat (a plank joins them), the sofa's arm and the side table, the piano's
 *  keys and the speaker beside them, the sideboard, and the record player's deck on it. */
const hearth = .06, table = .45, seat = .45, arm = .62, keys = .72, board = .5, deck = .536
const half = .17, broad = .22, wide = .26, thin = .15
/** The road's own lines: along the front, up the hearth, the rug's left and right sides, the sofa and the piano, and the sideboard. */
const front = 5.9, fire = .66, left = 2.85, right = 6.6, back = .62, side = 8.28

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right: H hard objects (rows of small things fill what the furniture leaves open), T tape, which a
// car may cross, D a drop, W furniture that is the edge by itself. `w` is the road's half width from there on.
const route = [
  // 1 Along the front of the room, where the robot vacuum goes to and fro. 2 Up over the hearth, past the fire.
  [side, front, 0, 'TT', wide, .4], [fire, front, 0, 'HH', broad, .45], [fire, 4.87, 0, 'HH', broad], [fire, 4.57, hearth, 'WH', broad], [fire, 2.03, hearth, 'HH', broad], [fire, 1.73, 0, 'HH', half],
  // 3 Under the bookcase, where books come down. 4 On to the rug, and over the ruck in it.
  [fire, .78, 0, 'WH', half, .34], [left, .78, 0, 'HH', half, .34], [left, 2.72, 0, 'TH', half], [left, 2.86, .035, 'TH', half], [left, 3.0, 0, 'TH', half],
  // 5 Along the front of the rug, round the magazines and the pouffe. 6 Up its right side to the armchair.
  [left, 4.6, 0, 'TH', half, .36], [4.0, 4.6, 0, 'TH', half, .4], [4.5, 4.2, 0, 'TH', half, .4], [5.5, 4.2, 0, 'TH', half, .4], [6.0, 4.6, 0, 'TH', half, .4], [right, 4.6, 0, 'TH', half, .36],
  // 7 Up the toboggan on to the coffee table, and over the plank to the sofa.
  [right, 3.5, 0, 'TT', half, .3], [6.3, 3.5, 0, 'DD', half], [5.1, 3.5, table, 'DD', half], [4.15, 3.5, table, 'HT', thin, .22], [4.15, 3.2, table, 'DD', thin], [4.15, .9, seat, 'DT', half],
  // 8 Along the sofa, up a pillow to its arm, and over the side table. 9 The piano's keys, and the speaker.
  [4.15, back, seat, 'WD', half, .24], [4.8, back, seat, 'WD', half], [5.45, back, arm, 'HH', half], [5.95, back, arm, 'HD', thin], [6.5, back, keys, 'WD', thin], [7.9, back, keys, 'HD', half],
  // 10 Down a plank to the sideboard, over the record as it turns, and down to the floor.
  [side, back, keys, 'HD', half, .25], [side, .92, keys, 'DD', thin], [side, 1.95, board, 'HD', half], [side, 2.62, board, 'HD', half], [side, 2.74, deck, 'WD', half], [side, 3.26, deck, 'HD', half], [side, 3.38, board, 'HD', half],
  [side, 4.1, board, 'DD', half], [side, 5.42, 0, 'HH', half],
]
/** The shortcut: straight on at the armchair, on to its footrest, a pad that lies out on the rug. Whoever drives up on to it sets off its
 *  spring, and half a second later is thrown clear over the toboggan on to the plank from the coffee table to the sofa. `flap` is the footrest, `pad` how thick it is,
 *  `nose` where its sloping edge begins and `aim` where they come down. */
const flap = { x0: 6.38, y0: 2.74, x1: 6.84, y1: 3.2 }, pad = .02, nose = 3.32, aim = [4.15, 2.75, table]
const shortcut = { half: .2, path: [[right, 3.8, 0], [right, 2.97, pad], aim] }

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
function box(name, x, y, z, w, d, h, c, { heading = 0, g, roof, solid = true, top: driven = false } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading }
  shapes.push({ k: 'box', n: name, ...item, c, g, roof })
  if (solid) colliders.push({ name, ...item, z1: r2(item.z1 - (driven ? 8 : 0)) })
  if (driven) driveOver.add(name)
}
const span = (name, x0, y0, x1, y1, z, h, c, more) => box(name, (x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, h, c, more)
function can(name, x, y, z, radius, h, c, { g, roof, solid = true } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g, roof })
  if (solid) colliders.push({ name, ...item, outline: Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))]) })
}
/** A straight ramp between two spots: a sloping face `across` metres wide. */
function ramp(kind, from, to, across, c, more = {}) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]), nx = -(to[1] - from[1]) / l * across / 2, ny = (to[0] - from[0]) / l * across / 2
  surface(kind, [[[from[0] - nx, from[1] - ny, from[2]], [to[0] - nx, to[1] - ny, to[2]], [to[0] + nx, to[1] + ny, to[2]], [from[0] + nx, from[1] + ny, from[2]]]], c, { noRecover: true, ...more })
}
/** Solid slices under a ramp, so that nobody drives in beneath it: what is drawn, and, cut much finer, what cars hit. The latter
 *  reaches as close under the slope as the nose of a car on it allows (noHeadroom in garage-physics.ts stops one lower than 14 units). */
function propped(name, from, to, across, base, c, more) {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]), on = t => from.map((v, i) => v + (to[i] - v) * t), heading = r4(Math.atan2(to[1] - from[1], to[0] - from[0]))
  const slices = Math.max(3, Math.round(long / .06)), fineCut = Math.ceil(long / .02), under = 23 * Math.abs(to[2] - from[2]) / long
  for (let i = 0; i < slices; i++) {
    const a = on(i / slices), b = on((i + 1) / slices), low = Math.min(a[2], b[2]) - .004
    if (low - base > .014) box(name, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, base, long / slices + .002, across - .01, low - base, c, { heading, solid: false, ...more })
  }
  for (let i = 0; i < fineCut; i++) {
    const a = on(i / fineCut), b = on((i + 1) / fineCut), z1 = Z(Math.min(a[2], b[2])) - under
    if (z1 - Z(base) > 2) colliders.push({ name, x: r2(X((a[0] + b[0]) / 2)), y: r2(Y((a[1] + b[1]) / 2)), z0: r2(Z(base)), z1: r2(z1), halfX: r2((long / fineCut + .002) * metre / 2), halfY: r2((across - .002) * metre / 2), heading })
  }
  driveOver.add(name)
}

/** A wall along one side of the road, piece by piece, `high` units over the road. */
function wall(name, from, to, s, c, { deep = 20, high = 30 } = {}) {
  for (let i = from; i !== to; i = wrap(i + 1)) {
    const off = deep / 2 + 3, a = beside(i, s, edges[i] + off), b = beside(i + 1, s, edges[wrap(i + 1)] + off), l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const item = { x: r2((a[0] + b[0]) / 2), y: r2((a[1] + b[1]) / 2), z0: 0, z1: r2(points[i][2] + high), halfX: r2(l / 2 + 4), halfY: deep / 2, heading: r2(Math.atan2(b[1] - a[1], b[0] - a[0])) }
    shapes.push({ k: 'box', n: name, ...item, c })
    colliders.push({ name, ...item })
  }
}

const boards = '#7f5230', wool = '#8c3f3a', cream = '#efe6d2', oak = '#b98a5a', walnut = '#6a4630', dark = '#2b2f38', brass = '#c9a24a', slate = '#4a4d52', linen = '#8d9aa5', mustard = '#d9a53a', ivory = '#f3efe2', black = '#1c1c1f', paper = '#e9e2d0'

// ---- The room: floorboards, the back and left walls to see, the other two only to stop cars.
surface('floor', [flat(0, 0, room.x, room.y, 0)], boards)
span('Wall.back', -.06, -.06, room.x + .1, 0, 0, 1.5, '#d9cfbb')
span('Wall.left', -.06, 0, 0, room.y + .1, 0, 1.5, '#d2c8b3')
colliders.push({ name: 'Wall.right', x: X(room.x) + 16, y: 0, halfX: 16, halfY: 1900, heading: 0, z0: 0, z1: 900 }, { name: 'Wall.front', x: 0, y: Y(room.y) + 16, halfX: 2500, halfY: 16, heading: 0, z0: 0, z1: 900 })
box('Skirting', room.x + .02, room.y / 2, 0, .04, room.y, .08, cream, { solid: false })
box('Skirting', room.x / 2, room.y + .02, 0, room.x, .04, .08, cream, { solid: false })

// ---- 2: the fireplace in the left wall, and its hearth: a slab a step up from the boards, with a brass fender along the fire.
const breast = { x1: .3, y0: 2.25, y1: 4.35 }, slab = { x1: 1.1, y0: 2.03, y1: 4.57 }
span('Chimney breast', 0, breast.y0, breast.x1, breast.y1, 0, 1.5, '#cfc3ab')
span('Firebox', breast.x1 - .01, 2.8, breast.x1, 3.8, hearth, .62, '#24201d', { solid: false })
span('Mantel', 0, breast.y0 - .1, breast.x1 + .04, breast.y1 + .1, 1.1, .06, walnut, { solid: false })
surface('hearth', [flat(breast.x1, slab.y0, slab.x1, slab.y1, hearth), flat(0, slab.y0, breast.x1, breast.y0, hearth), flat(0, breast.y1, breast.x1, slab.y1, hearth)], slate)
span('Hearth', 0, slab.y0, slab.x1, slab.y1, 0, hearth - .004, '#3d4044', { top: true })
span('Fire front', breast.x1 + .05, slab.y0 + .04, breast.x1 + .09, slab.y1 - .04, hearth, .07, '#2a2a2c')
// A slate leans against each end of the slab: the way up and the way down.
for (const [from, to] of [[nearest(fire, 4.9, 0), nearest(fire, 4.55, hearth)], [nearest(fire, 2.05, hearth), nearest(fire, 1.7, 0)]]) {
  ribbon('hearth', from, to, slate, { wider: 8, up: .2 })
  for (const s of [-1, 1]) wall('Hearth kerb', from, to, s, '#3d4044')
}
span('Fire logs', .065, 3.0, .285, 3.6, hearth, .16, '#3a2a20', { solid: false })
// Beside the slab, on the boards: the logs, the coal and the irons. The hearth's own outer edge is its fender (the edges, below).
can('Log basket', 1.36, 2.3, 0, .15, .26, '#9c7446')
can('Coal scuttle', 1.3, 4.36, 0, .1, .2, '#3a3c40')
can('Fire irons', .2, 4.78, 0, .08, .5, brass)
span('Bellows', 1.2, 3.86, 1.34, 4.1, 0, .05, '#7a3b2a')
// On the mantelpiece, and over it: out of every car's way.
span('Mantel clock', .08, 3.18, .24, 3.42, 1.16, .2, walnut, { solid: false })
for (const y of [2.5, 4.1]) can('Candlestick', .16, y, 1.16, .03, .22, brass, { solid: false })
span('Picture', -.005, 2.75, .02, 3.85, 1.5, .72, '#6b7f6a', { solid: false })

// ---- 3: the back wall, from the left: the grandfather clock, the bookcase, a plant, the sofa, the side table, the piano and a speaker.
span('Grandfather clock', .1, .06, .56, .4, 0, 1.95, walnut)
const shelves = { x0: .95, x1: 2.62, y1: .34 }
span('Bookcase', shelves.x0, 0, shelves.x1, shelves.y1, 0, 1.9, oak)
can('Plant pot', 2.86, .2, 0, .13, .24, '#b5653c')
// Books that have come down already, in a pile by the corner.

// ---- 8: the sofa: its base, back and arms, two seat cushions to drive on, and what is lying about on them.
const sofa = { x0: 3.1, x1: 5.7, y1: .9, in0: 3.35, in1: 5.45, crack: .3 }
span('Sofa base', sofa.x0, 0, sofa.x1, sofa.y1 - .02, 0, .28, linen)
span('Sofa back', sofa.x0, 0, sofa.x1, .2, .28, .6, linen)
span('Sofa arm', sofa.x0, .2, sofa.in0, sofa.y1, .28, arm - .28 - .004, linen)
span('Sofa arm', sofa.in1, .2, sofa.x1, sofa.y1, .28, arm - .28 - .004, linen, { top: true })
surface('arm', [flat(sofa.in1, .2, sofa.x1, sofa.y1, arm)], linen)
for (const [x0, x1] of [[sofa.in0, 4.4], [4.4, sofa.in1]]) {
  surface('cushion', [flat(x0, sofa.crack, x1, sofa.y1, seat)], '#9aa7b2')
  span('Seat cushion', x0, sofa.crack, x1, sofa.y1, .28, seat - .28 - .004, '#9aa7b2', { top: true })
  span('Back cushion', x0 + .02, .2, x1 - .02, sofa.crack + .12, seat, .34, '#a3b0ba')
}
span('Throw pillow', 3.38, .4, 3.62, .82, seat, .2, mustard)
span('Folded throw', 3.66, .34, 3.96, .86, seat, .1, '#b5653c')
// The pillow that leans on the arm is the way up it.
ramp('pillow', [4.8, back, seat], [5.45, back, arm], .4, mustard)
propped('Pillow', [4.8, back, seat], [5.45, back, arm], .4, seat, '#c8962f')
span('Remote', 4.42, .82, 4.6, .88, seat, .022, dark)
can('Popcorn bowl', 4.3, .385, seat, .06, .06, '#c8483c')

// ---- 8: the side table at the sofa's arm, with a lamp, and a thick book lying across the gap between them.
const sideTable = { x0: 5.8, x1: 6.35, y0: .25, y1: .9 }
surface('sidetable', [flat(sideTable.x0, sideTable.y0, sideTable.x1, sideTable.y1, arm), flat(sofa.x1, .46, sideTable.x0, .78, arm)], oak)
span('Side table', sideTable.x0, sideTable.y0, sideTable.x1, sideTable.y1, arm - .04, .036, oak, { top: true })
for (const x of [sideTable.x0 + .04, sideTable.x1 - .04]) for (const y of [sideTable.y0 + .04, sideTable.y1 - .04]) box('Side table leg', x, y, 0, .045, .045, arm - .04, walnut)
span('Paperback', sofa.x1 - .04, .46, sideTable.x0 + .04, .78, arm - .064, .06, '#4f9a63', { solid: false })           // it is the road: far thicker than the loose ones
can('Table lamp', 6.08, .34, arm, .07, .5, brass)
span('Framed photo', 5.84, .28, 5.98, .31, arm, .13, '#3a3c40')
span('Sheet music', 6.14, .26, 6.2, .44, arm, .05, paper)

// ---- 9: the piano: its case against the wall, the black keys along the back of the road and the white ones under it.
const piano = { x0: 6.42, x1: 7.92, case: .3, y1: .78, k0: 6.5, k1: 7.85 }
span('Piano', piano.x0, 0, piano.x1, piano.case, 0, 1.25, black)
span('Key bed', piano.x0, piano.case, piano.x1, piano.y1, keys - .1, .096, black, { top: true })
for (const x of [piano.x0, piano.x1 - .07]) box('Piano leg', x + .035, piano.y1 - .05, 0, .07, .07, keys - .1, black)
// The keys begin where the music book ends: a flat over the top of a ramp would leave a car no room to come up it.
surface('keys', [flat(piano.k0, piano.case, piano.x1, piano.y1, keys)], ivory)
const whites = 20, key = (piano.k1 - piano.k0) / whites
// Black keys after every white one but the third and the seventh of each seven: they stand up, and are the road's edge.
for (let i = 0; i < whites - 1; i++) if (![2, 6].includes(i % 7)) span('Black key', piano.k0 + (i + 1) * key - .02, piano.case, piano.k0 + (i + 1) * key + .02, piano.case + .15, keys, .022, black)
span('Music stand', 6.85, piano.case - .02, 7.5, piano.case + .02, 1.0, .22, black, { solid: false })
span('Metronome', 7.62, .08, 7.72, .2, 1.25, .2, walnut, { solid: false })
// The music book that leans from the side table up to the keys.
ramp('ramp', [5.95, back, arm], [6.5, back, keys], .34, paper)
propped('Music book', [6.1, back, arm + .027], [6.42, back, arm + .085], .34, arm, '#d5cbb4')
can('Piano stool', 7.17, 1.32, 0, .2, .48, walnut, { g: 'stool', roof: true })

// ---- 9: the speaker in the corner, as high as the keys. Its top is the road's turn; the bass makes whoever is on it hop.
const speaker = { x0: piano.x1, x1: 8.58, y0: .12, y1: .92 }
surface('speaker', [flat(speaker.x0, speaker.y0, speaker.x1, speaker.y1, keys)], '#2f3136')
span('Speaker', speaker.x0, speaker.y0, speaker.x1, speaker.y1, 0, keys - .004, '#26282c', { top: true })
span('Tuner', speaker.x0 + .02, speaker.y0 + .01, speaker.x1 - .02, .43, keys, .1, '#3a3c40')
span('Hi-fi lights', speaker.x0 + .06, speaker.y1, speaker.x0 + .3, speaker.y1 + .004, keys - .1, .05, '#3fd06a', { solid: false })

// ---- 10: the sideboard along the right wall, with the record player on it and a plank at either end.
const sb = { x0: 8.0, x1: 8.6, y0: 1.9, y1: 4.12 }, platter = { x: side, y: 3.0, r: .22 }
ramp('ramp', [side, .92, keys], [side, 1.95, board], .36, '#b89a62')
propped('Guitar case', [side, .92, keys], [side, 1.9, board + .012], .36, 0, '#9c7446')
surface('sideboard', [flat(sb.x0, sb.y0, sb.x1, sb.y1, board)], walnut)
span('Sideboard', sb.x0, sb.y0, sb.x1, sb.y1, 0, board - .004, '#5a3b28', { top: true })
// The deck stands a little above the sideboard: a record sleeve leans against it on either side.
surface('deck', [flat(8.02, 2.74, 8.54, 3.26, deck)], '#34363b', { noRecover: true })
span('Record deck', 8.02, 2.74, 8.54, 3.26, board, deck - board - .004, '#2a2c30', { top: true })
for (const [a, b] of [[2.62, 2.74], [3.38, 3.26]]) ramp('sleeve', [side, a, board], [side, b, deck], .4, '#d9534a')
// The record: what turns is drawn by the game, and so is the arm (src/living/living-effects.ts).
surface('vinyl', [Array.from({ length: 28 }, (_, i) => [platter.x + platter.r * Math.cos(i * Math.PI / 14), platter.y + platter.r * Math.sin(i * Math.PI / 14), deck + .0015])], '#18181b', { noRecover: true })
span('Amplifier', 8.47, 2.0, 8.59, 2.56, board, .12, '#3a3c40')
span('Record sleeves', 8.48, 3.46, 8.59, 4.06, board, .2, '#3f7fbf')
// Its lid stands open against the wall.
span('Dust cover', 8.555, 2.76, 8.595, 3.24, deck, .32, '#aab4bb')
can('Arm post', 8.508, 2.785, deck, .02, .045, '#8f949c')
ramp('ramp', [side, 4.1, board], [side, 5.42, 0], .36, '#b08d5f', { noRecover: false })
propped('Flat pack', [side, 4.12, board - .008], [side, 5.3, .045], .36, 0, '#9c7446')

// And at the last one's: a tall vase in the corner, and a tambourine.
can('Floor vase', 8.525, 5.37, 0, .07, .42, '#54707a')
can('Tambourine', 8.03, 5.37, 0, .07, .05, '#c8483c')
// ---- 4 to 6: the rug, a hair above the boards, with a ruck across the road and fringes at its ends.
const rug = { x0: 2.45, x1: 7.05, y0: 1.72, y1: 4.98 }, pile = .002
surface('rug', [flat(rug.x0, rug.y0, rug.x1, rug.y1, pile)], wool)
{
  // The ruck: a fold that somebody's foot has pushed up, right across the road.
  const from = nearest(left, 2.72, 0), top = nearest(left, 2.86, .035), to = nearest(left, 3.0, 0)
  ribbon('ruck', from, top, '#7d3733', { wider: 70, up: 1.2 })
  ribbon('ruck', top, to, '#7d3733', { wider: 70, up: 1.2 })
}
for (const x of [rug.x0 - .07, rug.x1]) span('Rug fringe', x, rug.y0, x + .07, rug.y1, 0, .003, cream, { solid: false })

// ---- 7: the coffee table, the atlas that leans up to it, and the plank from it to the sofa.
const ct = { x0: 3.6, x1: 5.1, y0: 3.2, y1: 3.8 }
surface('table', [flat(ct.x0, ct.y0, ct.x1, ct.y1, table)], oak)
span('Coffee table', ct.x0, ct.y0, ct.x1, ct.y1, table - .05, .046, oak, { top: true })
for (const x of [ct.x0 + .06, ct.x1 - .06]) for (const y of [ct.y0 + .06, ct.y1 - .06]) box('Coffee table leg', x, y, 0, .06, .06, table - .05, walnut)
ramp('ramp', [6.3, 3.5, 0], [5.1, 3.5, table], .38, '#c08a4a', { noRecover: false })
propped('Toboggan', [6.3, 3.5, 0], [5.14, 3.5, table - .014], .38, 0, '#2f5873')
ramp('ramp', [4.15, ct.y0, table], [4.15, sofa.y1, seat], .32, oak, { noRecover: false })
span('Plank bridge', 4.0, sofa.y1, 4.3, ct.y0, table - .024, .02, '#9c7446', { solid: false })
// At the toboggan's foot, a globe on one side and a brass bookend on the other: nobody gets round it.
can('Globe', 6.31, 3.795, pile, .085, .26, '#3d6f8f')
span('Bookend', 6.24, 3.2, 6.36, 3.29, pile, .16, brass)
// What is on the table stands at its far end, past the turn: that is the road's edge there.
can('Mug', 3.9, 3.3, table, .042, .09, '#3f7fbf')
can('Candle', 3.72, 3.72, table, .04, .08, cream)
span('Coasters', 3.66, 3.26, 3.78, 3.38, table, .014, '#c8483c')
span('Game controller', 3.84, 3.42, 3.96, 3.6, table, .04, dark)
can('Biscuit tin', 3.9, 3.7, table, .075, .06, '#4f9a63')

// ---- 6: the armchair, with its footrest out flat on the rug (the shortcut).
const chair = { x0: 6.9, x1: 7.75, y0: 2.52, y1: 3.42 }, restful = { g: 'armchair' }
surface('footrest', [flat(flap.x0, flap.y0, flap.x1, flap.y1, pad)], '#74513a', { noRecover: true, draw: false })
ramp('footrest', [(flap.x0 + flap.x1) / 2, nose, 0], [(flap.x0 + flap.x1) / 2, flap.y1, pad], flap.x1 - flap.x0, '#74513a', { draw: false })
span('Armchair', chair.x0, chair.y0 + .14, chair.x1 - .16, chair.y1 - .14, 0, .4, '#7a5a44', { ...restful, roof: true })
for (const [y0, y1] of [[chair.y0, chair.y0 + .14], [chair.y1 - .14, chair.y1]]) span('Armchair arm', chair.x0, y0, chair.x1, y1, 0, .58, '#6f5140', { ...restful, roof: true })
span('Armchair back', chair.x1 - .16, chair.y0 + .14, chair.x1, chair.y1 - .14, 0, .95, '#6f5140', { ...restful, roof: true })

// ---- Big things on the floor, to steer by.
span('Magazine pile', 3.5, 3.98, 3.82, 4.26, pile, .1, '#d9534a')
can('Pouffe', 5.05, 4.6, pile, .2, .34, mustard, { g: 'pouffe', roof: true })
can('Knitting basket', 2.22, 3.2, 0, .17, .2, '#b48a56')
can('Floor lamp', .755, .2, 0, .13, .04, brass)
span('Toy box', 1.42, 2.5, 2.0, 2.92, 0, .28, '#3f7fbf')

// Where the robot vacuum goes home to: its dock against the front wall, clear of its round.
span('Vacuum dock', 2.54, 6.4, 2.8, 6.58, 0, .1, '#e9e2d3')

// Along the front wall, out of everybody's way: a waste-paper basket, and the mat by the door.
can('Waste basket', 1.5, 6.36, 0, .13, .3, '#b48a56')
span('Door mat', 6.2, 6.28, 7.0, 6.58, 0, .012, '#6a5a44', { solid: false })
// And what people leave about in a sitting room, either side of the straight and clear of it and of the vacuum's round: on the
// wall's side a crate of bottles, an extension lead and a satchel, on the room's side a dog's bed and the guitar whose case is a
// ramp. A jigsaw is half done on the floor behind the armchair.
span('Bottle crate', 1.86, 6.27, 2.3, 6.55, 0, .13, '#b98a5a')
span('Extension lead', 5.72, 6.36, 6.04, 6.43, 0, .035, '#efe9dc')
span('Satchel', 7.3, 6.27, 7.72, 6.55, 0, .1, '#7a4a2c')
span('Dog bed', 1.72, 4.98, 2.36, 5.42, 0, .14, '#5f6f5a')
span('Guitar', 6.42, 5.13, 7.42, 5.5, 0, .1, '#c98a45')
span('Jigsaw', 7.2, 4.06, 7.86, 4.52, 0, .003, '#5f8fb0', { solid: false })
span('Jigsaw lid', 7.3, 4.66, 7.66, 4.9, 0, .045, '#2f5873')

// ---- Loose things: popcorn that has spilt over the sofa and the table, and balls of wool on the rug.
for (const [i, [x, y]] of [[4.3, .56], [4.42, .7], [4.5, .52], [4.62, .66], [4.36, .64], [4.56, .58], [4.7, .72], [4.48, .62]].entries()) knick('Popcorn.' + i, x, y, seat, .024, .022, .02, i % 3 ? '#f4ecd0' : '#f0dd9c', i * 1.3)
for (const [i, [x, y]] of [[4.5, 3.42], [4.66, 3.58], [4.4, 3.6]].entries()) knick('Popcorn.' + (i + 8), x, y, table, .024, .022, .02, '#f4ecd0', i)
for (const [i, [x, y, c]] of [[2.44, 3.46, '#3f7fbf'], [2.36, 3.62, '#d9a53a'], [2.06, 3.48, '#c8483c']].entries()) knick('Wool.' + i, x, y, pile, .07, .07, .065, c, i)

// ---------------------------------------------------------------- hazards (src/living/hazards.ts)
const spot = (x, y, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) }), m = v => r2(v * metre)
const patch = (x0, y0, x1, y1, z) => ({ ...spot((x0 + x1) / 2, (y0 + y1) / 2, z), halfX: m((x1 - x0) / 2), halfY: m((y1 - y0) / 2) })
const hazards = {
  // The robot vacuum goes round and round the front of the room, over the straight twice in each round. `path` is its corners.
  vacuum: { path: [[3.0, 5.25], [3.0, 6.36], [5.4, 6.36], [5.4, 5.25]].map(([x, y]) => [r2(X(x)), r2(Y(y))]), radius: m(.17), high: m(.085), turn: m(.25) },
  // Where the fire spits its embers: on one side of the hearth's road or the other. `from` is the fire.
  embers: { from: spot(.2, 3.3, hearth + .12), radius: m(.042), spots: [[.56, 2.4], [.78, 2.68], [.55, 2.98], [.77, 3.24], [.56, 3.52], [.78, 3.8], [.55, 4.06], [.76, 4.3]].map(([x, y]) => spot(x, y, hearth)) },
  // Where books land under the bookcase, each in one half of the road, and which shelf each comes off.
  books: { halfX: m(.085), halfY: m(.06), high: m(.04), shelf: r2(Y(shelves.y1 - .06)),
    spots: [[1.12, .69, 1.5], [1.38, .87, 1.1], [1.62, .68, 1.5], [1.86, .88, 1.1], [2.1, .69, 1.5], [2.32, .87, 1.1], [2.5, .7, 1.5]].map(([x, y, z]) => ({ ...spot(x, y, 0), from: r2(Z(z)) })) },
  // The armchair's footrest: out on the rug, hinged at the chair, with a sloping edge from `nose`. `aim` is where on the plank it throws cars, facing the sofa.
  footrest: { ...patch(flap.x0, flap.y0, flap.x1, flap.y1, pad), nose: r2(Y(nose)), aim: spot(...aim), way: -Math.PI / 2, hinge: r2(X(chair.x0)) },
  // The piano's white keys, from the first one's left edge: each sounds as a car goes over it.
  piano: { x: r2(X(piano.k0)), y0: r2(Y(piano.case)), y1: r2(Y(piano.y1)), z: r2(Z(keys)), key: m(key), keys: whites },
  speaker: patch(speaker.x0, speaker.y0, speaker.x1, speaker.y1, keys),
  // The record turns under whoever drives over it: on a driver's left it goes their way, on the right against them.
  record: { ...spot(platter.x, platter.y, deck + .0015), radius: m(platter.r),
    // The arm's post, in the deck's corner by the wall, and where its needle comes down.
    arm: spot(8.508, 2.785, deck + .045), needle: spot(platter.x + .163, platter.y + .105, deck + .0015) },
  // The grandfather clock's pendulum: only to look at and to hear.
  clock: spot(.33, .33, .62),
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
/** The footrest and the way on to it, and where the vacuum goes: nothing may stand there. */
const vacuumLane = (x, y) => { const p = hazards.vacuum.path, r = hazards.vacuum.radius + 14; return p.some((a, i) => { const b = p[(i + 1) % p.length], t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2))); return Math.hypot(x - a[0] - (b[0] - a[0]) * t, y - a[1] - (b[1] - a[1]) * t) < r }) }
const keptClear = (x, y, z) => z < 20 && (x > X(flap.x0) - 16 && x < X(flap.x1) + 16 && y > Y(flap.y0) - 16 && y < Y(3.85) || vacuumLane(x, y))
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i]) || keptClear(x, y, z)
{
  let made = 0
  const hard = (i, s) => kinds[wrap(i)][s < 0 ? 0 : 1] === 'H'
  /** Is this spot, beside this point of the road, on the side where its edge is tape? */
  const overTape = (x, y, i) => { const [dx, dy] = along(i), [px, py] = points[i]; return kinds[i][(y - py) * dx - (x - px) * dy < 0 ? 0 : 1] === 'T' }
  /** What a hard edge stands on at this point of the road: the road's own level, or the floor at a ramp's foot. */
  const ground = (i, s) => {
    const road = points[wrap(i)][2], [x, y] = beside(i, s, edges[wrap(i)] + 16), z = stands(x, y, road) ? road : road < 125 && stands(x, y, 0) ? 0 : undefined
    // Furniture that stands back from the road leaves room for a car to get behind it: that wants things along it too.
    const wants = hard(i, s) || kinds[wrap(i)][s < 0 ? 0 : 1] === 'W' && road < 20 && !solidNear(x, y, road, 34)
    return wants && z !== undefined && !onRoad(x, y, road) && !solidNear(x, y, z, 6) ? z : undefined
  }
  // Every stretch of hard edge is a row of different things, each of them one of a kind: `lines` says which, and how many metres of
  // the stretch each takes, from where a driver meets it. The last takes what is left. No kind comes twice (the test checks).
  // [kind, metres, how high a car finds it in units]: living_models.py has a model for each kind, bent along its line.
  const lines = {
    L183: [['dominoes', 0, 26]], R183: [['train', 0, 40]],
    R224: [['fender', 0, 60]],
    L295: [['umbrella', .56, 30], ['chess', .62, 34], ['books', 1.72, 60], ['plants', .8, 60], ['games', .62, 50], ['tote bag', .42, 60], ['radio', 0, 40]],
    R295: [['woollens', .9, 40], ['snake', 1.45, 44], ['cushions', 1.3, 70], ['records', .85, 60], ['yoga mat', .75, 50], ['dolls', .66, 50], ['cards', .75, 40], ['tea tray', .58, 44],
      ['newspapers', .46, 40], ['slippers', 0, 36]],
    R516: [['skittles', .56, 44], ['hamper', .85, 50], ['boots', .46, 60], ['lanterns', 0, 50]],
  }
  // The short stretches on the furniture take small things, each named here for its place; `spare` plugs whatever is still open.
  const small = { L636: ['dice cup', 'binoculars', 'jar'], L741: ['wallet'], R741: ['glasses case'], L750: ['clock'], R750: ['torch'], L810: ['cassettes', 'harmonica'], L844: ['camera'],
    L860: ['marbles'], L876: ['polydice'], L896: ['reels'], L931: ['string'], R931: ['tape measure'] }
  const spare = ['mug', 'coin plant', 'succulent', 'candle']
  const used = new Set()
  const use = kind => { if (used.has(kind)) console.log('  TWICE:', kind); used.add(kind); return kind }
  for (const s of [-1, 1]) for (let i = 0, from = -1, z0; i <= count; i++) {
    const z = i < count ? ground(i, s) : undefined
    if (z !== undefined && from < 0) { from = i; z0 = z }
    if (z !== undefined || from < 0) continue
    const to = i - 1, name = (s < 0 ? 'L' : 'R') + from, off = k => edges[wrap(k)] + 16
    const steps = Array.from({ length: to - from }, (_, k) => { const a = beside(from + k, s, off(from + k)), b = beside(from + k + 1, s, off(from + k + 1)); return Math.hypot(b[0] - a[0], b[1] - a[1]) })
    const long = steps.reduce((sum, l) => sum + l, 0) / metre
    const want = lines[name]
    console.log(`  edge ${name}: ${long.toFixed(2)} m at ${place(points[from])} to ${place(points[to])}, height ${z0}: ${want ? want.map(w => w[0]).join(', ') : 'small things'}`)
    if (!want) {
      // A short stretch on the furniture: one small thing, or two.
      const parts = Math.max(1, Math.round(long / .22))
      for (let k = 0; k < parts; k++) {
        const a = from + (to - from) * k / parts, b = from + (to - from) * (k + 1) / parts, mid = Math.round((a + b) / 2), [dx, dy] = along(mid), [x, y] = beside(mid, s, off(mid))
        const item = { x: r2(x), y: r2(y), z0: r2(z0), z1: r2(points[from][2] + [26, 34, 30][made % 3]), halfX: r2(Math.max(13, (b - a) * gap / 2 + (parts > 1 ? -2 : 6))), halfY: 13, heading: r2(Math.atan2(dy, dx)) }
        shapes.push({ k: 'box', n: 'Edge block', thing: use((small[name] ?? []).shift() ?? spare.shift()), ...item, c: '#c8483c' })
        colliders.push({ name: 'Edge block', ...item })
        made++
      }
      from = -1
      continue
    }
    let at = from, total = long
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
      shapes.push({ k: 'run', n: 'Edge run', kind: use(kind), path: s > 0 ? path.reverse() : path, z0: r2(z0), high: tall, c: '#c8483c' })
      made++
      at = end
      if (end === to) break
    }
    from = -1
  }
  // Then roll something a car wide round the floor, and plug every hole it finds a way out by.
  const ball = 7, low = points.map((p, i) => [...p, edges[i], i]).filter(p => p[2] < 40), standing = colliders.filter(c => c.z1 > 2 && c.z0 < 12)
  const slopes = triangles.filter(v => Math.min(v[2], v[5], v[8]) < 14 && Math.max(v[2], v[5], v[8]) > 6)
  const open = (x, y) => !standing.some(c => reaches(c, x, y) < 10.5) && !heights(x, y, slopes).some(h => h > 6 && h < 14)
  for (let pass = 0, holes = 1; holes && pass < 6; pass++) {
    const next = low.map(p => [Math.round(p[0] / ball), Math.round(p[1] / ball)]), seen = new Set()
    holes = 0
    for (let q = 0; q < next.length; q++) {
      const [i, j] = next[q], x = i * ball, y = j * ball, key = i * 1e4 + j
      if (seen.has(key)) continue
      seen.add(key)
      if (!open(x, y)) continue
      let off = Infinity, near
      for (const p of low) { const d = Math.hypot(p[0] - x, p[1] - y) - p[3]; if (d < off) { off = d; near = p } }
      if (off > 0 && (overTape(x, y, near[4]) || keptClear(x, y, 0))) continue
      if (off <= 26) { next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); continue }
      holes++
      const item = { x: r2(x), y: r2(y), z0: 0, z1: 30, halfX: 13, halfY: 13, heading: r2(Math.atan2(y - near[1], x - near[0])) }
      console.log(`  a way out at ${place([x, y])}: plugged with ${spare[0]}`)
      shapes.push({ k: 'box', n: 'Edge block', thing: use(spare.shift()), ...item, c: '#c8483c' })
      colliders.push({ name: 'Edge block', ...item })
      made++
      standing.push(item)
    }
    if (pass === 5 && holes) console.log('  THE FLOOR STILL HAS WAYS OUT')
  }
  console.log(made, 'things along the edges')
  const lengths = { T: 0, H: 0, D: 0, W: 0 }
  for (const s of [-1, 1]) {
    let gone = 0, safe = 0
    for (let i = 0; i <= count; i++) {
      const here = wrap(i), kind = kinds[here][s < 0 ? 0 : 1], z = points[here][2], name = `${s < 0 ? 'left' : 'right'} at ${place(points[here])}`
      if (i < count) lengths[kind]++
      if ('HW'.includes(kind) && !solidNear(...beside(here, s, edges[here] + 14), z, 30)) gone++
      else { if (gone > 1) console.log(`  hard edge open for ${Math.round(gone * gap)} units, ending ${name}`); gone = 0 }
      if (kind === 'D' && [40, 75, 105].every(off => stands(...beside(here, s, edges[here] + off), z))) safe++
      else { if (safe > 5) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  console.log('edges:', Object.entries(lengths).map(([k, v]) => k + ' ' + Math.round(v / 2 / count * 100) + '%').join(', '), '(T tape, H hard, D drop, W furniture)')
  // The middle of the road has to lie on something.
  let air = 0
  for (let i = 0; i <= count; i++) {
    const p = points[wrap(i)]
    if (!stands(p[0], p[1], p[2] + 2)) air++
    else { if (air) console.log(`  nothing under the road for ${Math.round(air * gap)} units, ending at ${place(p)}`); air = 0 }
  }
}

const zone = (name, x0, y0, x1, y1, z0, z1) => ({ name, x: r2(X((x0 + x1) / 2)), y: r2(Y((y0 + y1) / 2)), halfX: r2((x1 - x0) * metre / 2), halfY: r2((y1 - y0) * metre / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
const gate = (label, x, y, z, either = 160) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: either })
// Thin books and magazines left on the road, which a car shoves aside (src/garage/loose-books.ts): where, how long, wide and thick,
// and which way round. All are lower than a car's roof; a book that is part of the track stands higher and stays where it is.
for (const [i, [x, y, z, w, d, thick, turn]] of [[6.416, 5.999, 0.0, 0.19, 0.125, 0.024, 2.59], [4.576, 5.823, 0.0, 0.18, 0.12, 0.022, 2.78], [3.655, 5.801, 0.0, 0.2, 0.135, 0.026, 2.97],
  [2.335, 5.999, 0.0, 0.175, 0.115, 0.021, 3.16], [1.375, 5.999, 0.0, 0.19, 0.13, 0.025, 3.35], [2.949, 3.564, 0.002, 0.185, 0.12, 0.023, 1.97],
  [4.141, 4.36, 0.002, 0.17, 0.115, 0.022, -1.18], [5.869, 4.382, 0.002, 0.195, 0.13, 0.024, 0.35]].entries())
  knick('Book.' + i, x, y, z, w, d, thick, '#d8cbb0', turn)

const track = {
  id: 'living', name: 'Living Room', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(7.2)), y: r2(Y(front)), z: 0, heading: Math.PI },
  // Those of 300 are beside tape: running over it does not cost a lap. None from the armchair to the middle of the sofa, which the
  // footrest's throw leaves out: either way counts.
  gates: [gate('the front of the room', 4.2, front, 0, 300), gate('the hearth', fire, 3.3, hearth), gate('the bookcase', 1.8, .78, 0), gate('the ruck in the rug', left, 2.3, 0, 300), gate('the magazines', 3.6, 4.6, 0, 300),
    gate('the pouffe', 5.0, 4.2, 0, 300), gate('the armchair', right, 4.1, 0, 300), gate('the sofa’s arm', 5.57, back, arm), gate('the piano', 7.2, back, keys), gate('the speaker', side, .8, keys),
    gate('the record player', side, 2.3, board), gate('the plank down', side, 4.8, .24)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Footrest', flap.x0 - .1, flap.y0 - .1, flap.x1 + .1, flap.y1 + .1, -.02, .3)],
  toSun: [.3, .62, -.72], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
/** Where a car makes something clear before it gets there. Nothing here needs it: the armchair fades only when it hides a car. */
const clears = []
writeFileSync(new URL('../../src/assets/living/living-track.json', import.meta.url), JSON.stringify({ track, edges, kinds, clears, hazards,
  shortcut: { path: shortcut.path.map(([x, y, z]) => [r2(X(x)), r2(Y(y)), r2(Z(z))]), half: r2(shortcut.half * metre) }, shapes }) + '\n')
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
