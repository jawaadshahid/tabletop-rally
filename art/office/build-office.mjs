// The home office track (rough layout): writes src/assets/office/office-track.json, everything the game needs to
// drive and draw it. Run: node art/office/build-office.mjs
//
// The plan is drawn in "plan units" (x right, y towards the player) that are 1.3 m each; heights and object sizes are
// in metres. The game's unit is 1/545 m, the Garage Shed's scale.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const metre = 545, plan = 1.3 * metre, middle = [2.6, 2.03]
const X = x => (x - middle[0]) * plan, Y = y => (y - middle[1]) * plan, Z = z => z * metre
const half = .17 * metre                    // half the road, as in the Garage Shed
const r2 = v => Math.round(v * 100) / 100

const desk = .74, tray = .60, gaming = .70, box1 = .42, cabinet = .42

// ---------------------------------------------------------------- the lap
// Corners of the road: [x, y in plan units, z in metres, edges, w]. Each corner is rounded to `round`, about as tight as
// Desk Drop's: a car flat out runs wide.
//
// `edges` is what makes the track from that corner to the next, on the left and then the right of a driver:
//   T  tape: a painted line. Cross it and you are off the road, but nothing stops you.
//   H  hard: objects you bounce off. The furniture placed below counts; a row of blocks fills whatever it leaves open.
//   D  drop: the edge of whatever you are driving on. Nothing is drawn; go over and you fall.
// This script checks that every H has something solid beside it and every D really is an edge.
//
// `w` narrows the road from there on (metres from the middle to the edge); `wide` puts it back, and `broad` leaves room to pass.
// A sixth number is how wide that corner sweeps, where it is not `round`.
const round = .115, wide = .17, thin = .12, broad = .22
const route = [
  // Work desk: over a laptop and round a notebook, over the gap on a folder, round the organiser and off the front edge.
  [.42, .35, desk, 'HT'], [1.12, .35, desk, 'DT'], [1.12, .78, desk, 'DT'], [1.2, .78, desk, 'DD', thin], [1.64, .78, desk, 'TD', wide], [1.74, .78, desk, 'DH'],
  [1.74, .35, desk, 'HH'], [2.14, .35, desk, 'TH'],
  // Down into the open drawer, a tight left, and up the steel ruler.
  [2.14, 1.0, desk, 'HH'], [2.14, 1.06, tray, 'HH'], [2.14, 1.46, tray, 'HH'], [2.28, 1.46, tray, 'DD', .15], [2.88, 1.36, .765, 'DD', wide],
  // Gaming desk: an S round the game cases, over the gap on the keyboard with the fans blowing across, another S.
  [3.0, 1.34, gaming, 'HD'], [3.52, 1.3, gaming, 'TD'], [3.52, .86, gaming, 'HH'], [3.12, .86, gaming, 'DH'], [3.12, .42, gaming, 'TH'], [3.7, .42, gaming, 'DD', .13],
  [4.12, .42, gaming, 'TT', wide], [4.35, .42, gaming, 'HD'], [4.35, .86, gaming, 'HH'], [4.72, .86, gaming, 'DH'],
  // Off the edge on to the storage box, across it, and down the poster.
  [4.72, 1.5, gaming, 'DD'], [4.72, 1.6, box1, 'DH'], [4.72, 2.1, box1, 'TH'], [4.37, 2.1, box1, 'TD'], [4.37, 2.42, box1, 'DD', .15], [4.37, 3.27, 0, 'TH', wide],
  // Flat out along the front of the room, with space for two abreast. At its end the road goes in and out round the box file;
  // straight on, through the toy arch, is the shortcut. Both share what comes after with the parcel tape.
  [4.37, 3.64, 0, 'TT', broad, .28], [3.3, 3.64, 0, 'TH'], [2.56, 3.64, 0, 'HH', wide, .19], [2.56, 3.22, 0, 'HT', wide, .22],
  [2.1, 3.22, 0, 'HH', wide, .22], [2.1, 3.64, 0, 'TH', wide, .19], [1.38, 3.64, 0, 'TH', wide, .25],
  // Sweeping under the office chair, past its column and on past the shredder.
  [1.38, 2.68, 0, 'TT', wide, .2], [2.45, 2.68, 0, 'TH', wide, .4], [3.05, 1.68, 0, 'HT', wide, .4], [3.95, 1.68, 0, 'HT', wide, .16],
  // Under the desks, from one side to the other.
  [3.95, .96, 0, 'HT'], [3.4, .96, 0, 'HT'], [3.4, .46, 0, 'HT'], [2.74, .46, 0, 'HH'], [2.74, .92, 0, 'TH'], [2.24, .92, 0, 'HH'], [2.24, .46, 0, 'HT'], [1.62, .46, 0, 'HH'],
  [1.62, .92, 0, 'HH'], [1.02, .92, 0, 'HT'], [1.02, 1.38, 0, 'HH'],
  // Out under the drawer, up on to the cabinet, round it and through the printer.
  [2.1, 1.38, 0, 'TH'], [2.1, 1.92, 0, 'TH'], [1.97, 1.92, 0, 'DD'], [1.05, 1.92, cabinet, 'TD'], [.82, 1.92, cabinet, 'DH'], [.82, 2.58, cabinet, 'TH'], [.42, 2.58, cabinet, 'TH'],
  // Over the bridge and through the Newton's cradle.
  [.42, 1.72, cabinet, 'DD', .125], [.72, .98, desk, 'DH', wide], [.72, .82, desk, 'DT'], [.42, .82, desk, 'DT'],
]

/** The way through the toy arch, from where it leaves the road to where it joins it again: shorter, but narrow, and with a swerve in it. */
const shortcut = { path: [[2.52, 3.66], [2.385, 3.66], [2.25, 3.71], [2.12, 3.7]], half: .035 }
/** How far off the middle of the shortcut this spot is, in game units. */
const offShortcut = (x, y) => Math.min(...shortcut.path.slice(1).map((b, i) => {
  const [ax, ay, bx, by] = [X(shortcut.path[i][0]), Y(shortcut.path[i][1]), X(b[0]), Y(b[1])], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
  return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t)
}))

