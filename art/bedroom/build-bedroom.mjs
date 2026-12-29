// The Bedroom track (grey-box): writes src/assets/bedroom/bedroom-track.json, everything the game needs to drive and draw it.
// Run: node art/bedroom/build-bedroom.mjs
//
// Everything here is in metres: x to the right, y from the back wall towards the player, z up. The game's unit is 1/545 m.
import { mkdirSync, writeFileSync } from 'node:fs'

const metre = 545, room = { x: 8.4, y: 6.4 }
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4
const X = x => (x - room.x / 2) * metre, Y = y => (y - room.y / 2) * metre, Z = z => z * metre
const at = (x, y) => [r2(X(x)), r2(Y(y))]

/** Heights: what cars drive on up on the bed (the sheet, and the duvet where nobody lies under it) and the bedside table beside it; the underside of the bed; the desk. */
const bed = .5, table = .5, under = .3, top = .74
const half = .17, broad = .22, plank = .13, tankDoor = .19

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y, z, edges, w, how wide the corner sweeps]. `edges` says what makes the track from this corner to the
// next, on a driver's left and then right:
//   T  tape on the floor: cross it and you are off the road, but nothing stops you
//   H  hard objects on the floor; rows of blocks fill what the furniture leaves open
//   W  a low wall that follows the road, at any height
//   D  a drop
//   O  open, no tape: more of the same thing to drive on, or walls placed by hand
// `w` is the road's half width from there on.
// Where a turn could be cut over the floor to gain ground its inside is H: test/bedroom-cuts.test.mjs looks for any way left.
const route = [
  // 1 The long straight along the front of the room, heading left. 2 Back and forth over the floor, past the spilt can.
  [7.8, 5.95, 0, 'HH', broad, .5], [6.6, 5.95, 0, 'HT', broad], [5.2, 5.95, 0, 'HH', broad], [1.3, 5.95, 0, 'HH', broad, .4],
  [1.3, 5.15, 0, 'HH', half, .4], [2.6, 5.15, 0, 'TH', half], [3.9, 5.15, 0, 'HH', half, .45], [3.9, 4.15, 0, 'HH', half, .45],
  // 3 Up the snowboard on to the desk, along it over the keyboard, and 4 down the mirror, to where the wardrobe's door flies open.
  [2.95, 4.15, 0, 'HH', plank], [2.55, 4.15, 0, 'DD', plank], [.8, 4.15, top, 'OO', half], [.55, 4.15, top, 'OW', half, .25], [.55, 3.08, top, 'OW', half, .5],
  [.8, 2.82, top, 'WW', half], [2.15, 1.57, 0, 'HT', half, .5],
  // 5 Under the bed, among the dust, and out along the back of the room.
  // On the way it runs in at one end of the snake's tank and out at the other.
  [2.62, 1.05, 0, 'HH', half, .5], [4.5, 1.05, 0, 'HH', half], [5.3, 1.05, 0, 'HH', tankDoor], [6.72, 1.05, 0, 'HH', half], [7.9, 1.05, 0, 'HH', half, .3],
  // 6 Back on itself, up the longboard and on to the bedside table.
  [7.9, .5, 0, 'HH', half, .3], [6.4, .52, 0, 'HH', plank], [6.12, .52, 0, 'DD', plank], [4.8, .52, table, 'OO', half],
  // 7 On to the bed: along the sheet behind the pillow, where the phone lies, and 8 down beside whoever is asleep in it.
  [4.22, .5, bed, 'OO', half], [2.97, .5, bed, 'OO', half, .3], [2.97, 1.28, bed, 'OO', half, .55],
  // 9 Across their legs, with a knee that comes up, and off the foot of the bed down the duvet that has slid to the floor.
  [3.8, 2.45, bed, 'WW', half], [4.64, 3.48, 0, 'TT', half, .6],
  // 10 Round the rug, where the hamster is out in its ball, and down the right of the room, past the speaker.
  [5.4, 4.35, 0, 'TH', half, .55], [6.05, 3.3, 0, 'TT', half, .6], [6.05, 1.9, 0, 'HH', half, .45], [7.8, 1.9, 0, 'HH', half, .45], [7.8, 2.9, 0, 'TT', half], [7.8, 4.6, 0, 'HH', broad],
]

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
function can(name, x, y, z, radius, h, c, { g, solid = true, roof } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g, roof })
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
/** A slope between two edges that need not be square to it: from `a`-`b` at the top to `d`-`c` at the bottom, in strips, with something solid under each. */
function chute(name, a, b, c, d, paint, more = {}) {
  const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t), strips = 22
  for (let i = 0; i < strips; i++) {
    const [p, q, r, s] = [mix(a, d, i / strips), mix(b, c, i / strips), mix(b, c, (i + 1) / strips), mix(a, d, (i + 1) / strips)]
    surface(more.kind ?? 'ramp', [[p, q, r, s]], paint, { noRecover: true, ...more })
    const mid = [0, 1, 2].map(k => (p[k] + q[k] + r[k] + s[k]) / 4), along = [(r[0] + s[0] - p[0] - q[0]) / 2, (r[1] + s[1] - p[1] - q[1]) / 2], low = Math.min(p[2], q[2], r[2], s[2]) - .012
    const wide = Math.min(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(r[0] - s[0], r[1] - s[1]))
    if (low > .012) box(name, mid[0], mid[1], 0, Math.hypot(...along) + .004, wide - .03, low, paint, { heading: Math.atan2(along[1], along[0]), top: true, ...more })
  }
}
const knick = (name, x, y, z, w, d, h, c, heading = 0) =>
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c })

