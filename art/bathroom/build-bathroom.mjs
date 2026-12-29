// The Bathroom track (grey-box): writes src/assets/bathroom/bathroom-track.json, everything the game needs to drive and
// draw it. Run: node art/bathroom/build-bathroom.mjs
//
// Everything here is in metres: x right, y towards the player, z up from the floor. The game's unit is 1/545 m.
import { writeFileSync } from 'node:fs'

const metre = 545, room = { x: 6.4, y: 5.2 }
const X = x => (x - room.x / 2) * metre, Y = y => (y - room.y / 2) * metre, Z = z => z * metre
const r2 = v => Math.round(v * 100) / 100
const half = .17 * metre                       // half the road, as in the Garage Shed

const seat = .42, bath = .52, vanity = .78, shelf = .88, water = .44

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, how wide the corner sweeps, half the road's width from here on].
// `edges` is what makes the track up to the next corner, on a driver's left and then right, as in the Home Office:
//   T  tape: a line on the floor. Cross it and you are off the road, but nothing stops you.
//   H  hard: things you bounce off. Rows of toiletries fill whatever the furniture leaves open.
//   M  the furniture where there is some, and tape where there is none.
//   R  the long bath mat: its own edge is the line, so there is no tape (made from T, wherever the mat lies).
//   D  drop: go over and you fall.  O  open: more to drive on.
const round = .25, wide = .17, broad = .22
/** The bath toys in the bath: a gentle S, with open water between them. */
const pads = [[1.74, .42], [1.427, .49], [1.113, .43], [.80, .38]], padRadius = .12
// Where a turn could be cut over the floor to gain ground its inside is H: test/bathroom-cuts.test.mjs looks for any way left.
const route = [
  // Long straight along the front of the room, a sweep, and up the right-hand side under the vanity.
  [.45, 4.8, 0, 'TT', .3, broad], [5.9, 4.8, 0, 'HH', .5, wide], [5.9, 3.4, 0, 'MT', 0], [5.9, .72, 0, 'MH'], [4.3, .72, 0, 'HT'],
  // Slalom across the open floor, over the hairbrush.
  [4.3, 1.75, 0, 'HH', .27], [5.25, 1.75, 0, 'MM', .3], [5.25, 4.15, 0, 'HM', .3], [4.6, 4.15, 0, 'MM', .3], [4.6, 2.45, 0, 'MT', .3],
  [3.95, 2.45, 0, 'HM', .3], [3.95, 4.15, 0, 'TM', .3], [3.25, 4.15, 0, 'TM', .3], [3.25, 2.95, 0, 'HT', .3], [2.55, 2.95, 0, 'HH', .27],
  // Up the toilet roll, round the right of the seat (the left is as good) and up the plank.
  [2.55, 2.36, 0, 'DD', 0], [2.55, 1.25, seat, 'OD', .1, .075], [2.86, 1.02, seat, 'OD', .12], [2.84, .57, seat, 'OD', .12, .12], [2.97, .57, seat + .02, 'DD', 0],
  // Vanity: through the basin and up to the raised end, then back along the shelf.
  [3.95, .57, vanity, 'OD', .15, .13], [4.3, .78, vanity, 'OD', .2], [5.3, .78, vanity, 'OD', 0, wide], [5.68, .78, shelf, 'OD', 0], [5.95, .78, shelf, 'HO', .2], [5.95, .21, shelf, 'DH', .2],
  // Down the towel to the bath, hopping from bath toy to bath toy, and down the bath mat.
  [2.97, .21, shelf, 'DD', 0], [2.12, .21, bath, 'DD', .1], [1.92, .42, bath, 'DD', .15, .1], ...pads.map(([x, y]) => [x, y, bath, 'DD', .1]), [.4, .42, bath, 'DO', .2, wide], [.4, 1.04, bath, 'DD', 0], [.4, 2.35, 0, 'HH', 0],
  // The loop, the shower, and back to the straight.
  [.4, 2.65, 0, 'TH', .2], [1.1, 2.65, 0, 'TM', .25], [1.1, 1.7, 0, 'TM', .27], [1.8, 1.7, 0, 'TM', .27], [1.8, 3.1, 0, 'HH', 0], [1.8, 3.95, 0, 'HH', .3], [.45, 3.95, 0, 'HH', .3],
]
/** Over the bathroom scales and a row of toilet rolls: cuts off the loop. */
const shortcut = { path: [[1.15, 2.65], [1.78, 2.65]], half: .12 }