// ---------------------------------------------------------------- what cars drive on
const surfaces = [], shapes = [], colliders = [], loose = []
function surface(kind, points, { grip = 1, noRecover = false, paint } = {}) {
  let group = surfaces.find(s => s.kind === kind && s.grip === grip && s.noRecover === noRecover && String(s.paint) === String(paint))
  if (!group) surfaces.push(group = { kind, grip, noRecover, ...paint && { paint }, tris: [] })
  for (let i = 1; i + 1 < points.length; i++) group.tris.push(...[points[0], points[i], points[i + 1]].flat().map(r2))
}
const flat = (x0, y0, x1, y1, z) => [[X(x0), Y(y0), Z(z)], [X(x1), Y(y0), Z(z)], [X(x1), Y(y1), Z(z)], [X(x0), Y(y1), Z(z)]]

const joinDeep = .06                         // m: how far back from a desk's edge the tape over the join starts
/** A straight ramp between two spots on the plan, drawn as a board `thick` metres deep. One that leans on the edge of a desk at an
 *  angle, `against` that y at that height, ends there, one corner lower than the other: tape makes a slope of what is left of the step. */
function ramp(kind, from, to, wide, thick, colour, g, more, against) {
  const [ax, ay, az] = [X(from[0]), Y(from[1]), Z(from[2])], [bx, by, bz] = [X(to[0]), Y(to[1]), Z(to[2])]
  const length = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / length * wide * metre / 2, ny = (bx - ax) / length * wide * metre / 2
  const corners = [[ax - nx, ay - ny, az], [bx - nx, by - ny, bz], [bx + nx, by + ny, bz], [ax + nx, ay + ny, az]]
  if (against) {
    const [edge, top] = [Y(against[0]), Z(against[1])], back = edge + joinDeep * metre
    const on = (side, y) => { const a = corners[side ? 3 : 0], b = corners[side ? 2 : 1], t = (y - a[1]) / (b[1] - a[1]); return a.map((v, k) => v + (b[k] - v) * t) }
    const across = (y, t) => { const [a, b] = [on(0, y), on(1, y)]; return a.map((v, k) => v + (b[k] - v) * t) }
    surface(kind, [corners[0], on(0, back), on(1, back), corners[3]], more)
    for (let k = 0; k < 8; k++) {
      const [low0, low1, high0, high1] = [across(back, k / 8), across(back, (k + 1) / 8), across(edge - .5, k / 8), across(edge - .5, (k + 1) / 8)]
      surface(kind, [low0, [high0[0], high0[1], Math.max(high0[2], top)], [high1[0], high1[1], Math.max(high1[2], top)], low1], more)
    }
  } else surface(kind, corners, more)
  shapes.push({ k: 'board', n: kind, p: corners.map(p => p.map(r2)), t: r2(thick * metre), c: colour, g })
}

/** A box: middle on the plan, sizes in metres. solid: cars hit it. */
function box(name, x, y, z, w, d, h, c, { heading = 0, g, roof, solid = true } = {}) {
  const item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), heading }
  shapes.push({ k: 'box', n: name, ...item, c, g, roof })
  if (solid) colliders.push({ name, ...item })
}
/** An upright cylinder. */
function can(name, x, y, z, radius, h, c, { g, solid = true } = {}) {
  const r = r2(radius * metre), item = { x: r2(X(x)), y: r2(Y(y)), z0: r2(Z(z)), z1: r2(Z(z + h)), halfX: r, halfY: r, heading: 0 }
  shapes.push({ k: 'can', n: name, ...item, c, g })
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
  shapes.push({ k: 'sheet', n: kind, p: edge.map(p => p.map(r2)), c: colour, g, wet: true })
}
function knick(name, x, y, z, w, d, h, c, heading = 0) {
  loose.push({ name, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), heading, halfX: r2(w * metre / 2), halfY: r2(d * metre / 2), top: r2(h * metre), c })
}

