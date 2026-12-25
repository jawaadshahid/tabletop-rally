// The Games Room track (grey-box): writes src/assets/games/games-track.json, everything the game needs to drive and draw it.
// Run: node art/games/build-games.mjs
//
// Everything here is in metres: x to the right, y from the back wall towards the player, z up. The game's unit is 1/545 m.
import { writeFileSync } from 'node:fs'
import { ballRadius, rollBreak } from './pool-break.mjs'

const metre = 545, room = { x: 7.6, y: 5.9 }
const r2 = v => Math.round(v * 100) / 100
const X = x => (x - room.x / 2) * metre, Y = y => (y - room.y / 2) * metre, Z = z => z * metre
const at = (x, y) => [r2(X(x)), r2(Y(y))]

/** Heights: the shuffleboard and pool table, the property game, the three chessboards, the maze and the air hockey table. */
const high = .78, property = .45, boards = [.45, .41, .37], maze = .1, hockey = .05
const half = .17, broad = .22, thin = .15

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right: H hard objects (rows of blocks fill what the furniture leaves open), D a drop,
// T tape: cross it and you are off the road, with more table there or, on the floor, a little room before the things that close it. `w` is the road's half width from there on.
const route = [
  // 1 Shuffleboard, and the jump on to the pool table.
  [.4, .72, high, 'HH', half, .2], [.8, .72, high, 'HH', broad], [4.2, .72, high, 'DD', half], [4.5, .72, .86, 'TT'],
  // 2 Pool table: round the rack, and out over the far cushion.
  [5.0, .72, high, 'TT', half, .3], [5.35, .43, high, 'TT', half, .3], [6.15, .43, high, 'TT', half, .3], [6.5, .75, high, 'TT', half, .3], [6.5, 1.1, high, 'TT'], [6.5, 1.32, .82, 'DD'],
  // 3 Second jump, on to the property game: round its board, past the corner where the dice are thrown.
  [6.5, 1.94, .62, 'DH'], [6.5, 2.2, property, 'DH'], [6.5, 3.21, property, 'DH', half, .17], [5.55, 3.21, property, 'DH', half, .17], [5.55, 2.2, property, 'DD', half, .17],
  // 4 The block bridge. 5 The chessboards, each a step down.
  [5.2, 2.2, property, 'DD', thin], [3.65, 2.2, property, 'TT', half], [3.25, 2.2, boards[0], 'TT', half, .2], [3.03, 2.5, boards[0], 'TT', half, .2], [2.98, 2.84, boards[1], 'TT', half, .2], [2.62, 2.84, boards[1], 'TT', half, .2],
  [2.5, 2.5, boards[1], 'TT', half, .2], [2.2, 2.32, boards[2], 'TT', half, .2],
  // 6 Down towards the television, and past it over the arcade controller.
  [1.75, 2.32, boards[2], 'DD', half, .1], [.85, 2.32, 0, 'HH', half, .1], [.62, 2.32, 0, 'HH', half, .2], [.62, 5.3, 0, 'HH', broad, .45],
  // 7 The big sweeps.
  [1.95, 5.3, 0, 'TT', broad, .6], [2.75, 3.6, 0, 'TT', broad, .5], [3.75, 3.6, 0, 'TT', broad, .5], [4.15, 5.3, 0, 'TT', broad, .5],
  // 8 Air hockey. 9 The marble maze.
  [5.05, 5.3, 0, 'TT', broad], [5.2, 5.3, hockey, 'TT', broad], [6.3, 5.3, hockey, 'TT', broad], [6.45, 5.3, 0, 'HH', half], [7.22, 5.3, 0, 'HH', half, .3], [7.22, 4.12, 0, 'HH', half, .15], [7.08, 4.12, 0, 'DD', thin],
  [6.75, 4.12, maze, 'TT', thin], [6.45, 4.12, maze, 'TT', thin, .14], [6.4, 4.58, maze, 'TT', thin, .14], [5.95, 4.58, maze, 'TT', thin, .14], [5.88, 3.97, maze, 'TT', thin, .14], [5.25, 3.97, maze, 'DD', thin], [4.98, 3.97, 0, 'HH', half],
  // 10 Under the tables.
  [4.8, 3.97, 0, 'HH', half, .17], [4.8, 2.85, 0, 'HH', half, .2], [6.02, 2.85, 0, 'HH', half, .2], [6.02, 2.3, 0, 'HH', half, .2], [7.22, 2.3, 0, 'HH', half, .2], [7.22, .55, 0, 'HH', half, .25],
  [5.9, .55, 0, 'HH', half, .2], [5.9, 1.0, 0, 'HH', half, .2], [4.8, 1.0, 0, 'HH', half, .3],
  // 11 Up the stack of game boxes.
  [4.45, 1.26, 0, 'HH', half, .3], [4.35, 1.26, 0, 'DH'], [3.45, 1.26, .26, 'DH'], [3.05, 1.26, .26, 'DH'], [2.2, 1.26, .52, 'DH'], [1.8, 1.26, .52, 'DH'], [.95, 1.26, high, 'DH'], [.8, 1.26, high, 'DH'], [.4, 1.26, high, 'HH', half, .22],
]
/** The marble run: from the second chessboard to the floor past the television. `half` is half the chute's width, and
 *  a fourth number that of its wide mouth. */
const chute = { half: .055, path: [[2.95, 3.13, boards[1], .12], [2.93, 3.23, .39, .09], [2.86, 3.33, .365, .07], [2.73, 3.4, .33], [2.5, 3.45, .275], [2.15, 3.5, .2], [1.65, 3.55, .11], [1.22, 3.66, .035], [.95, 3.85, .003, .07], [.72, 4.08, .001, .1]] }

