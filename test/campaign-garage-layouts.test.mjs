// The Garage's task and its boss, each on its own road (src/campaign/layouts/garage.ts), driven by a computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { chaseTuning } from '../src/campaign/chase.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { circuit, garageLayouts } from '../src/campaign/layouts/garage.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { swallowing } from '../src/campaign/swallow.ts'
import { heaves, rolls, swings, workout } from '../src/campaign/workout.ts'
import { maxRoadSpeed } from '../src/driving.ts'
import { track } from '../src/garage/garage-course.ts'
import { garageSession } from '../src/garage/garage-physics.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'
import { cameraPitch, groundScale } from '../src/isometric.ts'
import { deskCameraDistance, trackHalfHeight } from '../src/track-camera.ts'

/** `clumsy` taps the steering to full lock one way or the other every second or so, as somebody does who cannot hold a line. */
function play(driver, seed = 1, clumsy = false) {
  const game = campaignEvent('garage', 'boss', { seed }), drive = campaignPilot(game, driver), moments = []
  let state = seed * 7919 + 90, tap = 0, way = 0
  const random = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) {
    let controls = drive()
    if (clumsy && game.run.phase === 'running') {
      if (tap > 0) { tap--; controls = { ...controls, steering: way, left: way < 0, right: way > 0 } }
      else if (random() < 1 / 150) { tap = 18 + Math.floor(random() * 18); way = random() < .5 ? -1 : 1 }
    }
    game.step(controls)
    moments.push(...game.run.moments.splice(0))
  }
  assert.equal(game.run.phase, 'done', 'seed ' + seed)
  return { game, stars: game.run.result.stars, time: game.run.time, bites: moments.filter(name => name === 'grab').length, soaked: moments.filter(name => name === 'good').length }
}
/** How far a spot is from a box that lies on the floor. */
function clear(box, x, y) {
  const cos = Math.cos(box.heading ?? 0), sin = Math.sin(box.heading ?? 0), dx = x - box.x, dy = y - box.y
  const along = Math.abs(dx * cos + dy * sin) - box.halfX, across = Math.abs(dy * cos - dx * sin) - box.halfY
  return Math.hypot(Math.max(along, 0), Math.max(across, 0)) + Math.min(0, Math.max(along, across))
}
const lengthOf = points => points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]) }, 0)
const inside = (zone, x, y) => Math.abs(x - zone.x) < zone.halfX && Math.abs(y - zone.y) < zone.halfY