// ---------------------------------------------------------------- what cars drive on, hit and see
const surfaces = [], shapes = [], colliders = [], loose = []
function surface(kind, points, { grip = 1, noRecover = false } = {}) {
  let group = surfaces.find(s => s.kind === kind && s.grip === grip && s.noRecover === noRecover)
  if (!group) surfaces.push(group = { kind, grip, noRecover, tris: [] })
  for (let i = 1; i + 1 < points.length; i++) group.tris.push(...[points[0], points[i], points[i + 1]].flat().map(r2))
}
const at3 = ([x, y, z]) => [X(x), Y(y), Z(z)]
const sheet = (n, c, points, g) => shapes.push({ k: 'sheet', n, c, g, p: points.map(p => at3(p).map(r2)) })
const flat = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]
/** A flat place to drive, drawn as a slab `thick` deep. */
function slab(name, kind, x0, y0, x1, y1, z, thick, c, { g, more, roof } = {}) {
  surface(kind, flat(x0, y0, x1, y1, z).map(at3), more)
  box(name, (x0 + x1) / 2, (y0 + y1) / 2, z - thick, x1 - x0, y1 - y0, thick, c, { g, roof, solid: false })
}
/** A straight ramp between two spots, `w` wide. */
function ramp(name, from, to, w, c, { g, more } = {}) {
  const [ax, ay, az] = from, [bx, by, bz] = to, l = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / l * w / 2, ny = (bx - ax) / l * w / 2
  const p = [[ax - nx, ay - ny, az], [bx - nx, by - ny, bz], [bx + nx, by + ny, bz], [ax + nx, ay + ny, az]]
  surface('ramp', p.map(at3), more)
  sheet(name, c, p, g)
}
/** A box: middle on the plan and sizes. solid: cars hit it. */
function box(name, x, y, z, w, d, h, c, { heading = 0, g, roof, solid = true } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading }
  shapes.push({ k: 'box', n: name, ...item, c, g, roof })
  if (solid) colliders.push({ name, ...item })
}
/** An upright cylinder that cars hit. */
function can(name, x, y, z, radius, h, c, { g } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g })
  colliders.push({ name, ...item, outline: Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))]) })
}
/** Something solid under a place cars drive on: its top stays just below their wheels. */
function under(name, x0, y0, x1, y1, z0, z1, c, g) {
  box(name, (x0 + x1) / 2, (y0 + y1) / 2, z0, x1 - x0, y1 - y0, z1 - z0 - .016, c, { g })
}
/** The spots of an oval, anticlockwise on the plan. */
const sides = 40
const oval = (x, y, rx, ry, z) => Array.from({ length: sides }, (_, i) => [x + rx * Math.cos(i * 2 * Math.PI / sides), y + ry * Math.sin(i * 2 * Math.PI / sides), z])
/** Fills between two rings of as many spots. */
function band(kind, name, c, inner, outer, { g, more } = {}) {
  inner.forEach((a, i) => {
    const j = (i + 1) % inner.length, p = [a, outer[i], outer[j], inner[j]]
    surface(kind, p.map(at3), more)
    sheet(name, c, p, g)
  })
}

const white = '#f2f3f1', cream = '#f3dfae', oak = '#c99a63', teal = '#4f9aa3', coral = '#e2745c', navy = '#34506e', sand = '#dcc7a0', leaf = '#6d9c68', sun = '#f2c14b', sea = '#8fd0e4'

// The room.
surface('floor', flat(0, 0, room.x, room.y, 0).map(at3))
box('Floor', room.x / 2, room.y / 2, -.02, room.x, room.y, .02, '#9fb4b8', { solid: false })
box('Wall.back', room.x / 2, -.03, 0, room.x + .12, .06, 1.25, '#e4ece8')
box('Wall.left', -.03, room.y / 2, 0, .06, room.y, 1.25, '#dbe6e3')
colliders.push({ name: 'Wall.right', x: r2(X(room.x) + 16), y: 0, halfX: 16, halfY: 1600, heading: 0, z0: 0, z1: 700 },
  { name: 'Wall.front', x: 0, y: r2(Y(room.y) + 16), halfX: 2000, halfY: 16, heading: 0, z0: 0, z1: 700 })
const runner = { x0: .55, y0: 4.6, x1: 5.3, y1: 5.0 }
sheet('Runner', '#7fa9b5', flat(runner.x0, runner.y0, runner.x1, runner.y1, .0012))
// Puddles that never dry, each to one side of its lane with a dry way past.
const wetFloor = { grip: .3, noRecover: true }
/** A puddle's outline: an oval leaning over by `lean`, pushed in and out by waves [how many round, how far, from where]. */
function spilt([x, y], [rx, ry], lean, waves, z) {
  return Array.from({ length: 72 }, (_, i) => {
    const a = i * Math.PI / 36, r = 1 + waves.reduce((sum, [n, far, from]) => sum + far * Math.cos(n * a + from), 0), u = rx * r * Math.cos(a), v = ry * r * Math.sin(a)
    return [x + u * Math.cos(lean) - v * Math.sin(lean), y + u * Math.sin(lean) + v * Math.cos(lean), z]
  })
}
// The first is long, with a waist; the second broad and short, with a tongue running off along the lane.
for (const [at, size, lean, waves] of [[[4.668, 3.24], [.098, .262], .05, [[2, -.05, .3], [3, .09, 1.9], [5, .05, .4], [7, .02, 2.2]]],
  [[3.882, 3.36], [.112, .20], -.16, [[1, .16, -1.75], [3, .09, .2], [4, .07, 2.6], [6, .03, 1.1]]]]) {
  const edge = spilt(at, size, lean, waves, .0004)
  surface('wet', [[...at, .0004], ...edge, edge[0]].map(at3), wetFloor)
  sheet('Puddle', sea, spilt(at, size, lean, waves, .0014))
}
// The shower tray, and the wooden strip along its front that stays dry.
const showerTray = { x0: .78, x1: 1.44, y0: 3.72, y1: 4.13, dry: 4.02 }
sheet('Shower tray', '#e9eef0', flat(showerTray.x0, showerTray.y0, showerTray.x1, showerTray.dry, .0014))
slab('Duckboard', 'bench', showerTray.x0, showerTray.dry, showerTray.x1, showerTray.y1, .006, .006, '#b9854f')