// ---------------------------------------------------------------- what cars drive on
const surfaces = [], shapes = [], colliders = [], loose = []
/** Faces to drive on, drawn exactly where they are. */
function surface(kind, faces, c, { grip = 1, noRecover = false, g } = {}) {
  let group = surfaces.find(s => s.kind === kind && s.grip === grip && s.noRecover === noRecover)
  if (!group) surfaces.push(group = { kind, grip, noRecover, tris: [] })
  for (const face of faces) {
    const p = face.map(([x, y, z]) => [r2(X(x)), r2(Y(y)), r2(Z(z))])
    for (let i = 1; i + 1 < p.length; i++) group.tris.push(...p[0], ...p[i], ...p[i + 1])
    shapes.push({ k: 'sheet', n: kind, p, c, g })
  }
}
const flat = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]
/** A flat top with round holes in it. */
function pierced(x0, y0, x1, y1, z, holes) {
  const faces = [], cuts = (a, b, k) => [...new Set([a, b, ...holes.flatMap(h => [h[k] - h[2] * 1.15, h[k] + h[2] * 1.15])])].map(r4).filter(v => v >= a && v <= b).sort((p, q) => p - q)
  const xs = cuts(x0, x1, 0), ys = cuts(y0, y1, 1)
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const mx = (xs[i] + xs[i + 1]) / 2, my = (ys[j] + ys[j + 1]) / 2
    if (!holes.some(([x, y, r]) => Math.abs(mx - x) < r * 1.15 && Math.abs(my - y) < r * 1.15)) faces.push(flat(xs[i], ys[j], xs[i + 1], ys[j + 1], z))
  }
  for (const [x, y, r] of holes) for (let k = 0; k < 32; k++) {
    const ring = [k, k + 1].map(n => { const a = n * Math.PI / 16, [c, s] = [Math.cos(a), Math.sin(a)], out = r * 1.15 / Math.max(Math.abs(c), Math.abs(s)); return [[x + c * r, y + s * r, z], [x + c * out, y + s * out, z]] })
    faces.push([ring[0][0], ring[0][1], ring[1][1], ring[1][0]])
  }
  return faces
}
const r4 = v => Math.round(v * 1e4) / 1e4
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
  const outline = Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))])
  if (solid) colliders.push({ name, ...item, outline })
}
/** A ramp along x or y from one height to another: a sloping top on thin card. */
function ramp(kind, from, to, wide, c, more = {}) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]), nx = -(to[1] - from[1]) / l * wide / 2, ny = (to[0] - from[0]) / l * wide / 2
  surface(kind, [[[from[0] - nx, from[1] - ny, from[2]], [to[0] - nx, to[1] - ny, to[2]], [to[0] + nx, to[1] + ny, to[2]], [from[0] + nx, from[1] + ny, from[2]]]], c, more)
}
/** What holds a ramp up: solid slices that follow its slope along x, so that nobody drives in under it. */
function wedge(name, x0, y0, z0, x1, y1, z1, c, more) {
  const slices = 12, w = (x1 - x0) / slices
  for (let i = 0; i < slices; i++) {
    const low = Math.min(z0 + (z1 - z0) * i / slices, z0 + (z1 - z0) * (i + 1) / slices)
    if (low > .017) span(name, x0 + i * w, y0, x0 + (i + 1) * w, y1, 0, low - .003, c, { top: true, ...more })
  }
}
const knick = (name, x, y, z, w, d, h, c, heading = 0) =>
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c })

const wood = '#b98a5a', dark = '#2b2f38', cream = '#efe6d2', red = '#c8483c', green = '#4f9a63', blue = '#3f7fbf', yellow = '#e8b83a', felt = '#2f8a63', plum = '#7d5690', black = '#141519'

// The room.
surface('floor', [flat(0, 0, room.x, room.y, 0)], '#c2a888')
box('Wall.back', room.x / 2, -.03, 0, room.x + .2, .06, 1.2, '#d9d2c4')
box('Wall.left', -.03, room.y / 2, 0, .06, room.y + .2, 1.2, '#cfc8ba')
colliders.push({ name: 'Wall.right', x: X(room.x) + 16, y: 0, halfX: 16, halfY: 1700, heading: 0, z0: 0, z1: 700 }, { name: 'Wall.front', x: 0, y: Y(room.y) + 16, halfX: 2200, halfY: 16, heading: 0, z0: 0, z1: 700 })
// The two walls the camera looks in over are cut off low, as in a doll's house.
box('Skirting', room.x + .07, room.y / 2, 0, .14, room.y, .11, cream, { solid: false })
box('Skirting', room.x / 2 + .07, room.y + .07, 0, room.x + .14, .14, .11, cream, { solid: false })

// ---- 11 and 1: the stack of game boxes, and the shuffleboard along the back wall. The boxes stand against its side.
const lane = { x0: .8, x1: 4.2, y0: .42, y1: 1.02 }
surface('bench', [flat(0, 0, lane.x0, 1.5, high), flat(lane.x0, lane.y0, lane.x1, lane.y1, high)], '#d9a860')
span('Shuffleboard', lane.x0, lane.y0, 4.2, lane.y1, 0, high - .004, '#7a4f2c', { top: true })
span('Corner cabinet', 0, 0, lane.x0, 1.5, 0, high - .004, '#6f5a83', { top: true })
for (const y of [lane.y0 + .03, lane.y1 - .03]) span('Shuffleboard rail', lane.x0, y - .03, 4.2, y + .03, high, .05, '#5c3a20')
box('Trophy shelf', .4, .24, high, .8, .3, .2, plum)
span('Corner rail', .0, .4, .15, 1.5, high, .08, green)
for (const [k, [x0, x1, z0, z1]] of [[3.45, 4.35, .26, 0], [3.05, 3.45, .26, .26], [2.2, 3.05, .52, .26], [1.8, 2.2, .52, .52], [.95, 1.8, high, .52], [lane.x0, .95, high, high]].entries()) {
  surface('bench', [[[x0, 1.02, z0], [x1, 1.02, z1], [x1, 1.5, z1], [x0, 1.5, z0]]], ['#d8674f', '#e3b548', '#5a8fc4', '#7fb06a', '#a878b4', '#e3b548'][k])
  if (z0 === z1) span('Game boxes', x0, 1.02, x1, 1.5, 0, z0 - .003, '#8c6a4c', { top: true })
  else wedge('Game boxes', x0, 1.02, z0, x1, 1.5, z1, '#8c6a4c')
}

