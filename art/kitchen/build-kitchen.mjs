// The Kitchen track (grey-box): writes src/assets/kitchen/kitchen-track.json, everything the game needs to drive and draw it.
// Run: node art/kitchen/build-kitchen.mjs
//
// Everything here is in metres: x to the right, y from the back wall towards the player, z up. The game's unit is 1/545 m.
import { writeFileSync } from 'node:fs'

const metre = 545, room = { x: 8.2, y: 5 }
const r2 = v => Math.round(v * 100) / 100
const X = x => (x - room.x / 2) * metre, Y = y => (y - room.y / 2) * metre, Z = z => z * metre

/** Heights: worktops and trolley, the table, its drawer, the dishwasher's rack, and in the fridge the shelf with the road on it and the one
 *  along its back. */
const top = .9, table = .74, drawer = .62, rack = .6, middle = 1.09, shelf = 1.3
/** How much of their grip tyres find on the fridge's frosty shelf. */
const frozen = .5
const half = .17, broad = .22, thin = .15

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right: H hard objects (rows of blocks fill what the furniture leaves open), D a drop,
// O open: more of the same top to drive on, which gets tape along it; but for the hob, where the flames are the edge. `taped`, below,
// and `walled` put tape or the wall in place of other edges. `w` is the road's half width from there on.
const route = [
  // 1 The long straight on the worktop. 2 The hob, round its pans. 3 The spoon jump over the roasting tin.
  [2.3, .35, top, 'HD', broad], [5.1, .35, top, 'HO', half, .3], [5.5, .24, top, 'HO', half, .3], [5.85, .46, top, 'OD', half, .3], [6.2, .35, top, 'HD', half, .3],
  [6.5, .35, top, 'HD'], [6.73, .35, .98, 'HD'], [7.06, .35, top, 'HD'],
  // 4 Round the corner and over the sink on a rack. 5 Down on to the dishwasher's rack and the ironing board.
  [7.85, .35, top, 'HD', half, .3], [7.85, 1.13, top, 'DD', thin], [7.85, 1.97, top, 'HD', half], [7.85, 3.5, top, 'HO', half, .22], [7.52, 3.5, top, 'OO'], [7.26, 3.5, .8, 'HH'], [7.2, 3.5, rack, 'HH'],
  [6.9, 3.5, rack, 'DD', half, .25], [6.1, 4.133, .2, 'HH'], [5.7, 4.45, 0, 'HH', half, .3],
  // 6 The floor: sweeps along the front of the room.
  [3.6, 4.55, 0, 'HH', broad, .45], [3.15, 3.88, 0, 'HH', broad, .35], [2.4, 3.88, 0, 'HH', broad, .35], [1.95, 4.6, 0, 'HH', half, .35], [.72, 4.6, 0, 'HH', half, .25], [.72, 3.98, 0, 'HH', half, .22], [1.51, 3.98, 0, 'HH', half, .22],
  // 7 Under the board bridge and the table, and along the aisle.
  [1.51, 1.7, 0, 'HH', half, .25], [2.6, 1.7, 0, 'HH', half, .25], [2.6, 2.75, 0, 'HH', half, .25], [3.47, 2.75, 0, 'HH', half, .25], [3.47, 1.2, 0, 'HH', broad, .25], [4.75, 1.2, 0, 'HH', broad, .4], [5.35, 1.6, 0, 'HH', broad, .4], [7.15, 1.6, 0, 'HH', half, .3],
  // 8 Up the table leaf and through the cutlery drawer.
  [7.15, 2.75, 0, 'HH', half, .22], [6.85, 2.75, 0, 'HH'], [6.2, 2.75, .18, 'DD'], [4.27, 2.75, drawer, 'HH'], [4.06, 2.75, drawer, 'HH'], [3.79, 2.75, table, 'OO'],
  // 9 The table: there, back and there again. 10 The board bridge to the left worktop.
  [3.55, 2.75, table, 'HD', half, .16], [3.55, 2.28, table, 'HD', half, .19], [2.0, 2.28, table, 'OD', half, .19], [2.0, 2.75, table, 'HH', half, .19], [3.1, 2.75, table, 'HO', half, .19], [3.1, 3.22, table, 'DH', half, .19],
  [1.8, 3.24, table, 'DD'], [1.28, 3.28, top, 'HD'], [.3, 3.28, top, 'HH', half, .25], [.3, 2.45, top, 'HO'],
  // 11 Up the bread board into the fridge: once round the milk, and down the cheese to the trolley. The way out is in sight from the way in.
  [.3, 2.15, top, 'DD'], [.36, 1.08, middle, 'OO'], [.36, .28, middle, 'OO', half, .24], [.87, .28, middle, 'OO', half, .24], [.87, .44, middle, 'OH'], [.87, .88, top, 'OO'],
  // 12 Round the trolley and back on to the worktop.
  [.87, 1.1, top, 'OD', half, .19], [1.46, 1.07, top, 'OD', half, .28], [1.76, .35, top, 'HD', half, .28],
]
/** Where the edge is tape, as on Home Office: from one spot to another, on a driver's left (-1) or right (1). A car may cross it. On the
 *  floor it runs along the outside of bends, and there is a gate between any two stretches that open on the same bit of floor, so that
 *  whoever cuts across to a later one is put back (src/garage/route-recovery.ts). */
