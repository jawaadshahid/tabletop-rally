// The Nursery track (grey-box): writes src/assets/nursery/nursery-track.json, everything the game needs to drive and draw it.
// Run: node art/nursery/build-nursery.mjs
//
// Everything here is in metres: x to the right, y from the back wall towards the player, z up. The game's unit is 1/545 m.
import { writeFileSync } from 'node:fs'

const metre = 545, room = { x: 8.2, y: 6.3 }
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4
const X = x => (x - room.x / 2) * metre, Y = y => (y - room.y / 2) * metre, Z = z => z * metre
const at = (x, y) => [r2(X(x)), r2(Y(y))]

/** Heights: the changing table, the daybed, the crib's mattress, the bricks beside the crib, the toy chest, the doll's house, the brick bridge and the hump over the railway. */
const table = .8, bed = .46, crib = .3, ledge = .15, chest = .4, house = .2, bridge = .14, hump = .12
const half = .17, broad = .22, open = .2

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right:
//   T  tape on the floor: cross it and you are off the road, but nothing stops you
//   H  hard objects on the floor; rows of blocks fill what the furniture leaves open
//   W  a low wall that follows the road, at any height
//   D  a drop
//   O  open, no tape: more of the same thing to drive on, or walls placed by hand
// `w` is the road's half width from there on.
// Where a turn could be cut over the floor to gain ground its inside is H: test/nursery-cuts.test.mjs looks for any way left.
const route = [
  // 1 The long straight, along the front of the room. 2 The ball pit.
  [.6, 5.9, 0, 'HT', broad, .42], [1.75, 5.9, 0, 'HT', broad], [2.3, 5.9, 0, 'TT', broad], [4.0, 5.9, 0, 'HT', broad], [4.55, 5.9, 0, 'TH', broad], [5.5, 5.9, 0, 'TT', broad], [5.75, 5.9, 0, 'HT', broad], [7.4, 5.9, 0, 'HH', broad, .8], [7.4, 4.4, 0, 'OO', half, 1], [6.6, 3.05, 0, 'TH', half, .55], [5.72, 2.95, 0, 'TH', half, .4],
  // Up on bricks along the front of the crib, then back underneath it.
  [5.6, 2.83, 0, 'WW', half], [5.24, 2.47, ledge, 'WW', half], [4.96, 2.19, ledge, 'WW', half, .4], [4.72, 2.19, ledge, 'WW', half], [4.36, 2.19, 0, 'HH', half], [4.08, 2.19, 0, 'HH', half, .24],
  [4.08, 1.54, 0, 'TH', half, .3], [5.16, 1.6, 0, 'TH', half, .4],
  // 3 Up the bricks. 4 Through the doll's house, and off the step at its side door.
  [5.9, 2.12, 0, 'HT', half, .4], [6.3, 2.12, 0, 'WW', half], [6.9, 2.12, house, 'WW', half], [7.4, 2.12, house, 'WD', half, .3],
  [7.4, 1.3, house, 'OO', half], [7.4, .72, house, 'OO', half, .28], [6.2, .72, house, 'HH', half], [6.0, .72, 0, 'HH', half],
  // 5 Past the rocking horse, up on bricks along the back of the crib, under the daybed and out at its front.
  [5.42, .72, 0, 'WW', half], [4.98, .72, ledge, 'WW', half], [4.2, .72, ledge, 'WW', half], [3.76, .72, 0, 'TH', half],
  [2.85, .72, 0, 'TH', half, .3], [2.8, 1.8, 0, 'TH', half, .3],
  // 6 Between brick walls and over their bridge.
  [1.4, 1.65, 0, 'HT', half, .3], [1.4, 2.55, 0, 'HH', half, .3], [1.75, 2.55, 0, 'WW', half], [2.15, 2.55, bridge, 'WW', half], [2.75, 2.55, bridge, 'WW', half, .27],
  [2.75, 3.3, bridge, 'WW', half, .27], [2.3, 3.3, bridge, 'WW', half], [1.9, 3.3, 0, 'HH', half], [1.4, 3.3, 0, 'HT', half, .25], [1.4, 4.2, 0, 'HT', half, .3], [.5, 4.2, 0, 'HH', half, .35],
  // 7 The climb: a ramp, the toy chest, a second ramp.
  [.5, 3.75, 0, 'WW', half], [.5, 2.5, chest, 'WT', half], [.5, 2.0, chest, 'WD', half], [.5, .82, table, 'WO', half],
  // 8 The changing table, and the jump on to the daybed. 9 Down into the crib, across the end of its mattress, and out by the slide.
  [.5, .56, table, 'WO', half, .25], [.95, .56, table, 'WD', half], [2.12, .56, table, 'OO', half], [2.4, .56, bed, 'OO', half], [3.5, .58, bed, 'OO', half, .28],
  [3.5, .92, bed, 'OO', half], [3.5, 1.32, crib, 'OO', half], [3.5, 1.93, crib, 'WW', half], [3.5, 2.66, 0, 'HH', half],
  // 10 Round the long way, over the railway and across it, while the bouncer goes straight on. 11 The sweeps home.
  [3.5, 2.86, 0, 'TH', open, .6], [4.5, 3.26, 0, 'TH', open, .6], [4.5, 3.7, 0, 'WW', half], [4.5, 3.98, hump, 'WW', half], [4.5, 4.35, 0, 'TH', open], [4.45, 4.9, 0, 'TH', open, .4],
  [2.85, 4.95, 0, 'TT', open, .5], [2.5, 3.85, 0, 'TH', open, .35], [1.92, 3.85, 0, 'TH', open, .35], [1.65, 4.95, 0, 'HT', open, .5], [.6, 4.95, 0, 'HT', open, .42],
]
/** The shortcut: over the bouncer from the foot of the slide to the far side of the railway. `half` is half the width that is kept free. */
const shortcut = { half: .11, path: [[3.44, 3.0], [3.44, 3.34], [3.44, 3.62], [3.44, 4.2], [3.5, 4.85]] }
const bouncer = { x: shortcut.path[1][0], y0: 3.34, y1: 3.68, wide: .17, high: .15 }