// Under the vanity, and what holds it up.
box('Pipes', 5.1, .4, 0, 2.2, .16, .7, '#aab4b8', { g: 'vanity' })
box('Vanity drawers', 5.08, 1.02, 0, 1.1, .2, vanity - .06, oak, { g: 'vanity' })

// The floor: big things between the lanes.
box('Towel stack', 5.575, 1.65, 0, .2, .75, .16, coral)
box('Spare rolls', 5.575, 2.5, 0, .2, .7, .11, white)
// The gaps on either side of them, which would let a car through from lane to lane.
box('Spare rolls', 5.6, 2.09, 0, .18, .1, .1, white)
box('Spare rolls', 5.6, 2.925, 0, .18, .12, .1, white)
box('Radiator', 5.575, 3.45, 0, .16, .9, .2, '#e9ecec')
box('Rolled towels', 4.925, 3.2, 0, .24, 1.35, .13, teal)
box('Toy crate', 4.275, 3.5, 0, .24, 1.3, .15, sun)
box('Storage boxes', 3.6, 3.3, 0, .28, 1.35, .15, navy)
box('Step stool', 2.5, 3.8, 0, .85, .85, .2, oak)
box('Laundry basket', 1.45, 2.16, 0, .26, .44, .24, sand)
box('Tall plant', .72, 1.75, 0, .2, .5, .2, leaf)

// The hairbrush: a low ramp on the slalom's first straight. Its landing is dry and level.
ramp('Hairbrush', [5.25, 2.55, 0], [5.25, 2.85, .055], .34, coral)
box('Hairbrush back', 5.25, 2.835, 0, .34, .02, .038, coral, { solid: false })
// The scales: their spring (hazards.ts) throws a car on. Too slow and it meets the rolls.
const scale = { x0: 1.2, x1: 1.4, spring: 1.32, z: .008 }
surface('bench', flat(scale.x0, 2.65 - shortcut.half, scale.x1, 2.65 + shortcut.half, scale.z).map(at3), { noRecover: true })
box('Bubble-bath box', 1.45, 2.5, 0, .42, .05, .08, coral)
box('Bubble-bath box', 1.37, 2.805, 0, .58, .05, .08, leaf)
box('Toilet rolls', 1.445, 2.65, 0, .055, .24, .032, white)
// Nobody gets by beside the scales: one between their back row and the laundry basket, and three round the end of the front row.
box('Bubble-bath box', 1.45, 2.427, 0, .2, .09, .08, coral)
box('Bubble-bath box', 1.09, 2.87, 0, .16, .075, .08, leaf)
box('Bubble-bath box', 1.58, 2.875, 0, .1, .08, .08, leaf)
box('Bubble-bath box', 1.61, 3.01, 0, .06, .18, .08, leaf)

/** Things stacked beside the low end of a ramp that runs up towards -y, each a little higher than the ramp: nobody slips off where it is too low to fall. */
function stacks(name, x, foot, slope, wide, c) {
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) box(name, x + side * (wide / 2 + .045), foot + .05 - k * .17 - .085, 0, .08, .17, Math.max(.05, (k + .7) * .17 * slope + .045), k % 2 ? c : white)
}

// The toilet: up an unrolled toilet roll, round either side of the seat, and out at the back.
const loo = { x: 2.59, y: .86, half: .385, back: .42, straight: .85, front: 1.235, round: .07, hole: [.15, .21], pool: [.108, .152, .34] }
/** Is this spot on the seat? Straight sides, a round front, and rounded corners at the back. */
const onSeat = (x, y) => {
  const dx = Math.abs(x - loo.x)
  if (dx > loo.half || y < loo.back) return false
  if (y > loo.straight) return (dx / loo.half) ** 2 + ((y - loo.straight) / (loo.front - loo.straight)) ** 2 <= 1
  const cx = dx - (loo.half - loo.round), cy = loo.back + loo.round - y
  return cx <= 0 || cy <= 0 || Math.hypot(cx, cy) <= loo.round
}
/** Its edge, one spot for each round the bowl. */
const seatEdge = oval(0, 0, 1, 1, 0).map(([cos, sin]) => {
  let near = .1, far = .8
  for (let i = 0; i < 30; i++) { const r = (near + far) / 2; if (onSeat(loo.x + cos * r, loo.y + sin * r)) near = r; else far = r }
  return [loo.x + cos * near, loo.y + sin * near, seat]
})
ramp('Toilet-roll ramp', [2.55, 2.36, 0], [2.55, 1.25, seat], .32, white)
// The paper is level by the time it meets the seat, and runs on over its front: a step there would stop a slow car.
surface('bench', flat(2.39, 1.08, 2.71, 1.25, seat).map(at3))
stacks('Toilet rolls', 2.55, 2.36, .378, .32, sand)
band('bench', 'Toilet seat', white, oval(loo.x, loo.y, ...loo.hole, seat), seatEdge)
box('Cistern panel', 2.6, .37, 0, .7, .08, seat + .08, white)
under('Toilet base', 2.42, .5, 2.76, 1.05, 0, .33, white)
surface('pit', oval(loo.x, loo.y, loo.hole[0] + .02, loo.hole[1] + .02, .37).map(at3), { noRecover: true })
// It ends right at the vanity's edge, level with its top: any lip there stops a car dead.
ramp('Plank', [2.89, .57, seat], [3.90, .57, vanity], .3, oak)