const room = { x0: .06, y0: .06, x1: 5.1, y1: 3.9 }
const [mx, my] = [(room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2], [mw, md] = [(room.x1 - room.x0) * 1.3, (room.y1 - room.y0) * 1.3]
const wood = '#b98a5a', dark = '#2b2f38', steel = '#aeb6bd', cream = '#e9e2d3', blue = '#3f7fbf', red = '#c8483c', green = '#4f9a63', yellow = '#e8b83a'
/** A desk or table: what you drive on, its top, two back legs and front ones where the road below leaves room. */
function table(name, x0, y0, x1, y1, z, c, g, legs, front) {
  surface('bench', flat(x0, y0, x1, y1, z))
  box(name, (x0 + x1) / 2, (y0 + y1) / 2, z - .03, (x1 - x0) * 1.3, (y1 - y0) * 1.3, .03, c, { g, roof: true, solid: false })
  for (const [x, y] of [[x0 + .04, y0 + .05], [x1 - .04, y0 + .05], ...front]) box('Desk leg', x, y, 0, .05, .05, z - .03, legs)
}

// The room.
surface('floor', flat(room.x0, room.y0, room.x1, room.y1, 0))
box('Floor', mx, my, -.02, mw, md, .02, '#a98f74', { solid: false })
box('Rug', 2.75, 3.4, 0, 3.9, 1.12, .001, '#5b6d84', { solid: false })
box('Wall.back', mx, room.y0 - .025, 0, mw + .2, .06, 1.1, cream)
box('Wall.left', room.x0 - .025, my, 0, .06, md + .2, 1.1, cream)
colliders.push({ name: 'Wall.right', x: X(room.x1) + 16, y: Y(my), halfX: 16, halfY: 1600, heading: 0, z0: 0, z1: 600 },
  { name: 'Wall.front', x: X(mx), y: Y(room.y1) + 16, halfX: 2000, halfY: 16, heading: 0, z0: 0, z1: 600 })
box('Skirting.right', room.x1 + .02, my, 0, .05, md, .06, cream, { solid: false })
box('Skirting.front', mx, room.y1 + .02, 0, mw, .05, .06, cream, { solid: false })

// Work desk: two desks side by side with a gap between them, and a folder across it.
const onWork = { g: 'work' }
table('Work desk', .2, .13, 1.25, 1.0, desk, wood, 'work', '#8d6640', [[.24, .95], [.8, .96]])
table('Side desk', 1.58, .13, 2.42, 1.0, desk, wood, 'work', '#8d6640', [[1.93, .97]])
ramp('ramp', [1.22, .78, desk + .003], [1.61, .78, desk + .003], .25, .004, '#d9564a', 'work', { noRecover: true })
// A laptop lies open on the start line: the road goes over its keyboard, and its screen leans back beside the road.
const laptop = { x0: r2(X(.71)), x1: r2(X(1.06)), y: r2(Y(.212)), y1: r2(Y(.485)), z: r2(Z(desk + .008)), high: 122, lean: .8 }
surface('bench', flat(.71, .212, 1.06, .485, desk + .008))
box('Laptop', .885, .3485, desk, .35 * 1.3, .273 * 1.3, .008, '#9aa3ab', { ...onWork, solid: false })
colliders.push({ name: 'Laptop screen', x: r2(X(.885)), y: r2(Y(.205)), halfX: r2(.175 * plan), halfY: 4, heading: 0, z0: r2(Z(desk)), z1: r2(Z(desk)) + 100 })
shapes.push({ k: 'board', n: 'Laptop lid', t: 5, c: '#9aa3ab', g: 'work', p: [[laptop.x0, 0], [laptop.x1, 0], [laptop.x1, laptop.high], [laptop.x0, laptop.high]]
  .map(([x, up]) => [x, r2(laptop.y - up * Math.cos(laptop.lean)), r2(laptop.z + up * Math.sin(laptop.lean))]) })
box('Notebook', .77, .58, desk, .34, .24, .03, '#3f5fa8', onWork)
box('Notebook label', .77, .6, desk + .03, .16, .07, .001, cream, { ...onWork, solid: false })
// The Newton's cradle's frame stands on the edges of the road. Its thin posts do not stop a car, which would jam on them; the balls do, below.
for (const x of [.272, .568]) for (const y of [.5405, .6195]) box('Cradle post', x, y, desk, .009, .009, .24, '#8d959e', { ...onWork, solid: false })
// A portable loudspeaker fills the gap between them, or a car could cut through it.
box('Portable speaker', .6095, .58, desk, .078, .205, .072, '#6f7d6a', onWork)
box('Work mouse', .965, .56, desk, .06, .1, .03, '#d9dde0', { ...onWork, heading: .5 })
box('Phone', .92, .84, desk, .075, .16, .012, dark, onWork)
// And between the mouse and the phone, or the road beside the box files could be reached straight from the start.
box('Camera', .945, .6892, desk, .082, .1835, .078, '#23252a', onWork)
can('Pen pot', .26, .2, desk, .035, .1, green, onWork)
box('Sticky notes', .36, .165, desk, .08, .08, .03, yellow, { ...onWork, heading: .3 })
box('Ruler spring', 1.605, .61, desk, .044, .044, .05, '#c8483c', onWork)
box('Desk organiser', 1.94, .75, desk, .11, .63, .1, '#5e7f8f', onWork)
box('Stapler', 1.61, .2, desk, .05, .14, .05, red, { ...onWork, heading: .7 })
can('Coffee mug', 2.33, .3, desk, .045, .1, red, onWork)
box('Highlighter', 1.68, .945, desk, .13, .022, .022, '#d7ff3a', { ...onWork, heading: .1 })
puddle('spill', 1.74, .62, desk, .075, .09, '#c8f51e', { grip: .8, paint: [.55, .9, .02] }, 'work')
puddle('oil', 2.15, .56, desk, .11, .15, '#4a2a17', { grip: .16, noRecover: true }, 'work')

// Its drawer, pulled out, and the steel ruler leaning out of it. The drawer is no wider than the road and the things beside it, and
// its files reach as far as those: a car that got in behind them had no room to turn round.
surface('drawer', flat(1.86, 1.0, 2.35, 1.7, tray))
box('Drawer', 2.105, 1.35, tray - .012, .49 * 1.3, .7 * 1.3, .012, '#d8b98c', { g: 'work', roof: true, solid: false })
box('Drawer side', 1.87, 1.35, tray, .02, .7 * 1.3, .07, '#c9a572', onWork)
box('Hanging files', 1.918, 1.35, tray, .1, .9, .2, green, onWork)
box('Drawer front', 2.105, 1.695, tray - .03, .53 * 1.3, .025, .12, wood, onWork)
box('Drawer side', 2.345, 1.15, tray, .02, .3 * 1.3, .07, '#c9a572', onWork)
box('Drawer side', 2.345, 1.635, tray, .02, .11 * 1.3, .07, '#c9a572', onWork)
box('Tape dispenser', 2.309, 1.231, tray, .112, .07, .07, blue, { ...onWork, heading: -1.571 })
ramp('ramp', [2.25, 1.465, tray], [2.9, 1.357, .765], .3, .006, steel, undefined, { noRecover: true })

// Gaming desk: two desks again, and the keyboard is the bridge.
const onGame = { g: 'game' }
table('Gaming desk', 2.99, .13, 3.75, 1.56, gaming, '#3a3f4b', 'game', '#22252d', [[3.04, 1.5], [3.7, 1.5]])
table('Gaming side desk', 4.08, .13, 4.94, 1.5, gaming, '#3a3f4b', 'game', '#22252d', [[4.2, 1.44], [4.9, 1.44]])
box('Monitor', 3.36, .165, gaming + .1, .62, .03, .34, '#15171c', { g: 'monitor', roof: true, solid: false })
box('Monitor picture', 3.36, .18, gaming + .115, .59, .004, .31, '#2f9fd6', { g: 'monitor', solid: false })
box('Monitor stand', 3.36, .165, gaming, .2, .07, .1, '#15171c', onGame)
box('Gaming PC', 3.915, .085, 0, .46, .12, gaming + .3, '#20232b', { g: 'pc', roof: true })
box('Game cases', 3.17, 1.08, gaming, .34, .09, .14, green, onGame)
box('Game cases', 3.57, .64, gaming, .44, .08, .14, blue, onGame)
can('Energy drink', 3.33, 1.1, gaming, .033, .15, yellow, onGame)
box('Speaker', 4.53, .5, gaming, .1, .16, .2, dark, onGame)
box('Game box', 4.19, 1.06, gaming, .26, .1, .12, yellow, onGame)
box('Controller', 4.36, 1.12, gaming, .16, .11, .035, '#e3e5ea', { ...onGame, heading: -.3 })
can('Headset', 4.5, 1.16, gaming, .07, .06, '#a13cd6', onGame)
{
  const x0 = 3.68, x1 = 4.15, y0 = .322, y1 = .518, base = gaming + .006, key = gaming + .014
  surface('keys', flat(x0, y0, x1, y1, base), { grip: .85, noRecover: true })
  box('Gaming keyboard', (x0 + x1) / 2, (y0 + y1) / 2, gaming - .012, (x1 - x0) * 1.3, (y1 - y0) * 1.3, .018, '#17191f', { ...onGame, solid: false })
  // What the tyres feel: a grid of bumps.
  const across = 12, down = 4, w = (x1 - x0) / across, d = (y1 - y0) / down
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
    const cx = x0 + (i + .5) * w, cy = y0 + (j + .5) * d
    surface('keys', flat(cx - w * .4, cy - d * .4, cx + w * .4, cy + d * .4, key), { grip: .85, noRecover: true })
  }
  // What is seen: a compact gaming keyboard, sixteen keys across and six rows deep, with a knob in its far corner. Each row
  // is what the keys say and how wide each is, for one of an ordinary key.
  const word = (says, wide) => [says, wide], gap = wide => ['', wide, true], letters = text => [...text].map(c => [c, 1])
  const rows = [
    [word('ESC', 1), ...[1, 5, 9].flatMap(f => [gap(.25), ...[0, 1, 2, 3].map(i => word(`F${f + i}`, 1))]), gap(.25), word('DEL', 1)],
    [...letters('`1234567890-='), word('BACK', 2), word('HOME', 1)], [word('TAB', 1.5), ...letters('QWERTYUIOP[]'), word('\\', 1.5), word('PG UP', 1)],
    [word('CAPS', 1.75), ...letters("ASDFGHJKL;'"), word('ENTER', 2.25), word('PG DN', 1)], [word('SHIFT', 2.25), ...letters('ZXCVBNM,./'), word('SHIFT', 1.75), word('\u25b2', 1), word('END', 1)],
    [word('CTRL', 1.25), word('WIN', 1.25), word('ALT', 1.25), word('SPACE', 6.25), word('ALT', 1), word('FN', 1), word('CTRL', 1), word('\u25c0', 1), word('\u25bc', 1), word('\u25b6', 1)]]
  const rim = .012, wide = ((x1 - x0) - 2 * rim / 1.3) / 16, deep = ((y1 - y0) - 2 * rim / 1.3) / 6.2, crack = .0017
  rows.forEach((row, j) => {
    let along = 0
    for (const [says, units, empty] of row) {
      if (!empty) {
        box('Key', x0 + rim / 1.3 + (along + units / 2) * wide, y0 + rim / 1.3 + (j + .5 + (j ? .2 : 0)) * deep, gaming - .004, units * wide * 1.3 - crack, deep * 1.3 - crack, .018, '#2b2d33', { ...onGame, solid: false })
        shapes.at(-1).says = says
      }
      along += units
    }
  })
}