// ---------------------------------------------------------------- what cars drive on
const surfaces = [], shapes = [], colliders = [], loose = [], tops = new Set()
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
/** A box: its middle and its sizes. Cars hit it unless `solid` is false; `top` marks one whose top they drive on; `roof` one that fades when it hides a car. */
function box(name, x, y, z, w, d, h, c, { heading = 0, g, roof, solid = true, top = false } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading: r4(heading) }
  shapes.push({ k: 'box', n: name, ...item, c, g, roof })
  if (!solid) return
  colliders.push({ name, ...item, z1: r2(item.z1 - (top ? 8 : 0)) })
  if (top) tops.add(colliders.at(-1))
}
const span = (name, x0, y0, x1, y1, z, h, c, more) => box(name, (x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, h, c, more)
function can(name, x, y, z, radius, h, c, { g, solid = true } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g })
  const outline = Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))])
  if (solid) colliders.push({ name, ...item, outline })
}
/** A ramp from one height to another, solid all the way down, so that nobody drives in under it. */
function ramp(name, from, to, wide, c, more = {}) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / l, uy = (to[1] - from[1]) / l, nx = -uy * wide / 2, ny = ux * wide / 2
  surface(more.kind ?? 'ramp', [[[from[0] - nx, from[1] - ny, from[2]], [to[0] - nx, to[1] - ny, to[2]], [to[0] + nx, to[1] + ny, to[2]], [from[0] + nx, from[1] + ny, from[2]]]], c, { noRecover: true, ...more })
  const slices = Math.ceil(l / .06)
  for (let i = 0; i < slices; i++) {
    const zs = [i, i + 1].map(k => from[2] + (to[2] - from[2]) * k / slices), low = Math.min(...zs) - .004, t = (i + .5) / slices
    if (low > .012) box(name, from[0] + ux * l * t, from[1] + uy * l * t, 0, l / slices, wide - .006, low, c, { heading: Math.atan2(uy, ux), top: true, ...more })
  }
}
const knick = (name, x, y, z, w, d, h, c, heading = 0) =>
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c })

const wood = '#d9b78c', white = '#f2efe8', cream = '#efe6d2', pink = '#eeb7b9', sage = '#9dbf9a', sky = '#9cc3dd', butter = '#f0cf7e', coral = '#e58a72', lilac = '#b9a6d3', grey = '#a9a7a2'

// ---------------------------------------------------------------- what moves or gets in the way (src/nursery/hazards.ts)
/** The baby monitor on the straight, the button in front of it that has it play a lullaby, at the edge of the road and off the quickest line, and a picture book propped up beside it. */
const monitor = { x: 4.95, y: 5.6 }, lullaby = { x: 4.95, y: 5.725, radius: .05 }, book = { x: 4.7, y: 5.725, long: .19, turn: .6 }
/** The rocking horse stands across the lane's edge: the ends of its two rockers come down on the near part of it. */
const horse = { x: 5.69, y0: .69, y1: .93, apart: .13 }
/** The bubble machine beside the bridge: its bubbles cross to the inner wall, at these places along it. */
const bubbles = { x: 3.07, y: 2.92, to: 2.6, rows: [2.72, 3.14, 2.93], radius: .05 }
/** Hangs over the daybed, higher than any car bounces. */
const mobile = { x: 3.05, y: .6, z: .11, arm: .33, radius: .05 }
/** The crib stands in the middle of the room. */
const cot = { x0: 3.29, y0: .98, x1: 5.06, y1: 1.93 }
/** The road crosses the left end of its mattress. A stuffed bolster keeps cars out of the rest, which is the baby's. */
const bolster = { x0: 3.685, x1: 3.765 }
/** The baby lies down against the bars and reaches out between them, or over the bolster. An arm goes through the middle of a gap. Where its hand can come down on a car: the middle of the near half
 *  of the road, on three sides of the crib. `out` is which way that is, and `ahead` which way the cars go. */
const reaches = [
  ...[4.793, 4.716, 4.64, 4.564, 4.487, 4.411, 4.334, 4.258].map(x => ({ side: 'back', rail: [x, cot.y0], out: [0, -1], ahead: [-1, 0], far: .17 })),
  ...[1.36, 1.44, 1.51, 1.58, 1.65].map(y => ({ side: 'end', rail: [bolster.x1, y], out: [-1, 0], ahead: [0, 1], far: .19 })),
  ...[4.869, 4.793, 4.716].map(x => ({ side: 'front', rail: [x, cot.y1], out: [0, 1], ahead: [-1, 0], far: .17 })),
]
/** The railway is a circle: under the hump, then over the road between two tunnels. */
const railway = { x: 4.6, y: 4.65, r: .62 }
const smears = [{ x: 1.14, y: .615, rx: .15, ry: .085 }, { x: 1.68, y: .47, rx: .09, ry: .07 }]
const nappies = [1.3, 1.41, 1.52, 1.86, 1.97].map(x => ({ x, y: .775, radius: .046 }))