const taped = [
  // On the worktops, only round their bends.
  [-1, [1.6, .75, top], [2.2, .35, top]], [-1, [7.45, .35, top], [7.85, 1, top]], [-1, [.62, 3.28, top], [.3, 2.85, top]],
  [-1, [5.35, 4.46, 0], [3.7, 4.55, 0]], [1, [5.2, 4.47, 0], [3.95, 4.54, 0]], [-1, [1.75, 4.6, 0], [.85, 3.98, 0]], [-1, [1.52, 1.9, 0], [2.5, 1.75, 0]],
  [1, [2.85, 2.75, 0], [3.47, 1.8, 0]], [-1, [3.75, 1.2, 0], [6.9, 1.62, 0]],
  // Where there is only open floor beyond: round the top of the shopping, inside the long run by the board, and along the aisle.
  [1, [3.35, 4.16, 0], [2.35, 3.98, 0]], [1, [1.51, 3.55, 0], [2.4, 1.72, 0]], [1, [5.1, 1.5, 0], [6.6, 1.62, 0]],
]
/** The worktops are wide enough to be the road by themselves: along these there is only the wall behind, or whatever else is
 *  there: the toaster beside the bread board, the fridge's doorway, and the lemon at the end of the milk. */
const walled = [[-1, [1.6, .75, top], [4.95, .35, top]], [-1, [7.3, .35, top], [7.85, 1.05, top]], [-1, [7.85, 2.05, top], [7.85, 3.3, top]], [-1, [1.1, 3.28, top], [.3, 2.5, top]],
  [1, [.3, 2.45, top], [.3, 2.17, top]], [-1, [.87, .5, 1.06], [.96, 1.11, top]], [1, [.66, .28, middle], [.87, .43, middle]]]
/** A few things left out on the worktops, pushed back against the wall: middle, how long, and whether they stand along the right wall. */
const leftOut = [[2.62, .045, 110], [2.80, .045, 30], [4.22, .045, 84], [7.86, .045, 84], [8.155, .3, 56, true], [8.155, 2.42, 84, true], [8.155, 3.3, 56, true]]
/** The toast shortcut: up a cheese ramp on to the toaster, and down two forks to the trolley, past the fridge. The forks point the way the
 *  road goes there, so that whoever comes off them is already on it. */
const forks = [[.8833, 2.15, 1.28], [1.2, 1.2, .98]]
const shortcut = { half: .09, path: [[.75, 3.22, top], [.75, 3.12, top], [.75, 2.7, 1.08], [.75, 2.5, 1.08], ...forks, [1.36, .72, top]] }

// ---------------------------------------------------------------- what cars drive on
const driveOver = new Set()
const surfaces = [], shapes = [], colliders = [], loose = []
/** Faces to drive on, drawn exactly where they are. */
function surface(kind, faces, c, { grip = 1, noRecover = false, g, paint } = {}) {
  let group = surfaces.find(s => s.kind === kind && s.grip === grip && s.noRecover === noRecover)
  if (!group) surfaces.push(group = { kind, grip, noRecover, ...paint && { paint }, tris: [] })
  for (const face of faces) {
    const p = face.map(([x, y, z]) => [r2(X(x)), r2(Y(y)), r2(Z(z))])
    for (let i = 1; i + 1 < p.length; i++) group.tris.push(...p[0], ...p[i], ...p[i + 1])
    shapes.push({ k: 'sheet', n: kind, p, c, g })
  }
}
/** A puddle lying a hair above whatever it is on. */
function puddle(kind, x, y, z, rx, ry, c, more) {
  surface(kind, [Array.from({ length: 20 }, (_, i) => {
    const a = i * Math.PI / 10, wobble = 1 + .08 * Math.sin(3 * a + x) + .05 * Math.sin(5 * a)
    return [x + rx * wobble * Math.cos(a), y + ry * wobble * Math.sin(a), z + .0005]
  })], c, more)
}
const knick = (name, x, y, z, w, d, h, c, heading = 0, more = {}) =>
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c, ...more })
const flat = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]
/** A box: its middle and its sizes. Cars hit it unless `solid` is false; `top` marks one whose top they drive on. */
function box(name, x, y, z, w, d, h, c, { heading = 0, g, roof, solid = true, top: driven = false } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading }
  shapes.push({ k: 'box', n: name, ...item, c, g, roof })
  if (solid) colliders.push({ name, ...item, z1: r2(item.z1 - (driven ? 8 : 0)) })
  if (driven) driveOver.add(name)
}
const span = (name, x0, y0, x1, y1, z, h, c, more) => box(name, (x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, h, c, more)
function can(name, x, y, z, radius, h, c, { g, solid = true } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g })
  const outline = Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))])
  if (solid) colliders.push({ name, ...item, outline })
}
/** A straight ramp between two spots: a sloping face `wide` metres across. */
function ramp(from, to, wide, c, more = {}) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]), nx = -(to[1] - from[1]) / l * wide / 2, ny = (to[0] - from[0]) / l * wide / 2
  surface('ramp', [[[from[0] - nx, from[1] - ny, from[2]], [to[0] - nx, to[1] - ny, to[2]], [to[0] + nx, to[1] + ny, to[2]], [from[0] + nx, from[1] + ny, from[2]]]], c, { noRecover: true, ...more })
}
/** Solid slices under a ramp, so that nobody drives in beneath it. They reach from `base` up to just under the slope. */
function propped(name, from, to, wide, base, c, more) {
  const slices = Math.max(3, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / .06)), on = t => from.map((v, i) => v + (to[i] - v) * t)
  for (let i = 0; i < slices; i++) {
    const a = on(i / slices), b = on((i + 1) / slices), low = Math.min(a[2], b[2]) - .004
    if (low - base > .014) box(name, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, base, Math.hypot(b[0] - a[0], b[1] - a[1]) + .002, wide - .01, low - base, c,
      { heading: Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 1e4) / 1e4, solid: false, ...more })
  }
  filled(name, from, to, more?.wide ?? wide, base)
}
/** What cars hit under a ramp, as wide as the ramp itself. */
function filled(name, from, to, wide, base) {
  // It is cut much finer than what is drawn, and reaches as close under the slope as the nose of a car on it allows: a side with a hole at
  // its low end lets one in beneath. Lower than 14 units the slope itself stops a car (noHeadroom in garage-physics.ts).
  const on = t => from.map((v, i) => v + (to[i] - v) * t), long = Math.hypot(to[0] - from[0], to[1] - from[1]), fine = Math.ceil(long / .02), under = 23 * Math.abs(to[2] - from[2]) / long
  for (let i = 0; i < fine; i++) {
    const a = on(i / fine), b = on((i + 1) / fine), z1 = Z(Math.min(a[2], b[2])) - under
    if (z1 - Z(base) > 2) colliders.push({ name, x: r2(X((a[0] + b[0]) / 2)), y: r2(Y((a[1] + b[1]) / 2)), z0: r2(Z(base)), z1: r2(z1), halfX: r2((long / fine + .002) * metre / 2), halfY: r2((wide - .002) * metre / 2),
      heading: Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 1e4) / 1e4 })
  }
  driveOver.add(name)
}