// Vanity: a wooden top with a basin let into it, and a raised end level with the shelf along the wall behind.
const top = { x0: 3.9, x1: 5.3, y0: .42, y1: 1.13 }, basin = { x: 4.84, y: .78, rx: .37, ry: .26, deep: .07 }, onVanity = { g: 'vanity' }
{
  // The top, with a hole where the basin is: out from its rim to the edges of the part around it.
  const x0 = 4.4, x1 = top.x1, rim = oval(basin.x, basin.y, basin.rx, basin.ry, vanity)
  slab('Vanity top', 'bench', top.x0, top.y0, x0, top.y1, vanity, .04, oak, { g: 'vanity', roof: true })
  const corners = [[x0, top.y0], [x1, top.y0], [x1, top.y1], [x0, top.y1]].map(([x, y]) => Math.atan2((y - basin.y) / basin.ry, (x - basin.x) / basin.rx))
  const edge = rim.map((_, i) => {
    // The spot on the square nearest this way, moved on to a corner when one is close.
    let a = i * 2 * Math.PI / sides
    const near = corners.find(c => Math.abs(Math.atan2(Math.sin(c - a), Math.cos(c - a))) < Math.PI / sides + 1e-9)
    if (near !== undefined) a = near
    const dx = basin.rx * Math.cos(a), dy = basin.ry * Math.sin(a)
    const t = Math.min(dx > 0 ? (x1 - basin.x) / dx : (x0 - basin.x) / dx, dy > 0 ? (top.y1 - basin.y) / dy : dy < 0 ? (top.y0 - basin.y) / dy : Infinity)
    return [basin.x + dx * t, basin.y + dy * t, vanity]
  })
  band('bench', 'Vanity top', oak, rim, edge, onVanity)
  // The basin: level at its rim and in the middle, so a car rolls in and out. Its sides let a car slide back down.
  const ring = part => oval(basin.x, basin.y, basin.rx * part, basin.ry * part, vanity - basin.deep * (1 + Math.cos(Math.PI * part)) / 2)
  for (let k = 0; k < 8; k++) band('gutter', 'Basin', k % 2 ? '#f6f8f8' : '#e7eef0', ring(Math.max(.02, k / 8)), ring((k + 1) / 8), onVanity)
  surface('gutter', ring(.02).map(at3))
  // What hides a car on the floor: from under the basin to the raised end, with the way up between them.
  shapes.push({ k: 'box', n: 'Vanity', x: r2(X((x0 + 5.68) / 2)), y: r2(Y((top.y0 + top.y1) / 2)), z0: r2(Z(vanity - .13)), z1: r2(Z(vanity - .1)), halfX: r2((5.68 - x0) / 2 * metre), halfY: r2((top.y1 - top.y0) / 2 * metre), heading: 0, c: oak, g: 'vanity', roof: true })
  // Up to the raised end.
  surface('ramp', [[x1, top.y0, vanity], [5.68, top.y0, shelf], [5.68, top.y1, shelf], [x1, top.y1, vanity]].map(at3))
  sheet('Vanity ramp', '#b98553', [[x1, top.y0, vanity], [5.68, top.y0, shelf], [5.68, top.y1, shelf], [x1, top.y1, vanity]], 'vanity')
  slab('Raised end', 'bench', 5.68, .42, 6.2, top.y1, shelf, .06, sand, { g: 'vanity', roof: true })
}
// A tiled ledge along the wall, so that nothing gets in behind the shaver.
box('Tile ledge', 4.0, .025, shelf, 2.0, .05, .03, teal, { g: 'vanity' })
slab('Shelf', 'bench', 2.95, 0, 6.2, .42, shelf, .06, sand, { g: 'vanity', roof: true })
// It runs from the toilet to the top of the ramp: a gap would let a car slip under the shelf and drop out of sight.
under('Shelf front', 2.98, .34, 3.9, .42, seat + .02, shelf, '#cdb892', 'vanity')
under('Shelf front', 3.9, .34, 5.68, .42, vanity - .02, shelf, '#cdb892', 'vanity')
// The toothpaste tube lies in the corner by the plank, its nozzle towards the lane: solid, from the crimp at its end to its neck.
const tube = { x: 4.085, y: .985, heading: -.42, half: .115, back: .062, front: .046, neck: .036, high: .034 }, cap = { x: 4.10, y: 1.085, radius: .0155, high: .021 }
{
  const cos = Math.cos(tube.heading), sin = Math.sin(tube.heading), { half, back, front, neck } = tube
  const outline = [[-half - .006, -back], [half, -front], [half + neck, -.012], [half + neck, .012], [half, front], [-half - .006, back]].map(([u, v]) => [r2((u * cos - v * sin) * metre), r2((u * sin + v * cos) * metre)])
  const reach = k => Math.max(...outline.map(p => Math.abs(p[k])))
  colliders.push({ name: 'Toothpaste tube', x: r2(X(tube.x)), y: r2(Y(tube.y)), z0: r2(Z(vanity)), z1: r2(Z(vanity + tube.high)), halfX: reach(0), halfY: reach(1), heading: 0, outline })
  const r = r2(cap.radius * metre)
  colliders.push({ name: 'Toothpaste cap', x: r2(X(cap.x)), y: r2(Y(cap.y)), z0: r2(Z(vanity)), z1: r2(Z(vanity + cap.high)), halfX: r, halfY: r, heading: 0,
    outline: Array.from({ length: 12 }, (_, i) => [r2(r * Math.cos(i * Math.PI / 6)), r2(r * Math.sin(i * Math.PI / 6))]) })
}
box('Basket', 6.17, .56, shelf, .05, 1.1, .1, teal, onVanity)