// A storage box below the end of the desk: drop on to it, cross it, and take the poster to the floor.
surface('bench', flat(4.16, 1.58, 4.95, 2.45, box1))
box('Storage box', 4.555, 2.015, 0, .79 * 1.3, .87 * 1.3, box1, '#7d9a86')
colliders[colliders.length - 1].z1 -= 8
box('Magazines', 4.437, 1.82, box1, .26, .2, .07, '#e9d9c0', { heading: .03 })
can('Candle', 4.86, 2.36, box1, .05, .1, cream)
ramp('ramp', [4.37, 2.42, box1], [4.37, 3.27, 0], .32, .003, '#e36f4a')

// The front of the room: something in every bend.
box('Plant pot', 4.86, 3.7, 0, .2, .2, .2, '#b5633c')
box('Trainers', 3.98, 3.24, 0, .26, .1, .09, dark, { heading: 1.2 })
box('Box file', 3.7, 3.13, 0, .09, .44, .25, green, { g: 'file2', roof: true })
box('Books', 2.93, 3.18, 0, .34, .56, .12, blue)
box('Box file', 2.33, 3.46, 0, .09, .26, .25, red, { g: 'file1', roof: true })
// An arch of toy bricks, over the shortcut.
for (const side of [-1, 1]) box('Arch pillar', 2.385, shortcut.path[1][1] + side * (shortcut.half + .019), 0, .05, .05, .1, side < 0 ? red : blue, { g: 'arch' })
box('Toy arch', 2.385, shortcut.path[1][1], .1, .05, shortcut.half * 2.6 + .1, .055, yellow, { g: 'arch', roof: true, solid: false })
box('Extension lead', 1.74, 3.3, 0, .3, .07, .05, '#f1f1ee', { heading: .2 })
box('Toy crate', 1.74, 3.14, 0, .32, .16, .15, yellow)
can('Waste bin', 1.08, 3.3, 0, .1, .28, '#6c7680')
box('Schoolbag', 3.1, 2.62, 0, .42, .2, .3, blue, { g: 'bag', roof: true })
box('Guitar case', 3.86, 2.45, 0, .16, 1.0, .12, '#4a3428', { heading: .25 })
// Long things lying along the back of those bends, so that nobody cuts through to the chair.
box('Rolled rug', 2.12, 2.93, 0, 1.52, .09, .09, '#a8574a')
box('Rolled projector screen', 3.41, 2.93, 0, 1.92, .07, .07, '#e4e4e0')
box('Box files', 4.12, 3.14, 0, .1, .6, .25, dark, { g: 'file3', roof: true })
// After the chair, and under the desks.
box('Paper stack', 2.62, 1.72, 0, .36, .3, .1, '#f4f1e8')
box('Shredder', 3.26, 2.05, 0, .22, .16, .34, '#30343c', { heading: -.515, g: 'shredder', roof: true })
box('Shredder slot', 3.26, 2.05, .34, .17, .02, .004, '#ff5533', { heading: -.515, g: 'shredder', solid: false })
box('Cable box', 3.6, 1.32, 0, .4, .3, .12, '#e9e9e4')
box('Subwoofer', 3.67, .33, 0, .26, .26, .3, '#1b1d23')
box('Console box', 3.07, .88, 0, .34, .54, .16, '#c9ccd4')
box('Long box', 2.49, .4, 0, .18, .84, .12, '#a9896a')
box('Archive box', 1.93, .865, 0, .34, .54, .22, '#b79b6d')
box('Suitcase', 1.3, .62, 0, .5, .2, .3, '#7a2f3d')
box('Drawer unit', .5, .5, 0, .42, .5, .5, '#8d6640', { g: 'unit', roof: true })
box('Paper sack', 1.49, 1.14, 0, .53, .16, .2, '#cbb58d')
// Between the bends under the desks and the way back out, so that nobody turns off too soon.
box('Rolled blind', 2.3, 1.15, 0, 1.52, .08, .08, '#8f9fb0')
box('Tripod bag', 3.17, 1.17, 0, .74, .1, .1, dark)
box('Books', 1.72, 1.63, 0, .5, .12, .14, green)
// Between the chair and the way up to the cabinet: across this open floor a car could leave out everything under the desks.
box('Yoga mat', 2.1, 2.142, 0, .6, .115, .115, '#5b8f86', { heading: .2 })
box('Skateboard', 2.365, 1.812, 0, .2, .8, .115, '#c98b4a', { heading: -.03 })
can('Energy drink', 1.885, 1.757, 0, .033, .15, blue)                         // and nor under the shelf board and out beside it
box('Shoe box', 2.36, 1.36, 0, .2, .36, .13, '#d8703f', { heading: .05 })