/** A soft toy that has been dropped over the crib's side. The crib itself is bare: the baby goes everywhere in it. */
const rabbit = { x: 4.3, y: 2.65, radius: .07 }

// The room.
surface('floor', [flat(0, 0, room.x, room.y, 0)], '#d8c3a2')
box('Wall.back', room.x / 2, -.03, 0, room.x + .2, .06, 1.3, '#dfe6e1')
box('Wall.left', -.03, room.y / 2, 0, .06, room.y + .2, 1.3, '#d3dcd8')
for (const [name, x, y, halfX, halfY] of [['Wall.right', X(room.x) + 16, 0, 16, 2200], ['Wall.front', 0, Y(room.y) + 16, 2700, 16]]) colliders.push({ name, x, y, halfX, halfY, heading: 0, z0: 0, z1: 700 })
span('Skirting', room.x, 0, room.x + .05, room.y, 0, .06, white, { solid: false })
span('Skirting', 0, room.y, room.x, room.y + .05, 0, .06, white, { solid: false })

// ---- 2: the ball pit, a round wall of foam with a way in and a way out. The balls come with the hazards.
const pit = { x: 7.1, y: 4.0, r: .88, thick: .09, high: .15, in: [7.4, 4.85], out: [6.77, 3.2], gap: .25 }
{
  const pieces = 40, ring = pit.r + pit.thick / 2
  for (let i = 0; i < pieces; i++) {
    const a = (i + .5) * 2 * Math.PI / pieces, x = pit.x + ring * Math.cos(a), y = pit.y + ring * Math.sin(a)
    if ([pit.in, pit.out].some(([gx, gy]) => Math.hypot(gx - x, gy - y) < pit.gap)) continue
    box('Foam wall', x, y, 0, 2 * Math.PI * (ring + pit.thick / 2) / pieces + .004, pit.thick, pit.high, i % 8 < 4 ? sky : '#7fb0d2', { heading: a + Math.PI / 2 })
  }
  shapes.push({ k: 'sheet', n: 'Pit floor', c: '#bcd9ea', p: Array.from({ length: 40 }, (_, i) => [...at(pit.x + pit.r * Math.cos(i * Math.PI / 20), pit.y + pit.r * Math.sin(i * Math.PI / 20)), .3]) })
}

// ---- 3 and 4: bricks up to the doll's house, which stands on a low play table.
const home = { x0: 6.2, y0: .12, x1: 7.86, y1: 1.3 }
ramp('Brick ramp', [6.3, 2.12, 0], [6.9, 2.12, house], .4, butter)
surface('bench', [flat(6.9, 1.9, 7.66, 2.36, house), flat(7.12, home.y1, 7.66, 1.9, house)], sage)
span('Brick deck', 6.9, 1.9, 7.66, 2.36, 0, house - .004, sage, { top: true })
span('Brick deck', 7.12, home.y1, 7.66, 1.9, 0, house - .004, sage, { top: true })
{
  const g = 'house', wall = (x0, y0, x1, y1, h = .1, c = pink) => {
    // The foot of a wall is always there to be seen; what stands above it fades with the roof.
    span('House wall', x0, y0, x1, y1, house, h, c)
    span('House wall above', x0, y0, x1, y1, house + h, .3 - h, c, { g, roof: true, solid: false })
  }
  surface('bench', [flat(home.x0, home.y0, home.x1, home.y1, house)], cream)
  span('House floor', home.x0, home.y0, home.x1, home.y1, 0, house - .004, wood, { top: true })
  const t = .03, door = [7.16, 7.64], side = [.47, .97]
  wall(home.x0, home.y0, home.x1, home.y0 + t); wall(home.x1 - t, home.y0, home.x1, home.y1)
  wall(home.x0, home.y1 - t, door[0], home.y1); wall(door[1], home.y1 - t, home.x1, home.y1)
  wall(home.x0, home.y0, home.x0 + t, side[0]); wall(home.x0, side[1], home.x0 + t, home.y1)
  // Between the hall and the sitting room.
  wall(6.93, home.y0, 6.96, side[0], .1, white); wall(6.93, side[1], 6.96, home.y1, .1, white)
  // The upper floor and the roof: they fade when a car is inside.
  span('House upper floor', home.x0, home.y0, home.x1, home.y1, house + .3, .03, white, { g, roof: true, solid: false })
  span('House upper storey', home.x0, home.y0, home.x1, home.y0 + .5, house + .33, .28, pink, { g, roof: true, solid: false })
  span('House roof', home.x0 - .05, home.y0 - .02, home.x1 + .05, home.y0 + .56, house + .61, .06, coral, { g, roof: true, solid: false })
  // Furniture, clear of the road.
  span('Doll sofa', 6.36, .17, 6.8, .34, house, .09, lilac); span('Doll kitchen', 6.32, 1.11, 6.85, 1.26, house, .13, sky)
  span('Doll stairs', 7.0, .16, 7.16, .42, house, .16, wood); span('Doll dresser', 7.7, .5, 7.82, .86, house, .14, wood)
}