// The bath: a towel down to it, a deck at each end, and bath toys between them.
ramp('Towel', [2.97, .21, shelf], [2.12, .21, bath], .36, coral)
const tub = { x0: .05, x1: 2.2, y0: .03, y1: 1.05 }, noRest = { noRecover: true }, tray = '#a8713f'
slab('Bath deck', 'bench', 1.83, tub.y0, tub.x1, .9, bath, .03, tray)
slab('Bath end', 'bench', .08, .08, .63, tub.y1 + .02, bath, .03, tray)
// Where a deck stops short of the wall the bath's rim carries on to it, sloping off the boards: without it a car drops behind the
// bath, or into the water under the boards.
const rim = .501
for (const p of [
  [[.08, .08, bath], [.08, 1.07, bath], [0, 1.07, rim], [0, 0, rim]],              // by the taps
  [[.08, .08, bath], [0, 0, rim], [.63, 0, rim], [.63, .08, bath]],                 // behind the far deck
  [[1.83, .03, bath], [1.83, 0, rim], [2.2, 0, rim], [2.2, .03, bath]],             // behind the near one
]) surface('bench', p.map(at3), noRest)
/** The pads throw a car that comes at speed on to the next, and sink under a slow one (hazards.ts). The first is tucked under the deck. */
const floats = pads.map(([x, y]) => {
  const z = bath - .008
  surface('float', oval(x, y, padRadius, padRadius, z).map(at3), noRest)
  return { x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), radius: r2(padRadius * metre) }
})
surface('pit', flat(tub.x0, tub.y0, tub.x1, tub.y1, water).map(at3), noRest)
// The enamel: its rim stands a little above the water, and below what cars drive on.
under('Bath side', tub.x0, tub.y1 - .06, tub.x1, tub.y1, 0, bath - .02, white)
under('Bath side', tub.x0, tub.y0 - .02, tub.x1, tub.y0 + .04, 0, bath - .02, white)
under('Bath side', tub.x1 - .06, tub.y0, tub.x1, tub.y1, 0, bath - .02, white)
under('Bath side', tub.x0 - .02, tub.y0, tub.x0 + .04, tub.y1, 0, bath - .02, white)
ramp('Bath mat', [.4, 1.06, bath], [.4, 2.35, 0], .34, teal)

stacks('Folded flannels', .4, 2.35, .403, .34, coral)

// Things that get knocked about.
function knick(name, x, y, z, w, d, h, c, heading = 0) {
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c })
}
// Ear buds, spilt across the lane. They lie lower than a car's body, so they never stop one: hazards.ts scatters them.
for (let i = 0; i < 16; i++) knick('Ear bud.' + i, 3.25 + .09 * Math.sin(i * 2.4), 3.55 + .016 * (i - 7.5), 0, .073, .006, .0035, i % 3 ? white : '#f6c9c4', r2(i * 1.9 % 3.1))