span('Dice box', 4.16, 1.5, 4.62, 1.58, 0, .08, red)

// The first card ramp: off the end of the shuffleboard, over the pool table's cushion.
ramp('ramp', [4.2, .72, high], [4.52, .72, .86], .5, '#f4f0e6', { noRecover: true })
span('Card box', 4.2, .5, 4.52, .94, high - .1, .1, red, { solid: false })

// ---- 2: the pool table. Its pockets are real holes, with a bottom that counts as a crash.
const pool = { x0: 4.6, y0: .05, x1: 6.95, y1: 1.42, rail: .13, top: .035 }, onPool = { g: 'pool' }
const bed = { x0: pool.x0 + pool.rail, y0: pool.y0 + pool.rail, x1: pool.x1 - pool.rail, y1: pool.y1 - pool.rail }
const pockets = [[bed.x0 + .015, bed.y0 + .015], [bed.x1 - .015, bed.y0 + .015], [bed.x0 + .015, bed.y1 - .015], [bed.x1 - .015, bed.y1 - .015],
  [(bed.x0 + bed.x1) / 2, bed.y0 - .02], [(bed.x0 + bed.x1) / 2, bed.y1 + .02]].map(([x, y]) => [x, y, .06])
surface('bench', pierced(pool.x0, pool.y0, pool.x1, pool.y1, high, pockets), felt, onPool)
span('Pool table', pool.x0, pool.y0, pool.x1, pool.y1, high - .1, .03, '#4b2d1a', { ...onPool, roof: true, solid: false })
// It reaches under the whole bed: a car that drops in at speed is still moving sideways.
surface('pit', [flat(pool.x0, pool.y0, pool.x1, pool.y1, high - .068)], black, { ...onPool, noRecover: true })
{
  // Cushions stop short of each pocket. Cars can stand on top of them: that is where a slow jump ends.
  const gap = .075, mid = (bed.x0 + bed.x1) / 2, cushion = (x0, y0, x1, y1) => {
    span('Cushion', x0, y0, x1, y1, high, pool.top - .002, '#5a341d', { ...onPool, top: true })
    surface('bench', [flat(x0, y0, x1, y1, high + pool.top)], '#6b4125', { ...onPool, noRecover: true })
  }
  for (const [y0, y1] of [[pool.y0, bed.y0], [bed.y1, pool.y1]]) { cushion(bed.x0 + gap, y0, mid - gap, y1); cushion(mid + gap, y0, bed.x1 - gap, y1) }
  for (const [x0, x1] of [[pool.x0, bed.x0], [bed.x1, pool.x1]]) cushion(x0, bed.y0 + gap, x1, bed.y1 - gap)
  // The wooden corners and the outside of the middle pockets keep cars from driving out through them.
  for (const [x, y] of pockets.slice(0, 4)) {
    const [sx, sy] = [x < mid ? -1 : 1, y < .7 ? -1 : 1]
    box('Pocket corner', x + sx * .11, y + sy * .0, high, .06, .3, .035, '#4b2d1a', onPool)
    box('Pocket corner', x, y + sy * .11, high, .3, .06, .035, '#4b2d1a', onPool)
  }
  for (const [x, y] of pockets.slice(4)) box('Pocket corner', x, y + (y < .7 ? -.08 : .08), high, .16, .04, .035, '#4b2d1a', onPool)
}
// The rack and the ball box close the straight way across; the road goes round behind them.
box('Triangle rack', 5.62, .81, high, .3, .26, .05, '#c98b3d', { ...onPool, solid: false })
{ // Cars hit its three sides and its rounded corners, not the box round it.
  const { k, n, c, g, ...rack } = shapes.at(-1)
  colliders.push({ name: n, ...rack, outline: [[.118, .13], [-.118, .13], [-.15, .112], [-.148, .092], [-.016, -.13], [.016, -.13], [.148, .092], [.15, .112]].map(([x, y]) => [r2(x * metre), r2(y * metre)]) })
}
box('Ball box', 5.62, 1.12, high, .22, .3, .09, blue, onPool)
box('Chalk', 5.62, .635, high, .03, .03, .03, '#4fb0e0', onPool)
// Cubes of chalk between the road and the middle pocket beside it, closer together than a car is wide.
const [guarded] = pockets.slice(4), guards = [-.062, 0, .062].map(d => [guarded[0] + d, .2255])
for (const [x, y] of guards) box('Chalk', x, y, high, .03, .03, .03, '#4fb0e0', onPool)
for (const [x, y] of [[4.85, .2], [6.72, .2], [4.97, 1.34], [6.72, 1.34]]) box('Pool table leg', x, y, 0, .1, .1, high - .1, '#4b2d1a', onPool)
// Out over the far cushion on a card ramp, and down another to the second jump.
ramp('ramp', [6.5, 1.1, high], [6.5, 1.29, high + pool.top + .004], .46, '#f4f0e6', { ...onPool, noRecover: true })
ramp('ramp', [6.5, 1.29, high + pool.top + .004], [6.5, 1.42, high + pool.top + .004], .46, '#f4f0e6', { ...onPool, noRecover: true })
ramp('ramp', [6.5, 1.42, high + pool.top + .004], [6.5, 1.95, .62], .42, '#d9564a', { g: 'cards', noRecover: true })
box('Card ramp', 6.5, 1.68, .6, .42, .5, .01, '#a83c32', { g: 'cards', roof: true, solid: false })