const pine = '#d8b88a', white = '#f1eee6', navy = '#34466b', teal = '#3f8f8a', mustard = '#d9a441', brick = '#b9573f', lilac = '#9a8cc4', charcoal = '#3a3d44', grey = '#9a9a98', lime = '#a8c94a', denim = '#5d7ea6'

// ---------------------------------------------------------------- what moves or gets in the way (src/bedroom/hazards.ts)
/** The bed stands with its head against the back wall. Whoever sleeps in it lies along its middle, head on the pillow. */
const frame = { x0: 2.6, y0: .3, x1: 4.2, y1: 2.45 }
/** The sleeper: `x` is the line they lie along, and from the top of their head down: shoulders, hips, knees and ankles. `hem` is
 *  where the top of the duvet lies, down at their chest and pulled up to their chin. */
const sleeper = { x: 3.55, head: .9, shoulders: 1.1, hips: 1.6, knees: 2.0, ankles: 2.36, hem: [1.2, 1.02] }
/** The pillow under their head: the road goes round behind it and down its left. A second one has been pushed off to the side. */
const pillow = { x0: 3.18, y0: .7, x1: 3.92, y1: 1.1, high: .12 }
/** The long pillow down the left edge of the bed: what keeps the lane there on the bed. */
const bolster = { x0: 2.6, y0: .66, x1: 2.75, y1: 2.38, high: .13 }
/** The phone behind the pillow, with an alarm that keeps going off, and where the hand comes down to quieten it. */
const phone = { x: 3.915, y: .6, long: .15, wide: .075, turn: .5 }
/** Where the duvet has slid off the foot of the bed and lies down to the floor over a heap of clothes: the top edge on the bed, and the bottom on the floor. */
const spill = { top: [[3.56, frame.y1], [4.06, frame.y1]], foot: [[4.8, 3.36], [4.48, 3.6]], floor: [[4.99, 3.6], [4.67, 3.84]] }
/** The wardrobe's right door: hinged at its right, it flies open across the left of the road and swings shut again. */
const robe = { x0: .62, y0: .08, x1: 2.45, y1: .68 }, door = { x: 2.45, y: robe.y1 + .012, wide: .47, thick: .02, high: 1.5 }
/** The desk down the left wall. Cars come up on to its near end and leave from its far one. The keyboard lies in the road: its keys rattle a car. */
const desk = { x0: .02, y0: 2.5, x1: .8, y1: 4.45 }, keyboard = { x0: .475, y0: 3.3, x1: .615, y1: 3.74 }
/** The mirror that leans from the desk's edge to the floor: its top edge on the desk, its foot on the floor. */
const mirror = { top: [[.8, 3.06], [.8, 2.58]], foot: [[2.035, 1.445], [2.265, 1.695]] }
/** The sticky pool from a can knocked over on the floor: `turn` is the way the road runs there. */
const sticky = { x: 2.72, y: 5.21, rx: .22, ry: .11, turn: 0, can: [2.42, 5.4, .5] }
/** The hamster's ball goes round the rug by this path, over the road twice. */
const rug = { x0: 5.55, y0: 1.58, x1: 8.2, y1: 4.75 }
const hamster = { radius: .075, path: [[5.55, 3.05], [5.62, 2.5], [6.3, 2.3], [7.1, 2.4], [7.35, 3.0], [7.1, 3.65], [6.5, 3.75], [5.85, 3.5]] }
/** Dust under the bed: balls of fluff that drift in the draught there, and cling to whatever drives into them. */
const dust = [[2.9, .97], [3.25, 1.14], [3.6, .95], [3.95, 1.12], [4.3, .99]].map(([x, y]) => ({ x, y, radius: .05 }))
/** The snake's tank stands on the floor along the back of the room, both its ends slid open, and the road goes through it: its glass on the plan, and how high. */
const tank = { x0: 5.34, y0: .755, x1: 6.7, y1: 1.4, high: .32 }
/** The snake goes round its tank by this path, `long` from nose to tail: along the front glass, over the road, back along the far side and over the road again. It wanders from side to side as it goes.
 *  `rests` are where its nose is when it stops: at the end of the front and at the end of the back, clear of the road, and there it coils up and strikes. */