const cream = '#efe6d2', wood = '#b98a5a', dark = '#2b2f38', steel = '#b4bcc3', red = '#c8483c', green = '#4f9a63', blue = '#3f7fbf', yellow = '#e8b83a', stone = '#d9d3c7', cabinet = '#6f8b87', ice = '#dff1fb', cheese = '#f2c24c'

// The room.
surface('floor', [flat(0, 0, room.x, room.y, 0)], '#b9a68d')
// The fridge stands in a niche in the back wall.
span('Wall.back', 1.15, -.06, room.x + .1, 0, 0, 1.5, '#d8d4c6')
box('Wall.left', -.03, room.y / 2, 0, .06, room.y + .2, 1.5, '#cdc9ba')
colliders.push({ name: 'Wall.right', x: X(room.x) + 16, y: 0, halfX: 16, halfY: 1700, heading: 0, z0: 0, z1: 900 }, { name: 'Wall.front', x: 0, y: Y(room.y) + 16, halfX: 2300, halfY: 16, heading: 0, z0: 0, z1: 900 })
box('Skirting', room.x + .02, room.y / 2, 0, .04, room.y, .06, cream, { solid: false })
box('Skirting', room.x / 2, room.y + .02, 0, room.x, .04, .06, cream, { solid: false })

// ---- The worktop along the back wall: the straight, the hob, and the jump.
surface('bench', [flat(1.15, 0, 7.5, .7, top)], stone)
span('Back cupboards', 1.15, 0, 7.5, .67, 0, top - .004, cabinet, { top: true })
box('Hob', 5.82, .355, top, 1.25, .67, .001, dark, { solid: false })
// Each pan stands on an iron grate that reaches a little past it. Cars go round both; the fire reaches further still.
const grate = .022
for (const [name, x, y, r, h, c] of [['Stock pot', 5.5, .545, .115, .15, steel], ['Saucepan', 5.87, .145, .115, .1, red], ['Frying pan', 6.24, .59, .075, .05, '#3a3a40']]) {
  can('Grate', x, y, top, r + .022, grate, '#3a3a40')
  can(name, x, y, top + grate, r, h, c)
}
span('Extractor hood', 5.7, 0, 7, .5, 1.6, .16, steel, { g: 'hood', roof: true, solid: false })
span('Extractor duct', 6.2, 0, 6.45, .22, 1.76, .3, steel, { g: 'hood', solid: false })
ramp([6.48, .35, top], [6.73, .35, .985], .38, wood)
propped('Serving board', [6.48, .35, top], [6.73, .35, .985], .38, top, '#94683c')
// Between the board, the tin and the wall there was just room to get wedged.
span('Spice rack', 6.44, .004, 6.73, .156, top, .1, wood)
span('Spice rack', 6.732, .004, 7.05, .078, top, .1, wood)
// Round jars at its ends, for a car to slide off.
can('Pasta jar', 6.44, .08, top, .076, .2, cream)
can('Pasta jar', 7.05, .041, top, .037, .12, cream)
surface('plates', [flat(6.73, .1, 7.04, .6, top + .004)], '#8d959e', { noRecover: true })
for (const [y0, y1] of [[.08, .1], [.6, .62]]) span('Roasting tin', 6.73, y0, 7.05, y1, top, .045, steel)

// ---- Along the right wall: the corner, the sink, and the dishwasher at the end.
const sink = { x0: 7.57, x1: 8.13, y0: 1.15, y1: 1.95 }, right = { g: 'right' }
surface('bench', [flat(7.5, 0, 8.2, sink.y0, top), flat(7.5, sink.y1, 8.2, 3.85, top), flat(7.5, sink.y0, sink.x0, sink.y1, top), flat(sink.x1, sink.y0, 8.2, sink.y1, top)], stone, right)
surface('pit', [flat(sink.x0, sink.y0, sink.x1, sink.y1, .76)], '#8fc0d0', { ...right, noRecover: true })
surface('bridge', [flat(7.85 - thin - .01, sink.y0, 7.85 + thin + .01, sink.y1, top)], steel, { ...right, noRecover: true })
// The basin's sides are solid below the worktop, or a car that falls in fast would go on through them and down to the floor.
for (const [x0, y0, x1, y1] of [[sink.x0 - .12, sink.y0 - .12, sink.x0, sink.y1 + .12], [sink.x1, sink.y0 - .12, sink.x1 + .12, sink.y1 + .12], [sink.x0, sink.y0 - .12, sink.x1, sink.y0], [sink.x0, sink.y1, sink.x1, sink.y1 + .12]])
  colliders.push({ name: 'Basin side', x: r2(X((x0 + x1) / 2)), y: r2(Y((y0 + y1) / 2)), z0: r2(Z(.6)), z1: r2(Z(top) - 8), halfX: r2((x1 - x0) * metre / 2), halfY: r2((y1 - y0) * metre / 2), heading: 0 })