// Up a shelf board on to the cabinet, round it, through the printer and over the bridge.
ramp('ramp', [1.98, 1.92, 0], [1.05, 1.92, cabinet], .34, .02, '#d6a868')
box('Books', 1.155, 1.92, 0, .24, .32, .3, green)                             // holding it up, where a car could drive in under it
surface('bench', flat(.13, 1.72, 1.05, 2.86, cabinet))
box('Cabinet', .59, 2.29, 0, .92 * 1.3, 1.14 * 1.3, cabinet, '#7f8a94')
colliders[colliders.length - 1].z1 -= 8         // cars drive on its top
{
  const [y0, y1] = [2.34, 2.0]                   // the paper runs from y1 back to y0
  surface('treadmill', flat(.42 - .131, y1, .42 + .131, y0, cabinet + .002), { noRecover: true })
  box('Printer', .42 - .19, 1.92, cabinet, .13, .2, .2, '#dfe3e6', { g: 'printer' })
  box('Printer', .42 + .19, 1.92, cabinet, .13, .2, .2, '#dfe3e6', { g: 'printer' })
  box('Printer lid', .42, 1.92, cabinet + .12, .62, .2, .1, '#cfd4d8', { g: 'printer', roof: true, solid: false })
}
can('Desk plant', .62, 2.3, cabinet, .055, .12, green)
box('Paper ream', .62, 2.09, cabinet, .1, .36, .06, '#ffffff')
box('Ink box', .62, 1.785, cabinet, .1, .14, .07, blue)
ramp('ramp', [.4, 1.77, cabinet + .003], [.73, .95, .755], .26, .008, '#d9b44a', undefined, { noRecover: true }, [1.0, desk])

// Things that get knocked about.
for (const [i, [x, y, h]] of [[1.98, 1.3, .4], [2.3, 1.6, 1.2], [2.02, 1.55, 2.2]].entries()) knick('Battery.' + i, x, y, tray, .05, .014, .014, i % 2 ? red : '#3a3a3a', h)
for (const [i, [x, y, h]] of [[2.2, 1.3, .2], [2.21, 1.16, .9]].entries()) knick('Clip.' + i, x, y, tray, .04, .012, .008, steel, h)
knick('Eraser', 1.13, .6, desk, .05, .025, .015, '#f0a0b0', .4)
knick('Pencil', .62, .4, desk, .15, .009, .009, yellow, 1.2)
knick('Dice', 3.5, 1.1, gaming, .024, .024, .024, red, .3)
knick('USB stick', 3.28, .8, gaming, .05, .018, .009, blue, .8)
knick('Cork', 3.02, 3.56, 0, .03, .03, .04, '#c49a63', .2)
knick('Ball of paper', 3.02, 2.12, 0, .06, .06, .05, '#ffffff', .5)
knick('Ball of paper 2', 2.93, 1.98, 0, .06, .06, .05, '#ffffff', 1.1)
knick('Toy brick', 2.33, 3.14, 0, .045, .022, .015, green, .7)