// ---- 3: the property game on its low table.
const estate = { x0: 5.2, y0: 1.95, x1: 6.85, y1: 3.55 }, onEstate = { g: 'estate' }
surface('bench', [flat(estate.x0, estate.y0, estate.x1, estate.y1, property)], '#cfe0c4', onEstate)
span('Property table', estate.x0, estate.y0, estate.x1, estate.y1, property - .035, .03, wood, { ...onEstate, roof: true, solid: false })
for (const [x, y] of [[5.26, 2.0], [6.79, 2.0], [5.26, 3.49], [6.79, 3.49]]) box('Property table leg', x, y, 0, .06, .06, property - .035, '#8d6640', onEstate)
// What fills the middle of the board, so that the only way is round it: gaps between them are narrower than a car.
box('Game box lid', 6.025, 2.24, property, .56, .5, .09, plum, onEstate)
box('Bank tray', 6.025, 2.6, property, .56, .17, .05, cream, onEstate)
for (const [x, y, w, c] of [[5.83, 2.75, .13, red], [5.985, 2.76, .11, red], [6.11, 2.75, .09, green], [6.23, 2.76, .11, green]]) box(c === red ? 'Hotel' : 'House', x, y, property, w, .09, .1, c, onEstate)
for (const [x, y, w, c] of [[5.81, 2.92, .1, green], [5.93, 2.93, .1, green], [6.06, 2.91, .11, red], [6.2, 2.93, .13, red]]) box(c === red ? 'Hotel' : 'House', x, y, property, w, .12, .08, c, onEstate)
// Houses along the outside of the board, where a square has been built on; the corners are bare.
for (const [x, y, c] of [[6.76, 2.55, green], [6.76, 2.78, red], [5.8, 3.47, green], [6.1, 3.47, green], [5.29, 2.75, red], [5.29, 2.98, green]]) box(c === red ? 'Hotel' : 'House', x, y, property, .07, .07, .06, c, onEstate)

// ---- 4: the bridge of wooden blocks.
// Fourteen rows of blocks, each a left and a right half. In three pairs of rows one half is loose, a different one each race
// (src/games/hazards.ts); the game lays those rows itself, so they are left out here.
const bridge = { x0: 3.66, x1: estate.x0, y0: 2.02, y1: 2.38, cell: .11, loose: [[11, 12], [7, 8], [3, 4]] }
for (let k = 0; k < 14; k++) {
  if (bridge.loose.flat().includes(k)) continue
  const x0 = bridge.x0 + k * bridge.cell, x1 = x0 + bridge.cell
  surface('bridge', [flat(x0, bridge.y0, x1, bridge.y1, property)], '#d8b37c', { g: 'bridge', noRecover: true })
  span('Block bridge', x0, bridge.y0, x1, bridge.y1, property - .03, .026, '#c09a62', { g: 'bridge', roof: true, solid: false })
  shapes.push({ k: 'sheet', n: 'Block join', g: 'bridge', c: '#7a5930', p: flat(x0, bridge.y0, x0 + .006, bridge.y1, property + .0012).map(([a, b, c]) => [r2(X(a)), r2(Y(b)), r2(Z(c))]) })
}
for (const x of [4.32, 4.76]) box('Bridge pier', x, 2.2, 0, .1, .3, property - .03, '#c09a62', { g: 'bridge' })

// ---- 5: three chessboards, each a step below the last. Off the side is a fall to the floor.
const boardAt = [[2.8, 1.75], [2.35, 2.25], [1.75, 1.9]], side = .88, onChess = { g: 'chess' }
for (const [k, [x, y]] of boardAt.entries()) {
  const z = boards[k], square = side / 8
  surface('bench', [flat(x, y, x + side, y + side, z)], '#e6cfa3', onChess)
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) shapes.push({ k: 'sheet', n: 'Square', g: 'chess', c: '#6b4630', p: flat(x + i * square, y + j * square, x + (i + 1) * square, y + (j + 1) * square, z + .0008).map(([a, b, c]) => [r2(X(a)), r2(Y(b)), r2(Z(c))]) })
  span('Chessboard', x, y, x + side, y + side, z - .034, .032, '#4a2f1f', { ...onChess, solid: false, roof: true })
}
span('Chess table', 2.0, 1.95, 3.45, 2.9, boards[2] - .07, .03, '#5d3c26', { ...onChess, roof: true, solid: false })
for (const [x, y] of [[2.1, 2.05], [3.35, 2.05], [2.6, 2.8], [3.0, 2.8]]) box('Chess table leg', x, y, 0, .07, .07, boards[2] - .07, '#5d3c26', onChess)
const piece = (kind, x, y, k, white) => { const [r, h] = { king: [.036, .17], queen: [.035, .15], rook: [.034, .1], bishop: [.03, .13] }[kind]; can('Chess ' + kind, x, y, boards[k], r, h, white ? '#f0e2c0' : '#2a2320', onChess) }
// A rank along the first board's far edge: nobody jumps straight across to the third.
for (const [i, kind] of ['rook', 'bishop', 'queen', 'king', 'bishop', 'rook'].entries()) piece(kind, 2.85, 1.8 + i * .1, 0, false)
// Pieces to weave between. Each leaves a car's width and more on both sides.
piece('rook', 3.58, 2.52, 0, true); piece('king', 3.16, 2.0, 0, true); piece('bishop', 3.5, 1.96, 0, true)
piece('queen', 2.79, 2.66, 1, false); piece('king', 2.7, 3.06, 1, false); piece('rook', 3.17, 2.98, 1, false)
piece('king', 2.2, 2.56, 2, true); piece('queen', 2.42, 2.02, 2, true); piece('rook', 1.88, 2.6, 2, false); piece('bishop', 2.05, 2.02, 2, false)

// ---- 6: down a folded board to the television.
ramp('ramp', [1.75, 2.32, boards[2]], [.8, 2.32, 0], .36, '#3f6fb0', { noRecover: true })
wedge('Folded board', .8, 2.15, 0, 1.75, 2.49, boards[2], '#2f558a')
for (const [y0, y1] of [[1.8, 2.13], [2.51, 2.85]]) span('Rule book', .82, y0, 1.06, y1, 0, .07, plum)
span('Television stand', .02, 1.7, .36, 3.35, 0, .34, '#33353c')
box('Television', .1, 2.5, .36, .05, 1.4, .8, black, { solid: false })
box('Television picture', .13, 2.5, .4, .01, 1.32, .72, '#3fb7e8', { solid: false })
box('Console', .24, 2.35, .34, .2, .3, .07, '#e9ebef', { solid: false })
{
  // The arcade controller: low enough to drive over, with a slope up at each end.
  const [x0, x1, y0, y1, z] = [.41, .83, 4.42, 4.86, .035], c = '#40434d'
  surface('bench', [flat(x0, y0, x1, y1, z)], c, { noRecover: true })
  ramp('ramp', [.62, y0 - .1, 0], [.62, y0, z], x1 - x0, '#5b5f6c', { noRecover: true })
  ramp('ramp', [.62, y1, z], [.62, y1 + .1, 0], x1 - x0, '#5b5f6c', { noRecover: true })
}