span('Right cupboards', 7.5, .67, 8.2, 3.85, 0, .74, cabinet, { ...right, roof: true })
span('Worktop edge', 7.5, .67, 7.54, 3.85, .74, top - .74 - .004, cabinet, { ...right, top: true, roof: true })
span('Worktop edge', 7.5, 3.81, 8.2, 3.85, .74, top - .74 - .004, cabinet, { ...right, top: true })
box('Tap', 8.165, 1.55, top, .05, .05, .25, steel, right)

surface('bench', [flat(6.8, 3.2, 7.5, 3.8, rack)], '#c3cad0', { g: 'rack' })
span('Dishwasher rack', 6.8, 3.2, 7.5, 3.8, rack - .1, .096, '#9aa4ac', { g: 'rack', top: true, roof: true })
span('Dishwasher door', 6.7, 3.2, 7.5, 3.8, .1, .04, steel, { g: 'rack' })
for (const [y0, y1] of [[3.2, 3.3], [3.7, 3.8]]) span('Plates', 7.02, y0, 7.25, y1, rack, .17, cream, { g: 'rack' })
// Dinner plates stand close beside the ramp, as high as it: nothing fits in between.
for (const [y0, y1] of [[3.2, 3.308], [3.692, 3.8]]) span('Plates', 7.26, y0, 7.5, y1, rack, .285, cream, { g: 'rack' })
ramp([7.52, 3.5, top], [7.26, 3.5, .8], .38, wood, { g: 'rack' })
span('Cutlery basket', 7.275, 3.315, 7.5, 3.685, rack, .16, '#8d99a2', { g: 'rack' })
ramp([6.92, 3.484, rack + .002], [5.7, 4.45, 0], .38, '#7fa3c7', { g: 'ironing' })
propped('Ironing board', [6.35, 3.935, .32], [5.7, 4.45, 0], .3, 0, '#5d7f9f', { g: 'ironing', wide: .38 })
span('Chair', 6.35, 3.7, 6.6, 3.95, 0, .3, wood, { g: 'ironing', heading: 0 })

// ---- The table, with its cutlery drawer pulled out and a table leaf leaning up to it.
const onTable = { g: 'table' }, t = { x0: 1.75, x1: 3.8, y0: 2.05, y1: 3.45 }
surface('bench', [flat(t.x0, t.y0, t.x1, t.y1, table)], '#c99a62', onTable)
span('Table', t.x0, t.y0, t.x1, t.y1, table - .04, .036, '#a97b48', { ...onTable, roof: true, solid: false })
for (const [x, y] of [[1.8, 2.1], [3.75, 2.1], [1.8, 3.4], [3.75, 3.4]]) box('Table leg', x, y, 0, .06, .06, table - .04, '#8d6640', onTable)
surface('drawer', [flat(t.x1 - .02, 2.45, 4.3, 3.05, drawer)], '#e3c591', onTable)
span('Drawer', t.x1, 2.45, 4.3, 3.05, drawer - .04, .036, '#c9a572', { ...onTable, roof: true, top: true })
for (const [y0, y1] of [[2.43, 2.56], [2.94, 3.07]]) span('Cutlery tray', t.x1 + .01, y0, 4.3, y1, drawer, .07, '#d8b98c', onTable)
ramp([4.06, 2.75, drawer], [3.79, 2.75, table + .001], .38, wood, onTable)
filled('Drawer ramp', [4.06, 2.75, drawer], [3.79, 2.75, table], .38, drawer)
ramp([6.85, 2.75, 0], [4.27, 2.75, drawer + .002], .36, '#c08a4e', { g: 'leaf', noRecover: false })
propped('Table leaf', [6.85, 2.75, 0], [5.3, 2.75, .372], .3, 0, '#94683c', { g: 'leaf', wide: .36 })

// ---- The board bridge, and the worktop along the left wall.
ramp([1.8, 3.24, table + .002], [1.28, 3.28, top], .38, '#e0b87c', { g: 'board' })
span('Board bridge', 1.34, 3.09, 1.75, 3.44, .72, .02, '#c99a5e', { g: 'board', roof: true, solid: false })
surface('bench', [flat(0, 1.95, 1, 3.6, top), flat(1, 2.95, 1.3, 3.6, top)], stone)
span('Left cupboards', 0, 1.95, .98, 3.6, 0, top - .004, cabinet, { top: true })
span('Left cupboards', .98, 2.97, 1.28, 3.6, 0, top - .004, cabinet, { top: true })
can('Kettle', .075, 2.78, top, .07, .2, steel)

// ---- The toaster, its cheese ramp, and the forks. The toast throws a car from the one to the other.
ramp([.75, 3.12, top], [.75, 2.7, 1.08], .2, cheese)
propped('Cheese', [.75, 3.12, top], [.75, 2.7, 1.08], .2, top, '#d9a934')
surface('bench', [flat(.65, 2.4, .85, 2.7, 1.08)], steel, { noRecover: true })
span('Toaster', .65, 2.4, .85, 2.7, top, .176, '#8e2f2a', { top: true })
{
  const [a, b] = forks, long = Math.hypot(b[0] - a[0], b[1] - a[1])
  ramp(a, b, shortcut.half * 2, steel, { g: 'forks' })
  box('Forks', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 - .02, .18, long, .01, '#8b949c', { g: 'forks', roof: true, solid: false, heading: Math.round(Math.atan2(b[0] - a[0], a[1] - b[1]) * 1e4) / 1e4 })
}