test('the vacuum has a road of its own all round the shed, as long as seven tenths of the race', () => {
  const { track: own, edges, things } = garageLayouts.boss(1), { points } = own, n = points.length
  assert.equal(edges.length, n)
  assert.ok(Math.min(...edges) >= 60)
  assert.ok(lengthOf(points) >= lengthOf(track.points) * .7, Math.round(lengthOf(points)) + ' of ' + Math.round(lengthOf(track.points)))
  // It is the race's floor another way about: where it is on the race's road through the slalom it goes the other way, and it is on none of
  // the race's mower, scooter, bench top, gutter or gym.
  const way = i => { const a = points[i], b = points[(i + 1) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  const raced = (list, i) => { const a = list[i], b = list[(i + 1) % list.length]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  let against = 0, slalom = 0
  points.forEach(([x, y], i) => {
    if (x < 1300 || y > 1100) return
    slalom++
    const near = track.points.reduce((best, p, j) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(track.points[best][0] - x, track.points[best][1] - y) ? j : best, 0)
    if (Math.cos(way(i) - raced(track.points, near)) < -.5) against++
  })
  assert.ok(slalom > 120 && against > slalom * .9, `${against} of ${slalom}`)
  assert.ok(points.every(([, , z]) => z <= 60))
  // Nothing in the shed that is as low as the road stands in it, or within 12 of its edge, but at the one gate the race has too: between the
  // leg of the workbench and the end of the ladder by the bicycle. The rails of its own boards are not the shed's. Where it is on its boards,
  // what is under it is lower than the boards.
  const over = new Set(points.flatMap(([x, y, z]) => z > 0 ? track.colliders.filter(box => box.z0 < 30 && clear(box, x, y) < 0) : []))
  let tightest = Infinity, gate = Infinity
  points.forEach(([x, y, z], i) => { for (const box of track.colliders) if (box.z0 < z + 30 && box.z1 > z + 2 && !(z > 0 && over.has(box))) {
    const room = clear(box, x, y) - edges[i]
    if (box.name === 'Collide.BenchLeg.1.9.2.25' || box.name === 'Collide.Ladder.5') gate = Math.min(gate, room); else tightest = Math.min(tightest, room)
  } })
  assert.ok(tightest >= 10, 'the nearest thing is ' + tightest.toFixed(1) + ' from its edge')
  assert.ok(gate >= 3 && gate < 12, 'the gate leaves ' + gate.toFixed(1))
  assert.deepEqual([...over].map(box => box.name.replace(/\.above$/, '')).filter((name, i, all) => all.indexOf(name) === i).sort(), ['Collide.Ladder.0', 'Collide.Ladder.18', 'Collide.Ladder.24', 'Collide.Ladder.42'])
  for (const [x, y, z] of points) if (z > 0) for (const box of track.colliders) if (box.z0 < 30 && clear(box, x, y) < 20) assert.ok(z > box.z1 - 4 || clear(box, x, y) > -60, `${box.name} at ${x}, ${y}, ${z}`)
  // No two stretches of it lie close enough to stray from one to the other: 2.5 half roads between their middles, or a kerb between them
  // (along the gym floor), or one of them is the bridge, high over the other.
  const kerbs = things.filter(({ kind }) => kind === 'kerbRed' || kind === 'kerbWhite')
  assert.ok(kerbs.length > 60)
  let nearest = Infinity
  for (let i = 0; i < n; i++) for (let j = i + 25; j < n; j++) {
    if (n - (j - i) < 25 || Math.abs(points[i][2] - points[j][2]) > 40) continue
    const apart = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1])
    if (apart >= 2.5 * edges[i]) continue
    nearest = Math.min(nearest, apart)
    const mx = (points[i][0] + points[j][0]) / 2, my = (points[i][1] + points[j][1]) / 2
    assert.ok(kerbs.some(kerb => Math.hypot(kerb.x - mx, kerb.y - my) < 75), `nothing between ${points[i]} and ${points[j]}`)
  }
  assert.ok(nearest >= 2 * 60 + 10, nearest.toFixed(0))
})

test('nothing stands between its road and the camera but the top of the workbench, which fades while a car is under it', () => {
  // The camera looks down from +x, +y at 70 degrees: what is `up` above a spot on the road is in front of it `up` * tan(20 degrees) that way.
  // A car is 20 long, so its middle has to be 10 clear, and 20 more is asked. The walls of the shed are not counted: the race's own road runs along them. Under the west end of the bench the road
  // is the race's, inside the zone where the renderer fades the bench top for whoever is beneath it (`overhead`, garage-room-render.ts).
  const { points } = garageLayouts.boss(1).track, lean = Math.tan(20 * Math.PI / 180) / Math.SQRT2
  const side = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(px - ax - vx * t, py - ay - vy * t) }
  let tightest = Infinity, what = '', under = 0
  for (const [x, y, z] of points) {
    if (track.overhead.some(zone => inside(zone, x, y))) { under++; continue }
    for (const box of track.colliders) {
      if (box.z1 <= z + 60 || box.name.startsWith('Collide.Wall.')) continue
      const from = Math.max(box.z0 - z, 0), to = box.z1 - z
      for (let k = 0; k <= 12; k++) { const up = from + (to - from) * k / 12, gap = clear(box, x + up * lean, y + up * lean); if (gap < tightest) { tightest = gap; what = box.name } }
    }
    for (const { kind, tris: t } of track.surfaces) for (let i = 0; i + 8 < t.length; i += 9) {
      if (Math.min(t[i + 2], t[i + 5], t[i + 8]) <= z + 60) continue
      const up = (t[i + 2] + t[i + 5] + t[i + 8]) / 3 - z, px = x + up * lean, py = y + up * lean, [ax, ay, bx, by, cx, cy] = [t[i], t[i + 1], t[i + 3], t[i + 4], t[i + 6], t[i + 7]]
      const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by), d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy), d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay)
      const gap = (d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0) ? Math.min(side(px, py, ax, ay, bx, by), side(px, py, bx, by, cx, cy), side(px, py, cx, cy, ax, ay)) : 0
      if (gap < tightest) { tightest = gap; what = kind }
    }
  }
  assert.ok(tightest > 10 + 20, `${what} is ${tightest.toFixed(1)} from the line of sight to the road`)
  assert.ok(under > 20 && under < 80, under + ' points under the bench')
})

test('its road goes by the pedal and not over it, up the shed, and comes to it only after the vacuum can be soaked', () => {
  const { points } = garageLayouts.boss(1).track, { trigger, jet } = track.washer, n = points.length
  const game = campaignEvent('garage', 'boss', { seed: 1 }), { course } = game.race, per = course.length / n
  const near = points.reduce((best, p, i) => Math.hypot(p[0] - trigger.x, p[1] - trigger.y) < Math.hypot(points[best][0] - trigger.x, points[best][1] - trigger.y) ? i : best, 0), [x, y] = points[near]
  // To one side of it, further than a driver wanders, and near enough to swing over.
  assert.ok(Math.abs(x - trigger.x) > trigger.halfX + 30 && Math.abs(x - trigger.x) < 130 && Math.abs(y - trigger.y) < 12, `${x}, ${y}`)
  // Up the shed, so that the jet is behind a car on the pedal, where the vacuum is.
  const before = points[(near - 8 + n) % n]
  assert.ok(before[1] < jet.y + jet.halfY && Math.abs(before[0] - jet.x) < jet.halfX)
  // The vacuum cannot be soaked in the first 12 s (rules.ts). Nobody gets to the pedal sooner.
  const ahead = ((near - game.me.sample + n) % n) * per
  assert.ok(ahead > 12.5 * maxRoadSpeed && ahead < course.length / 3, Math.round(ahead) + ' to the pedal')
  // It starts on the road, on the gym floor, facing along it, with nothing in the way.
  const { car } = game.me, at = course.locate(car.x, car.y, car.z), pose = course.pose(at.sample)
  assert.ok(at.score < 30 && Math.abs(Math.atan2(Math.sin(car.heading - pose.heading), Math.cos(car.heading - pose.heading))) < .1)
  assert.ok(inside({ x: -540, y: 796, halfX: 823, halfY: 267 }, car.x, car.y))
})

