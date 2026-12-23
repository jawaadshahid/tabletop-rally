// The home office track (rough layout): writes src/assets/office/office-track.json, everything the game needs to
// drive and draw it. Run: node art/office/build-office.mjs
//
// The plan is drawn in "plan units" (x right, y towards the player) that are 1.3 m each; heights and object sizes are
// in metres. The game's unit is 1/545 m, the Garage Shed's scale.
import { writeFileSync } from 'node:fs'

const metre = 545, plan = 1.3 * metre, middle = [2.35, 1.95]
const X = x => (x - middle[0]) * plan, Y = y => (y - middle[1]) * plan, Z = z => z * metre
const half = .17 * metre                    // half the road, as in the Garage Shed
const r2 = v => Math.round(v * 100) / 100

export const desk = .74, tray = .60, gaming = .70, cabinet = .42

// ---------------------------------------------------------------- the lap: x, y in plan units, z in metres
const route = [
  // Work desk: the start straight behind the laptop, round the coffee, back along the front.
  [.9, .345, desk], [1.3, .335, desk], [1.65, .345, desk], [1.88, .43, desk], [1.92, .62, desk], [1.76, .77, desk], [1.5, .8, desk],
  // Over the front edge into the open drawer.
  [1.24, .86, desk], [1.12, 1.02, desk], [1.12, 1.24, tray], [1.23, 1.42, tray], [1.42, 1.455, tray],
  // Up the steel ruler and over the gap.
  [1.85, 1.31, .67], [2.3, 1.16, .76],
  // Gaming desk: past the fans, up behind the game cases, along the keyboard, out by the mouse.
  [2.55, 1.09, gaming], [2.85, 1.06, gaming], [3.07, .93, gaming], [3.14, .68, gaming], [3.26, .45, gaming], [3.5, .37, gaming],
  [3.8, .37, gaming], [4.04, .47, gaming], [4.15, .72, gaming], [4.15, 1.05, gaming],
  // Down the poster to the floor.
  [4.15, 1.35, gaming], [4.15, 2.2, .358], [4.15, 3.1, 0],
  // The front of the room: out along the wall, back inside.
  [4.03, 3.36, 0], [3.75, 3.5, 0], [3.3, 3.52, 0], [2.3, 3.5, 0], [1.2, 3.52, 0], [.72, 3.47, 0], [.53, 3.28, 0], [.72, 3.09, 0], [1.15, 3.05, 0],
  [1.9, 3.06, 0], [2.5, 3.02, 0], [2.95, 2.88, 0], [3.4, 2.76, 0],
  // Round the office chair.
  [3.66, 2.45, 0], [3.52, 2.08, 0], [3.3, 1.78, 0], [3.36, 1.46, 0],
  // Under both desks.
  [3.6, 1.15, 0], [3.58, .78, 0], [3.3, .57, 0], [2.7, .57, 0], [2.0, .53, 0], [1.3, .56, 0], [.93, .72, 0], [.82, 1.02, 0], [.93, 1.36, 0],
  // Out past the shredder, and up on to the cabinet.
  [1.3, 1.62, 0], [1.9, 1.64, 0], [2.32, 1.76, 0], [2.52, 2.08, 0], [2.42, 2.42, 0], [2.16, 2.55, 0], [1.05, 2.55, cabinet],
  // Through the printer, over the bridge, under the swinging ball and back to the start.
  [.8, 2.52, cabinet], [.58, 2.38, cabinet], [.52, 2.12, cabinet], [.52, 1.72, cabinet], [.52, .98, desk], [.52, .7, desk], [.63, .45, desk],
]

// ---------------------------------------------------------------- what cars drive on
const surfaces = [], shapes = [], colliders = [], loose = []
function surface(kind, points, { grip = 1, noRecover = false, paint } = {}) {
  let group = surfaces.find(s => s.kind === kind && s.grip === grip && s.noRecover === noRecover && String(s.paint) === String(paint))
  if (!group) surfaces.push(group = { kind, grip, noRecover, ...paint && { paint }, tris: [] })
  for (let i = 1; i + 1 < points.length; i++) group.tris.push(...[points[0], points[i], points[i + 1]].flat().map(r2))
}
const flat = (x0, y0, x1, y1, z) => [[X(x0), Y(y0), Z(z)], [X(x1), Y(y0), Z(z)], [X(x1), Y(y1), Z(z)], [X(x0), Y(y1), Z(z)]]