// ---- The fridge. What is behind a car stays in sight, so that it always looks like the inside of one: its back, its left side and
// the open door. Only its right side and roof turn to clear glass, from before a car goes in.
const shell = { g: 'fridge' }, upper = { g: 'shelf' }, lower = { g: 'middle' }, deep = -.2
span('Fridge', .08, deep, 1.15, .72, 0, .86, '#eceff0')
span('Fridge side', .08, deep, .14, .72, .86, 1.04, '#eceff0')
span('Fridge side', 1.09, deep, 1.15, .72, .86, 1.04, '#eceff0', shell)
span('Fridge back', .14, deep, 1.09, deep + .05, .86, 1.04, ice)
span('Fridge roof', .08, deep, 1.15, .72, 1.86, .04, '#eceff0', { ...shell, roof: true })
span('Fridge door', .04, .72, .11, 1.72, .1, 1.76, '#eceff0')
// Food stands along the back, on a car's left: frozen things on the road's own shelf, and what a fridge keeps on a narrow one above it, which
// hides none of the road.
for (const [name, x0, x1, h] of [['Juice', .16, .265, .2], ['Leftovers', .28, .45, .075], ['Pickles', .465, .545, .125], ['Strawberries', .56, .73, .07], ['Jam', .745, .825, .1], ['Blue bowl', .84, .97, .07], ['Yoghurt', .99, 1.07, .07]])
  span(name, x0, -.03 - Math.min(.115, x1 - x0), x1, -.03, shelf, h, '#d8e4e8', { ...upper, solid: false })
span('Top shelf', .14, deep + .05, 1.09, -.02, shelf - .012, .01, ice, { ...upper, solid: false })
for (const [name, x0, x1, y1, h] of [['Fish fingers', .15, .33, .06, .12], ['Frozen peas', .345, .515, .07, .085], ['Ice cream', .53, .69, .07, .11], ['Ice tray', .705, .885, .07, .045], ['Frozen peas', .9, 1.075, .07, .085]])
  span(name, x0, y1 - .16, x1, y1, middle, h, '#d3e6f0', lower)
ramp([.3, 2.15, top], [.36, 1.08, middle], .38, '#d8a868', { g: 'entry' })
propped('Bread board wedge', [.3, 2.15, top], [.311, 1.955, top + .0346], .37, top, '#b98544', { g: 'entry' })
// Past the worktop's end the board is still low enough to creep in under from the side.
filled('Bread board wedge', [.311, 1.955, top + .0346], [.3225, 1.75, top + .071], .37, top)
{
  // The bread board has a raised edge on its right: the trolley stands just below that side.
  const on = v => [.3 + .06 * v + .19 + .012, 2.15 - 1.07 * v, top + (middle - top) * v]
  for (let i = 4; i < 12; i++) { const a = on(i / 12), b = on((i + 1) / 12); box('Bread board edge', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] - .02, .02, .092, .1, '#b98544', { g: 'entry', heading: -.056 }) }
}
// One shelf, nothing under it to see and nothing over it: in on the left, round the milk, and out on the right.
surface('spill', [flat(.14, deep + .05, 1.09, .44, middle), flat(.14, .44, .57, .72, middle), flat(.1, .72, .57, 1.09, middle), flat(.57, .44, .66, .69, middle)], '#c5e4f5', { ...lower, grip: frozen, paint: [.93, .97, 1] })
span('Middle shelf', .14, deep + .05, 1.09, .44, middle - .012, .01, '#c5e4f5', { ...lower, solid: false })
span('Shelf front', .1, .44, .57, 1.09, middle - .012, .01, '#c5e4f5', { ...lower, solid: false })
span('Shelf edge', .57, .68, .59, 1.09, middle, .07, '#a9cbe0', lower)
span('Shelf edge', .11, .72, .13, 1.06, middle, .07, '#a9cbe0', lower)
can('Lemon', .62, .418, middle, .032, .05, yellow, lower)
span('Milk', .575, .45, .665, .68, .9, .32, '#f5f7f8', lower)
ramp([.88, .44, middle], [.88, .88, top], .42, cheese, lower)
propped('Cheese wedge', [.88, .44, middle], [.88, .88, top], .4, .86, '#d9a934', lower)

// ---- The trolley between the fridge and the worktop.
surface('bench', [flat(.64, .74, 2.02, 1.36, top), flat(1.15, .7, 2.02, .74, top)], '#c08d57')
span('Trolley', .66, .74, 2, 1.34, top - .1, .096, '#94683c', { top: true, g: 'trolley' })
for (const [x, y] of [[.7, 1.3], [1.96, 1.3], [.7, .78], [1.96, .78]]) box('Trolley leg', x, y, 0, .05, .05, top - .1, dark)

// ---- Food on the table: flour round the rolling pin, biscuits over the honey, and the chopping board.
puddle('flour', 2.8, 2.28, table, .5, .15, '#f7f3ea', onTable)
puddle('honey', 2.55, 2.75, table, .3, .165, '#e09a1c', { ...onTable, noRecover: true })
surface('bench', [flat(2.2, 2.6, 2.9, 2.75, table + .009)], '#c98d4f', { ...onTable, noRecover: true })
// Two rows of biscuits laid over the honey, each a little over its neighbour.
for (let i = 0; i < 18; i++) can('Biscuit', 2.24 + (i >> 1) * .078 + (i % 2) * .012, i % 2 ? 2.713 : 2.639, table, .0385, .008, '#b87b3e', { ...onTable, solid: false })
surface('bench', [flat(1.92, 3.06, 2.86, 3.41, table + .009)], '#d9b27c', onTable)
// The knife chops by itself (hazards.ts): what it is cutting lies beside it, in its half of the road.
for (const [x, y, c] of [[2.68, 3.14, '#e87722'], [2.12, 3.15, '#d8433a']]) can('Vegetable', x, y, table + .009, .03, .035, c, onTable)

// ---- Big things on the floor.
span('Shopping bag', 2.55, 4.4, 2.98, 4.75, 0, .32, '#b9905c')
span('Egg box', 1.05, 4.24, 1.45, 4.36, 0, .07, '#9aa58d')

// ---- What has run out of the washing-up bottle: a slippery pool all round it, widest at its cap. src/kitchen/soap.ts paints it.
puddle('soap', 7.85, 2.75, top, .12, .21, '#35b45c', { grip: .28, paint: [.2, .66, .34], noRecover: true })