// ---- 1: the baby monitor and its book.
box('Baby monitor', monitor.x, monitor.y - .03, 0, .16, .07, .2, white)
box('Bubble machine', bubbles.x, bubbles.y, 0, .12, .2, bridge + .06, sky)
box('Picture book', book.x, book.y, 0, book.long, .03, .2, lilac, { heading: book.turn })

// ---- 5: the rocking horse beside the lane, and the crib over it. The horse itself rocks, so the game draws it; its stand is solid.
span('Rocking horse stand', horse.x - .17, .955, horse.x + .17, 1.55, 0, .09, wood)
/** Bars or a rail along one side of a bed. `hit` is how high its solid part stands. */
function railing(name, x0, y0, x1, y1, z, high, g, bars) {
  const long = Math.max(x1 - x0, y1 - y0), n = Math.max(1, Math.round(long / .075)), across = x1 - x0 > y1 - y0
  if (bars) for (let i = 0; i <= n; i++) box('Crib bar', across ? x0 + long * i / n : (x0 + x1) / 2, across ? (y0 + y1) / 2 : y0 + long * i / n, z, .013, .013, high, wood, { g, solid: false })
  span(name, x0, y0, x1, y1, bars ? z + high : z, bars ? .03 : high, wood, { g, roof: true, solid: false })
  const [px, py] = at((x0 + x1) / 2, (y0 + y1) / 2)
  colliders.push({ name: 'Bed rail', x: px, y: py, z0: r2(Z(z - .08)), z1: r2(Z(z + Math.max(high, .2))), halfX: r2((x1 - x0) * metre / 2), halfY: r2((y1 - y0) * metre / 2), heading: 0 })
}
const posts = (name, { x0, y0, x1, y1 }, h) => { for (const [x, y] of [[x0 + .025, y0 + .025], [x1 - .025, y0 + .025], [x0 + .025, y1 - .025], [x1 - .025, y1 - .025]]) span(name, x - .025, y - .025, x + .025, y + .025, 0, h, wood) }
{
  const g = 'crib', t = .025, sides = 'crib bars'
  surface('bench', [flat(cot.x0, .92, 3.71, cot.y1, crib)], white, { g })
  surface('bench', [flat(3.71, cot.y0, cot.x1, cot.y1, crib)], white, { g, noRecover: true })
  span('Mattress', cot.x0, cot.y0, cot.x1, cot.y1, crib - .08, .078, white, { g, roof: true, top: true })
  // Its corner by the road is open at the back and the front.
  railing('Crib rail', bolster.x0, cot.y0, cot.x1, cot.y0 + t, crib, .26, sides, true); railing('Crib rail', bolster.x0, cot.y1 - t, cot.x1, cot.y1, crib, .26, sides, true)
  railing('Crib rail', cot.x0, cot.y0, cot.x0 + t, cot.y1, crib, .26, sides, true); railing('Crib rail', cot.x1 - t, cot.y0, cot.x1, cot.y1, crib, .26, sides, true)
  span('Bolster', bolster.x0, cot.y0 + t, bolster.x1, cot.y1 - t, crib, .062, sage, { g })
  ramp('Wedge', [3.5, .92, bed], [3.5, 1.32, crib], .4, coral, { g })
  posts('Crib post', cot, crib + .31)
  // The bricks that lift the road to within the baby's reach, on two sides.
  ramp('Brick ramp', [5.42, .72, 0], [4.98, .72, ledge], .4, sky)
  surface('bench', [flat(4.2, .52, 4.98, .92, ledge)], butter)
  span('Brick deck', 4.2, .52, 4.98, .92, 0, ledge - .004, butter, { top: true })
  ramp('Brick ramp', [3.76, .72, 0], [4.2, .72, ledge], .4, sage)
  ramp('Brick ramp', [5.6, 2.83, 0], [5.24, 2.47, ledge], .4, coral)
  surface('bench', [[[4.72, 1.99, ledge], [5.02, 1.99, ledge], [5.4, 2.32, ledge], [5.1, 2.62, ledge], [4.82, 2.39, ledge], [4.72, 2.39, ledge]]], sky)
  span('Brick deck', 4.72, 1.99, 5.04, 2.39, 0, ledge - .004, sky, { top: true })
  box('Brick corner', 5.12, 2.35, 0, .34, .4, ledge - .004, sky, { heading: -3 * Math.PI / 4, top: true })
  ramp('Brick ramp', [4.36, 2.19, 0], [4.72, 2.19, ledge], .4, butter)
}
// The daybed under the changing table's end: cars land on it, and drive underneath.
const daybed = { x0: 2.37, y0: .1, x1: 3.72, y1: .95 }
{
  const g = 'daybed', t = .03, { x0, y0, x1, y1 } = daybed, gateway = [3.29]
  surface('bench', [flat(x0, y0, x1, y1, bed)], white, { g })
  span('Daybed mattress', x0, y0, x1, y1, bed - .1, .098, white, { g, roof: true, solid: false })
  railing('Daybed rail', x0, y0, x1, y0 + t, bed, .11, 'daybed'); railing('Daybed rail', x1 - t, y0, x1, y1, bed, .11, 'daybed'); railing('Daybed rail', x0, y1 - t, gateway[0], y1, bed, .11, 'daybed')
  posts('Daybed post', daybed, bed + .14)
}