const snake = { long: 1.06, radius: .022, ...(() => {
  const path = [], front = 1.315, back = .835, left = 5.52, right = 6.52, sway = .022
  for (let i = 0; i <= 14; i++) path.push([left + (right - left) * i / 14, front + sway * Math.sin(i * 1.75)])
  for (const t of [.3, .55, .8]) path.push([right + .035 * Math.sin(Math.PI * t), front + (back - front) * t])
  for (let i = 0; i <= 14; i++) path.push([right - (right - left) * i / 14, back + sway * Math.sin(i * 1.75 + 1)])
  for (const t of [.2, .45, .7]) path.push([left - .035 * Math.sin(Math.PI * t), back + (front - back) * t])
  return { path, rests: [14, 32] }
})() }
/** The speaker by the right wall has been left on: each thump of its bass shoves whatever is in front of it across the road. */
const speaker = { x: 8.14, y: 3.55, reach: .62 }
/** A foam-dart blaster on a tripod, set to go off by itself: every few seconds it sweeps the front straight and lets off four darts across it. Its muzzle, and how far they fly. */
const blaster = { x: 6.0, y: 5.36, muzzle: .17, z: .2, reach: .62, aim: Math.PI / 2 }
/** The computer on the desk overheats: its fans spin up and blow whatever is passing towards the desk's edge. */
const fans = { x: .345, y: 2.78, z: top + .02, reach: .62, wide: .24 }
/** A can of body spray on its side on a shoe box, jammed on: when it spurts, it sends a car off down the back lane and up the longboard. */
const spray = { x: 8.12, y: .5, z: .135, reach: 1.35, wide: .15 }

// The room.
surface('floor', [flat(0, 0, room.x, room.y, 0)], '#b9966b')
box('Wall.back', room.x / 2, -.03, 0, room.x + .2, .06, 1.3, '#cfd6dc')
box('Wall.left', -.03, room.y / 2, 0, .06, room.y + .2, 1.3, '#c2cad2')
for (const [name, x, y, halfX, halfY] of [['Wall.right', X(room.x) + 16, 0, 16, 2300], ['Wall.front', 0, Y(room.y) + 16, 2800, 16]]) colliders.push({ name, x, y, halfX, halfY, heading: 0, z0: 0, z1: 700 })
span('Skirting', room.x, 0, room.x + .05, room.y, 0, .06, white, { solid: false })
span('Skirting', 0, room.y, room.x, room.y + .05, 0, .06, white, { solid: false })