test('a quick driver who goes over the pedal twice is never touched, a slow one is bitten, and a careless or a clumsy one loses', () => {
  // Nothing in it is left to chance, so the same driver does the same every time: what differs is how quick and how tidy they are.
  const quick = play({ pace: 1 }), brisk = play({ pace: .8 }, 2), slow = play({ pace: .7 }, 3), crawling = play({ pace: .6 }, 4)
  assert.deepEqual([quick.stars, quick.bites, quick.soaked], [3, 0, 2])
  assert.ok(quick.time > 45 && quick.time < 90, quick.time.toFixed(0) + ' s')
  assert.deepEqual([brisk.stars, brisk.bites], [2, 1])
  assert.ok(slow.stars === 1 && slow.bites >= 2, `${slow.stars} stars, ${slow.bites} bites`)
  assert.equal(crawling.stars, 0)
  // One who never moves over to the pedal runs out of laps.
  const careless = play({ pace: 1, careless: true })
  assert.deepEqual([careless.stars, careless.soaked], [0, 0])
  // One who cannot hold a line is caught on the kerbs and the clutter.
  const clumsy = [1, 2, 3, 4].map(seed => play({ pace: 1 }, seed, true))
  assert.ok(clumsy.every(({ bites }) => bites >= 2), clumsy.map(({ bites }) => bites).join())
  assert.ok(clumsy.filter(({ stars }) => stars === 0).length >= 3, clumsy.map(({ stars }) => stars).join())
})

test('once round it with nothing after the car: no crash, no fall, nobody put back, never far from the road, and under its own bridge', () => {
  const layout = garageLayouts.boss(1), { gym } = layout.track
  const race = trackRace({ ...layout.track, gym: gym && { ...gym, robot: { ...gym.robot, height: -1 } } }, undefined, sample => layout.edges[sample])
  race.join(0)
  const me = race.driver(0), mind = aiDriver(race.course, 5, .6), { n } = race.course, phases = new Set()
  let came = 0, before = me.sample, far = 0, top = 0, beneath = 0
  for (let k = 0; k < 200 * 120 && came < n * 1.05; k++) {
    race.step([{ slot: 0, controls: mind.drive(me) }], true, true)
    const moved = (((me.sample - before) % n) + n) % n
    came += moved > n / 2 ? moved - n : moved
    before = me.sample
    phases.add(me.car.phase)
    far = Math.max(far, race.course.locate(me.car.x, me.car.y, me.car.z).score)
    top = Math.max(top, me.car.z)
    // On the floor where the bridge goes over.
    if (me.car.z < 2 && Math.abs(me.car.x - 896) < 40 && Math.abs(me.car.y - 734) < 60) beneath++
  }
  assert.ok(came >= n * 1.05, 'it got ' + (came / n).toFixed(2) + ' times round')
  assert.deepEqual([...phases], ['surface'])
  assert.equal(me.recovery, 0)
  assert.ok(far < 50, far.toFixed(0) + ' from the road')
  assert.ok(beneath > 10)
  // Over the road on its bridge, and no higher.
  assert.ok(top > 58 && top < 63, top.toFixed(1))
})

// ---------------------------------------------------------------- the gym circuit
const task = garageLayouts.task(1), { weave, jump, beam, racks, plates } = circuit
/** Everything that is in the way on it and does not move, for what it goes over: its own rails and weights, and not what is under its boards. */
const near = (x, y) => task.track.points.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(task.track.points[best][0] - x, task.track.points[best][1] - y) ? i : best, 0)
function gym(driver, seed = 1, each = () => {}) {
  const game = campaignEvent('garage', 'task', { seed }), drive = campaignPilot(game, driver), moments = []
  for (let k = 0; k < 130 * 120 && game.run.phase !== 'done'; k++) { const controls = drive(); game.step(each(game, controls) ?? controls); moments.push(...game.run.moments.splice(0)) }
  assert.equal(game.run.phase, 'done', 'seed ' + seed)
  return { game, stars: game.run.result.stars, time: game.run.time, moments, ...game.rule.tally() }
}