// ---- 6: the brick bridge.
ramp('Brick ramp', [1.75, 2.55, 0], [2.15, 2.55, bridge], .4, butter)
ramp('Brick ramp', [1.9, 3.3, 0], [2.3, 3.3, bridge], .4, butter)
for (const [x0, y0, x1, y1] of [[2.15, 2.35, 2.95, 2.75], [2.3, 3.1, 2.95, 3.5], [2.55, 2.75, 2.95, 3.1]]) {
  surface('bench', [flat(x0, y0, x1, y1, bridge)], coral)
  span('Brick bridge', x0, y0, x1, y1, 0, bridge - .004, coral, { top: true })
}

// ---- 7: the climb.
ramp('Climb', [.5, 3.75, 0], [.5, 2.5, chest], .4, wood)
surface('bench', [flat(.2, 2.0, .9, 2.5, chest)], coral)
span('Toy chest', .2, 2.0, .9, 2.5, 0, chest - .004, coral, { top: true })
ramp('Climb', [.5, 2.0, chest], [.5, .82, table], .4, wood)

// ---- 8: the changing table.
const dresser = { x0: .16, y0: .1, x1: 2.12, y1: .82 }
surface('bench', [flat(dresser.x0, dresser.y0, dresser.x1, dresser.y1, table)], '#5f9f98')
span('Changing table', dresser.x0, dresser.y0, dresser.x1, dresser.y1, 0, table - .004, wood, { top: true })
span('Nappy stack', .9, .12, 1.5, .27, table, .16, white); span('Wipes box', 1.62, .12, 1.88, .26, table, .1, sky)
can('Cream tub', .7, .24, table, .042, .06, white); span('Muslins', 1.93, .12, 2.08, .3, table, .07, cream)
for (const n of nappies) can('Nappy', n.x, n.y, table, n.radius, .095, white, { solid: false })
can('Rabbit', rabbit.x, rabbit.y, 0, rabbit.radius, .1, cream)

for (const c of smears) {
  const edge = Array.from({ length: 20 }, (_, i) => { const a = i * Math.PI / 10, w = 1 + .12 * Math.sin(3 * a + c.x * 9); return [c.x + c.rx * w * Math.cos(a), c.y + c.ry * w * Math.sin(a), table + .0004] })
  surface('oil', [edge], '#fffdf6', { grip: .16, noRecover: true })
}

// ---- 9: the slide.
ramp('Slide', [3.5, cot.y1, crib], [3.5, 2.66, 0], .4, sky)
for (const x of [3.17, 3.75]) box('Slide foot', x, 2.67, 0, x < 3.5 ? .22 : .1, .1, .1, sky)
span('Slide foot', 3.12, 2.71, 3.305, 3.37, 0, .1, sky)
can('Shortcut post', 3.63, 3.28, 0, .065, .16, coral)

// ---- 10: the bouncer, soft toys behind it, and the hump over the railway.
ramp('Bouncer', [bouncer.x, bouncer.y0, 0], [bouncer.x, bouncer.y1, bouncer.high], bouncer.wide, lilac, { kind: 'bouncer' })
surface('plates', [flat(bouncer.x - .16, bouncer.y1, bouncer.x + .16, bouncer.y1 + .42, .003)], '#f3d9c4', { grip: .9, noRecover: true })
ramp('Hump', [4.5, 3.7, 0], [4.5, 3.98, hump], .4, butter)
surface('bench', [flat(4.3, 3.98, 4.7, 4.07, hump)], butter, { noRecover: true })
span('Hump', 4.3, 3.98, 4.7, 4.07, 0, hump - .004, butter, { top: true })
ramp('Hump', [4.5, 4.35, 0], [4.5, 4.07, hump], .4, butter)
const trackHalf = .055, onTrack = a => [railway.x + railway.r * Math.cos(a), railway.y + railway.r * Math.sin(a)]
/** Where the train comes out on the road and goes in again: the angles of the two tunnel mouths. */
const crossing = [Math.PI - .02, Math.PI - 1.02]
for (let i = 0; i < 48; i++) {
  const a = (i + .5) * Math.PI / 24, [x, y] = onTrack(a)
  if (Math.abs(x - 4.5) > .22 || y > 4.4) box('Railway', x, y, 0, .03, .1, .0012, '#6b5a48', { heading: a + Math.PI / 2, solid: false })
}
// The tunnels' doors are shut to cars, and open for the train.
for (const [k, a] of [crossing[0] + .13, crossing[1] - .13].entries()) {
  const [x, y] = onTrack(a)
  box('Tunnel', x, y, 0, .17, .16, .15, k ? sage : sky, { heading: a + Math.PI / 2 })
}

// ---- Big things in the middles of the bends, so that nobody sees straight through to the road beyond.
can('Pouffe', 5.7, 4.2, 0, .3, .26, sage)
box('Laundry basket', 2.06, 2.05, 0, .3, .24, .26, butter, { heading: .1 })
can('Stacking rings', 2.22, 4.6, 0, .16, .3, coral)
box('Alphabet block', 1.1, 5.42, 0, .18, .18, .18, pink, { heading: .2 })
box('Big book', 3.6, 5.43, 0, .5, .22, .06, lilac)