// ---- An egg dropped in the aisle: its white is slippery, and there is a dry lane on both sides. Three that did not break lie round it.
puddle('egg', 4.3, 1.2, 0, .125, .1, '#f2ecd2', { grip: .4, paint: [.96, .93, .78] })

// ---- Loose things. The ice cubes wait inside the bag, out of sight, until they spill.
for (const [i, [x, y, h]] of [[4.17, 2.635, .35], [4.25, 2.865, 2.8], [4.10, 2.80, 1.1]].entries()) knick('Teaspoon.' + i, x, y, drawer, .14, .031, .012, i % 2 ? '#c9ced3' : steel, h)
for (const [i, [x, y]] of [[3.42, 4.3], [3.5, 4.42], [3.36, 4.18], [3.55, 4.62], [3.3, 4.06], [3.44, 4.52], [3.62, 4.44], [3.28, 4.2]].entries()) knick('Pea.' + i, x, y, 0, .018, .018, .016, i % 3 ? '#63a83e' : '#7dbb52', i)
for (const [i, [x, y]] of [[4.09, 1.31], [4.49, 1.08], [4.52, 1.33]].entries()) knick('Egg.' + i, x, y, 0, .056, .043, .043, '#d9a67a', i * 2.1 + .4)
knick('Grape.0', 5.0, 1.42, 0, .026, .024, .022, '#7a4a8c', .3)
knick('Grape.1', 5.6, 1.5, 0, .026, .024, .022, '#7a4a8c', 1.1)
for (const [i, [x, y]] of [[2.362, 3.31], [2.338, 3.352], [2.366, 3.39]].entries()) knick('Slice.' + i, x, y, table + .009, .036, .036, .012, '#e87d28', i)
const bag = [2.76, 4.38]
for (let i = 0; i < 5; i++) knick('Ice.' + i, bag[0] + (i - 2) * .06, bag[1], -.4, .034, .034, .03, '#d6f0fb', i * .3)