/** A straight ramp between two spots on the plan, drawn as a board `thick` metres deep. */
function ramp(kind, from, to, wide, thick, colour, g, more) {
  const [ax, ay, az] = [X(from[0]), Y(from[1]), Z(from[2])], [bx, by, bz] = [X(to[0]), Y(to[1]), Z(to[2])]
  const length = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / length * wide * metre / 2, ny = (bx - ax) / length * wide * metre / 2
  const corners = [[ax - nx, ay - ny, az], [bx - nx, by - ny, bz], [bx + nx, by + ny, bz], [ax + nx, ay + ny, az]]
  surface(kind, corners, more)
  shapes.push({ k: 'board', p: corners.map(p => p.map(r2)), t: r2(thick * metre), c: colour, g })
}

/** A box: middle on the plan, sizes in metres. solid: cars hit it. */
function box(name, x, y, z, w, d, h, c, { heading = 0, g, roof, solid = true } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading }
  shapes.push({ k: 'box', ...item, c, g, roof })
  if (solid) colliders.push({ name, ...item })
}
/** An upright cylinder. */
function can(name, x, y, z, radius, h, c, { g, solid = true } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', ...item, c, g })
  const sides = 12, outline = Array.from({ length: sides }, (_, i) => [r2(r * Math.cos(i * 2 * Math.PI / sides)), r2(r * Math.sin(i * 2 * Math.PI / sides))])
  if (solid) colliders.push({ name, ...item, outline })
}
/** A puddle lying a hair above whatever it is on. */
function puddle(kind, x, y, z, rx, ry, colour, more, g) {
  const edge = Array.from({ length: 22 }, (_, i) => {
    const a = i * 2 * Math.PI / 22, wobble = 1 + .1 * Math.sin(3 * a + x) + .06 * Math.sin(5 * a)
    return [X(x) + rx * metre * wobble * Math.cos(a), Y(y) + ry * metre * wobble * Math.sin(a), Z(z) + .15]
  })
  surface(kind, edge, more)
  shapes.push({ k: 'sheet', p: edge.map(p => p.map(r2)), c: colour, g, wet: true })
}
function knick(name, x, y, z, w, d, h, c, heading = 0) {
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c })
}

const room = { x0: .12, y0: .06, x1: 4.62, y1: 3.76 }
const wood = '#b98a5a', dark = '#2b2f38', steel = '#aeb6bd', cream = '#e9e2d3', blue = '#3f7fbf', red = '#c8483c', green = '#4f9a63', yellow = '#e8b83a'

// The room.
surface('floor', flat(room.x0, room.y0, room.x1, room.y1, 0))
box('Floor', 2.37, 1.91, -.02, 4.5 * 1.3, 3.7 * 1.3, .02, '#a98f74', { solid: false })
box('Rug', 1.75, 3.27, 0, 3.5, 1.02, .001, '#5b6d84', { solid: false })
box('Wall.back', 2.37, .035, 0, 6, .06, 1.1, cream)
box('Wall.left', .095, 1.91, 0, .06, 4.9, 1.1, cream)
colliders.push({ name: 'Wall.right', x: X(4.645), y: 0, halfX: 16, halfY: 1500, heading: 0, z0: 0, z1: 600 },
  { name: 'Wall.front', x: 0, y: Y(3.785), halfX: 1800, halfY: 16, heading: 0, z0: 0, z1: 600 })
box('Skirting.right', 4.645, 1.91, 0, .05, 4.85, .06, cream, { solid: false })
box('Skirting.front', 2.37, 3.785, 0, 5.9, .05, .06, cream, { solid: false })