test('the gym circuit has a road of its own round the shed, from the treadmill back to the treadmill, and most of it is not the road of the race', () => {
  const { points } = task.track, n = points.length
  assert.ok(lengthOf(points) > 13000, lengthOf(points).toFixed(0))
  assert.equal(task.edges.length, n)
  // Where it lies on the race's road and goes the same way: its treadmill.
  const way = (list, i) => { const a = list[i], b = list[(i + 1) % list.length]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  const shared = points.filter(([x, y, z], i) => track.points.some((p, j) => Math.hypot(p[0] - x, p[1] - y) < 40 && Math.abs(p[2] - z) < 15 && Math.cos(way(points, i) - way(track.points, j)) > .8)).length
  assert.ok(shared < n * .1, `${shared} of ${n}`)
  // On the floor nothing of the shed's stands on it or within 4 of its edge. Off it, it is over what is there: ladders, the plank by the
  // treadmill and the race's jump. The tray and the treadmill are the room's own.
  const own = ([x, y, z]) => z > 0 && x > -1060 && x < -50 && y > -790 && y < 130
  for (const at of points) if (!own(at)) for (const box of track.colliders) if (box.z0 < at[2] + 30 && box.z1 > at[2] + 2 && !/Ladder/.test(box.name)) assert.ok(clear(box, at[0], at[1]) > circuit.half + 4 || at[2] > 0 && at[2] < 56 && /Plank/.test(box.name) && clear(box, at[0], at[1]) > 0, `${box.name} at ${at}`)
  for (const [x, y, z] of points) for (const box of track.colliders) if (/Ladder/.test(box.name) && clear(box, x, y) < 0) assert.ok(z > box.z1 + 2, `${box.name} at ${x}, ${y}, ${z}`)
  // Two stretches of it side by side have a rail or a wall of tins between them.
  const walls = task.things.filter(({ kind }) => ['kerbRed', 'kerbWhite', 'pencil'].includes(kind))
  for (let i = 0; i < n; i++) for (let j = i + 25; j < n; j++) {
    if (n - (j - i) < 25 || Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) >= 2.2 * circuit.half + 20 || Math.abs(points[i][2] - points[j][2]) > 40) continue
    assert.ok(walls.some(wall => Math.hypot(wall.x - (points[i][0] + points[j][0]) / 2, wall.y - (points[i][1] + points[j][1]) / 2) < 60), `nothing between ${points[i]} and ${points[j]}`)
  }
})

test('nothing is taped on the treadmill, and the robot vacuum is put away', () => {
  const belt = track.gym.treadmill, cos = Math.cos(belt.heading), sin = Math.sin(belt.heading)
  for (const { kind, x, y } of task.things) if (['bed', 'lane', 'grid'].includes(kind)) {
    const ahead = (x - belt.x) * cos + (y - belt.y) * sin, aside = (y - belt.y) * cos - (x - belt.x) * sin
    assert.ok(!(ahead > 0 && ahead < belt.length && Math.abs(aside) < belt.half), `${kind} at ${x}, ${y}`)
  }
  const game = campaignEvent('garage', 'task'), { x, y } = game.run.state.rogue
  assert.ok(y < -1199 && task.track.points.every(p => Math.hypot(p[0] - x, p[1] - y) > 300))
})

test('there is a way past everything on it: wide enough for a car, or open for long enough', () => {
  // A car is 20 wide. Past a plate at either end of its roll, a dumbbell in the weave, and a kettlebell.
  const { half } = circuit, most = of => Math.max(...Array.from({ length: 200 }, (_, k) => Math.abs(of(0, k * .02).off)))
  assert.ok(half + most(rolls) - workout.plate.low > 3 * 20)
  assert.ok(circuit.boards + most(swings) - workout.bell.radius > 4 * 20)
  assert.ok(half + weave.off - 54 > 2.5 * 20)
  // Each dumbbell there lies across the side of the road that its mat is not on.
  const lying = campaignEvent('garage', 'task', { seed: 1 }).rule.weights().filter(({ y }) => y > 1500), on = of => lying.filter(({ kind }) => kind === of).sort((a, b) => b.x - a.x)
  assert.equal(on('dumbbell').length, weave.x.length)
  on('dumbbell').forEach(({ x, y }, i) => { const mat = on('mat')[i]; assert.ok(Math.abs(mat.x - x) < 12 && (mat.y - weave.y) * (y - weave.y) < 0, `${x}, ${y}`) })
  // A bar is up for longer than a car takes to get under it, and down for long enough to matter.
  const times = Array.from({ length: 1000 }, (_, k) => heaves(0, k / 1000 * racks.every)), up = times.filter(({ lift }) => lift > 20).length / 1000 * racks.every, shut = times.filter(({ lift }) => lift < 16).length / 1000 * racks.every
  assert.ok(up > 1.4 && shut > .5, `${up} ${shut}`)
  // All of it is on the road.
  for (const [x, y] of [...plates.y.map(y => [plates.x, y]), ...racks.x.map(x => [x, racks.y]), ...weave.x.map(x => [x, weave.y]), [jump.rows[0], jump.y], ...beam.bells, ...circuit.mats]) { const p = task.track.points[near(x, y)]; assert.ok(Math.hypot(p[0] - x, p[1] - y) < 16, `${x}, ${y}`) }
})