// ---- 3 and 4: the desk down the left wall, with its chair pulled out, and the wardrobe in the back corner.
span('Wardrobe', robe.x0, robe.y0, robe.x1, robe.y1, 0, 1.9, pine)
box('Guitar amp', .3, .36, 0, .44, .3, .46, charcoal)
box('Guitar', .3, 1.0, 0, .12, .38, 1.0, brick, { heading: .1 })
{
  const g = 'desk'
  surface('bench', [flat(desk.x0, desk.y0, desk.x1, desk.y1, top)], pine, { g })
  span('Desk', desk.x0, desk.y0, desk.x1, desk.y1, 0, top - .004, pine, { top: true })
  // Everything that stands on it is against the wall, clear of the road; what lies in the road is flat.
  // Those that have a front turn it to the room: their width is along the wall.
  const turned = -Math.PI / 2
  box('Monitor', .16, 3.55, top, .86, .09, .5, charcoal, { g, heading: turned })
  box('Computer', .22, 2.78, top, .4, .24, .44, charcoal, { g, heading: turned })
  box('Keyboard', (keyboard.x0 + keyboard.x1) / 2, (keyboard.y0 + keyboard.y1) / 2, top, keyboard.y1 - keyboard.y0, keyboard.x1 - keyboard.x0, .012, charcoal, { heading: turned, solid: false })
  can('Desk lamp', .2, 4.33, top, .07, .4, mustard, { g })
  span('Homework', .12, 4.0, .36, 4.2, top, .03, white, { solid: false })
  can('Mug', .27, 3.05, top, .04, .09, teal)
  span('Desk speaker', .4, 2.51, .78, 2.6, top, .12, charcoal)
  ramp('Snowboard', [2.55, 4.15, 0], [.8, 4.15, top], .36, brick)
  const [a, b] = mirror.top, [c, d] = mirror.foot
  chute('Mirror', [...a, top], [...b, top], [...c, 0], [...d, 0], '#bcd3dc', { kind: 'mirror', g: 'mirror' })
}
can('Desk chair', 1.3, 3.52, 0, .31, 1.15, charcoal)
can('Bin', 1.05, 4.85, 0, .13, .3, grey)

// ---- 5 to 9: the bed. Cars go under it and over it: everything above the floor there fades when a car is underneath.
{
  const g = 'bed', { x0, y0, x1, y1 } = frame, t = .07
  surface('duvet', [flat(x0, y0, x1, y1, bed)], white, { g })
  span('Bed base', x0, y0, x1, y1, under, .1, pine, { g, roof: true, solid: false })
  span('Mattress', x0 + .01, y0 + .01, x1 - .01, y1 - .01, under + .1, bed - under - .1, white, { g, roof: true, solid: false })
  span('Headboard', x0 - .02, y0 - .16, x1 + .02, y0, 0, 1.0, pine, { g })
  for (const [x, y] of [[x0 + t / 2, y1 - t / 2], [x1 - t / 2, y1 - t / 2], [x0 + t / 2, y0 + t / 2], [x1 - t / 2, y0 + t / 2]]) box('Bed leg', x, y, 0, t, t, under, pine)
  // What keeps cars on the bed, and off whoever is asleep: nobody drives over their pillow.
  span('Pillow', pillow.x0, pillow.y0, pillow.x1, pillow.y1, bed, pillow.high, white, { g })
  span('Bolster', bolster.x0, bolster.y0, bolster.x1, bolster.y1, bed, bolster.high, denim, { g })
  box('Second pillow', 4.05, .92, bed, .3, .42, .11, white, { g, heading: .35 })
  // Nothing to hit: the duvet and the sleeper are drawn by the game, and what they do to cars is in hazards.ts.
  box('Phone', phone.x, phone.y, bed, phone.long, phone.wide, .009, charcoal, { g, heading: phone.turn, solid: false })
  // The bedside table, level with the mattress and right up against it.
  const side = { x0: x1, y0: .2, x1: x1 + .62, y1: .82 }
  surface('bench', [flat(side.x0, side.y0, side.x1, side.y1, table)], pine)
  span('Bedside table', side.x0, side.y0, side.x1, side.y1, 0, table - .004, pine, { top: true })
  // Its top has a rim on three sides, as a tray has: only the bed's side and where the longboard comes up are open.
  for (const [a, b, c, d] of [[side.x0, side.y0, side.x1, side.y0 + .02], [side.x0, side.y1 - .02, side.x1, side.y1], [side.x1 - .02, side.y0, side.x1, .36], [side.x1 - .02, .68, side.x1, side.y1]]) span('Table rim', a, b, c, d, table, .035, pine)
  can('Bedside lamp', side.x1 - .12, side.y0 + .11, table, .07, .34, mustard)
  can('Glass of water', side.x0 + .2, side.y1 - .06, table, .034, .11, '#cfe6ee')
  box('Paperback', side.x0 + .42, side.y1 - .07, table, .19, .11, .03, brick, { heading: .2 })
}
// ---- 6: the longboard, propped from the floor on to the bedside table.
ramp('Longboard', [6.12, .52, 0], [4.82, .52, table], .3, teal)