// ---- The marble run: a chute with low sides, but for the outside of its middle bend.
{
  const p = chute.path, n = p.length, edge = (i, s) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    return [p[i][0] - (b[1] - a[1]) / l * s * (p[i][3] ?? chute.half), p[i][1] + (b[0] - a[0]) / l * s * (p[i][3] ?? chute.half), p[i][2]]
  }
  for (let i = 0; i + 1 < n; i++) {
    surface('ramp', [[edge(i, -1), edge(i + 1, -1), edge(i + 1, 1), edge(i, 1)]], '#e8437a', { noRecover: true })
    for (const s of [-1, 1]) {
      if (s === -1 && (i === 5 || i === 6) ) continue
      // Its last piece is open where it meets the road.
      const a = edge(i, s), whole = edge(i + 1, s), b = i === n - 2 ? a.map((v, d) => v + (whole[d] - v) * .78) : whole, cuts = Math.max(1, Math.ceil(Math.abs(a[2] - b[2]) / .02))
      for (let k = 0; k < cuts; k++) {
        const on = t => a.map((v, d) => v + (b[d] - v) * t), [q, r] = [on(k / cuts), on((k + 1) / cuts)], low = Math.min(q[2], r[2])
        box('Marble run side', (q[0] + r[0]) / 2, (q[1] + r[1]) / 2, low - .01, Math.hypot(r[0] - q[0], r[1] - q[1]) + .004, .008, .04 + Math.abs(q[2] - r[2]), '#b52d5c', { heading: r4(Math.atan2(r[1] - q[1], r[0] - q[0])) })
      }
    }
  }
  for (const i of [5, 6]) box('Marble run post', p[i][0], p[i][1], 0, .03, .03, p[i][2] - .012, '#f0c24b')
}

// ---- 7: big soft things in the sweeps.
can('Bean bag', 1.4, 4.35, 0, .3, .3, '#d9743f')
can('Floor cushion', 3.22, 4.62, 0, .36, .14, '#4e87a8')
box('Popcorn bucket', 3.2, 5.35, 0, .18, .18, .24, red, { heading: .4 })
span('Game shelf', 1.6, 5.72, 4.9, 5.88, 0, .22, '#8d6640')
box('Dartboard case', 4.42, 4.05, 0, .16, .9, .12, green, { heading: .06 })

// ---- 8: a table-top air hockey game.
surface('oil', [flat(5.2, 5.0, 6.3, 5.6, hockey)], '#e6f3fa', { grip: .24, noRecover: true })
ramp('ramp', [5.02, 5.3, 0], [5.2, 5.3, hockey], .6, '#9ab4c4', { noRecover: true })
ramp('ramp', [6.3, 5.3, hockey], [6.48, 5.3, 0], .6, '#9ab4c4', { noRecover: true })
for (const y of [4.98, 5.62]) span('Air hockey side', 5.02, y - .025, 6.48, y + .025, 0, .1, '#d5493f')
for (const x of [5.2, 6.286]) span('Air hockey lip', x, 5.005, x + .014, 5.595, hockey, .004, '#2a2d34', { solid: false })

// ---- 9: the marble maze, a wooden tray with holes.
const tray = { x0: 5.25, y0: 3.72, x1: 6.75, y1: 4.84 }
const holes = [[6.27, 4.3], [6.62, 4.66], [6.6, 3.88], [6.12, 4.36], [6.18, 4.77], [5.7, 4.18], [5.74, 4.68], [5.5, 4.19], [5.66, 3.79], [6.06, 4.12]].map(([x, y]) => [x, y, .045])
surface('bench', pierced(tray.x0, tray.y0, tray.x1, tray.y1, maze, holes), '#dcb67f')
surface('pit', [flat(tray.x0, tray.y0, tray.x1, tray.y1, .02)], black, { noRecover: true })
span('Maze tray', tray.x0, tray.y0, tray.x1, tray.y1, 0, .018, '#8a5a32', { solid: false })
{
  const frame = (x0, y0, x1, y1) => span('Maze frame', x0, y0, x1, y1, 0, maze + .045, '#8a5a32')
  frame(tray.x0, tray.y0 - .03, tray.x1, tray.y0); frame(tray.x0, tray.y1, tray.x1, tray.y1 + .03)
  frame(tray.x1, tray.y0 - .03, tray.x1 + .03, 3.94); frame(tray.x1, 4.3, tray.x1 + .03, tray.y1 + .03)
  frame(tray.x0 - .03, tray.y0 - .03, tray.x0, 3.79); frame(tray.x0 - .03, 4.15, tray.x0, tray.y1 + .03)
  const wall = (x0, y0, x1, y1) => span('Maze wall', x0, y0, x1, y1, maze, .045, '#a8713f')
  wall(6.18, tray.y0, 6.2, 4.32); wall(5.6, 4.25, 5.62, tray.y1); wall(5.28, 4.24, 5.62, 4.26)
}
ramp('ramp', [7.1, 4.12, 0], [6.75, 4.12, maze], .34, '#c98b4a', { noRecover: true })
ramp('ramp', [5.25, 3.97, maze], [4.98, 3.97, 0], .34, '#c98b4a', { noRecover: true })

wedge('Maze ramp', 6.75, 3.96, maze, 7.1, 4.28, 0, '#a8713f')
wedge('Maze ramp', 4.98, 3.81, 0, 5.25, 4.13, maze, '#a8713f')
for (const [x0, y0, y1] of [[6.79, 3.66, 3.94], [6.79, 4.3, 4.6], [4.99, 3.52, 3.79], [4.99, 4.15, 4.42]]) span('Marble box', x0, y0, x0 + .22, y1, 0, .13, blue)