// ---------------------------------------------------------------- the middle of the road, every 4 cm
const fine = []
{
  const n = route.length, corners = route.map((b, i) => {
    const a = route[(i + n - 1) % n], c = route[(i + 1) % n], to = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l, l] }
    const into = to(a, b), out = to(b, c), turn = Math.atan2(into[0] * out[1] - into[1] * out[0], into[0] * out[0] + into[1] * out[1])
    return { b, into, out, turn, back: Math.min((b[4] ?? round) * Math.tan(Math.abs(turn) / 2), into[2] / 2, out[2] / 2) }
  })
  let width = wide
  for (const [i, { b, into, out, turn, back }] of corners.entries()) {
    width = b[5] ?? width
    const next = corners[(i + 1) % n], push = (x, y, z) => fine.push(Object.assign([X(x), Y(y), Z(z), width * metre], { kind: b[3] }))
    if (Math.abs(turn) < .02 || back < 1e-6) push(b[0], b[1], b[2])
    else {
      const r = back / Math.tan(Math.abs(turn) / 2), side = Math.sign(turn), start = [b[0] - into[0] * back, b[1] - into[1] * back]
      const centre = [start[0] - into[1] * side * r, start[1] + into[0] * side * r], dx = start[0] - centre[0], dy = start[1] - centre[1]
      for (let k = 0; k <= 14; k++) { const a = turn * k / 14; push(centre[0] + dx * Math.cos(a) - dy * Math.sin(a), centre[1] + dx * Math.sin(a) + dy * Math.cos(a), b[2]) }
    }
    const length = out[2] - back - next.back
    for (let k = 1; k < 12 && length > 0; k++) push(b[0] + out[0] * (back + length * k / 12), b[1] + out[1] * (back + length * k / 12), b[2] + (next.b[2] - b[2]) * k / 12)
  }
}
const triangles = surfaces.flatMap(s => Array.from({ length: s.tris.length / 9 }, (_, i) => s.tris.slice(i * 9, i * 9 + 9)))
/** The heights of everything to drive on at this spot. */
const heights = (x, y) => triangles.flatMap(([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
  const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
  if (Math.abs(d) < 1e-9) return []
  const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
  return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? [] : [u * az + v * bz + (1 - u - v) * cz]
})
/** The road follows whatever is nearest to its own height here. */
function settle([x, y, z]) {
  let best = z, off = 45
  for (const h of heights(x, y)) if (Math.abs(h - z) < off || (Math.abs(h - z) < 6 && h > best)) { off = Math.abs(h - z); best = h }
  return [r2(x), r2(y), r2(best)]
}
const legs = fine.map((p, i) => { const q = fine[(i + 1) % fine.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) })
const total = legs.reduce((a, b) => a + b), count = Math.round(total / 21.8), points = [], edges = [], kinds = []
for (let i = 0, run = 0; i < fine.length && points.length < count; i++) {
  const a = fine[i], b = fine[(i + 1) % fine.length]
  for (; run <= legs[i] && points.length < count; run += total / count) {
    points.push(settle(a.map((v, k) => v + (b[k] - v) * run / legs[i])))
    edges.push(r2(a[3]))
    kinds.push(a.kind)
  }
  run -= legs[i]
}
// Where the floor gives the road more room, it widens and narrows little by little.
for (const way of [1, -1]) for (let k = 0; k < 2 * count; k++) {
  const i = (way * k + 2 * count) % count, last = (i - way + count) % count
  if (points[i][2] < 1 && edges[i] > half) edges[i] = r2(Math.min(edges[i], Math.max(half, edges[last]) + 4))
}

// ---------------------------------------------------------------- the edges of the road
const wrap = i => (i % count + count) % count
const along = i => { const a = points[wrap(i - 1)], b = points[wrap(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
const beside = (i, side, off) => { const [dx, dy] = along(i), p = points[wrap(i)]; return [p[0] - dy * side * off, p[1] + dx * side * off] }
const stands = (x, y, z) => heights(x, y).some(h => h < z + 6 && h > z - 14)
const solidNear = (x, y, z, near) => colliders.some(c => {
  if (c.z1 < z + 8 || c.z0 > z + 10) return false
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY)) < near
})
const offShortcut = (x, y) => { const [[ax, ay], [bx]] = shortcut.path; return Math.hypot(Math.max(0, X(ax) - x, x - X(bx)), y - Y(ay)) }
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i]) || z < 5 && offShortcut(x, y) < shortcut.half * metre
/** Would a block here stand in the side of a ramp? */
const inRamp = (x, y, z) => heights(x, y).some(h => h > z + 6 && h < z + 60)
// Where furniture lines the road it is the edge; the open floor between gets tape, unless that gap is too short to be worth a strip.
const furnished = [new Set(), new Set()]
for (const [side, at] of [[-1, 0], [1, 1]]) {
  const mixed = i => kinds[wrap(i)][at] === 'M', open = points.map((p, i) => mixed(i) && !solidNear(...beside(i, side, edges[i] + 16), p[2], 40))
  for (let i = 0; i < count; i++) if (mixed(i)) {
    let a = i, b = i
    while (open[wrap(a - 1)] && i - a < 12) a--
    while (open[wrap(b + 1)] && b - i < 12) b++
    open[i] = open[i] && (b - a > 9 || kinds[wrap(a - 1)][at] === 'T' || kinds[wrap(b + 1)][at] === 'T')
  }
  for (let i = 0; i < count; i++) if (mixed(i)) {
    if (solidNear(...beside(i, side, edges[i] + 16), points[i][2], 40)) furnished[at].add(i)
    kinds[i] = at ? kinds[i][0] + 'HT'[+open[i]] : 'HT'[+open[i]] + kinds[i][1]
  }
}
{
  // Rows of toiletries fill what is open along the hard edges.
  const paints = [teal, white, coral, sand, navy, leaf], clear = 4
  let made = 0
  for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
    const hard = k => kinds[wrap(k)][side < 0 ? 0 : 1] === 'H' && !furnished[side < 0 ? 0 : 1].has(wrap(k))
    if (!hard(i)) continue
    for (const long of [84, 56, 30, 18]) {
      const deep = 26, i2 = i + Math.round(long / 2 / 21.8), z = points[wrap(i2)][2], [x, y] = beside(i2, side, edges[wrap(i2)] + deep / 2 + 3), [dx, dy] = along(i2)
      if (!hard(i2)) continue
      const spots = [-1, -.5, 0, .5, 1].flatMap(a => [-1, 0, 1].map(b => [x + dx * a * long / 2 - dy * b * deep / 2, y + dy * a * long / 2 + dx * b * deep / 2]))
      if (spots.some(([px, py]) => !stands(px, py, z) || inRamp(px, py, z) || onRoad(px, py, z) || solidNear(px, py, z, clear))) continue
      const tall = [22, 34, 44, 28][made % 4], item = { x: r2(x), y: r2(y), z0: r2(z), z1: r2(z + tall), halfX: long / 2, halfY: deep / 2, heading: r2(Math.atan2(dy, dx)) }
      shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length], g: z > 390 ? 'vanity' : undefined })
      colliders.push({ name: 'Edge block', ...item })
      break
    }
  }
  // Behind the tape a few things stand about, as they would on any bathroom floor: a longer one with a round one by it.
  for (const side of [-1, 1]) for (let i = 9; i < count; i++) {
    if ((i + (side > 0 ? 13 : 0)) % 27 || ![-2, -1, 0, 1, 2, 3].every(d => kinds[wrap(i + d)][side < 0 ? 0 : 1] === 'T')) continue
    for (const [k, long, off] of [[i, made % 3 ? 84 : 30, 24], [i + 3, 0, 32]]) {
      const reach = long ? long / 2 : 11, z = points[wrap(k)][2], [x, y] = beside(k, side, edges[wrap(k)] + off + 11), [dx, dy] = along(k)
      const spots = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => [x + dx * a * reach - dy * b * 13, y + dy * a * reach + dx * b * 13]))
      if (spots.some(([px, py]) => !stands(px, py, z) || inRamp(px, py, z) || onRoad(px, py, z) || solidNear(px, py, z, clear))) continue
      const tall = [22, 34, 44, 28][made % 4], item = { x: r2(x), y: r2(y), z0: r2(z), z1: r2(z + tall), halfX: long ? reach : 11, halfY: long ? 13 : 11, heading: long ? r2(Math.atan2(dy, dx) + (made % 5 - 2) * .06) : 0 }
      shapes.push({ k: long ? 'box' : 'can', n: 'Edge block', ...item, c: paints[made++ % paints.length] })
      colliders.push({ name: 'Edge block', ...item, ...!long && { outline: Array.from({ length: 10 }, (_, q) => [r2(11 * Math.cos(q * Math.PI / 5)), r2(11 * Math.sin(q * Math.PI / 5))]) } })
    }
  }
  // Small things close whatever a car could still slip through between them.
  const small = 9
  for (const side of [-1, 1]) for (let k = 0; k < count * 3; k++) {
    const i = Math.floor(k / 3), t = k % 3 / 3, j = wrap(i + 1), z = points[i][2]
    if (kinds[i][side < 0 ? 0 : 1] !== 'H' || furnished[side < 0 ? 0 : 1].has(i)) continue
    const a = beside(i, side, edges[i] + 16), b = beside(j, side, edges[j] + 16), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t
    if (solidNear(x, y, z, 6) || !stands(x, y, z) || inRamp(x, y, z) || onRoad(x, y, z)) continue
    const item = { x: r2(x), y: r2(y), z0: r2(z), z1: r2(z + 24), halfX: small, halfY: small, heading: 0 }
    shapes.push({ k: 'can', n: 'Edge block', ...item, c: paints[made++ % paints.length], g: z > 390 ? 'vanity' : undefined })
    colliders.push({ name: 'Edge block', ...item, outline: Array.from({ length: 10 }, (_, q) => [r2(small * Math.cos(q * Math.PI / 5)), r2(small * Math.sin(q * Math.PI / 5))]) })
  }
  console.log(made, 'edge blocks')
  for (const side of [-1, 1]) for (let i = 0, open = 0; i <= count; i++) {
    const [x, y] = beside(i, side, edges[wrap(i)] + 12)
    if (i < count && kinds[i][side < 0 ? 0 : 1] === 'H' && !solidNear(x, y, points[i][2], 24)) open++
    else { if (open > 1) console.log(`  ${side < 0 ? 'left' : 'right'} edge open for ${open * 4} cm, ending at ${(points[wrap(i)][0] / metre + room.x / 2).toFixed(2)}, ${(points[wrap(i)][1] / metre + room.y / 2).toFixed(2)}`); open = 0 }
  }
}