for (const [i, [x, y, h]] of [[2.6, 5.78, .3], [4.1, 6.02, 1], [5.4, 5.8, .5], [5.9, 2.75, .2], [3.4, 5.05, .9], [2.4, 3.95, .1]].entries()) knick('Letter block.' + i, x, y, 0, .034, .034, .034, [coral, sky, butter, sage][i % 4], h)

// ---------------------------------------------------------------- the middle of the road, every 4 cm
const fine = []
{
  const n = route.length, corners = route.map((b, i) => {
    const a = route[(i + n - 1) % n], c = route[(i + 1) % n], to = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l, l] }
    const into = to(a, b), out = to(b, c), turn = Math.atan2(into[0] * out[1] - into[1] * out[0], into[0] * out[0] + into[1] * out[1])
    return { b, into, out, turn, want: (b[5] ?? .15) * Math.tan(Math.abs(turn) / 2) }
  })
  // Two corners share the straight between them, each by what it needs.
  const fits = (a, b, length) => Math.min(1, length * .98 / (a + b || 1))
  corners.forEach((c, i) => { const p = corners[(i + n - 1) % n], q = corners[(i + 1) % n]; c.back = c.want * Math.min(fits(c.want, p.want, c.into[2]), fits(c.want, q.want, c.out[2])) })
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
    if (r < .2 && steps > 1) console.log(`  tight corner at (${b[0]}, ${b[1]}): ${r.toFixed(2)} m`)
  }
}
const triangles = surfaces.flatMap(s => Array.from({ length: s.tris.length / 9 }, (_, i) => s.tris.slice(i * 9, i * 9 + 9)))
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
    points.push(settle(a.map((v, k) => v + (b[k] - v) * (length ? run / length : 0))))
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
// Tape never runs straight into the end of a wall: the last of it is objects, so that a car just over the tape is not led in behind the wall.
for (const k of [0, 1]) for (const i of kinds.map((kind, i) => kind[k] === 'T' && points[i][2] < 5 && kinds[wrap(i + 1)][k] === 'W' ? i : -1).filter(i => i >= 0))
  for (let back = 0; back < 9 && kinds[wrap(i - back)][k] === 'T'; back++) { const both = [...kinds[wrap(i - back)]]; both[k] = 'H'; kinds[wrap(i - back)] = both.join('') }