// ---- 10: under the tables.
box('Ball return', 5.35, .56, 0, .5, .3, .16, '#5d3c26')
box('Cue case', 6.55, 1.05, 0, .75, .24, .1, dark)
box('Chip case', 5.5, 2.4, 0, .5, .34, .12, '#aeb6bd')
box('Dice tower', 6.55, 2.82, 0, .3, .5, .2, red)

// Things to knock about.
for (const [i, [x, y, z, h]] of [[3.3, 2.05, boards[0], 0], [3.42, 2.56, boards[0], 0], [2.6, 2.98, boards[1], 0], [2.62, 2.62, boards[1], 0], [1.95, 2.24, boards[2], 0]].entries()) knick('Pawn.' + i, x, y, z, .034, .034, .07, i % 2 ? '#2a2320' : '#f0e2c0', h)
for (const [i, [x, y, h]] of [[3.84, 4.72, .3], [3.82, 4.5, .8], [2.4, 4.6, 1.2], [.72, 3.9, .2]].entries()) knick('Domino.' + i, x, y, 0, .06, .03, .014, i % 2 ? '#f5f0e2' : '#26262a', h)
for (const [i, [x, y, z]] of [[2.5, 4.2, 0], [1.2, 5.38, 0], [3.4, 3.7, 0], [6.42, 2.75, property], [4.72, 3.3, 0]].entries()) knick('Checker.' + i, x, y, z, .034, .034, .01, i % 2 ? red : black)
for (const [i, [x, y, z, h]] of [[5.62, 3.3, property, 1.1], [7.3, 1.5, 0, .3]].entries()) knick('Die.' + i, x, y, z, .026, .026, .026, i % 2 ? '#fafafa' : red, h)