// Along the bath mat there is a line to follow already.
points.forEach(([x, y], i) => { if (x > X(runner.x0) && x < X(runner.x1) && y > Y(runner.y0) && y < Y(runner.y1)) kinds[i] = kinds[i].replaceAll('T', 'R') })

// ---------------------------------------------------------------- hazards (src/bathroom/hazards.ts)
const patch = (x0, y0, x1, y1, z) => ({ x: r2(X((x0 + x1) / 2)), y: r2(Y((y0 + y1) / 2)), z: r2(Z(z)), halfX: r2((x1 - x0) / 2 * metre), halfY: r2((y1 - y0) / 2 * metre) })
const spot = (x, y, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) }), size = v => r2(v * metre)
const hazards = {
  flush: { ...spot(loo.x, loo.y, seat), reachX: size(.31), reachY: size(.36) },
  // The paste is out, across the middle of the lane: the way past is behind it, or round its front by the basin.
  paste: { tube: { ...spot(tube.x, tube.y, vanity), heading: tube.heading, half: size(tube.half), back: size(tube.back), front: size(tube.front), neck: size(tube.neck), high: size(tube.high) },
    cap: { ...spot(cap.x, cap.y, vanity), radius: size(cap.radius), high: size(cap.high) }, gel: patch(4.235, .68, 4.445, .925, vanity) },
  sink: { ...spot(basin.x, basin.y, vanity - basin.deep), rx: size(basin.rx), ry: size(basin.ry), plug: size(.045), stream: size(.12), rim: r2(Z(vanity)) },
  // It lies on the slope up to the raised end, across the back of the lane, and creeps out into it.
  brush: { ...spot(5.49, .5, vanity + .05), heading: .35, half: size(.085), radius: size(.017), creep: size(.21), slope: r2((shelf - vanity) / (5.68 - top.x1)) },
  shaver: { x0: r2(X(3.35)), x1: r2(X(4.75)), y: r2(Y(.13)), z: r2(Z(shelf)), radius: size(.07) },
  pads: floats,
  // Where the last pad throws a car.
  ashore: spot(.5, .42, bath),
  scales: { ...patch(scale.x0, 2.65 - shortcut.half, scale.x1, 2.65 + shortcut.half, scale.z), spring: r2(X(scale.spring)) },
  shower: { ...patch(showerTray.x0, showerTray.y0, showerTray.x1, showerTray.y1, 0), dry: r2(Y(showerTray.dry)) },
}
/** Water to draw: the bath, the toilet and the puddles (src/bathroom/water.ts). */
const pools = [{ n: 'bath', p: flat(tub.x0, tub.y0, tub.x1, tub.y1, water) }, { n: 'toilet', p: oval(loo.x, loo.y, ...loo.pool) }]
  .map(({ n, p }) => ({ n, p: p.map(q => at3(q).map(r2)) }))