test('who drives it with care gets their stars in a minute or so, and who drives straight on gets none', () => {
  const careful = [1, 2, 3, 4].map(seed => gym({}, seed)), slower = [5, 6].map(seed => gym({ pace: .8 }, seed)), careless = [1, 2, 3, 4].map(seed => gym({ careless: true }, seed))
  assert.ok(careful.every(({ stars, time }) => stars >= 2 && time > 58 && time < 85), careful.map(({ stars, time }) => stars + '/' + time.toFixed(0)).join())
  assert.ok(slower.every(({ stars }) => stars >= 2), slower.map(({ stars }) => stars).join())
  assert.ok(careless.every(({ stars }) => stars === 0), careless.map(({ stars }) => stars).join())
  assert.ok(careless.every(({ hits }) => hits >= 5))
  // Three stars leave room for a slip or two, and not for more.
  const { most } = careful[0]
  assert.ok(workout.stars[2] >= most - 4 && workout.stars[2] < most, `${workout.stars[2]} of ${most}`)
})

/** Where a spot is on an upright phone's screen, 390 wide, for a car that comes along at this speed: the follow camera of the garage. */
function onScreen(car, heading, speed, spot, height) {
  const lead = 35 + Math.min(50, speed / 7), dx = spot.x - car.x - Math.cos(heading) * lead, dy = spot.y - car.y - Math.sin(heading) * lead
  const right = (dx - dy) * Math.SQRT1_2, nearer = (dx + dy) * Math.SQRT1_2, scale = deskCameraDistance / (deskCameraDistance - nearer * Math.cos(cameraPitch)) * height / 2 / trackHalfHeight(390, height, false)
  return { x: 195 + right * scale, y: height / 2 + nearer * groundScale * scale }
}
test('on an upright phone the dumbbells of the weave and the racks come from the top of the screen, clear of the controls', () => {
  // The steering pad and the pedals take up the bottom 170 or so. Worked out, not seen on a phone.
  for (const height of [664, 844]) for (const { kind, x, y } of campaignEvent('garage', 'task', { seed: 1 }).rule.weights()) if (y > 1500 && kind !== 'mat') for (const ahead of [150, 200, 250, 300]) {
    const at = onScreen({ x: x + ahead, y: racks.y }, Math.PI, 350, { x, y }, height)
    assert.ok(at.y < height / 2 + 20 && at.x > 0 && at.x < 390, `${kind} ${ahead} ahead is at ${at.x.toFixed(0)}, ${at.y.toFixed(0)}`)
  }
})

test('on an upright phone the plates that roll come from the top right, clear of the controls, three quarters of a second and more ahead', () => {
  // The pedals start at 503 down a screen 664 high and the steering pad at 495. Wherever it is in its roll, at least half of it shows, flat out and slower.
  for (const speed of [300, 400, 448]) for (const y of plates.y) for (const off of [-plates.far, 0, plates.far]) for (const k of [.3, .5, .75]) {
    const at = onScreen({ x: plates.x, y: y + 27 + speed * k }, -Math.PI / 2, speed, { x: plates.x + off, y }, 664)
    assert.ok(at.y > 60 && at.y < 440 && at.x > 145 && at.x < 390 + workout.plate.radius, `${speed} units/s, ${k} s, ${off}: ${at.x.toFixed(0)}, ${at.y.toFixed(0)}`)
  }
  // The ramp along the gym floor is down there, so its arrows begin well before it.
  assert.ok(task.things.filter(({ kind }) => kind === 'pointer').some(({ x }) => x < jump.from - 300))
})

test('a car that runs into a dumbbell of the weave is stopped by it, shoves it off the road and drives on without backing up', () => {
  const game = campaignEvent('garage', 'task', { seed: 3 }), drive = campaignPilot(game), { car } = game.me, [x] = weave.x, y = weave.y - weave.off, gas = { left: false, right: false, gas: true, brake: false }
  while (!(car.y > 1500 && car.x < 1790)) game.step(drive())
  Object.assign(car, { x: x + 80, y, heading: Math.PI, vx: -350, vy: 0 })
  const { hits } = game.rule.tally(), there = () => game.rule.weights().some(each => each.kind === 'dumbbell' && each.y > 1500 && Math.abs(each.x - x) < 200 && Math.abs(each.y - y) < 200)
  game.run.moments.length = 0
  let slowest = Infinity
  for (let k = 0; k < 2 * 120 && car.x > x - 160; k++) { game.step(gas); slowest = Math.min(slowest, -car.vx) }
  assert.ok(slowest > 0 && slowest < 180, slowest.toFixed(0))
  assert.equal(game.rule.tally().hits, hits + 1)
  assert.ok(game.run.moments.includes('bang') && !there() && car.x < x - 150, car.x.toFixed(0))
})

test('the ramp wants the boost: without it the car comes down in the dumbbells, is slowed by them, and gets on', () => {
  const on = ({ car }) => car.y > jump.y - 110 && car.y < jump.y + 110 && car.x > jump.from - 200 && car.x < jump.rows[1] + 200
  const leap = (speed, boost) => {
    let before, after, slowest = Infinity
    gym({}, 6, (game, controls) => {
      if (!on(game.me)) return
      const { car } = game.me, v = Math.hypot(car.vx, car.vy), { reps } = game.rule.tally()
      before ??= reps
      after = reps
      if (car.x > jump.lip) slowest = Math.min(slowest, v)
      return { ...controls, gas: v < speed || boost, brake: !boost && v > speed + 20, boost: boost && car.x < jump.lip }
    })
    return { won: after - before, slowest }
  }
  assert.equal(leap(450, true).won, workout.worth.jump)
  for (const speed of [200, 330, 450]) { const { won, slowest } = leap(speed, false); assert.equal(won, 0, speed + ' units/s'); assert.ok(slowest < 150) }
})