// ---------------------------------------------------------------- the middle of the road, every 4 cm
const fine = []
{
  const n = route.length, corners = route.map((b, i) => {
    const a = route[(i + n - 1) % n], c = route[(i + 1) % n], to = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l, l] }
    const into = to(a, b), out = to(b, c), turn = Math.atan2(into[0] * out[1] - into[1] * out[0], into[0] * out[0] + into[1] * out[1])
    const back = Math.min((b[5] ?? .15) * Math.tan(Math.abs(turn) / 2), into[2] * .5, out[2] * .5)
    return { b, into, out, turn, back }
  })
  let width = half
  for (const [i, { b, into, out, turn, back }] of corners.entries()) {
    width = b[4] ?? width
    const next = corners[(i + 1) % n], r = back / Math.tan(Math.abs(turn) / 2 || 1), way = Math.sign(turn), steps = Math.abs(turn) < .02 ? 1 : 14
    const start = [b[0] - into[0] * back, b[1] - into[1] * back], centre = [start[0] - into[1] * way * r, start[1] + into[0] * way * r]
    const push = (x, y, z) => fine.push(Object.assign([X(x), Y(y), Z(z), width * metre], { kind: b[3] }))
    if (steps === 1) push(b[0], b[1], b[2])
    else for (let k = 0; k <= steps; k++) {
      const a = turn * k / steps, dx = start[0] - centre[0], dy = start[1] - centre[1]
      push(centre[0] + dx * Math.cos(a) - dy * Math.sin(a), centre[1] + dx * Math.sin(a) + dy * Math.cos(a), b[2])
    }
    const length = out[2] - back - next.back
    for (let k = 1; k < 12 && length > 0; k++) push(b[0] + out[0] * (back + length * k / 12), b[1] + out[1] * (back + length * k / 12), b[2] + (next.b[2] - b[2]) * k / 12)
  }
}
const triangles = surfaces.filter(s => s.kind !== 'pit').flatMap(s => Array.from({ length: s.tris.length / 9 }, (_, i) => s.tris.slice(i * 9, i * 9 + 9)))
function heights(x, y) {
  return triangles.flatMap(([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
    return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? [] : [u * az + v * bz + (1 - u - v) * cz]
  })
}
/** The surface nearest to height z here: the road follows the furniture, and carries straight on over a gap. */
function settle([x, y, z]) {
  let best = z, off = 60
  for (const h of heights(x, y)) if (Math.abs(h - z) < off || Math.abs(h - z) < 22 && h > best) { off = Math.abs(h - z); best = h }
  return [r2(x), r2(y), r2(best)]
}
const gap = 21.8, total = fine.reduce((sum, p, i) => sum + Math.hypot(p[0] - fine[(i + 1) % fine.length][0], p[1] - fine[(i + 1) % fine.length][1]), 0)
const count = Math.round(total / gap), points = [], edges = [], kinds = []
for (let i = 0, run = 0; i < fine.length && points.length < count; i++) {
  const a = fine[i], b = fine[(i + 1) % fine.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
  while (run <= length && points.length < count) {
    points.push(settle(a.map((v, k) => v + (b[k] - v) * run / length)))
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

// ---------------------------------------------------------------- the edges of the road
const wrap = i => (i % count + count) % count
const along = i => { const a = points[wrap(i - 1)], b = points[wrap(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
const beside = (i, s, off) => { const [dx, dy] = along(i), p = points[wrap(i)]; return [p[0] - dy * s * off, p[1] + dx * s * off] }
const stands = (x, y, z) => heights(x, y).some(h => h < z + 6 && h > z - 14)
/** Is there something solid within `near` units of this spot, at this height? */
const solidNear = (x, y, z, near) => colliders.some(c => {
  if (c.z1 < z + 8 || c.z0 > z + 10) return false
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY)) < near
})
const segment = (x, y, a, b) => { const [ax, ay, bx, by] = [...at(...a), ...at(...b)], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) }
const inChute = (x, y) => chute.path.slice(7).some((b, i) => segment(x, y, chute.path[i + 6], b) < (b[3] ?? chute.half) * metre + 6)
/** On the floor things stand this far behind the tape. */
const runOff = .055 * metre
/** What closes the floor on this side. Beside the arcade controller it stands taller, to stop a car on top of it too. */
const closed = (i, k) => kinds[i][k] === 'H' || kinds[i][k] === 'T' && points[i][2] < 5
const back = [0, 1].map(k => kinds.map((kind, i) => kind[k] === 'T' && points[i][2] < 5 ? runOff : 0))
for (const set of back) for (const way of [1, -1]) for (let n = 0; n < 2 * count; n++) { const i = (way * n + 2 * count) % count; set[i] = Math.min(set[i], set[(i - way + count) % count] + 5) }
const edgeOf = (i, k) => edges[i] + back[k][i]
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i]) || z < 5 && inChute(x, y)
{
  const paints = ['#c8483c', '#e8b83a', '#3f7fbf', '#4f9a63', '#e9e2d3', '#8a5fb0']
  let made = 0
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    const k = s < 0 ? 0 : 1
    if (!closed(i, k)) continue
    for (const long of [110, 84, 56, 30]) {
      const deep = 30, i2 = i + Math.round(long / 2 / gap), [x, y] = beside(i2, s, edgeOf(wrap(i2), k) + deep / 2 + 3), z = points[wrap(i2)][2], [dx, dy] = along(i2)
      if (!closed(wrap(i2), k) || z > 30) continue
      const spots = [-1, -.5, 0, .5, 1].flatMap(a => [-1, 0, 1].map(b => [x + dx * a * long / 2 - dy * b * deep / 2, y + dy * a * long / 2 + dx * b * deep / 2]))
      if (spots.some(([px, py]) => !stands(px, py, 0) || onRoad(px, py, z) || solidNear(px, py, 0, 4))) continue
      const item = { x: r2(x), y: r2(y), z0: 0, z1: Math.max([26, 38, 32, 46][made % 4], z > 5 ? 38 : 0), halfX: long / 2, halfY: deep / 2, heading: r2(Math.atan2(dy, dx)) }
      shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length] })
      colliders.push({ name: 'Edge block', ...item })
      break
    }
  }
  // Close whatever a car could still slip through with smaller ones, pushed up against their neighbours.
  for (const reach of [0, 14, 28]) for (const s of [-1, 1]) for (let i = 0; i < count * 2; i++) {
    const a = wrap(Math.floor(i / 2)), k = s < 0 ? 0 : 1, z = points[a][2]
    if (!closed(a, k) || z > 30) continue
    const deep = 26, [x, y] = i % 2 ? [0, 1].map(d => (beside(a, s, edgeOf(a, k) + deep / 2 + 3 + reach)[d] + beside(a + 1, s, edgeOf(a, k) + deep / 2 + 3 + reach)[d]) / 2) : beside(a, s, edgeOf(a, k) + deep / 2 + 3 + reach)
    if (solidNear(x, y, 0, 12.5) || !stands(x, y, 0)) continue
    const [dx, dy] = along(a), long = 26
    if ([-1, 0, 1].some(p => [-1, 0, 1].some(q => onRoad(x + dx * p * long / 2 - dy * q * deep / 2, y + dy * p * long / 2 + dx * q * deep / 2, 0)))) continue
    const item = { x: r2(x), y: r2(y), z0: 0, z1: Math.max([24, 34, 28][made % 3], z > 5 ? 34 : 0), halfX: long / 2, halfY: deep / 2, heading: r2(Math.atan2(dy, dx)) }
    shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length] })
    colliders.push({ name: 'Edge block', ...item })
  }
  console.log(made, 'edge blocks')
  // Tape needs something flat to stick to: not a hole, a cushion or the edge of the table.
  const holed = (x, y, z) => [...pockets.map(h => [...h, high]), ...holes.map(h => [...h, maze])].some(([hx, hy, r, hz]) => Math.abs(Z(hz) - z) < 8 && Math.hypot(X(hx) - x, Y(hy) - y) < r * metre + 6)
  for (let i = 0; i < count; i++) for (const s of [-1, 1]) {
    const k = s < 0 ? 0 : 1, z = points[i][2], [x, y] = beside(i, s, edges[i] - 3)
    if (kinds[i][k] === 'T' && (!heights(x, y).some(h => Math.abs(h - z) < 2) || holed(x, y, z) || solidNear(x, y, z, 4))) kinds[i] = k ? kinds[i][0] + 'O' : 'O' + kinds[i][1]
  }
  const lengths = { T: 0, O: 0, H: 0, D: 0 }
  for (const s of [-1, 1]) {
    let open = 0, safe = 0
    for (let i = 0; i <= count; i++) {
      const here = wrap(i), kind = kinds[here][s < 0 ? 0 : 1], z = points[here][2], name = `${s < 0 ? 'left' : 'right'} at (${(points[here][0] / metre + room.x / 2).toFixed(2)}, ${(points[here][1] / metre + room.y / 2).toFixed(2)})`
      if (i < count) lengths[kind]++
      // A gap between two solids counts from half a car's width either side of a spot just off the road.
      if (closed(here, s < 0 ? 0 : 1) && !solidNear(...beside(here, s, edgeOf(here, s < 0 ? 0 : 1) + 14), z, 24)) open++
      else { if (open > 1) console.log(`  hard edge open for ${Math.round(open * gap)} units, ending ${name}`); open = 0 }
      if (kind === 'D' && [40, 75, 105].every(off => stands(...beside(here, s, edges[here] + off), z))) safe++
      else { if (safe > 5) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  console.log('edges:', Object.entries(lengths).map(([k, v]) => k + ' ' + Math.round(v / 2 / count * 100) + '%').join(', '))
}

// ---------------------------------------------------------------- the floor that counts as track
const cell = 21.8, rows = [], ground = points.map((p, i) => [...p, edges[i] + half * metre * .45]).filter(p => p[2] < 5)
for (let j = 0; Y(0) + j * cell < Y(room.y); j++) {
  const runs = [0]
  let inside = false
  for (let i = 0; i < Math.ceil(room.x * metre / cell); i++) {
    const x = X(0) + (i + .5) * cell, y = Y(0) + (j + .5) * cell, now = ground.some(p => Math.hypot(p[0] - x, p[1] - y) < p[3])
    if (now !== inside) { runs.push(0); inside = now }
    runs[runs.length - 1]++
  }
  rows.push(runs)
}

// ---------------------------------------------------------------- the hazards: where they are. src/games/hazards.ts has their timing.
const u = v => r2(v * metre), spot = (x, y, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) })
const pad = (x, y, z, w, d) => ({ ...spot(x, y, z), halfX: u(w / 2), halfY: u(d / 2) })
const cueBall = [6.02, 1.17], rackAt = [6.02, .92]
const broken = rollBreak({ bed, pockets, blocks: [[5.47, .66, 5.77, .94], [5.51, .97, 5.73, 1.27], [5.605, .62, 5.635, .65], [6.27, 1.1, 6.73, 1.3], ...guards.map(([x, y]) => [x - .015, y - .015, x + .015, y + .015])], cue: cueBall, rack: rackAt, aim: [-.25, -1], speed: 2.7 })
// Where each of the two dice lands and where it stops, throw after throw: from the player's side of the board, across the corner.
// Lying still they leave a car's width and more between them and on both sides.
const throws = [[[6.60, 3.42, 6.52, 3.08], [6.44, 3.44, 6.40, 3.20]], [[6.70, 3.36, 6.42, 3.10], [6.62, 3.46, 6.53, 3.22]], [[6.36, 3.44, 6.60, 3.14], [6.52, 3.46, 6.45, 3.30]]]
const dominoes = Array.from({ length: 13 }, (_, k) => {
  const i = 582 + Math.round(k * 1.6), [x, y] = beside(i, -1, 112), [dx, dy] = along(i)
  // `heading` is the way it falls: in over the road.
  return { x: r2(x), y: r2(y), heading: r4(Math.atan2(dx, -dy)) }
})
const hazards = {
  pool: { z: r2(Z(high)), radius: u(ballRadius), every: broken.every, balls: broken.paths.map(({ path, sunk }) => ({ sunk, path: path.map(([x, y]) => at(x, y)) })), aim: r4(Math.atan2(-1, -.25)),
    bed: pad((pool.x0 + pool.x1) / 2, (pool.y0 + pool.y1) / 2, high, pool.x1 - pool.x0, pool.y1 - pool.y0), back: spot(5.07, .66, high), triangle: { x: r2(X(5.62)), y: r2(Y(.7355)), r: r2(.0289 * metre) } },
  dice: { z: r2(Z(property)), half: u(.018), throws: throws.map(pair => pair.map(([x0, y0, x1, y1]) => ({ from: at(x0, y0), to: at(x1, y1) }))) },
  // It keeps to the left of the road: the right of it is always clear.
  top: { ...spot(3.26, 2.315, boards[0]), radius: u(.038), high: u(.08), sweep: u(.05), loop: u(.025) },
  buttons: [[.52, 4.5, 0], [.72, 4.58, 1], [.52, 4.7, 0], [.72, 4.78, 1]].map(([x, y, set]) => ({ ...spot(x, y, .035), radius: u(.055), set })),
  dominoes: { trigger: pad(3.62, 3.68, 0, .1, .5), half: u(.026), high: u(.112), thick: 5, row: dominoes },
  // The puck runs loose over the whole table, from side to side and end to end; the air under it holds cars up too.
  puck: { ...spot(5.75, 5.3, hockey), radius: u(.045), swingX: u(.49), swingY: u(.245), halfX: u(.55), halfY: u(.3) },
  bridge: { x0: r2(X(bridge.x0)), y0: r2(Y(bridge.y0)), y1: r2(Y(bridge.y1)), z: r2(Z(property)), cell: u(bridge.cell), loose: bridge.loose },
}