const gate = (label, x, y, z, either = .2) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: r2(either * metre) })
const track = {
  id: 'bathroom', name: 'Bathroom', unitsPerMetre: metre, halfWidth: r2(half), railWidth: 0,
  points, start: { x: r2(X(1.35)), y: r2(Y(4.8)), z: 0, heading: 0 },
  gates: [gate('the radiator', 5.9, 3, 0), gate('the pipes', 5.1, .72, 0), gate('the hairbrush', 5.25, 3.3, 0), gate('the first puddle', 4.6, 3.3, 0), gate('the second puddle', 3.95, 3.3, 0),
    gate('the ear buds', 3.25, 3.55, 0), gate('the toilet-roll ramp', 2.55, 1.8, .2), gate('the toilet', 2.86, .85, seat, .52), gate('the sink', 4.84, .78, vanity - .07, .35), gate('the shelf', 4.4, .21, shelf),
    gate('the towel', 2.55, .21, .7), gate('the bath', 1.16, .42, bath, .5), gate('the bath mat', .4, 1.7, .26), gate('the shower', 1.1, 3.95, 0)],
  surfaces, colliders, loose, shade: [], overhead: [],
  // Nobody is put back where something would have them again before they can drive off.
  noRecover: [['Bowl', loo.x, loo.y, .72, .82, .4, .5], ['Basin', basin.x, basin.y, .78, .56, .68, .83], ['Toothpaste', 4.24, .86, .60, .50, .75, .83], ['Shaver', 4.05, .21, 1.7, .42, .85, .95], ['Bath toys', 1.94, .46, .24, .94, .5, .54], ['Shower', 1.11, 3.95, .72, .5, -.02, .05]]
    .map(([name, x, y, w, d, z0, z1]) => ({ name, x: r2(X(x)), y: r2(Y(y)), halfX: size(w / 2), halfY: size(d / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })),
  toSun: [.22, .58, -.78], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
writeFileSync(new URL('../../src/assets/bathroom/bathroom-track.json', import.meta.url),
  JSON.stringify({ track, edges, kinds, shortcut: { path: shortcut.path.map(([x, y]) => [r2(X(x)), r2(Y(y))]), half: r2(shortcut.half * metre) }, hazards, pools, seat: seatEdge.map(q => q.slice(0, 2).map(v => +v.toFixed(4))), loo, basin, shapes }) + '\n')
console.log(`lap ${(total / metre).toFixed(1)} m; ${count} points, ${shapes.length} shapes, ${colliders.length} colliders`)
// Anything solid standing in the road?
for (const c of colliders) for (const [i, p] of points.entries()) {
  if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) continue
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = p[0] - c.x, dy = p[1] - c.y
  const away = Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
  if (away < edges[i] - 3) { console.log(`  ${c.name} is ${Math.round(away)} units from the middle of the road at ${(p[0] / metre + room.x / 2).toFixed(2)}, ${(p[1] / metre + room.y / 2).toFixed(2)}`); break }
}