test('what is in the way is solid: a shut bar stops a car, and one that comes down on it flattens it', () => {
  // Waits in front of the last bar with the gas on, or under it.
  const at = (x, when) => {
    const game = campaignEvent('garage', 'task', { seed: 3 }), drive = campaignPilot(game), { car } = game.me, heard = []
    while (!(car.x < 1100 && car.x > 600 && Math.abs(car.y - racks.y) < 40)) game.step(drive())
    const bar = () => game.rule.weights().find(({ kind, x }) => kind === 'rack' && Math.abs(x - racks.x[0]) < 20)
    while (!when(bar(), game)) { Object.assign(car, { x, y: racks.y, heading: Math.PI, vx: 0, vy: 0 }); game.step({ left: false, right: false, gas: false, brake: false }) }
    game.run.moments.length = 0
    let furthest = Infinity, crashed = false
    for (let k = 0; k < 40; k++) { game.step({ left: false, right: false, gas: true, brake: false }); heard.push(...game.run.moments.splice(0)); furthest = Math.min(furthest, car.x); crashed ||= car.phase === 'crashed' }
    return { furthest, crashed, heard }
  }
  const shut = at(racks.x[0] + 62, ({ lift }) => lift === 0)
  assert.ok(shut.furthest > racks.x[0] + 50 && !shut.crashed, shut.furthest.toFixed(0))
  let last = 0
  const under = at(racks.x[0], ({ lift }) => { const falls = lift < last; last = lift; return falls && lift > 30 })
  assert.ok(under.crashed && under.heard.includes('smash'), under.heard.join())
})

test('a car that comes off the boards of the circuit, by a kettlebell or otherwise, is back on them in a few seconds and no further round', () => {
  const { points } = task.track, n = points.length, still = { left: false, right: false, gas: false, brake: false }, gas = { ...still, gas: true }
  // Beside each kettlebell and between them, at the foot, at the top, and on the other boards: knocked off over the rail, or already on the floor underneath.
  const spots = [[437, 60], [437, -60], [437, -190], [437, -440], [437, -620], [680, 734], [437, 640], [200, -900], [-95, -800], [580, 570], [-1230, 250]].map(([x, y]) => points.reduce((best, p, i) => p[2] > 5 && Math.hypot(p[0] - x, p[1] - y) < Math.hypot(points[best][0] - x, points[best][1] - y) ? i : best, 30))
  for (const spot of spots) for (const side of [-1, 1]) for (const thrown of [false, true]) {
    const game = campaignEvent('garage', 'task', { seed: 3 }), drive = campaignPilot(game), { me } = game, { car } = me
    while (me.sample < 24 || me.sample > 60) game.step(drive())
    const put = (i, out = 0) => { const [x, y, z] = points[i], [a, b] = points[(i + 1) % n], heading = Math.atan2(b - y, a - x); Object.assign(car, { x: x - Math.sin(heading) * out, y: y + Math.cos(heading) * out, z, heading, vx: 0, vy: 0, vz: 0, pitch: 0, roll: 0, phase: 'surface', wreck: undefined }); return heading }
    for (let i = Math.floor(me.sample); i < spot; i += 2) { put(i); game.step(still) }
    put(spot)
    game.step(still)
    const way = put(spot, side * (thrown ? 40 : 95)), { recovery } = me, name = `${points[spot]}, side ${side}, ${thrown ? 'thrown' : 'below'}`
    if (thrown) Object.assign(car, { z: car.z + 20, vx: -Math.sin(way) * side * 260, vy: Math.cos(way) * side * 260, vz: 60, phase: 'jump', peak: car.z + 20, airborneFor: 0 })
    else car.z = 0
    // Whoever is at the wheel only holds the gas. A kettlebell may bat one that is thrown back on to the boards: then it has never been off them.
    let waited = 0, off = false
    const on = () => { const [x, y, z] = points[Math.round(me.sample) % n]; return car.phase === 'surface' && Math.abs(car.z - z) < 12 && Math.hypot(car.x - x, car.y - y) < 80 && Math.abs(me.sample - spot) < 40 }
    do { game.step(gas); waited += 1 / 120; off ||= car.phase === 'surface' && !on() } while (waited < 5 && !(on() && (me.recovery > recovery || !off && waited > .6)))
    assert.ok(waited < 4, `${name}: ${waited.toFixed(1)} s, at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}, ${car.z.toFixed(0)}`)
    if (off) assert.ok(me.sample < spot + 2, `${name}: put on from ${spot} to ${me.sample}`)
  }
})