// Work desk, with its drawer pulled out.
const onWork = { g: 'work' }
surface('bench', flat(.28, .13, 2.12, 1.0, desk))
box('Work desk', 1.2, .565, desk - .03, 1.84 * 1.3, .87 * 1.3, .03, wood, { g: 'work', roof: true, solid: false })
for (const [x, y] of [[.33, .19], [2.07, .19], [.33, .95], [2.07, .95]]) box('Desk leg', x, y, 0, .06, .06, desk - .03, '#8d6640')
surface('drawer', flat(.84, 1.0, 1.58, 1.74, tray))
box('Drawer', 1.21, 1.37, tray - .012, .74 * 1.3, .74 * 1.3, .012, '#d8b98c', { g: 'work', roof: true, solid: false })
box('Drawer side', .85, 1.37, tray, .02, .74 * 1.3, .07, '#c9a572', onWork)
box('Drawer front', 1.21, 1.735, tray - .03, .78 * 1.3, .025, .12, wood, onWork)
box('Drawer side', 1.575, 1.13, tray, .02, .26 * 1.3, .07, '#c9a572', onWork)
box('Drawer side', 1.575, 1.655, tray, .02, .15 * 1.3, .07, '#c9a572', onWork)
box('Laptop', .98, .575, desk, .32, .2, .018, '#9aa3ab', onWork)
box('Laptop screen', .98, .49, desk + .018, .32, .012, .2, dark, { g: 'laptop', roof: true })
box('Laptop keys', .98, .565, desk + .018, .28, .09, .003, dark, { ...onWork, solid: false })
box('Work keyboard', 1.37, .575, desk, .36, .12, .02, '#d9dde0', onWork)
box('Work mouse', 1.6, .585, desk, .06, .1, .03, '#d9dde0', onWork)
can('Coffee mug', 2.03, .27, desk, .045, .1, red, onWork)
box('Book', .42, .26, desk, .2, .14, .09, blue, { ...onWork, heading: .2 })
can('Pen pot', .72, .185, desk, .035, .1, green, onWork)
box('Sticky notes', 1.2, .185, desk, .08, .08, .03, yellow, { ...onWork, heading: .3 })
box('Phone', 1.55, .185, desk, .16, .075, .01, dark, onWork)
box('Highlighter', 1.62, .945, desk, .13, .022, .022, '#d7ff3a', { ...onWork, heading: .15 })
puddle('oil', 1.89, .56, desk, .125, .15, '#4a2a17', { grip: .16, noRecover: true }, 'work')
puddle('spill', 1.55, .80, desk, .10, .075, '#c8f51e', { grip: .8, paint: [.55, .9, .02] }, 'work')

// Steel ruler out of the drawer.
ramp('ramp', [1.36, 1.473, tray], [2.3, 1.16, .765], .34, .006, steel, undefined, { noRecover: true })

// Gaming desk.
const onGame = { g: 'game' }
surface('bench', flat(2.42, .13, 4.45, 1.35, gaming))
box('Gaming desk', 3.435, .74, gaming - .03, 2.03 * 1.3, 1.22 * 1.3, .03, '#3a3f4b', { g: 'game', roof: true, solid: false })
for (const [x, y] of [[2.48, .19], [4.39, .19], [2.48, 1.28], [4.39, 1.28]]) box('Desk leg', x, y, 0, .06, .06, gaming - .03, '#22252d')
box('Gaming PC', 2.72, .4, gaming, .24, .46, .44, '#20232b', { g: 'pc', roof: true })
box('PC glass', 2.815, .4, gaming + .03, .004, .4, .38, '#7d4dff', { g: 'pc', solid: false })
box('Monitor', 3.62, .175, gaming + .1, .8, .03, .36, '#15171c', { g: 'monitor', roof: true, solid: false })
box('Monitor picture', 3.62, .19, gaming + .115, .77, .004, .33, '#2f9fd6', { g: 'monitor', solid: false })
box('Monitor stand', 3.62, .175, gaming, .2, .08, .1, '#15171c', onGame)
box('Speaker', 3.1, .2, gaming, .11, .12, .2, dark, onGame)
box('Speaker', 4.14, .2, gaming, .11, .12, .2, dark, onGame)
box('Game case', 3.38, .72, gaming, .07, .24, .14, green, onGame)
box('Game case', 3.38, .93, gaming, .07, .22, .14, blue, onGame)
box('Game case', 3.38, 1.13, gaming, .07, .24, .14, red, onGame)
can('Energy drink', 3.38, 1.29, gaming, .033, .15, yellow, onGame)
box('Controller', 3.72, .78, gaming, .16, .11, .035, '#e3e5ea', { ...onGame, heading: -.3 })
can('Headset', 3.75, 1.08, gaming, .08, .06, '#a13cd6', onGame)
box('Mouse mat', 4.3, .74, gaming, .3, .34, .002, '#14161b', { ...onGame, solid: false })
// The keyboard you drive along: a low base with a grid of keys to rattle over.
{
  const x0 = 3.3, x1 = 3.98, y0 = .26, y1 = .485, base = gaming + .006, key = gaming + .014
  surface('keys', flat(x0, y0, x1, y1, base), { grip: .85 })
  box('Gaming keyboard', (x0 + x1) / 2, (y0 + y1) / 2, gaming, (x1 - x0) * 1.3, (y1 - y0) * 1.3, .006, '#17191f', { ...onGame, solid: false })
  const across = 15, down = 5, w = (x1 - x0) / across, d = (y1 - y0) / down, glow = ['#ff4d6d', '#ff9f43', '#ffe14d', '#4ddb7a', '#4db4ff', '#9a5dff']
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
    const cx = x0 + (i + .5) * w, cy = y0 + (j + .5) * d
    surface('keys', flat(cx - w * .4, cy - d * .4, cx + w * .4, cy + d * .4, key), { grip: .85 })
    box('Key', cx, cy, gaming + .006, w * .8 * 1.3, d * .8 * 1.3, .008, glow[Math.floor((i + j) / 3) % 6], { ...onGame, solid: false })
  }
}