// ---------------------------------------------------------------- hazards (src/office/hazards.ts)
const at = (x, y) => [r2(X(x)), r2(Y(y))]
/** A line through these corners, each cut round from `back` before it (plan units), as spots about `every` game units apart. */
function rounded(corners, back, every) {
  const line = corners.flatMap(([x, y], i) => {
    if (!i || i === corners.length - 1) return [[x, y]]
    const near = ([a, b]) => { const l = Math.hypot(a - x, b - y); return [x + (a - x) / l * back, y + (b - y) / l * back] }
    const from = near(corners[i - 1]), to = near(corners[i + 1])
    return Array.from({ length: 9 }, (_, k) => { const t = k / 8, u = 1 - t; return [0, 1].map(d => u * u * from[d] + 2 * u * t * [x, y][d] + t * t * to[d]) })
  }).map(([x, y]) => [X(x), Y(y)])
  const legs = line.slice(1).map((b, i) => Math.hypot(b[0] - line[i][0], b[1] - line[i][1])), long = legs.reduce((a, b) => a + b), count = Math.round(long / every)
  return Array.from({ length: count + 1 }, (_, k) => {
    let left = long * k / count, i = 0
    while (i < legs.length - 1 && left > legs[i]) left -= legs[i++]
    return [0, 1].map(d => r2(line[i][d] + (line[i + 1][d] - line[i][d]) * left / legs[i]))
  })
}
const hazards = {
  // A Newton's cradle standing on the road. The still balls split it into two lanes; the end balls swing out in turn, each across
  // the whole of its own lane, so one side is always open.
  cradle: { x: r2(X(.42)), y: r2(Y(.58)), z: r2(Z(desk)), balls: 4, radius: 12, long: 110, swing: .5, bar: 28, posts: r2(.148 * plan) },
  // The PC stands behind the gap; its fans blow across the keyboard bridge.
  fan: { x: r2(X(3.915)), y: r2(Y(.44)), halfX: r2(.21 * plan), halfY: r2(.29 * plan), z: r2(Z(gaming)) },
  // A charging pad let into the desk, in the middle of the road: its magnet grabs a car, fills its boost and lets go with a shock.
  // There is room to go round it.
  charger: { x: r2(X(4.72)), y: r2(Y(1.18)), z: r2(Z(gaming)), radius: 34, reach: 62 },
  // A roll of parcel tape: rolls round the corner at the front of the room, laying tape sticky side up, and winds it in again.
  tape: { radius: 50, empty: 38, half: 30, path: rounded([[1.95, 3.64], [1.38, 3.64], [1.38, 2.68], [1.75, 2.68]], .22, 16) },
  // A sprung ruler beside the folder. The pad just past the folder, out by the edge of the desk, sets it off: it sweeps whoever is behind over the side.
  ruler: { x: r2(X(1.605)), y: r2(Y(.61)), z: r2(Z(desk)), long: r2(.36 * plan), from: 3.14, to: 1.84, pad: { x: r2(X(1.7)), y: r2(Y(.86)), halfX: 28, halfY: 26, z: r2(Z(desk)) } },
  // Office chair, standing over a corner and turning slowly: drive between its wheels and round its column.
  chair: { x: r2(X(2.353)), y: r2(Y(2.51)), arm: r2(.30 * metre), wheel: 24, column: 15 },
  // Subwoofer: every beat bounces whatever is near it.
  sub: { x: r2(X(3.56)), y: r2(Y(.45)), reach: 330 },
  shredder: { mouth: at(3.203, 1.95), reach: 210 },
  // Paper feeding out of the printer against the cars.
  paper: { x: r2(X(.42)), y: r2(Y(2.34)), heading: -Math.PI / 2, length: r2(.34 * plan), half: r2(.131 * plan), z: r2(Z(cabinet + .002)) },
}