// ---------------------------------------------------------------- hazards (src/kitchen/hazards.ts)
const spot = (x, y, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) }), m = v => r2(v * metre)
const patch = (x0, y0, x1, y1, z) => ({ ...spot((x0 + x1) / 2, (y0 + y1) / 2, z), halfX: m((x1 - x0) / 2), halfY: m((y1 - y0) / 2) })
const hazards = {
  // Flames lick out from under each pan as far as `reach`. The far side of the road is always out of it.
  burners: [[5.5, .545, .115], [5.87, .145, .115], [6.24, .59, .075, .07]].map(([x, y, r, out = .125]) => ({ ...spot(x, y, top), pan: m(r), reach: m(r + out) })),
  // The fan draws cars towards the back wall and takes weight off those in the air.
  // The fan lifts cars between the board's foot and its lip, and lets them down again from `down` on.
  hood: { ...patch(6.35, 0, 7.35, .7, top), foot: patch(6.48, 0, 6.48, 0, top).x, lip: patch(6.76, 0, 6.76, 0, top).x, down: patch(6.95, 0, 6.95, 0, top).x },
  // The bottle lies in the middle of the road, solid and as high as a car, in the pool that has run out of it. Nothing moves it.
  bottle: { ...patch(7.815, 2.655, 7.885, 2.905, top), high: m(.056) },
  // Where a surface feels unlike others of its kind (src/kitchen/surfaces.ts), and how far from its height that goes, for ramps.
  feels: [
    ['wire', 'bench', 6.8, 3.2, 7.5, 3.8, rack], ['biscuit', 'bench', 2.2, 2.6, 2.9, 2.75, table + .009], ['scored', 'bench', 1.92, 3.06, 2.86, 3.41, table + .009],
    ['wood', 'bench', .64, .7, 2.02, 1.36, top], ['wood', 'bench', t.x0, t.y0, t.x1, t.y1, table], ['padding', 'ramp', 5.5, 3.1, 6.95, 4.75, rack / 2, .35],
    ['cheese', 'ramp', .6, 2.69, .9, 3.14, 1, .15], ['cheese', 'ramp', .66, .43, 1.1, .89, 1, .15], ['prongs', 'ramp', .8, .6, 1.5, 2.3, 1.1, .3],
  ].map(([feel, kind, x0, y0, x1, y1, z, high = .008]) => ({ feel, kind, ...patch(x0, y0, x1, y1, z), high: m(high) })),
  // They tumble out of the top of the bag, over whatever stands beside the road.
  ice: { ...spot(bag[0], 3.88, 0), from: spot(bag[0], bag[1], .33), wet: m(.06) },
  // It rolls to and fro over the dough on the outer half of the road, between two spots; the inner half is free.
  pin: { ...spot(2.8, 2.145, table), from: r2(X(2.35)), to: r2(X(3.2)), radius: m(.026), half: m(.105) },
  // It swings round on its base as it blows: the jet starts across the road and ends along the wall, the way the cars drive.
  kettle: { ...spot(.13, 2.78, top), long: m(.5), half: m(.06) },
  // `aim` is where on the forks it throws cars, and `way` the heading they lie along.
  toaster: { ...patch(.65, 2.4, .85, 2.7, 1.08), aim: spot(.9667, 1.9, 1.201), way: Math.round(Math.atan2(forks[1][1] - forks[0][1], forks[1][0] - forks[0][0]) * 1e4) / 1e4 },
  // It lies across the outer half of the board, lifts, and chops: the inner half is always free.
  knife: { ...patch(2.389, 3.285, 2.411, 3.41, table + .009), high: m(.045) },
  // What it cuts lies along the board with its cut end against the blade, and gets one `slice` shorter with every chop.
  carrot: { ...spot(2.4125, 3.35, table + .009), long: m(.2), half: m(.018), slice: m(.017) },
}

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
function heights(x, y, list = triangles) {
  return list.flatMap(([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
    return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? [] : [u * az + v * bz + (1 - u - v) * cz]
  })
}
/** The surface nearest to height z here: the road follows the furniture, and carries straight on over a gap. */
function settle([x, y, z]) {
  let best = z, off = 45
  for (const h of heights(x, y)) if (Math.abs(h - z) < off || Math.abs(h - z) < 26 && h > best) { off = Math.abs(h - z); best = h }
  return [r2(x), r2(y), r2(best)]
}
const gap = 21.8, total = fine.reduce((sum, p, i) => sum + Math.hypot(p[0] - fine[(i + 1) % fine.length][0], p[1] - fine[(i + 1) % fine.length][1]), 0)
const count = Math.round(total / gap), points = [], edges = [], kinds = []
for (let i = 0, run = 0; i < fine.length && points.length < count; i++) {
  const a = fine[i], b = fine[(i + 1) % fine.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
  while (run <= length && points.length < count) {
    points.push(settle([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * run / length)))
    edges.push(r2(a[3]))
    kinds.push(a.kind)
    run += total / count
  }
  run -= length
}
{
  const nearest = ([x, y, z]) => points.reduce((best, p, i) => { const d = Math.hypot(p[0] - X(x), p[1] - Y(y), 3 * (p[2] - Z(z))); return d < best[0] ? [d, i] : best }, [Infinity, 0])[1]
  const edge = (i, s, kind) => { kinds[i] = s < 0 ? kind + kinds[i][1] : kinds[i][0] + kind }
  for (const [kind, list] of [['W', walled], ['T', taped]]) for (const [s, from, to] of list) for (let i = nearest(from), last = nearest(to); ; i = (i + 1) % count) { edge(i, s, kind); if (i === last) break }
  // The hob's open sides are where its flames reach, and the cheese down out of the fridge has its walls. All other open sides get tape.
  for (const [i, [x, y, z]] of points.entries()) for (const s of [-1, 1]) {
    if (kinds[i][s < 0 ? 0 : 1] !== 'O' || x > X(4.9) && y < Y(.7)) continue
    edge(i, s, x < X(1.1) && y < Y(1.1) && z > Z(.95) && z < Z(middle) - 2 ? 'W' : 'T')
  }
}
// The road widens and narrows little by little.
for (const way of [1, -1]) for (let k = 0; k < 2 * count; k++) {
  const i = (way * k + 2 * count) % count, last = (i - way + count) % count
  edges[i] = r2(Math.min(edges[i], edges[last] + 4))
}

// ---------------------------------------------------------------- the edges of the road
const wrap = i => (i % count + count) % count, place = p => `(${(p[0] / metre + room.x / 2).toFixed(2)}, ${(p[1] / metre + room.y / 2).toFixed(2)})`
const along = i => { const a = points[wrap(i - 1)], b = points[wrap(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
const beside = (i, s, off) => { const [dx, dy] = along(i), p = points[wrap(i)]; return [p[0] - dy * s * off, p[1] + dx * s * off] }
const stands = (x, y, z) => heights(x, y).some(h => h < z + 6 && h > z - 14)
const reaches = (c, x, y) => {
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return c.outline ? Math.hypot(dx, dy) - c.halfX : Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
}
/** Is there something solid within `near` units of this spot, at this height? */
const solidNear = (x, y, z, near) => colliders.some(c => c.z1 >= z + 8 && c.z0 <= z + 10 && reaches(c, x, y) < near)
const inShortcut = (x, y) => shortcut.path.slice(1).some((b, i) => {
  const [ax, ay, bx, by] = [X(shortcut.path[i][0]), Y(shortcut.path[i][1]), X(b[0]), Y(b[1])], q = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
  return Math.hypot(x - ax - (bx - ax) * q, y - ay - (by - ay) * q) < .16 * metre
})
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i]) || Math.abs(z - Z(top)) < 5 && inShortcut(x, y)
{
  const paints = ['#c8483c', '#e8b83a', '#3f7fbf', '#4f9a63', '#e9e2d3', '#8a5fb0']
  let made = 0
  /** A block beside the road, if it fits there. At the foot of a ramp it stands on the floor. */
  function block(i, s, x, y, long, deep, tall, clear) {
    const road = points[wrap(i)][2], z = stands(x, y, road) ? road : road < 125 && stands(x, y, 0) ? 0 : undefined, [dx, dy] = along(i)
    // The fridge has walls of its own: blocks there would hide the shelf below.
    if (z === undefined || z > Z(.95)) return false
    const spots = [-1, -.5, 0, .5, 1].flatMap(a => [-1, 0, 1].map(b => [x + dx * a * long / 2 - dy * b * deep / 2, y + dy * a * long / 2 + dx * b * deep / 2]))
    if (spots.some(([px, py]) => !stands(px, py, z) || onRoad(px, py, road) || solidNear(px, py, z, clear))) return false
    const item = { x: r2(x), y: r2(y), z0: r2(z), z1: r2(road + tall), halfX: long / 2, halfY: deep / 2, heading: r2(Math.atan2(dy, dx)) }
    shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length], g: z > 450 && x > X(7.1) ? 'right' : Math.abs(z - Z(table)) < 8 ? 'table' : undefined })
    colliders.push({ name: 'Edge block', ...item })
    return true
  }
  /** Is this spot, beside this point of the road, on the side where its edge is tape? */
  const overTape = (x, y, i) => { const [dx, dy] = along(i), [px, py] = points[i]; return kinds[i][(y - py) * dx - (x - px) * dy < 0 ? 0 : 1] === 'T' }
  const hard = (i, s) => kinds[wrap(i)][s < 0 ? 0 : 1] === 'H'
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    if (!hard(i, s)) continue
    for (const long of [110, 84, 56, 30]) {
      const deep = 28, i2 = i + Math.round(long / 2 / gap)
      if (hard(i2, s) && block(i2, s, ...beside(i2, s, edges[wrap(i2)] + deep / 2 + 3), long, deep, [26, 38, 32, 46][made % 4], 4)) break
    }
  }
  for (const [k, [x, y, long, right]] of leftOut.entries()) {
    const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(top)), z1: r2(Z(top) + [46, 34, 32][k % 3]), halfX: long / 2, halfY: 14, heading: right ? r2(Math.PI / 2) : 0 }
    if (colliders.some(c => c.z1 > item.z0 + 4 && c.z0 < item.z1 && !c.name.includes('Wall') && !c.name.includes('wall') && [-1, 0, 1].some(a => reaches(c, item.x + (right ? 0 : a * long / 2), item.y + (right ? a * long / 2 : 0)) < 10))) console.log('  something stands where', x, y, 'is left out:', colliders.filter(c => c.z1 > item.z0 + 4 && c.z0 < item.z1 && reaches(c, item.x, item.y) < long / 2 + 10).map(c => c.name).join(', '))
    shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length], g: right ? 'right' : undefined })
    colliders.push({ name: 'Edge block', ...item })
  }
  // Close whatever a car could still slip through with smaller ones, pushed up against their neighbours.
  for (const reach of [0, 14, 28]) for (const s of [-1, 1]) for (let i = 0; i < count * 2; i++) {
    const a = wrap(Math.floor(i / 2)), off = edges[a] + 16 + reach, p = beside(a, s, off), q = beside(a + 1, s, off)
    if (!hard(a, s)) continue
    const [x, y] = i % 2 ? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] : p
    if (!solidNear(x, y, points[a][2], 12.5 + reach * .4)) block(a, s, x, y, 26, 26, [24, 34, 28][made % 3], -1)
  }
  // Then roll something a car wide round the floor, and plug every hole it finds a way out by.
  const ball = 7, low = points.map((p, i) => [...p, edges[i], i]).filter(p => p[2] < 2), standing = colliders.filter(c => c.z1 > 2 && c.z0 < 12)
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
      if (off > 0 && overTape(x, y, near[4])) continue
      if (off <= 26) { next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); continue }
      holes++
      const item = { x: r2(x), y: r2(y), z0: 0, z1: 30, halfX: 13, halfY: 13, heading: r2(Math.atan2(y - near[1], x - near[0])) }
      shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length] })
      colliders.push({ name: 'Edge block', ...item })
      standing.push(item)
    }
    if (pass === 5 && holes) console.log('  THE FLOOR STILL HAS WAYS OUT')
  }
  console.log(made, 'edge blocks')
  const lengths = { T: 0, H: 0, D: 0, W: 0, O: 0 }
  for (const s of [-1, 1]) {
    let open = 0, safe = 0
    for (let i = 0; i <= count; i++) {
      const here = wrap(i), kind = kinds[here][s < 0 ? 0 : 1], z = points[here][2], name = `${s < 0 ? 'left' : 'right'} at ${place(points[here])}`
      if (i < count) lengths[kind]++
      if (kind === 'H' && !solidNear(...beside(here, s, edges[here] + 14), z, 30)) open++
      else { if (open > 1) console.log(`  hard edge open for ${Math.round(open * gap)} units, ending ${name}`); open = 0 }
      if (kind === 'D' && [40, 75, 105].every(off => stands(...beside(here, s, edges[here] + off), z))) safe++
      else { if (safe > 5) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  console.log('edges:', Object.entries(lengths).map(([k, v]) => k + ' ' + Math.round(v / 2 / count * 100) + '%').join(', '), '(T tape, H hard, D drop, W wall, O flames)')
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

const zone = (name, x0, y0, x1, y1, z0, z1) => ({ name, x: r2(X((x0 + x1) / 2)), y: r2(Y((y0 + y1) / 2)), halfX: r2((x1 - x0) * metre / 2), halfY: r2((y1 - y0) * metre / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
const gate = (label, x, y, z, either = 160) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: either })
const track = {
  id: 'kitchen', name: 'Kitchen', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(2.35)), y: r2(Y(.35)), z: r2(Z(top)), heading: 0 },
  gates: [gate('the hob', 5.85, .45, top), gate('the sink', 7.85, 1.55, top), gate('the dishwasher', 7, 3.5, rack), gate('the shopping', 2.8, 3.88, 0, 300), gate('the board bridge', 1.51, 2.9, 0, 300), gate('under the table', 3.05, 2.75, 0, 300),
    gate('the aisle', 4.2, 1.2, 0, 300), gate('the cutlery drawer', 4.15, 2.75, drawer), gate('the back of the table', 2.8, 2.28, table), gate('the middle of the table', 2.5, 2.75, table), gate('the front of the table', 2.4, 3.23, table),
    // Those of 300 are beside tape: running over it does not cost a lap.
    // None from here to where the toast shortcut joins the road again: either way counts, and the forks come down before the trolley's.
    gate('the left worktop', 1.05, 3.28, top), gate('the trolley', 1.6, .73, top)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Spoon landing', 6.45, 0, 7.3, .7, .8, 1.1), zone('Dishwasher landing', 7.02, 3.2, 7.55, 3.8, .5, .95)],
  area: { x: r2(X(0)), y: r2(Y(0)), cell, rows },
  toSun: [.22, .58, -.78], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
/** Where a car makes something clear before it gets there, so that nothing in front of it goes dark or pops. */
const clears = [{ g: 'fridge', ...zone('Fridge', 0, deep, 1.25, 2.3, .85, 2) }, { g: 'hood', ...zone('Hob', 4.8, 0, 6.7, .7, .85, 1.5) }]
writeFileSync(new URL('../../src/assets/kitchen/kitchen-track.json', import.meta.url), JSON.stringify({ track, edges, kinds, clears, hazards,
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