// The poster, unrolled off the desk down to the floor.
ramp('ramp', [4.15, 1.35, gaming], [4.15, 3.1, 0], .4, .003, '#e36f4a')

// Furniture and clutter on the floor. Between the two front lanes:
box('Box file', 1.0, 3.285, 0, .3, .09, .25, red, { g: 'file1', roof: true })
box('Extension lead', 1.62, 3.285, 0, .55, .07, .05, '#f1f1ee')
box('Books', 2.17, 3.285, 0, .3, .1, .12, blue)
box('Box file', 2.68, 3.27, 0, .36, .09, .25, green, { g: 'file2', roof: true })
box('Books', 3.2, 3.2, 0, .34, .14, .1, yellow, { heading: -.3 })
can('Waste bin', 3.72, 3.12, 0, .11, .28, '#6c7680')
box('Plant pot', 4.42, 3.56, 0, .2, .2, .2, '#b5633c')
box('Shoe', .3, 3.62, 0, .26, .1, .09, dark, { heading: -.7 })
box('Shoe', .3, 2.97, 0, .26, .1, .09, dark, { heading: .9 })
box('Schoolbag', 2.0, 2.82, 0, .4, .14, .3, blue, { g: 'bag', roof: true })
box('Guitar case', 4.0, 2.15, 0, .1, .9, .12, '#4a3428')
// Inside the turn after the drawer, and under the desks.
box('Paper stack', 1.75, 1.95, 0, .5, .22, .1, '#f4f1e8')
box('Archive box', 1.55, 2.2, 0, .42, .24, .22, '#b79b6d', { g: 'archive', roof: true })
box('Cable box', 3.05, 1.0, 0, .4, .16, .12, '#e9e9e4')
box('Power brick', 2.3, .82, 0, .22, .1, .07, dark, { heading: .2 })
box('Drawer unit', 1.42, .95, 0, .36, .34, .5, '#8d6640', { g: 'unit', roof: true })
box('Suitcase', 1.75, .24, 0, .6, .16, .3, '#7a2f3d')
box('Shredder', 2.76, 1.66, 0, .22, .16, .34, '#30343c', { heading: .75, g: 'shredder', roof: true })
box('Shredder slot', 2.76, 1.66, .34, .17, .02, .004, '#ff5533', { heading: .75, g: 'shredder', solid: false })
box('Subwoofer', 3.0, .27, 0, .3, .24, .3, '#1b1d23')

// Up a shelf board on to the cabinet, through the printer and over the bridge.
ramp('ramp', [2.16, 2.55, 0], [1.05, 2.55, cabinet], .38, .02, '#d6a868')
surface('bench', flat(.13, 1.72, 1.05, 2.86, cabinet))
box('Cabinet', .59, 2.29, 0, .92 * 1.3, 1.14 * 1.3, cabinet, '#7f8a94')
colliders[colliders.length - 1].z1 -= 8         // cars drive on its top
{
  const [y0, y1] = [2.2, 1.86]                   // the paper runs from y1 back to y0
  surface('treadmill', flat(.52 - .131, y1, .52 + .131, y0, cabinet + .002), { noRecover: true })
  box('Printer', .52 - .19, 1.8, cabinet, .13, .2, .2, '#dfe3e6', { g: 'printer' })
  box('Printer', .52 + .19, 1.8, cabinet, .13, .2, .2, '#dfe3e6', { g: 'printer' })
  box('Printer lid', .52, 1.8, cabinet + .12, .62, .2, .1, '#cfd4d8', { g: 'printer', roof: true, solid: false })
}
can('Desk plant', .86, 2.08, cabinet, .07, .12, green)
box('Paper ream', .92, 1.85, cabinet, .21, .15, .06, '#ffffff')
ramp('ramp', [.52, 1.72, cabinet], [.52, .985, desk + .002], .36, .008, '#d9b44a')