// ---- 9: the duvet, off the foot of the bed and down to the floor, over a heap of clothes.
{
  const [a, b] = spill.top, [c, d] = spill.foot, [e, f] = spill.floor
  chute('Clothes heap', [...a, bed], [...b, bed], [...c, 0], [...d, 0], white, { kind: 'duvet', g: 'spill' })
  // Its last bit lies flat on the floor: nothing to climb, but it is still the duvet, and goes when that is pulled.
  surface('duvet', [[[...d, .0006], [...c, .0006], [...e, .0006], [...f, .0006]]], white, { noRecover: true, g: 'spill' })
}
// ---- 5: the snake's tank, on its way out from under the bed: glass down both sides, and at each end a black frame round the way in.
{
  const { x0, y0, x1, y1, high } = tank, g = 'tank', door = tankDoor + .02
  span('Snake tank', x0, y0, x1, y1, 0, high, charcoal, { solid: false })
  const glass = (a, b, c, d) => colliders.push({ name: 'Snake tank', x: r2(X((a + c) / 2)), y: r2(Y((b + d) / 2)), z0: 0, z1: r2(Z(high)), halfX: r2((c - a) * metre / 2), halfY: r2((d - b) * metre / 2), heading: 0 })
  glass(x0, y0, x1, y0 + .016)
  glass(x0, y1 - .016, x1, y1)
  for (const x of [x0, x1 - .02]) { glass(x, y0, x + .02, 1.05 - door); glass(x, 1.05 + door, x + .02, y1) }
}
// The beanbag has been shoved up against the bed.
can('Beanbag', 4.8, 1.95, 0, .44, .42, mustard)

// ---- 2: the spilt can.
{
  const cos = Math.cos(sticky.turn), sin = Math.sin(sticky.turn)
  const edge = Array.from({ length: 22 }, (_, i) => { const a = i * Math.PI / 11, w = 1 + .16 * Math.sin(3 * a + 1) + .08 * Math.sin(5 * a), u = sticky.rx * w * Math.cos(a), v = sticky.ry * w * Math.sin(a); return [sticky.x + u * cos - v * sin, sticky.y + u * sin + v * cos, .0005] })
  surface('sticky', [edge], '#b8e04a', { noRecover: true })
  box('Spilt can', sticky.can[0], sticky.can[1], 0, .125, .066, .066, lime, { heading: sticky.can[2] })
}

// ---- 10: the rug, and what lies about on it.
shapes.push({ k: 'sheet', n: 'Rug', c: '#5b6f8f', p: [[rug.x0, rug.y0], [rug.x1, rug.y0], [rug.x1, rug.y1], [rug.x0, rug.y1]].map(([x, y]) => [...at(x, y), .4]) })
box('Games console', 6.7, 3.2, 0, .32, .26, .07, white, { heading: .3 })
box('Controller', 6.5, 2.75, 0, .16, .11, .05, charcoal, { heading: -.5 })
box('Pizza box', 7.0, 2.8, 0, .34, .34, .045, '#c9a777', { heading: .15 })
box('Hamster cage', 6.95, 4.25, 0, .55, .34, .32, '#d8dde2', { heading: .12 })
box('Speaker', speaker.x + .06, speaker.y, 0, .22, .3, .36, charcoal)

