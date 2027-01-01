// The Garage's boss on its own road (src/campaign/layouts/garage.ts), driven by a computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignEvent } from '../src/campaign/events.ts'
import { garageLayouts } from '../src/campaign/layouts/garage.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { maxRoadSpeed } from '../src/driving.ts'
import { track } from '../src/garage/garage-course.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'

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

test('the vacuum has a road of its own all round the shed, as long as seven tenths of the race, and the gym circuit keeps the road of the race', () => {
  assert.equal(garageLayouts.task, undefined)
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