// Things that get knocked about.
for (const [i, [x, y, h]] of [[1.0, 1.3, .4], [1.32, 1.6, 1.2], [1.0, 1.55, 2.2], [1.36, 1.2, .1]].entries()) knick('Battery.' + i, x, y, tray, .05, .014, .014, i % 2 ? red : '#3a3a3a', h)
for (const [i, [x, y, h]] of [[1.2, 1.55, .2], [.94, 1.42, 1.5], [1.42, 1.3, .9]].entries()) knick('Clip.' + i, x, y, tray, .04, .012, .008, steel, h)
knick('Eraser', 1.2, .93, desk, .05, .025, .015, '#f0a0b0', .4)
knick('Pencil', 1.72, .5, desk, .15, .009, .009, yellow, 1.2)
knick('Dice', 3.02, 1.22, gaming, .024, .024, .024, red, .3)
knick('USB stick', 3.9, .62, gaming, .05, .018, .009, blue, .8)
knick('Cork', 3.05, 3.4, 0, .03, .03, .04, '#c49a63', .2)
knick('Ball of paper', 2.42, 1.98, 0, .06, .06, .05, '#ffffff', .5)
knick('Ball of paper 2', 2.6, 1.84, 0, .06, .06, .05, '#ffffff', 1.1)
knick('Toy brick', 1.0, 3.12, 0, .045, .022, .015, green, .7)

// ---------------------------------------------------------------- hazards (src/office/hazards.ts)
const at = (x, y) => [r2(X(x)), r2(Y(y))]
const hazards = {
  // A steel ball swinging across the road on a frame, just after the bridge.
  cradle: { x: r2(X(.52)), y: r2(Y(.76)), z: r2(Z(desk)), radius: 32, reach: 88, tall: 128 },
  // The PC's front fans, blowing at the front edge of the desk.
  fan: { x: r2(X(2.72)), y: r2(Y(.96)), halfX: r2(.2 * plan), halfY: r2(.39 * plan), z: r2(Z(gaming)) },
  // Drive over the gaming mouse and the fans go flat out.
  mouse: { x: r2(X(4.27)), y: r2(Y(.74)), halfX: 34, halfY: 50, z: r2(Z(gaming)) },
  // Robot mop: laps the two front lanes the way the cars go, and leaves the floor wet.
  mop: { name: 'Mop', radius: 62, height: 44, brush: { name: '', ahead: 0, right: 0 },
    path: [[3.55, 3.56], [2.9, 3.46], [2.2, 3.57], [1.5, 3.46], [.8, 3.52], [.53, 3.3], [.8, 3.06], [1.5, 3.12], [2.1, 3.0], [2.65, 3.02], [3.1, 2.86], [3.45, 3.12]].map(p => at(...p)) },
  // Office chair, rolling to and fro as it turns; its wheels reach into the road on both sides.
  chair: { x: r2(X(3.07)), y: r2(Y(2.33)), sway: r2(.24 * plan), arm: r2(.29 * metre), wheel: 26, tall: 60 },
  // Subwoofer: every beat bounces whatever is near it.
  sub: { x: r2(X(3.0)), y: r2(Y(.42)), reach: 330 },
  shredder: { mouth: at(2.68, 1.755), reach: 300 },
  // Paper feeding out of the printer against the cars.
  paper: { x: r2(X(.52)), y: r2(Y(2.2)), heading: -Math.PI / 2, length: r2(.34 * plan), half: r2(.131 * plan), z: r2(Z(cabinet + .002)) },
}