const along = i => { const a = points[wrap(i - 1)], b = points[wrap(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
const beside = (i, s, off) => { const [dx, dy] = along(i), p = points[wrap(i)]; return [p[0] - dy * s * off, p[1] + dx * s * off] }
const stands = (x, y, z) => heights(x, y).some(h => h < z + 6 && h > z - 14)
/** How far this spot is from the nearest solid that a car at height z would hit. */
const solidNear = (x, y, z, near) => colliders.some(c => {
  if (c.z1 < z + 8 || c.z0 > z + 10) return false
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY)) < near
})
const segment = (x, y, a, b) => { const [ax, ay, bx, by] = [...at(...a), ...at(...b)], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) }
const inShortcut = (x, y) => shortcut.path.slice(1).some((b, i) => segment(x, y, shortcut.path[i], b) < shortcut.half * metre)
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i]) || z < 5 && inShortcut(x, y)
const place = p => `(${(p[0] / metre + room.x / 2).toFixed(2)}, ${(p[1] / metre + room.y / 2).toFixed(2)})`
{
  // W: a low wall just outside the road, piece by piece, down to the floor.
  for (let i = 0; i < count; i++) for (const s of [-1, 1]) {
    if (kinds[i][s < 0 ? 0 : 1] !== 'W') continue
    const thick = 11, [ax, ay] = beside(i, s, edges[i] + thick / 2 + 1), [bx, by] = beside(i + 1, s, edges[wrap(i + 1)] + thick / 2 + 1), long = Math.hypot(bx - ax, by - ay)
    if (long < 1) continue
    const low = Math.min(points[i][2], points[wrap(i + 1)][2]), high = Math.max(points[i][2], points[wrap(i + 1)][2])
    const item = { x: r2((ax + bx) / 2), y: r2((ay + by) / 2), z0: 0, z1: r2(high + 24), halfX: r2(long / 2 + 3), halfY: thick / 2, heading: r4(Math.atan2(by - ay, bx - ax)) }
    if (onRoad(item.x, item.y, low)) continue
    shapes.push({ k: 'box', n: 'Low wall', ...item, c: i % 6 < 3 ? '#d98f7a' : '#e6a893' })
    colliders.push({ name: 'Low wall', ...item })
  }
  const paints = [coral, butter, sky, sage, cream, lilac, pink]
  let made = 0
  const inPit = (x, y) => Math.hypot(x - X(pit.x), y - Y(pit.y)) < pit.r * metre + 14
  const block = (x, y, long, deep, high, heading) => {
    const item = { x: r2(x), y: r2(y), z0: 0, z1: high, halfX: long / 2, halfY: deep / 2, heading: r4(heading) }
    shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length] })
    colliders.push({ name: 'Edge block', ...item })
  }
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    const k = s < 0 ? 0 : 1
    if (kinds[i][k] !== 'H') continue
    for (const long of [190, 150, 110, 76, 50, 30]) {
      const deep = 30, i2 = i + Math.round(long / 2 / gap), [x, y] = beside(i2, s, edges[wrap(i2)] + deep / 2 + 3), z = points[wrap(i2)][2], [dx, dy] = along(i2)
      if (kinds[wrap(i2)][k] !== 'H' || z > 30) continue
      const spots = [-1, -.5, 0, .5, 1].flatMap(a => [-1, 0, 1].map(b => [x + dx * a * long / 2 - dy * b * deep / 2, y + dy * a * long / 2 + dx * b * deep / 2]))
      if (spots.some(([px, py]) => !stands(px, py, 0) || onRoad(px, py, z) || solidNear(px, py, 0, 4) || inPit(px, py))) continue
      block(x, y, long, deep, [26, 38, 32, 46][made % 4], Math.atan2(dy, dx))
      break
    }
  }
  // Close whatever a car could still slip through with smaller ones, pushed up against their neighbours.
  for (const reach of [0, 14, 28]) for (const s of [-1, 1]) for (let i = 0; i < count * 2; i++) {
    const a = wrap(Math.floor(i / 2)), k = s < 0 ? 0 : 1, z = points[a][2]
    if (kinds[a][k] !== 'H' || z > 30) continue
    const deep = 26, long = 26, off = edges[a] + deep / 2 + 3 + reach, p = beside(a, s, off), q = beside(a + 1, s, off), [x, y] = i % 2 ? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] : p
    if (solidNear(x, y, 0, 12.5) || !stands(x, y, 0) || inPit(x, y)) continue
    const [dx, dy] = along(a)
    if ([-1, 0, 1].some(u => [-1, 0, 1].some(v => onRoad(x + dx * u * long / 2 - dy * v * deep / 2, y + dy * u * long / 2 + dx * v * deep / 2, 0)))) continue
    block(x, y, long, deep, [24, 34, 28][made % 3], Math.atan2(dy, dx))
  }
  // The shortcut is a lane of its own: both its sides are closed as well.
  for (const s of [-1, 1]) for (let y = 3.32; y < 4.8; y += .055) {
    const [x, py] = at(shortcut.path[1][0] + s * (shortcut.half + .03), y)
    if (!solidNear(x, py, 0, 11) && !points.some((p, i) => p[2] < 40 && Math.hypot(p[0] - x, p[1] - py) < edges[i] + 14)) block(x, py, 28, 26, 30, Math.PI / 2)
  }
  console.log(made, 'edge blocks')
  const lengths = { T: 0, O: 0, H: 0, W: 0, D: 0 }
  for (const s of [-1, 1]) {
    let holes = 0, safe = 0
    for (let i = 0; i <= count; i++) {
      const here = wrap(i), kind = kinds[here][s < 0 ? 0 : 1], z = points[here][2], name = `${s < 0 ? 'left' : 'right'} at ${place(points[here])}`
      if (i < count) lengths[kind]++
      if ('HW'.includes(kind) && !solidNear(...beside(here, s, edges[here] + 14), z, 24)) holes++
      else { if (holes > 1) console.log(`  hard edge open for ${Math.round(holes * gap)} units, ending ${name}`); holes = 0 }
      if (kind === 'D' && [40, 75, 105].every(off => stands(...beside(here, s, edges[here] + off), z))) safe++
      else { if (safe > 5) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  console.log('edges:', Object.entries(lengths).map(([k, v]) => k + ' ' + Math.round(v / 2 / count * 100) + '%').join(', '))
}

const zone = (name, x, y, w, d, z0, z1) => ({ name, x: r2(X(x)), y: r2(Y(y)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
const gate = (label, x, y, z, either = 160) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: either })
// Thin books and magazines left on the road, which a car shoves aside (src/garage/loose-books.ts): where, how long, wide and thick,
// and which way round. All are lower than a car's roof; a book that is part of the track stands higher and stays where it is.
for (const [i, [x, y, z, w, d, thick, turn]] of [[4.199, 5.823, 0.0, 0.19, 0.125, 0.024, -0.55], [6.109, 3.072, 0.0, 0.18, 0.12, 0.022, -3.39], [7.499, 1.513, 0.2, 0.2, 0.135, 0.026, -1.74],
  [2.901, 1.295, 0.0, 0.175, 0.115, 0.021, 1.64], [1.312, 3.733, 0.0, 0.19, 0.13, 0.025, 1.78], [4.03, 2.989, 0.0, 0.185, 0.12, 0.023, 0.78]].entries())
  knick('Book.' + i, x, y, z, w, d, thick, '#d8cbb0', turn)

const track = {
  id: 'nursery', name: 'Nursery', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(1.4)), y: r2(Y(5.9)), z: 0, heading: 0 },
  // None of them lies on the road that the shortcut leaves out. Those with tape beside them are wide: running over it does not cost a lap.
  gates: [gate('the ball pit', 7.18, 4, 0, pit.r * metre), gate("the doll's house", 7.4, 1.1, house), gate('the crib', 4.7, 1.5, 0, 330), gate('the daybed', 3.2, .72, 0, 240), gate('the brick bridge', 2.75, 2.92, bridge), gate('the toy chest', .5, 2.25, chest),
    gate('the changing table', 1.3, .56, table), gate('the slide', 3.5, 2.2, crib * .6), gate('the last bends', 2.21, 3.85, 0, 240)],
  surfaces, colliders, loose, shade: [], overhead: [],
  // A car that missed the jump to the crib needs a run-up for its next try.
  noRecover: [zone('Rockers', horse.x, .72, .5, .5, -.01, .1), zone('Bubbles', 2.75, bubbles.y, .4, .4, .1, .2), zone('Crossing', 4.1, 4.9, .7, .6, -.01, .1),
    zone('Run-up', 1.6, .46, 1.1, .8, .75, .9), zone('Daybed landing', 2.45, .56, .4, .9, .4, .6), zone('Step', 5.8, .72, .7, .5, -.01, .1)],
  toSun: [.22, .58, -.78], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
const spot = ({ x, y }, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) }), u = v => r2(v * metre)
const floatFrom = points.findIndex(p => Math.abs(p[2] - Z(bridge)) < 1 && p[0] > X(2.6) && p[0] < X(2.9) && p[1] < Y(2.7))
const barrier = wrap(points.reduce((best, p, i) => Math.hypot(p[0] - X(4.34), p[1] - Y(4.86)) < Math.hypot(points[best][0] - X(4.34), points[best][1] - Y(4.86)) ? i : best, 0))
const hazards = {
  // Pockets without a ball, from the pit's middle: some on the road and some off it, never two that join into a lane.
  pit: { ...spot(pit, 0), radius: u(pit.r), ball: 17, pockets: [[.25, .43, .17], [-.01, -.11, .16], [-.27, -.53, .13], [.56, .10, .17], [-.43, .22, .19], [.33, -.46, .19], [-.14, .62, .14], [-.62, -.19, .12]].map(([x, y, r]) => [X(pit.x + x), Y(pit.y + y), u(r)].map(r2)) },
  monitor: spot(monitor, 0),
  lullaby: { ...spot(lullaby, 0), radius: u(lullaby.radius) },
  baby: { floor: r2(Z(crib)), pen: { x0: r2(X(cot.x0)), y0: r2(Y(cot.y0)), x1: r2(X(cot.x1)), y1: r2(Y(cot.y1)) }, radius: u(.045),
    spots: reaches.map(({ side, rail, out, ahead, far }) => {
      const on = (a, f) => { const [x, y] = [rail[0] + out[0] * f + ahead[0] * a, rail[1] + out[1] * f + ahead[1] * a], z = Math.max(...heights(X(x), Y(y)).filter(h => h < Z(bed))); return { x: r2(X(x)), y: r2(Y(y)), z: r2(z) } }
      return { side, rail: at(...rail), out, ahead, grab: on(-.04, far), put: on(.07, far + .005) }
    }) },
  horse: { ...spot({ x: horse.x, y: horse.y0 }, 0), y1: r2(Y(horse.y1)), apart: u(horse.apart), radius: 13 },
  // `path` is the road a floating car is carried along.
  bubbles: { ...spot(bubbles, bridge), to: r2(X(bubbles.to)), rows: bubbles.rows.map(y => r2(Y(y))), radius: u(bubbles.radius), path: points.slice(floatFrom, floatFrom + 60) },
  mobile: { ...spot(mobile, bed + mobile.z), arm: u(mobile.arm), radius: u(mobile.radius) },
  mattress: { x0: r2(X(daybed.x0)), y0: r2(Y(daybed.y0)), x1: r2(X(daybed.x1)), y1: r2(Y(daybed.y1)), z: r2(Z(bed)) },
  nappies: nappies.map(n => ({ ...spot(n, table), radius: u(n.radius) })),
  train: { ...spot(railway, 0), r: u(railway.r), from: r4(crossing[0]), to: r4(crossing[1]), half: u(trackHalf), barrier: { ...spot({ x: 0, y: 0 }, 0), x: points[barrier][0], y: points[barrier][1], heading: r4(Math.atan2(along(barrier)[1], along(barrier)[0])), half: edges[barrier] } },
  studs: [{ x0: r2(X(6.3)), y0: r2(Y(1.9)), x1: r2(X(7.66)), y1: r2(Y(2.36)) }, { x0: r2(X(1.75)), y0: r2(Y(2.35)), x1: r2(X(2.95)), y1: r2(Y(3.5)) },
    { x0: r2(X(3.76)), y0: r2(Y(.52)), x1: r2(X(5.42)), y1: r2(Y(.92)) }, { x0: r2(X(4.36)), y0: r2(Y(1.99)), x1: r2(X(5.6)), y1: r2(Y(2.83)) }],
}
writeFileSync(new URL('../../src/assets/nursery/nursery-track.json', import.meta.url), JSON.stringify({ track, edges, kinds,
  shortcut: { path: shortcut.path.map(p => at(...p)), half: r2(shortcut.half * metre) }, hazards, shapes }) + '\n')
console.log(`lap ${(total / metre).toFixed(1)} m; ${points.length} points, ${shapes.length} shapes, ${colliders.length} colliders`)

// Anything solid standing in the road?
for (const c of colliders) {
  if (tops.has(c)) continue
  const near = points.reduce((best, p, i) => {
    if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) return best
    const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = p[0] - c.x, dy = p[1] - c.y
    const away = c.outline ? Math.hypot(dx, dy) - c.halfX : Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
    return away - edges[i] < best[0] ? [away - edges[i], i, away] : best
  }, [Infinity, 0, 0])
  if (near[0] < -12) console.log(`  ${c.name} is ${Math.round(near[2])} units from the middle of the road at ${place(points[near[1]])}`)
}