const zone = (name, x, y, w, d, z0, z1) => ({ name, x: r2(X(x)), y: r2(Y(y)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
const gate = (label, x, y, z, either = 160) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: either })
const track = {
  id: 'games-room', name: 'Games Room', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(1.35)), y: r2(Y(.72)), z: r2(Z(high)), heading: 0 },
  gates: [gate('the pool table', 5.75, .43, high), gate('the dice corner', 6.5, 3.0, property), gate('the block bridge', 4.4, 2.2, property), gate('the chessboards', 3.0, 2.72, boards[1]),
    // Past where the marble run joins the road again: either way counts.
    gate('the arcade controller', .62, 4.6, .035), gate('the first sweep', 2.35, 4.45, 0), gate('the second sweep', 3.95, 4.45, 0), gate('the air hockey table', 5.8, 5.3, hockey), gate('the marble maze', 6.15, 4.58, maze),
    gate('the property table', 5.5, 2.85, 0), gate('the pool table legs', 7.22, 1.4, 0), gate('the ball return', 5.9, .8, 0), gate('the game boxes', 2.6, 1.26, .4)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Pool landing', 4.75, .72, .4, 1.2, .7, 1), zone('Property landing', 6.5, 2.15, .4, .5, .4, .7)],
  area: { x: r2(X(0)), y: r2(Y(0)), cell, rows },
  toSun: [.22, .58, -.78], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
writeFileSync(new URL('../../src/assets/games/games-track.json', import.meta.url), JSON.stringify({ track, edges, kinds, hazards, chute: { path: chute.path.map(([x, y, z]) => [...at(x, y), r2(Z(z))]), half: r2(chute.half * metre) },
  holes: [...pockets.map(h => [...h, high]), ...holes.map(h => [...h, maze])].map(([x, y, r, z]) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), radius: r2(r * metre) })), shapes }) + '\n')
console.log(`lap ${(total / metre).toFixed(1)} m; ${points.length} points, ${shapes.length} shapes, ${colliders.length} colliders`)

// Anything solid, or a hole, standing in the road? `least` is what is left between it and the middle.
const least = 13
for (const c of colliders) {
  const near = points.reduce((best, p, i) => {
    if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) return best
    const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = p[0] - c.x, dy = p[1] - c.y
    const away = c.outline ? Math.hypot(dx, dy) - c.halfX : Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
    return away < best[0] ? [away, i] : best
  }, [Infinity, 0])
  if (near[0] < edges[near[1]] - 25) console.log(`  ${c.name} is ${Math.round(near[0])} units from the middle of the road at (${(points[near[1]][0] / metre + room.x / 2).toFixed(2)}, ${(points[near[1]][1] / metre + room.y / 2).toFixed(2)})${near[0] < least ? '  IN THE WAY' : ''}`)
}