// ---------------------------------------------------------------- the middle of the road, every 4 cm
const bend = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
const fine = route.flatMap((_, i) => {
  const [a, b, c, d] = [-1, 0, 1, 2].map(k => route[(i + k + route.length) % route.length])
  return Array.from({ length: 60 }, (_, k) => {
    const t = k / 60
    return [X(bend(a[0], b[0], c[0], d[0], t)), Y(bend(a[1], b[1], c[1], d[1], t)), Z(b[2] + (c[2] - b[2]) * t)]
  })
})
const triangles = surfaces.flatMap(s => Array.from({ length: s.tris.length / 9 }, (_, i) => s.tris.slice(i * 9, i * 9 + 9)))
/** The surface nearest to height z here: the road follows the furniture, and carries straight on over a gap. */
function settle([x, y, z]) {
  let best = z, off = 90
  for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of triangles) {
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
    const h = u * az + v * bz + (1 - u - v) * cz
    if (Math.abs(h - z) < off || (Math.abs(h - z) < 12 && h > best)) { off = Math.abs(h - z); best = h }
  }
  return [r2(x), r2(y), r2(best)]
}
const gap = 21.8, total = fine.reduce((sum, p, i) => sum + Math.hypot(p[0] - fine[(i + 1) % fine.length][0], p[1] - fine[(i + 1) % fine.length][1]), 0)
const count = Math.round(total / gap), points = []
for (let i = 0, run = 0; i < fine.length && points.length < count; i++) {
  const a = fine[i], b = fine[(i + 1) % fine.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
  while (run <= length && points.length < count) {
    const t = run / length
    points.push(settle(a.map((v, k) => v + (b[k] - v) * t)))
    run += total / count
  }
  run -= length
}

// ---------------------------------------------------------------- the floor that counts as track: a little wider than the road
const cell = 21.8, rows = [], wide = half * 1.45, ground = points.filter(p => p[2] < 5)
const [ox, oy] = [X(room.x0), Y(room.y0)], columns = Math.ceil((X(room.x1) - ox) / cell)
for (let j = 0; oy + j * cell < Y(room.y1); j++) {
  const runs = [0]
  let inside = false
  for (let i = 0; i < columns; i++) {
    const x = ox + (i + .5) * cell, y = oy + (j + .5) * cell
    const now = ground.some(p => Math.hypot(p[0] - x, p[1] - y) < wide)
    if (now !== inside) { runs.push(0); inside = now }
    runs[runs.length - 1]++
  }
  rows.push(runs)
}

const zone = (name, x, y, w, d, z0, z1) => ({ name, x: r2(X(x)), y: r2(Y(y)), halfX: r2(w * plan / 2), halfY: r2(d * plan / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
const gate = (label, x, y, z, wide = half) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: r2(wide) })
const track = {
  id: 'office', name: 'Home Office', unitsPerMetre: metre, halfWidth: r2(half), railWidth: 0,
  points, start: { x: r2(X(.9)), y: r2(Y(.345)), z: r2(Z(desk)), heading: 0 },
  gates: [gate('the coffee', 1.92, .62, desk, 140), gate('the drawer', 1.12, 1.24, tray, 170), gate('the fans', 2.85, 1.06, gaming, 190), gate('the keyboard', 3.62, .365, gaming),
    gate('the poster', 4.15, 2.2, .358), gate('the front straight', 2.3, 3.5, 0), gate('the bag', 1.9, 3.06, 0), gate('the chair', 3.62, 2.3, 0), gate('the subwoofer', 2.85, .565, 0),
    gate('under the work desk', 1.0, .67, 0), gate('the shredder', 2.32, 1.76, 0), gate('the cabinet', .55, 2.3, cabinet), gate('the bridge', .52, 1.35, .58)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Cradle', .52, .76, .45, .3, .7, .9), zone('Chair', 3.07, 2.33, 1.2, .75, -.05, .1), zone('Landing', 2.45, 1.1, .16, .5, .6, .9), zone('Shredder', 2.6, 1.8, .5, .5, -.05, .1)],
  area: { x: r2(ox), y: r2(oy), cell, rows },
  toSun: [.42, .8, .35], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
const parents = { laptop: 'work', unit: undefined, pc: 'game', monitor: 'game' }
writeFileSync(new URL('../../src/assets/office/office-track.json', import.meta.url), JSON.stringify({ track, hazards, shapes, parents }) + '\n')

console.log(`lap ${(total / metre).toFixed(1)} m, ${Math.round(total / 28871 * 100)}% of the Garage Shed; ${points.length} points, ${shapes.length} shapes, ${colliders.length} colliders`)
// Anything solid standing in the road?
for (const c of colliders) {
  for (const [i, p] of points.entries()) {
    if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) continue
    const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = p[0] - c.x, dy = p[1] - c.y
    const away = Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
    if (away < half - 25) { console.log(`  ${c.name} is ${Math.round(away)} units from the middle of the road at point ${i}`); break }
  }
}