// ---- Along the walls, and big things in the middles of the bends, so that nobody sees straight through to the road beyond.
box('Backpack', .45, 5.2, 0, .34, .24, .42, navy, { heading: .5 })
box('Shoe box', 8.26, .56, 0, .34, .2, .11, brick, { heading: r4(Math.PI / 2 + .04) })
box('Body spray', spray.x + .105, spray.y, .11, .19, .054, .054, navy, { heading: r4(Math.PI) })
box('Dart blaster', blaster.x, blaster.y, 0, .24, .24, .3, '#e8793f', { heading: r4(blaster.aim) })
box('Bookcase', 8.24, 2.35, 0, .28, .8, .5, pine)
can('Laundry basket', 8.2, 4.9, 0, .17, .42, lilac)
can('Football', 3.25, 4.62, 0, .11, .22, white)
box('Sports bag', 2.75, 3.3, 0, .6, .3, .26, navy, { heading: .5 })
box('Schoolbooks', 1.75, 4.62, 0, .3, .22, .09, brick, { heading: .3 })
box('Hoodie', 4.6, 4.95, 0, .5, .42, .08, lilac, { heading: -.3 })
box('Dumbbell', 5.35, 5.45, 0, .3, .13, .13, charcoal, { heading: .25 })
box('Trainer', 6.72, 5.08, 0, .28, .11, .1, white, { heading: -.4 })
box('Trainer', 6.95, 5.27, 0, .28, .11, .1, white, { heading: .3 })
box('Storage box', 3.4, 1.62, 0, .7, .42, .22, grey, { g: 'under' })
box('Storage box', 3.42, .6, 0, .9, .3, .2, grey, { g: 'under' })