const idle = { left: false, right: false, gas: false, brake: false }
/** units between the front of the vacuum and a car that is put down before it. */
const clearOf = chaseTuning.bite + swallowing.ahead
/** Drives the vacuum's road as far as this point of it, and there knocks the car off: over the rail, or on to the floor beside it. With no side, it drives on. */
function knockedOff(spot, side, thrown, pace = 1) {
  const game = campaignEvent('garage', 'boss', { seed: 3 }), drive = campaignPilot(game, { pace }), { me } = game, { car } = me, { x, y, z, heading } = game.race.course.pose(spot), { n } = game.race.course
  while (!(game.run.phase === 'running' && (me.sample - spot + n) % n < 8 && Math.abs(car.z - z) < 14)) game.step(drive())
  const out = side * (thrown ? 40 : 95)
  if (side) Object.assign(car, { x: x - Math.sin(heading) * out, y: y + Math.cos(heading) * out, heading, vx: 0, vy: 0, vz: 0, ...(thrown ? { z: z + 20, vx: -Math.sin(heading) * side * 260, vy: Math.cos(heading) * side * 260, vz: 60, phase: 'jump', peak: z + 20, airborneFor: 0 } : { z: 0, phase: 'surface' }) })
  game.run.moments.length = 0
  return { game, drive }
}
const gapBehind = ({ race, rule, me }) => { const { n, length } = race.course, at = rule.threat(); return ((me.sample - race.course.locate(at.x, at.y, at.z).sample + n * 1.5) % n - n / 2) * length / n }

test('a car that comes off the boards of the vacuum’s road is back on them at once, and neither under the vacuum nor rid of it', () => {
  const { points } = garageLayouts.boss(1).track
  // Each of the boards over the ladders, one under whose low end a car can lie, and all the way along the bridge home.
  for (const spot of [95, 105, 138, 363, 454, 847, 857, 865, 875, 885]) for (const side of [-1, 1]) for (const thrown of [false, true]) {
    assert.ok(points[spot][2] > 5)
    const { game, drive } = knockedOff(spot, side, thrown), { me } = game, { car } = me, name = `${points[spot]}, side ${side}, ${thrown ? 'thrown' : 'below'}`
    // The same car, had it not been knocked off.
    const never = knockedOff(spot)
    let waited = 0, off = false
    const on = () => { const [x, y, z] = points[Math.round(me.sample) % points.length]; return car.phase === 'surface' && Math.abs(car.z - z) < 12 && Math.hypot(car.x - x, car.y - y) < 80 && Math.abs(me.sample - spot) < 40 }
    do { game.step(drive()); waited += 1 / 120; off ||= car.phase === 'surface' && !on() } while (waited < 5 && !(on() && (me.recovery || !off && waited > .6)))
    assert.ok(waited < 2.5, `${name}: ${waited.toFixed(1)} s, at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}, ${car.z.toFixed(0)}`)
    // Back where it was, or a little before that, with the vacuum as far behind it as after a bite. A car is 38 long, and the vacuum's nose is 22 before its front.
    // One that the vacuum had while it was down there has been put a little on from where that was.
    if (me.recovery) { assert.ok(me.sample < spot + (game.run.moments.includes('spit') ? 5 : 2), `${name}: put on from ${spot} to ${me.sample}`); assert.ok(gapBehind(game) > clearOf - 4, `${name}: ${gapBehind(game).toFixed(0)} behind it`) }
    // It can get away from there, and has not gained on the vacuum by it: no more than about its own length, which that is soon to have back.
    for (let k = 0; k < 4 * 120; k++) game.step(drive())
    while (never.game.run.time < game.run.time) never.game.step(never.drive())
    const bites = game.run.moments.filter(name => name === 'grab').length
    assert.ok(bites <= 1, `${name}: ${bites} bites`)
    if (!bites) assert.ok(gapBehind(game) < gapBehind(never.game) + 40, `${name}: ${gapBehind(game).toFixed(0)} behind it, and ${gapBehind(never.game).toFixed(0)} if it had stayed on`)
  }
  // Nobody shakes off a vacuum that is close behind by going over the side: it has them while they are down there.
  const { game, drive } = knockedOff(865, 1, true, .7)
  game.step(drive())
  for (let k = 0; k < 3 * 120; k++) game.step(drive())
  assert.equal(game.run.moments.filter(name => name === 'grab').length, 1)
})

/** Drives as far as this point of the road and stops there, until the vacuum has it. */
function caughtAt(spot) {
  const { game } = knockedOff(spot, 0)
  for (let k = 0; !game.run.moments.includes('grab'); k++) { assert.ok(k < 20 * 120); game.step(idle) }
  game.run.moments.length = 0
  return game
}