// ---------------------------------------------------------------- the middle of the road, every 4 cm
const fine = []
{
  // Straight between the corners, with an arc round each.
  const n = route.length, corners = route.map((b, i) => {
    const a = route[(i + n - 1) % n], c = route[(i + 1) % n], to = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l, l] }
    const into = to(a, b), out = to(b, c), turn = Math.atan2(into[0] * out[1] - into[1] * out[0], into[0] * out[0] + into[1] * out[1])
    const back = Math.min((b[5] ?? round) * Math.tan(Math.abs(turn) / 2), into[2] / 2, out[2] / 2)
    return { b, into, out, turn, back }
  })
  let width = wide
  for (const [i, { b, into, out, turn, back }] of corners.entries()) {
    width = b[4] ?? width
    const next = corners[(i + 1) % n], r = back / Math.tan(Math.abs(turn) / 2 || 1), side = Math.sign(turn), steps = Math.abs(turn) < .02 ? 1 : 14
    const start = [b[0] - into[0] * back, b[1] - into[1] * back], centre = [start[0] - into[1] * side * r, start[1] + into[0] * side * r]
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
const count = Math.round(total / gap), points = [], edges = [], kinds = []
for (let i = 0, run = 0; i < fine.length && points.length < count; i++) {
  const a = fine[i], b = fine[(i + 1) % fine.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
  while (run <= length && points.length < count) {
    const t = run / length
    points.push(settle(a.map((v, k) => v + (b[k] - v) * t)))
    edges.push(r2(a[3]))
    kinds.push(a.kind)
    run += total / count
  }
  run -= length
}

// Where the floor gives the road more room, it widens and narrows little by little.
for (const way of [1, -1]) for (let k = 0; k < 2 * count; k++) {
  const i = (way * k + 2 * count) % count, last = (i - way + count) % count
  if (points[i][2] < 1 && edges[i] > half) edges[i] = r2(Math.min(edges[i], Math.max(half, edges[last]) + 4))
}

// ---------------------------------------------------------------- the edges of the road
const count1 = points.length, wrap = i => (i % count1 + count1) % count1
/** The way the road runs at a point, and the spot this far to its side: -1 left, 1 right. */
const along = i => { const a = points[wrap(i - 1)], b = points[wrap(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
const beside = (i, side, off) => { const [dx, dy] = along(i), p = points[wrap(i)]; return [p[0] - dy * side * off, p[1] + dx * side * off] }
/** The top of whatever is here, between 14 below and 6 above this height. */
function stands(x, y, z) {
  return triangles.some(([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d, h = u * az + v * bz + (1 - u - v) * cz
    return u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6 && h < z + 6 && h > z - 14
  })
}
/** Is there something solid within `near` units of this spot, at this height? */
const solidNear = (x, y, z, near, list = colliders) => list.some(c => {
  if (c.z1 < z + 8 || c.z0 > z + 10) return false
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY)) < near
})
const onRoad = (x, y, z) => points.some((p, i) => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < edges[i])
  || z < 5 && offShortcut(x, y) < shortcut.half * plan
{
  // Fill the open parts of the hard edges with rows of blocks: books, boxes and tins, cut to fit.
  const paints = ['#c8483c', '#e8b83a', '#3f7fbf', '#4f9a63', '#e9e2d3', '#8a5fb0'], clear = 8
  let made = 0
  for (const side of [-1, 1]) for (let i = 0; i < count1; i++) {
    if (kinds[i][side < 0 ? 0 : 1] !== 'H') continue
    for (const long of [84, 56, 30]) {
      const deep = 26, i2 = i + Math.round(long / 2 / gap), [x, y] = beside(i2, side, edges[wrap(i2)] + deep / 2 + 3), z = points[wrap(i2)][2], [dx, dy] = along(i2)
      if (kinds[wrap(i2)][side < 0 ? 0 : 1] !== 'H') continue
      const spots = [-1, -.5, 0, .5, 1].flatMap(a => [-1, 0, 1].map(b => [x + dx * a * long / 2 - dy * b * deep / 2, y + dy * a * long / 2 + dx * b * deep / 2]))
      if (spots.some(([px, py]) => !stands(px, py, z) || onRoad(px, py, z) || solidNear(px, py, z, clear))) continue
      const tall = [22, 30, 38, 26][made % 4], item = { x: r2(x), y: r2(y), z0: r2(z), z1: r2(z + tall), halfX: long / 2, halfY: deep / 2, heading: r2(Math.atan2(dy, dx)) }
      shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length], g: z > 395 || Math.abs(z - Z(tray)) < 2 ? 'work' : z > 370 ? 'game' : undefined })
      colliders.push({ name: 'Edge block', ...item })
      break
    }
  }
  console.log(made, 'edge blocks')
  // More of the same where the road does not ask for it: beside the arch, so that nobody slips past it, and toys left out on the rug.
  for (const [x, y, long, tall, heading] of [[2.385, 3.8, 84, 38, Math.PI / 2], [2.25, 3.804, 84, 30, Math.PI / 2], [2.25, 3.634, 56, 26, Math.PI / 2],
    [3.2, 3.03, 84, 22, .15], [3.36, 3.2, 84, 26, -.3], [3.52, 3.07, 30, 22, .4], [3.55, 3.27, 30, 30, .2], [3.24, 3.3, 84, 30, .5], [3.42, 3.36, 30, 26, -.2], [3.85, 3.06, 30, 30, .3], [3.87, 3.4, 30, 38, 0]]) {
    const item = { x: r2(X(x)), y: r2(Y(y)), z0: 0, z1: tall, halfX: long / 2, halfY: 13, heading: r2(heading) }
    shapes.push({ k: 'box', n: 'Edge block', ...item, c: paints[made++ % paints.length] })
    colliders.push({ name: 'Edge block', ...item })
  }
  // Is every edge what it says?
  const lengths = { T: 0, H: 0, D: 0 }
  for (const side of [-1, 1]) {
    let open = 0, safe = 0
    for (let i = 0; i <= count1; i++) {
      const at = wrap(i), kind = kinds[at][side < 0 ? 0 : 1], z = points[at][2], name = `${side < 0 ? 'left' : 'right'} at point ${at} (${(points[at][0] / plan + middle[0]).toFixed(2)}, ${(points[at][1] / plan + middle[1]).toFixed(2)})`
      if (i < count1) lengths[kind]++
      const [x, y] = beside(at, side, edges[at] + 12)
      if (kind === 'H' && !solidNear(x, y, z, 60)) open++
      else { if (open > 5) console.log(`  hard edge open for ${Math.round(open * gap)} units, ending ${name}`); open = 0 }
      // Round a corner or at the end of a bridge there may be more to drive on; not for longer than that.
      if (kind === 'D' && [40, 75, 105].every(off => stands(...beside(at, side, edges[at] + off), z))) safe++
      else { if (safe > 5) console.log(`  no drop for ${Math.round(safe * gap)} units, ending ${name}`); safe = 0 }
    }
  }
  const all = lengths.T + lengths.H + lengths.D
  console.log('edges:', Object.entries({ tape: lengths.T, hard: lengths.H, drop: lengths.D }).map(([k, v]) => k + ' ' + Math.round(v / all * 100) + '%').join(', '))
}

// ---------------------------------------------------------------- what stands behind the edge blocks
// Many of the things drawn in their place reach further back from the road. build_office_art.py measures those parts and
// writes them to backs.json; here each block grows back over its own, in one piece: a car that came down across the crack
// between two solids would be pushed to and fro. The side facing the road stays exactly where it is.
{
  const { layout, backs } = JSON.parse(readFileSync(new URL('backs.json', import.meta.url), 'utf8')), blocks = colliders.filter(c => c.name === 'Edge block')
  // The same mark as layout_mark in build_office_art.py. In one from another layout the backs would stand somewhere else.
  const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value
  const mark = createHash('sha256').update(JSON.stringify(sorted([shapes, laptop, kinds, edges]))).digest('hex').slice(0, 16)
  if (layout !== mark) console.log('  THE LAYOUT HAS CHANGED: nothing behind the edge blocks is solid. Run build_office_art.py, then this again')
  /** The part of a convex outline where x * nx + y * ny is at least `least`. */
  const cut = (line, nx, ny, least) => line.flatMap((a, i) => {
    const b = line[(i + 1) % line.length], from = a[0] * nx + a[1] * ny - least, to = b[0] * nx + b[1] * ny - least, t = from / (from - to)
    return [...from >= 0 ? [a] : [], ...from * to < 0 ? [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]] : []]
  })
  /** The smallest convex outline round these spots, without the corners that hardly show. */
  const wrapped = spots => {
    const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), list = spots.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
    const line = [list, list.toReversed()].flatMap(way => {
      const side = []
      for (const p of way) {
        while (side.length > 1 && turn(side.at(-2), side.at(-1), p) <= 0) side.pop()
        side.push(p)
      }
      return side.slice(0, -1)
    })
    for (;;) {
      const off = line.map((p, i) => { const a = line.at(i - 1), b = line[(i + 1) % line.length]; return turn(a, p, b) / Math.hypot(b[0] - a[0], b[1] - a[1]) }), least = off.indexOf(Math.min(...off))
      if (off[least] > .5) return line
      line.splice(least, 1)
    }
  }
  if (layout === mark) for (const { p, high, blocks: covered } of Object.values(backs)) for (const n of covered) {
    const block = blocks[n], cos = Math.cos(block.heading), sin = Math.sin(block.heading), { halfX, halfY } = block
    const own = p.map(([x, y]) => [(x - block.x) * cos + (y - block.y) * sin, (y - block.y) * cos - (x - block.x) * sin])
    const away = Math.sign(own.reduce((sum, [, y]) => sum + y, 0)), corners = [[-halfX, -halfY], [halfX, -halfY], [halfX, halfY], [-halfX, halfY]]
    // Where one thing stands in the place of several blocks, each takes the part behind itself.
    const beside = covered.length > 1 ? cut(cut(own, 1, 0, -halfX - 4), -1, 0, -halfX - 4) : own, back = cut(beside, 0, away, halfY - 4)
    if (!back.length) continue
    const line = wrapped([...corners, ...back]).map(([x, y]) => [block.x + x * cos - y * sin, block.y + x * sin + y * cos])
    const [xs, ys] = [0, 1].map(i => line.map(spot => spot[i])), mid = list => (Math.min(...list) + Math.max(...list)) / 2, x = r2(mid(xs)), y = r2(mid(ys))
    Object.assign(block, { x, y, z1: Math.max(block.z1, r2(block.z0 + high)), halfX: r2(Math.max(...xs) - x), halfY: r2(Math.max(...ys) - y), heading: 0, outline: line.map(([px, py]) => [r2(px - x), r2(py - y)]) })
  }
}