// Empty cans, kicked about on the floor, and stood on the desk to be knocked off it.
// Only two are cans: the rest is whatever else rolls. Each is a kind of its own in art/bedroom/moving.py.
for (const [i, [name, x, y, h, w, d, high, z = 0]] of [['Can', 2.2, 5.0, .4, .12, .062, .062], ['Tennis ball', 3.4, 5.32, 1.3, .066, .066, .066], ['Paper cup', 3.72, 4.5, .2, .095, .075, .075],
  ['Foam die', 5.6, 5.75, 1, .07, .07, .07], ['Rubber duck', 6.3, 4.4, 2.2, .085, .065, .07], ['Sock ball', 3.2, 5.72, .6, .085, .075, .06], ['Tape roll', 7.3, 1.17, .9, .09, .09, .034],
  ['Can', .74, 3.95, .3, .12, .062, .062, top], ['Pen pot', .36, 3.2, 1.1, .1, .07, .07, top]].entries())
  knick(name + '.' + i, x, y, z, w, d, high, [lime, '#e2574c', '#3fa7d6'][i % 3], h)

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
const along = i => { const a = points[wrap(i - 1)], b = points[wrap(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
const beside = (i, s, off) => { const [dx, dy] = along(i), p = points[wrap(i)]; return [p[0] - dy * s * off, p[1] + dx * s * off] }
const stands = (x, y, z) => heights(x, y).some(h => h < z + 6 && h > z - 14)
/** How far this spot is from the nearest solid that a car at height z would hit. */
const solidNear = (x, y, z, near) => colliders.some(c => {
  if (c.z1 < z + 8 || c.z0 > z + 10) return false
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY)) < near
})
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i])
const place = p => `(${(p[0] / metre + room.x / 2).toFixed(2)}, ${(p[1] / metre + room.y / 2).toFixed(2)})`
/** Kept clear of blocks: where the wardrobe's door swings, where the hamster's ball rolls, and the duvet on the floor. */
const keptClear = (x, y) => Math.hypot(x - X(door.x), y - Y(door.y)) < (door.wide + .1) * metre || Math.abs(y - Y(speaker.y)) < .2 * metre && x > X(speaker.x - speaker.reach)
  || hamster.path.some((p, i) => { const q = hamster.path[(i + 1) % hamster.path.length], [ax, ay, bx, by] = [...at(...p), ...at(...q)], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) < (hamster.radius + .09) * metre })
  || heights(x, y).some(h => h > .1 && h < 2)
  || x > X(tank.x0) - 6 && x < X(tank.x1) + 6 && y > Y(tank.y0) && y < Y(tank.y1)
{
  // W: a low wall just outside the road, piece by piece, down to the floor: the light bar along the desk's edge, the mirror's frame, and the rolled edges of the duvet.
  for (let i = 0; i < count; i++) for (const s of [-1, 1]) {
    if (kinds[i][s < 0 ? 0 : 1] !== 'W') continue
    const thick = 11, [ax, ay] = beside(i, s, edges[i] + thick / 2 + 1), [bx, by] = beside(i + 1, s, edges[wrap(i + 1)] + thick / 2 + 1), long = Math.hypot(bx - ax, by - ay)
    if (long < 1) continue
    const low = Math.min(points[i][2], points[wrap(i + 1)][2]), high = Math.max(points[i][2], points[wrap(i + 1)][2])
    const item = { x: r2((ax + bx) / 2), y: r2((ay + by) / 2), z0: 0, z1: r2(high + 24), halfX: r2(long / 2 + 3), halfY: thick / 2, heading: r4(Math.atan2(by - ay, bx - ax)) }
    if (onRoad(item.x, item.y, low)) continue
    shapes.push({ k: 'box', n: 'Low wall', ...item, c: '#d9d2c4' })
    colliders.push({ name: 'Low wall', ...item })
  }
  const paints = [brick, mustard, teal, navy, white, lilac, denim]
  let made = 0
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
      if (spots.some(([px, py]) => !stands(px, py, 0) || onRoad(px, py, z) || solidNear(px, py, 0, 4) || keptClear(px, py))) continue
      block(x, y, long, deep, [26, 38, 32, 46][made % 4], Math.atan2(dy, dx))
      break
    }
  }
  // Close whatever a car could still slip through with smaller ones, pushed up against their neighbours.
  for (const reach of [0, 14, 28]) for (const s of [-1, 1]) for (let i = 0; i < count * 2; i++) {
    const a = wrap(Math.floor(i / 2)), k = s < 0 ? 0 : 1, z = points[a][2]
    if (kinds[a][k] !== 'H' || z > 30) continue
    const deep = 26, long = 26, off = edges[a] + deep / 2 + 3 + reach, p = beside(a, s, off), q = beside(a + 1, s, off), [x, y] = i % 2 ? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] : p
    if (solidNear(x, y, 0, 12.5) || !stands(x, y, 0) || keptClear(x, y)) continue
    const [dx, dy] = along(a)
    if ([-1, 0, 1].some(u => [-1, 0, 1].some(v => onRoad(x + dx * u * long / 2 - dy * v * deep / 2, y + dy * u * long / 2 + dx * v * deep / 2, 0)))) continue
    block(x, y, long, deep, [24, 34, 28][made % 3], Math.atan2(dy, dx))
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
const track = {
  id: 'bedroom', name: 'Bedroom', unitsPerMetre: metre, halfWidth: r2(half * metre), railWidth: 0,
  points, start: { x: r2(X(4.7)), y: r2(Y(5.95)), z: 0, heading: Math.PI },
  // Those with tape beside them are wide: running over it does not cost a lap. Up on the bed the whole bed counts.
  gates: [gate('the snowboard', 1.7, 4.15, .36), gate('the desk', .55, 3.6, top), gate('the mirror', 1.5, 2.17, .36), gate('under the bed', 3.4, 1.05, 0), gate('the longboard', 5.5, .52, .26), gate('the pillow', 3.6, .5, bed, 200),
    gate('the sleeper’s legs', 3.3, 1.72, bed, 520), gate('the duvet', 4.3, 3.02, .2, 300), gate('the rug', 6.05, 2.6, 0, 300), gate('the speaker', 7.8, 3.6, 0, 240)],
  surfaces, colliders, loose, shade: [], overhead: [],
  // Nobody is put back where the door swings, in the dust, on the ramps, under the hand or on the legs: all of those can change before a car has pulled away.
  noRecover: [zone('Door', door.x - .2, door.y + .3, .9, .7, -.01, .1), zone('Phone', phone.x - .1, .5, .7, .4, bed - .02, bed + .1), zone('Legs', 3.45, 1.95, 1.7, 1.1, bed - .02, bed + .6),
    zone('Spill', 4.3, 3.1, 1.3, 1.5, -.01, bed + .1), zone('Snake tank', 6.02, 1.05, 1.7, .7, -.01, .1), zone('Speaker', 7.8, speaker.y, .5, .9, -.01, .1)],
  toSun: [.25, .62, -.74], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
const spot = ({ x, y }, z) => ({ x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)) }), u = v => r2(v * metre)
const hazards = {
  // Everything about the bed is in the game's units from here on. `spill` is the duvet beyond the foot: its four corners on the plan, from the bed's edge to where it ends on the floor.
  bed: { x0: r2(X(frame.x0)), y0: r2(Y(frame.y0)), x1: r2(X(frame.x1)), y1: r2(Y(frame.y1)), z: r2(Z(bed)),
    spill: [spill.top[0], spill.top[1], spill.floor[0], spill.floor[1]].map(p => at(...p)) },
  sleeper: { x: r2(X(sleeper.x)), head: r2(Y(sleeper.head)), shoulders: r2(Y(sleeper.shoulders)), hips: r2(Y(sleeper.hips)), knees: r2(Y(sleeper.knees)), ankles: r2(Y(sleeper.ankles)), hem: sleeper.hem.map(y => r2(Y(y))) },
  pillow: { x0: r2(X(pillow.x0)), y0: r2(Y(pillow.y0)), x1: r2(X(pillow.x1)), y1: r2(Y(pillow.y1)), z: r2(Z(bed + pillow.high)) },
  phone: { ...spot(phone, bed), long: u(phone.long), wide: u(phone.wide), turn: phone.turn },
  door: { ...spot(door, 0), wide: u(door.wide), thick: u(door.thick), high: u(door.high) },
  sticky: { ...spot(sticky, 0), rx: u(sticky.rx), ry: u(sticky.ry), turn: sticky.turn },
  hamster: { radius: u(hamster.radius), path: hamster.path.map(p => at(...p)) },
  dust: dust.map(d => ({ ...spot(d, 0), radius: u(d.radius) })),
  keyboard: { x0: r2(X(keyboard.x0)), y0: r2(Y(keyboard.y0)), x1: r2(X(keyboard.x1)), y1: r2(Y(keyboard.y1)), z: r2(Z(top)) },
  speaker: { ...spot(speaker, 0), reach: u(speaker.reach) },
  blaster: { ...spot(blaster, blaster.z), muzzle: u(blaster.muzzle), reach: u(blaster.reach), aim: r4(blaster.aim) },
  fans: { ...spot(fans, fans.z), reach: u(fans.reach), wide: u(fans.wide) },
  snake: { long: u(snake.long), radius: u(snake.radius), path: snake.path.map(p => at(...p)), rests: snake.rests, lane: r2(Y(1.05)), tank: { x0: r2(X(tank.x0)), y0: r2(Y(tank.y0)), x1: r2(X(tank.x1)), y1: r2(Y(tank.y1)), high: u(tank.high) } },
  spray: { ...spot(spray, spray.z), reach: u(spray.reach), wide: u(spray.wide) },
}
mkdirSync(new URL('../../src/assets/bedroom/', import.meta.url), { recursive: true })
writeFileSync(new URL('../../src/assets/bedroom/bedroom-track.json', import.meta.url), JSON.stringify({ track, edges, kinds, hazards, shapes }) + '\n')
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