test('a car that the vacuum catches goes in under it, whatever is pressed, and comes out an inch or two in front of where it was caught', () => {
  const { points } = garageLayouts.boss(1).track, { radius, height } = track.gym.robot, mash = { left: true, right: false, gas: true, brake: false, boost: true, steering: -1 }
  // On the gym floor, in the lane, on each of the boards over the ladders, by the washer, in the slalom, and up on the bridge home.
  for (const spot of [20, 60, 97, 140, 240, 366, 400, 455, 620, 860, 880]) {
    const game = caughtAt(spot), { me, rule, race } = game, { car } = me, at = me.sample, was = gapBehind(game), stood = rule.threat(), heard = []
    let least = 1, t = 0
    while (rule.swallow()) {
      const before = { x: car.x, y: car.y }
      game.step(mash)
      t += 1 / 120
      heard.push(...game.run.moments.splice(0))
      const now = rule.swallow(), robot = game.run.state.rogue
      least = Math.min(least, now?.car ?? 1)
      assert.ok(Math.hypot(car.x - before.x, car.y - before.y) < 16, `${spot}: it is drawn in and pushed out, not moved`)
      // Under its edge, never up through its lid.
      if (Math.hypot(car.x - robot.x, car.y - robot.y) < radius) assert.ok(car.z < robot.z + height - 14, `${spot}: ${(car.z - robot.z).toFixed(0)} up`)
      assert.deepEqual(rule.threat(), stood, `${spot}: the vacuum stays where it caught it`)
    }
    assert.ok(least < .02, 'nothing of it is to be seen')
    assert.deepEqual(heard, ['gulp', 'spit'])
    assert.ok(Math.abs(t - swallowing.sucks - swallowing.chokes - swallowing.spits) < .05, t.toFixed(2))
    // On its wheels in the middle of the road, the way it goes, and free to drive.
    const on = race.course.locate(car.x, car.y, car.z), ahead = (on.sample - at) * race.course.length / race.course.n, pose = race.course.pose(on.sample)
    assert.ok(ahead > swallowing.ahead - 6 && ahead < swallowing.ahead + 14, `${points[spot]}: ${ahead.toFixed(0)} ahead of where it was caught`)
    assert.ok(Math.abs(gapBehind(game) - was - ahead) < 10)
    assert.ok(Math.abs(on.dz) < 4 && Math.hypot(car.x - pose.x, car.y - pose.y) < 12 && Math.cos(car.heading - pose.heading) > .97 && car.phase === 'surface')
  }
})

test('the vacuum waits for as long as it takes the car to get the start that it had to begin with, and not for ever', () => {
  const { headStart, stands } = chaseTuning
  // Not by the washer, whose jet may soak it as it stands there.
  for (const spot of [60, 320, 620]) for (const pace of [1, .6]) {
    const game = caughtAt(spot), drive = campaignPilot(game, { pace }), { rule } = game, stood = rule.threat()
    while (rule.swallow()) game.step(drive())
    const ring = () => rule.marks().find(({ tone }) => tone === 'reach')?.radius
    let waited = 0, was = ring()
    while (ring()) {
      assert.deepEqual(rule.threat(), stood)
      assert.ok(ring() <= was + .01, 'its ring only ever closes')
      was = ring()
      game.step(drive())
      waited += 1 / 120
    }
    assert.ok(gapBehind(game) >= headStart - 12 && waited < stands - .5, `${spot}, pace ${pace}: ${gapBehind(game).toFixed(0)} ahead after ${waited.toFixed(1)} s`)
    for (let k = 0; k < 120; k++) game.step(drive())
    assert.notDeepEqual(rule.threat(), stood, 'then it comes')
    assert.ok(!game.run.moments.includes('close'), 'and that was no near miss')
  }
  // Somebody who only sits there.
  const game = caughtAt(60), { rule } = game, stood = rule.threat()
  while (rule.swallow()) game.step(idle)
  for (let k = 0; k < (stands - .05) * 120; k++) { game.step(idle); assert.deepEqual(rule.threat(), stood) }
  game.run.moments.length = 0
  for (let k = 0; k < 120; k++) game.step(idle)
  assert.ok(game.run.moments.includes('grab'))
})

test('the last bite is the end of it: the car goes in and does not come out', () => {
  const game = campaignEvent('garage', 'boss', { seed: 1 }), heard = [], { car } = game.me
  for (let k = 0; k < 60 * 120 && game.run.phase !== 'done'; k++) { game.step(idle); heard.push(...game.run.moments.splice(0).filter(name => ['grab', 'gulp', 'spit'].includes(name))) }
  assert.deepEqual(heard, [...Array(3).fill(['grab', 'gulp', 'spit']).flat(), 'grab', 'gulp'])
  assert.deepEqual([game.run.phase, game.run.result.stars], ['done', 0])
  const robot = game.run.state.rogue
  assert.ok(game.rule.swallow().car < .02 && Math.hypot(car.x - robot.x, car.y - robot.y) < 20)
})

test('there is somewhere to come out all the way round: no more than a car’s length or two further on', () => {
  const session = garageSession(garageLayouts.boss(1).track), { n, length } = session.course
  for (let i = 0, none = 0; i < n * 2; i++) { none = session.recoverNear(i % n, 1) ? 0 : none + 1; assert.ok(none * length / n < 100, `${i % n}`) }
})

test('a car may wait beside the vacuum’s road on the floor for as long as it likes, as at the washer’s pedal', () => {
  const game = campaignEvent('garage', 'boss', { seed: 1 }), drive = campaignPilot(game), { car } = game.me, { trigger } = track.washer
  while (Math.hypot(car.x - trigger.x, car.y - trigger.y) > 40) game.step(drive())
  let out = 0
  for (let k = 0; k < 8 * 120; k++) { game.step(idle); out += game.run.moments.splice(0).filter(name => name === 'spit').length }
  // Only the vacuum moves it, if that has it in the meantime.
  assert.equal(game.me.recovery, out)
})
