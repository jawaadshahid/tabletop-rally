// The Supermarket track: writes src/assets/supermarket/supermarket-track.json, everything the game needs to drive and draw it.
// Run: node art/supermarket/build-supermarket.mjs
//
// Everything here is in metres: x to the right, y from the back wall towards the player, z up, 0 being the shop floor. The game's
// unit is 1/545 m. The camera looks from the front right, so tall things stand along the back wall and on the left.
import { writeFileSync } from 'node:fs'

const metre = 545, room = { x: 9.2, y: 7.0 }
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4
const X = x => (x - room.x / 2) * metre, Y = y => (y - room.y / 2) * metre, Z = z => z * metre
const place = p => `(${(p[0] / metre + room.x / 2).toFixed(2)}, ${(p[1] / metre + room.y / 2).toFixed(2)})`

/** Heights: the stock trolley's load, the pallet of drinks and the chest freezers' lids, the checkout's belt, and its packing shelf. */
const mid = .42, isle = .78, belt = .86, bag = .56
const half = .17, wide = .26, broad = .3
/** The road's own lines: along the front, up past the fruit, along the freezers, down the right, back between the shelves and the
 *  tills, and then along the freezers' lids and the belt. */
const front = 6.3, left = 1.1, back = 1.0, right = 8.55, aisle = 3.02, top = 3.95, down = 8.6

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right: T tape on the floor, which a car may cross, D a drop, W a fixture that is the edge by
// itself. `w` is the road's half width from there on.
const route = [
  // 1 Along the front of the shop, where a trolley has got away. 2 Up past the fruit and vegetables.
  [down, front, 0, 'TT', wide, .32], [left, front, 0, 'TT', half, .45], [left, 5.3, 0, 'WT', half], [left, 1.6, 0, 'TT', half],
  // 3 Along the freezers and the dairy cabinet: milk on the floor. 4 Down the right-hand end of the shelves.
  [left, back, 0, 'WT', half, .4], [8.2, back, 0, 'TT', half], [right, back, 0, 'TT', half, .4], [right, aisle, 0, 'TT', half, .38],
  // 5 Back between the shelves and the tills: up a flattened box on to the stock trolley, and up a banner to the pallet of drinks.
  [6.5, aisle, 0, 'DD', half], [5.35, aisle, mid, 'DD', half], [4.5, aisle, mid, 'DD', half], [2.65, aisle, isle, 'DD', half],
  // 6 Round on the pallet, and along the chest freezers over their sliding lids.
  [2.05, aisle, isle, 'DD', half, .34], [2.05, top, isle, 'DD', half, .34], [2.55, top, isle, 'DD', broad], [5.05, top, isle, 'DD', half],
  // 7 Over a bread tray on to the checkout's belt, past the scanner, down its chute to the packing shelf, and down an ironing board.
  [5.4, top, belt, 'WW', half], [7.5, top, belt, 'WW', half], [8.3, top, bag, 'DD', half], [down, top, bag, 'DD', half, .26], [down, 4.4, bag, 'DD', half], [down, 5.9, 0, 'TT', wide],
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

const vinyl = '#d9d4c7', white = '#eef0ee', steel = '#aeb4b8', dark = '#2b2f38', black = '#1c1c1f', red = '#d5402a', green = '#3f9a55', yellow = '#f2c230', kraft = '#b48a56', blue = '#2f66b3', cream = '#efe6d2'

// ---- The shop: its floor, the back and left walls to see, the other two only to stop cars.
surface('floor', [flat(0, 0, room.x, room.y, 0)], vinyl)
span('Wall.back', -.06, -.06, room.x + .1, 0, 0, 1.5, '#e4e1d8')
span('Wall.left', -.06, 0, 0, room.y + .1, 0, 1.5, '#dedbd1')
colliders.push({ name: 'Wall.right', x: X(room.x) + 16, y: 0, halfX: 16, halfY: 2000, heading: 0, z0: 0, z1: 900 }, { name: 'Wall.front', x: 0, y: Y(room.y) + 16, halfX: 2600, halfY: 16, heading: 0, z0: 0, z1: 900 })

// ---- 3: along the back wall, the freezers with their glass doors, then the open dairy cabinet.
const freezers = { x0: .35, x1: 4.35, y1: .8, doors: 5 }, dairy = { x0: 4.6, x1: room.x, y1: .8 }
span('Corner post', 0, 0, freezers.x0, .5, 0, 1.5, white)
for (let i = 0; i < freezers.doors; i++) {
  const w = (freezers.x1 - freezers.x0) / freezers.doors
  span('Freezer', freezers.x0 + i * w, 0, freezers.x0 + (i + 1) * w, freezers.y1, 0, 2.0, dark)
}
span('Cabinet end', freezers.x1, 0, dairy.x0, .84, 0, 2.0, white)
span('Dairy cabinet', dairy.x0, 0, dairy.x1, dairy.y1, 0, 2.0, white)

// ---- 2: fruit and vegetables on a stepped rack down the left wall, with the sprays over it.
const fruit = { x1: .9, y0: 1.55, y1: 5.35 }
span('Produce rack', 0, fruit.y0, fruit.x1, fruit.y1, 0, 1.2, '#30343a')
span('Fruit crates', .08, 1.0, .62, fruit.y0 - .04, 0, .52, green)
// By the way in: the sweet machines and the mat.
span('Sweet machines', .1, 5.5, .62, 6.05, 0, 1.25, red)
span('Door mat', .08, 6.15, .84, 6.92, 0, .012, '#3a3d42', { solid: false })

// ---- 4 and 5: the shelves down the middle, with a pyramid of tins at their right-hand end and a display at the other.
const shelves = { x0: 2.4, x1: 7.6, y0: 1.75, y1: 2.55 }
span('Gondola', shelves.x0, shelves.y0, shelves.x1, shelves.y1, 0, 1.5, cream, { g: 'gondola', roof: true })
span('Tin pyramid', shelves.x1 + .04, 1.82, shelves.x1 + .5, 2.48, 0, .62, red)
span('Crisp stand', shelves.x0 - .44, 1.82, shelves.x0 - .04, 2.48, 0, 1.2, yellow, { g: 'gondola', roof: true })
// Down the right wall, out of the picture's way: bread crates and a pallet truck.
span('Bread crates', 8.92, 1.5, 9.18, 2.5, 0, .45, '#8a5a36')
span('Water packs', 8.9, 4.75, 9.18, 5.6, 0, .34, blue)

// ---- 5: the way up. A flattened banana box leans on the stock trolley; a sale banner leans from that up to the pallet of drinks.
const truck = { x0: 4.5, x1: 5.35, y0: 2.78, y1: 3.26 }
ramp('ramp', [6.5, aisle, 0], [truck.x1, aisle, mid], .4, kraft, { noRecover: false })
propped('Banana box', [6.5, aisle, 0], [truck.x1 + .03, aisle, mid - .012], .4, 0, kraft)
surface('truck', [flat(truck.x0, truck.y0, truck.x1, truck.y1, mid)], '#c9a36b')
span('Stock trolley', truck.x0, truck.y0, truck.x1, truck.y1, 0, mid - .004, '#c2a06c', { top: true })
span('Trolley handle', truck.x0 + .3, truck.y0 - .03, truck.x1 - .3, truck.y0, mid, .5, steel, { solid: false })
ramp('ramp', [truck.x0, aisle, mid], [2.65, aisle, isle], .4, red, { noRecover: false })
propped('Sale banner', [truck.x0 - .02, aisle, mid], [2.68, aisle, isle - .012], .4, 0, '#c33a2a')

// ---- 6: the pallet of drinks, as high as the freezers beside it, with the road's turn on top.
const pallet = { x0: 1.56, x1: 2.65, y0: 2.72, y1: 4.44 }
surface('pallet', [flat(pallet.x0, pallet.y0, pallet.x1, pallet.y1, isle)], '#3f7fbf')
span('Drinks pallet', pallet.x0, pallet.y0, pallet.x1, pallet.y1, 0, isle - .004, '#3f7fbf', { top: true })
span('Price board', pallet.x0 + .04, 4.06, pallet.x0 + .1, 4.4, isle, .34, yellow)
can('Loose bottle', 1.74, 2.9, isle, .045, .2, '#4fa3d9')

// ---- 6: the chest freezers, end to end. Their lids are the road; `island` is the whole of their top, `pit` what is inside.
const island = { x0: pallet.x1, x1: 5.05, y0: 3.5, y1: 4.4, rim: .06, rail: .05, bays: 3 }
surface('lid', [flat(island.x0, island.y0, island.x1, island.y1, isle)], '#cfe3ea', { grip: .8, noRecover: true, draw: false })
surface('pit', [flat(island.x0 + island.rim, island.y0 + island.rim, island.x1 - island.rim, island.y1 - island.rim, isle - .3)], '#8fb0bf', { draw: false })
span('Chest freezer', island.x0, island.y0, island.x1, island.y1, 0, isle - .004, white, { top: true })

// ---- 7: the checkout. A bread tray bridges from the freezers to its belt; then the scanner, the chute and the packing shelf.
const till = { x0: 5.4, x1: 8.3, y0: 3.55, y1: 4.35, belt0: 5.4, belt1: 7.0, scan: 7.5, lane0: 3.72, lane1: 4.18 }
ramp('tray', [island.x1, top, isle], [till.belt0, top, belt], .4, '#d98a3a')
span('Bread tray', island.x1 - .03, top - .2, till.belt0 + .03, top + .2, isle - .05, .046, '#c2702c', { solid: false })
// Under it, between the freezers and the checkout, a bin: nobody drives through there from the front of the shop.
can('Waste bin', (island.x1 + till.x0) / 2, top, 0, .155, .62, '#5a6066')
surface('belt', [flat(till.belt0, till.lane0, till.belt1, till.lane1, belt)], black, { noRecover: true, draw: false })
surface('scanner', [flat(till.belt1, till.lane0, till.scan, till.lane1, belt)], steel, { noRecover: true })
span('Checkout', till.x0, till.y0, till.scan, till.y1, 0, belt - .004, '#5b6168', { top: true })
span('Chute base', till.scan, till.y0, till.x1, till.y1, 0, bag - .004, '#5b6168', { top: true })
// Its sides stand a little over the belt: the customer's rail, and the cashier's desk with the till on it.
span('Belt rail', till.x0, till.lane1, till.scan, till.lane1 + .05, belt, .035, steel)
span('Cashier desk', till.x0, till.y0, till.scan, till.lane0, belt, .07, '#4a4f55')
span('Till', 6.55, till.y0 + .01, 6.95, till.lane0 - .02, belt + .07, .36, dark, { g: 'till', roof: true })
span('Card reader', 7.12, till.lane1 + .06, 7.24, till.y1 - .01, belt, .14, dark)
span('Lane light', 5.4, till.y0 + .02, 5.46, till.y0 + .08, belt + .07, .75, steel, { g: 'lane', roof: true })
span('Sweets rack', 5.6, till.y1, 6.9, till.y1 + .24, 0, .8, '#d9a53a')
ramp('chute', [till.scan, top, belt], [till.x1, top, bag], till.lane1 - till.lane0, steel)
span('Chute side', till.scan, till.lane1, till.x1, till.lane1 + .05, bag, belt - bag + .03, steel)
span('Chute side', till.scan, till.lane0 - .05, till.x1, till.lane0, bag, belt - bag + .03, steel)
const shelf = { x0: till.x1, x1: 8.96, y0: 3.55, y1: 4.44 }
surface('packing', [flat(shelf.x0, shelf.y0, shelf.x1, shelf.y1, bag)], '#c9cdd0')
span('Packing shelf', shelf.x0, shelf.y0, shelf.x1, shelf.y1, 0, bag - .004, '#8d9297', { top: true })
span('Carrier bags', 8.34, 3.58, 8.5, 3.74, bag, .16, '#e07a2c')
span('Bag roll', 8.83, 3.6, 8.91, 3.84, bag, .07, '#f1efe9')
can('Charity tin', 8.86, 4.34, bag, .036, .106, blue)
ramp('ramp', [down, 4.4, bag], [down, 5.9, 0], .42, '#9bb7c9', { noRecover: false })
propped('Ironing board', [down, 4.42, bag - .01], [down, 5.82, .03], .42, 0, '#8fa9ba')

// ---- Big things on the open floor, to steer by: baskets, the mop bucket and its sign, the trolleys in their bay, where the one that
// got away came from, and flowers in buckets at the end of the checkout.
span('Basket stack', 3.0, 4.62, 3.46, 4.94, 0, .62, red)
can('Mop bucket', 6.05, 5.22, 0, .15, .32, yellow)
span('Wet floor sign', 6.42, 5.02, 6.7, 5.34, 0, .6, yellow)
span('Trolley bay', 3.58, 4.5, 4.02, 6.0, 0, .95, steel)
span('Flower buckets', 7.15, 4.42, 8.25, 4.7, 0, .5, '#3b7a4a')
// In the dairy aisle: the carton that was dropped, and the sign someone stood over it.
span('Wet floor sign', 5.05, 1.34, 5.33, 1.66, 0, .6, yellow)
span('Dropped carton', 5.62, .84, 5.82, .92, 0, .075, white, { solid: false })

// ---- Loose things: sweets from the machine by the door, and tins that have come off the pyramid.
const sweets = ['#e23b3b', '#f2c230', '#3f9a55', '#2f66b3', '#f08a2c', '#f4f2ec', '#b24fb0']
for (const [i, [x, y]] of [[.92, 5.86], [1.02, 6.0], [1.16, 5.92], [1.24, 6.08], [1.36, 5.98], [1.08, 6.16], [1.3, 6.2], [1.5, 6.1], [1.46, 6.26], [1.2, 6.32], [1.62, 6.3], [1.74, 6.18]].entries()) knick('Gumball.' + i, x, y, 0, .028, .028, .028, sweets[i % sweets.length], i * 1.3)
for (const [i, [x, y, a]] of [[8.36, 2.1, .4], [8.5, 2.36, 1.9], [8.3, 2.62, 1.1], [8.62, 1.9, 2.6]].entries()) knick('Tin.' + i, x, y, 0, .074, .074, .085, ['#c8483c', '#3f9a55', '#2f66b3', '#d9a53a'][i], a)

// ---------------------------------------------------------------- hazards (src/supermarket/hazards.ts)
const spot = (x, y, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) }), m = v => r2(v * metre)
const patch = (x0, y0, x1, y1, z) => ({ ...spot((x0 + x1) / 2, (y0 + y1) / 2, z), halfX: m((x1 - x0) / 2), halfY: m((y1 - y0) / 2) })
// The milk lies on one half of the dairy aisle and the jam, further on, on the other.
const milk = { x0: 5.5, y0: .84, x1: 6.25, y1: 1.02 }, jam = { x0: 7.0, y0: 1.0, x1: 7.45, y1: 1.2 }
surface('milk', [flat(milk.x0, milk.y0, milk.x1, milk.y1, .002)], '#f4f4ee', { grip: .28, draw: false })
surface('sticky', [flat(jam.x0, jam.y0, jam.x1, jam.y1, .002)], '#8c1f2e', { draw: false })
// Where the sprays wet the floor in front of the fruit.
const wet = { x0: fruit.x1, y0: 2.2, x1: 1.3, y1: 4.1 }
const hazards = {
  // The runaway trolley rolls to and fro across the front straight, between `y0` and `y1`. A car may go under its basket: only its
  // four wheels are in the way, `halfLong` and `halfWide` from its middle.
  trolley: { x: r2(X(4.6)), y0: r2(Y(5.12)), y1: r2(Y(6.62)), halfLong: m(.36), halfWide: m(.2), wheel: m(.055), sway: m(.05), high: m(.2) },
  // Oranges roll off the rack across the road, each along its own line, from `x0` to `x1`.
  oranges: { x0: r2(X(fruit.x1 - .005)), x1: r2(X(1.5)), z: 0, from: m(.52), radius: m(.038), lanes: [4.5, 4.72, 4.95, 5.16].map(y => r2(Y(y))) },
  // The chest freezers' lids: two rows of `bays`, each lid `long` by `deep`, the first at (x, y). One at a time slides open by `slide`.
  lids: { x: r2(X(island.x0 + island.rim)), y: r2(Y(island.y0 + island.rim)), z: r2(Z(isle)), long: m((island.x1 - island.x0 - 2 * island.rim) / island.bays), deep: m((island.y1 - island.y0 - 2 * island.rim - island.rail) / 2),
    rail: m(island.rail), bays: island.bays, slide: m(.62), floor: r2(Z(isle - .3)) },
  // The checkout's belt carries whatever is on it towards the till, shopping and cars alike. `items` ride it: how far along each starts,
  // how far to a driver's left of the middle, and how big it is round.
  belt: { ...patch(till.belt0, till.lane0, till.belt1, till.lane1, belt), speed: m(.2), items: [[0, .1, .05], [.52, -.1, .045], [1.03, .09, .055]].map(([at, side, r]) => ({ at: m(at), side: m(side), radius: m(r) })) },
  scanner: patch(till.belt1, till.lane0, till.scan, till.lane1, belt),
  // The lamp on its pole over the till: green, and red while something is on the scanner.
  lamp: spot(5.43, till.y0 + .05, belt + .86),
  milk: patch(milk.x0, milk.y0, milk.x1, milk.y1, .002), jam: patch(jam.x0, jam.y0, jam.x1, jam.y1, .002),
  // The sprays over the fruit and vegetables, and the floor they wet.
  mist: { ...patch(.1, wet.y0, fruit.x1, wet.y1, 1.3), floor: patch(wet.x0, wet.y0, wet.x1, wet.y1, .001) },
  // Cold air falls out of the freezers' doors: only to look at.
  cold: { x0: r2(X(freezers.x0)), x1: r2(X(freezers.x1)), y: r2(Y(freezers.y1)), z: 0 },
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
{
  const lengths = { T: 0, D: 0, W: 0 }
  for (const s of [-1, 1]) {
    let gone = 0, safe = 0
    for (let i = 0; i <= count; i++) {
      const here = wrap(i), kind = kinds[here][s < 0 ? 0 : 1], z = points[here][2], name = `${s < 0 ? 'left' : 'right'} at ${place(points[here])}`
      if (i < count) lengths[kind]++
      if (kind === 'W' && !solidNear(...beside(here, s, edges[here] + 14), z, 30)) gone++
      else { if (gone > 1) console.log(`  hard edge open for ${Math.round(gone * gap)} units, ending ${name}`); gone = 0 }
      if (kind === 'D' && [40, 75, 105].every(off => stands(...beside(here, s, edges[here] + off), z))) safe++
      else { if (safe > 5) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  console.log('edges:', Object.entries(lengths).map(([k, v]) => k + ' ' + Math.round(v / 2 / count * 100) + '%').join(', '), '(T tape, D drop, W fixture)')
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
const track = {
  id: 'supermarket', name: 'Supermarket', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(7.3)), y: r2(Y(front)), z: 0, heading: Math.PI },
  // Those of 300 are beside tape: running over it does not cost a lap.
  gates: [gate('the front of the shop', 4.0, front, 0, 300), gate('the fruit and vegetables', left, 3.6, 0, 300), gate('the freezers', 2.8, back, 0, 300), gate('the dairy aisle', 6.6, back, 0, 300),
    gate('the end of the shelves', right, 2.1, 0, 300), gate('the stock trolley', 4.9, aisle, mid), gate('the pallet of drinks', 2.05, 3.5, isle), gate('the chest freezers', 3.8, top, isle),
    gate('the checkout', 6.3, top, belt), gate('the ironing board', down, 5.2, .26)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Belt', till.belt0 - .1, till.lane0 - .1, till.scan + .1, till.lane1 + .1, belt - .05, belt + .3)],
  toSun: [.28, .9, .34], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
/** Where a car makes something clear before it gets there: nothing here needs it. */
const clears = []
writeFileSync(new URL('../../src/assets/supermarket/supermarket-track.json', import.meta.url), JSON.stringify({ track, edges, kinds, clears, hazards, shapes }) + '\n')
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