// ---------------------------------------------------------------- the floor that counts as track: a little wider than the road
const cell = 21.8, rows = [], ground = points.map((p, i) => [...p, edges[i] < half ? half * 1.45 : edges[i] + half * .45]).filter(p => p[2] < 5)
for (const [x, y] of shortcut.path) ground.push([X(x), Y(y), 0, shortcut.half * plan + 50])
const [ox, oy] = [X(room.x0), Y(room.y0)], columns = Math.ceil((X(room.x1) - ox) / cell)
for (let j = 0; oy + j * cell < Y(room.y1); j++) {
  const runs = [0]
  let inside = false
  for (let i = 0; i < columns; i++) {
    const x = ox + (i + .5) * cell, y = oy + (j + .5) * cell
    const now = ground.some(p => Math.hypot(p[0] - x, p[1] - y) < p[3])
    if (now !== inside) { runs.push(0); inside = now }
    runs[runs.length - 1]++
  }
  rows.push(runs)
}

const zone = (name, x, y, w, d, z0, z1) => ({ name, x: r2(X(x)), y: r2(Y(y)), halfX: r2(w * plan / 2), halfY: r2(d * plan / 2), heading: 0, z0: r2(Z(z0)), z1: r2(Z(z1)) })
const gate = (label, x, y, z, either = 200) => ({ label, x: r2(X(x)), y: r2(Y(y)), z: r2(Z(z)), halfWidth: r2(either) })
const track = {
  id: 'office', name: 'Home Office', unitsPerMetre: metre, halfWidth: r2(half), railWidth: 0,
  points, start: { x: r2(X(.62)), y: r2(Y(.35)), z: r2(Z(desk)), heading: 0 },
  // Wider than the road, so that a car running wide still passes them; what stands beside the road keeps cars from going round.
  gates: [gate('the folder', 1.42, .78, desk), gate('the coffee', 2.14, .6, desk), gate('the drawer', 2.14, 1.3, tray), gate('the game cases', 3.35, .86, gaming), gate('the keyboard', 3.95, .42, gaming),
    gate('the side desk', 4.72, 1.2, gaming), gate('the storage box', 4.37, 2.3, box1), gate('the long straight', 3.3, 3.64, 0),
    // Past where the shortcut joins the road again: either way round counts.
    gate('the toy crate', 1.72, 3.64, 0),
    gate('the chair', 2.62, 2.4, 0), gate('the shredder', 3.6, 1.68, 0), gate('the subwoofer', 3.4, .7, 0), gate('under the work desk', 2.0, .46, 0), gate('the suitcase', 1.02, 1.15, 0),
    gate('the cabinet', .82, 2.25, cabinet), gate('the bridge', .57, 1.35, .59)],
  surfaces, colliders, loose, shade: [], overhead: [],
  noRecover: [zone('Cradle', .42, .58, .45, .3, .7, .9), zone('Chair', 2.353, 2.51, .7, .7, -.05, .1), zone('Landing', 3.02, 1.35, .16, .5, .6, .9), zone('Shredder', 3.14, 1.86, .4, .4, -.05, .1)],
  area: { x: r2(ox), y: r2(oy), cell, rows },
  toSun: [.22, .58, -.78], lightmap: { encoding: '', levels: 0, top: 0 }, light: [], lightEvery: 1,
}
const parents = { cradle: 'work', unit: undefined, pc: 'game', monitor: 'game' }
writeFileSync(new URL('../../src/assets/office/office-track.json', import.meta.url), JSON.stringify({ track, edges, kinds, hazards, laptop, shortcut: { path: shortcut.path.map(p => at(...p)), half: r2(shortcut.half * plan) }, shapes, parents }) + '\n')

console.log(`lap ${(total / metre).toFixed(1)} m, ${Math.round(total / 28871 * 100)}% of the Garage Shed; ${points.length} points, ${shapes.length} shapes, ${colliders.length} colliders`)
// Anything solid standing in the road?
for (const c of colliders) {
  for (const [i, p] of points.entries()) {
    if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) continue
    const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = p[0] - c.x, dy = p[1] - c.y
    const line = c.outline ?? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * c.halfX * cos - b * c.halfY * sin, a * c.halfX * sin + b * c.halfY * cos])
    const sides = line.map(([ax, ay], i) => {
      const [bx, by] = line[(i + 1) % line.length], ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((dx - ax) * ex + (dy - ay) * ey) / (ex * ex + ey * ey)))
      return { inside: ex * (dy - ay) > ey * (dx - ax), far: Math.hypot(dx - ax - ex * t, dy - ay - ey * t) }
    })
    const away = sides.every(s => s.inside) ? 0 : Math.min(...sides.map(s => s.far))
    if (away < half - 25) { console.log(`  ${c.name} is ${Math.round(away)} units from the middle of the road at point ${i}`); break }
  }
}
