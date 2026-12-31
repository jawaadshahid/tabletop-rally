// The Nursery's task on a road of its own (src/campaign/layouts/nursery.ts): it is the whole room out of the race's own road, most of it
// the other way round, it stands clear of the room, it can be seen, and the game's own driver can drive it. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { campaignEvent, rules } from '../src/campaign/events.ts'
import { bubbleDrift, carriedAlong, nurseryLayouts } from '../src/campaign/layouts/nursery.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { garageWorld } from '../src/garage/garage-physics.ts'
import { nursery } from '../src/nursery/nursery-course.ts'

function play(driver, seed) {
  const game = campaignEvent('nursery', 'task', { seed }), drive = campaignPilot(game, driver), before = game.me.recovery
  let crashes = 0, was = ''
  for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    if (game.me.car.phase === 'crashed' && was !== 'crashed') crashes++
    was = game.me.car.phase
  }
  assert.equal(game.run.phase, 'done')
  return { ...game.run, stars: game.run.result.stars, crashes, recoveries: game.me.recovery - before }
}
/** How far a spot is from a box, seen from above. */
function away(box, x, y) {
  const cos = Math.cos(box.heading ?? 0), sin = Math.sin(box.heading ?? 0), a = Math.abs((x - box.x) * cos + (y - box.y) * sin) - box.halfX, b = Math.abs((y - box.y) * cos - (x - box.x) * sin) - box.halfY
  return Math.hypot(Math.max(a, 0), Math.max(b, 0))
}
const round = points => points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]) }, 0)
const lap = nursery.track.points
/** The point of the race's road that a point of this one lies on, and whether it is being driven the way the race goes. */
function onRace(points, i) {
  const [x, y, z] = points[i], at = lap.findIndex(p => Math.abs(p[2] - z) < 12 && Math.hypot(p[0] - x, p[1] - y) < 13)
  if (at < 0) return undefined
  const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length], p = lap[at], q = lap[(at + 1) % lap.length]
  return { at, same: (b[0] - a[0]) * (q[0] - p[0]) + (b[1] - a[1]) * (q[1] - p[1]) > 0 }
}
/** What the layout has put there to drive on, by itself: its boardwalks. */
const walks = layout => garageWorld({ ...layout.track, surfaces: layout.track.surfaces.slice(nursery.track.surfaces.length) })

test('the race’s bubble machine is not in the way in bubble trouble, and still is in the race', () => {
  const machines = track => track.colliders.filter(({ name }) => name?.startsWith('Bubble machine')).length
  assert.equal(machines(nursery.track), 1)
  assert.equal(machines(nurseryLayouts.task(1).track), 0)
})

test('bubble trouble is the whole room: the race’s own road, most of it backwards, with links of its own', () => {
  const layout = nurseryLayouts.task(1), { track, edges, things } = layout, { points } = track, n = points.length
  assert.ok(campaignEvent('nursery', 'task').own && !campaignEvent('nursery', 'race').own && !campaignEvent('nursery', 'boss').own)
  assert.equal(edges.length, n)
  assert.equal(track.gates.length, 0)
  // At least seven tenths as long as the race's lap.
  const long = round(points), race = round(lap)
  assert.ok(long > race * .7 && long < race, `${long.toFixed(0)} of ${race.toFixed(0)}`)
  const on = points.map((_, i) => onRace(points, i)), raced = on.filter(Boolean), back = raced.filter(({ same }) => !same)
  // Most of it is the race's road, most of that is backwards, and a good part is new.
  assert.ok(raced.length > n * .6 && raced.length < n * .8, `${raced.length} of ${n} points are the race's`)
  assert.ok(back.length > raced.length * .8, `${back.length} of ${raced.length} are backwards`)
  // The race's pieces: the long straight, the ball pit, the hump, the level crossing, the brick bridge, the bricks behind and in front
  // of the crib, under the daybed and under the crib.
  const { pit, train, baby, bubbles } = nursery.hazards, has = (name, here) => assert.ok(points.filter((p, i) => on[i] && here(p)).length >= 8, name)
  has('the long straight', ([x, y]) => y > 1480 && Math.abs(x) > 900)
  has('the ball pit', ([x, y]) => Math.hypot(x - pit.x, y - pit.y) < pit.radius - 60)
  has('the hump', ([x, y, z]) => z > 30 && Math.abs(x - 218) < 30 && y > 300 && y < 700)
  has('the crossing', ([x, y]) => Math.abs(Math.hypot(x - train.x, y - train.y) - train.r) < 80 && x < train.x)
  has('the brick bridge', ([x, y, z]) => z > 70 && Math.hypot(x - bubbles.x, y - bubbles.y) < 330)
  has('behind the crib', ([x, y, z]) => z > 70 && y < baby.pen.y0 && x > baby.pen.x0 && x < baby.pen.x1)
  has('in front of the crib', ([x, y, z]) => z > 50 && y > baby.pen.y1 && y < baby.pen.y1 + 250 && x < baby.pen.x1 + 250)
  has('under the crib', ([x, y, z]) => z < 1 && x > baby.pen.x0 && x < baby.pen.x1 && y > baby.pen.y0 && y < baby.pen.y1)
  // Never the climb to the changing table or the way down through the crib.
  assert.ok(points.every(([, , z]) => z < 100))
  // It is drawn as a road all the way: a bed wherever it is on the floor, an edge or a kerb or a rail down both sides, and arrows.
  const beside = kind => (p, far) => things.some(t => kind.includes(t.kind) && Math.abs(t.z - p[2]) < 30 && Math.hypot(t.x - p[0], t.y - p[1]) < far)
  const bed = beside(['bed']), edge = beside(['lane', 'kerbRed', 'kerbWhite', 'pencil']), plank = beside(['plank'])
  points.forEach((p, i) => {
    if ([-3, 0, 3].every(k => points[(i + k + n) % n][2] < 1) && !plank(p, 60)) assert.ok(bed(p, 40), `no bed at point ${i}`)
    assert.ok(edge(p, edges[i] + 60), `no edge at point ${i}`)
  })
  assert.ok(things.filter(t => t.kind === 'grid').length > 100)
  assert.ok(things.filter(t => t.kind.startsWith('kerb')).length > 250)
  // The car starts on the long straight, facing along it.
  assert.ok(track.start.y > 1480 && Math.abs(Math.cos(track.start.heading) + 1) < .01)
})

test('the bubble road stands clear of the room, keeps its lanes apart, and can be seen', () => {
  const layout = nurseryLayouts.task(1), { track, edges } = layout, { points } = track, n = points.length, world = garageWorld(track), own = walks(layout)
  const room = nursery.track.colliders
  points.forEach(([x, y, z], i) => {
    const under = world.support(x, y, z + 8)
    assert.ok(under && Math.abs(under.height - z) <= 4, `point ${i} at ${x}, ${y}, ${z} has ${under?.height} under it`)
    assert.ok(edges[i] >= 48)
    if (onRace(points, i)) return
    // A new stretch on the floor keeps its kerbs off whatever a car there would run into. On a boardwalk it is the rails that do.
    const board = own.support(x, y, z + 3), boarded = !!board && Math.abs(board.height - z) < 3
    if (!boarded) for (const box of room) if (box.z1 >= z + 2 && box.z0 <= z + 26) assert.ok(away(box, x, y) >= edges[i] + 4, `point ${i} at ${x}, ${y} is ${away(box, x, y).toFixed(0)} from ${box.name}, with ${edges[i]} of road`)
    // Nothing stands between the car and the camera, which looks down from +x, +y at 70 degrees: the walls on that side are never drawn.
    for (const box of room) {
      if (/^Wall/.test(box.name) || box.z1 < z + 60) continue
      for (let s = 0; s < (box.z1 - z) / Math.tan(70 * Math.PI / 180); s += 4) {
        const high = z + s * Math.tan(70 * Math.PI / 180)
        assert.ok(!(high > box.z0 && away(box, x + s * Math.SQRT1_2, y + s * Math.SQRT1_2) === 0), `point ${i} at ${x}, ${y}, ${z} is behind ${box.name}`)
      }
    }
  })
  // A boardwalk is higher than anything it goes over, by more than it is thick.
  for (const box of room) {
    const cos = Math.cos(box.heading), sin = Math.sin(box.heading)
    for (let u = -1; u <= 1; u += .25) for (let v = -1; v <= 1; v += .5) {
      const x = box.x + u * box.halfX * cos - v * box.halfY * sin, y = box.y + u * box.halfX * sin + v * box.halfY * cos, over = own.support(x, y, 1e4)
      if (over && box.z0 < over.height && over.height > 20) assert.ok(over.height - box.z1 > 5.5, `${box.name} at ${box.x}, ${box.y} reaches ${box.z1} under a boardwalk at ${over.height.toFixed(1)}`)
    }
  }
  // Two stretches on a level are never nearer than two and a half half-widths, middle to middle.
  for (let i = 0; i < n; i++) for (let j = i + 14; j < n; j++) {
    if (n - j + i < 14 || Math.abs(points[i][2] - points[j][2]) > 40) continue
    const apart = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1])
    assert.ok(apart >= 1.25 * (edges[i] + edges[j]), `points ${i} and ${j} are ${apart.toFixed(0)} apart`)
  }
})

test('bubble trouble: the quick driver pops every bubble, a slow one does not, and one who never moves over scrapes one star at most', () => {
  const { bubbles } = rules, results = {}
  // What the baby does changes nothing here, so the pace is varied as well as the seed.
  for (const [seed, pace] of [[1, 1], [2, 1], [3, 1], [4, 1], [5, .8], [6, .85], [7, 1], [8, 1]]) {
    const good = play({ pace }, seed), lazy = play({ careless: true }, seed)
    assert.deepEqual([good.stars, good.taken, good.crashes, good.recoveries], [3, bubbles.count, 0, 0], `seed ${seed}, pace ${pace}`)
    assert.ok(good.time > 45 && good.time < 90 && good.time < bubbles.clock, good.time.toFixed(1) + ' s')
    // Each bubble that holds a car carries it on down the road, so one that never moves over gets the least there is to get, and no more.
    assert.ok(lazy.stars <= 1 && lazy.taken <= bubbles.stars[0], 'seed ' + seed + ': ' + lazy.taken)
    results[seed] = good.time
  }
  // A slower driver runs out of time: two stars, then one.
  for (const [seed, pace, stars] of [[1, .75, 2], [2, .7, 2], [3, .65, 2], [4, .6, 2], [5, .5, 1], [6, .5, 1]]) {
    const slow = play({ pace }, seed)
    assert.deepEqual([slow.stars, slow.clock], [stars, 0], `pace ${pace}: ${slow.taken}`)
  }
})

test('a lap of the bubble road at an easy pace is clean: no crash, no fall, no being put back', () => {
  const game = campaignEvent('nursery', 'task', { seed: 2 }), { course } = game.race, { car } = game.me, mind = aiDriver(course, 5, .6), before = game.me.recovery
  let came = 0, last = game.me.sample, far = 0
  for (let k = 0; k < 120 * 100 && came < course.n * 1.05; k++) {
    game.step(mind.drive(game.me))
    if (game.run.phase === 'done') { game.run.phase = 'running'; game.run.result = undefined }
    assert.ok(car.phase !== 'crashed' && car.phase !== 'fall', car.phase + ' at ' + [car.x, car.y, car.z].map(Math.round))
    const moved = ((game.me.sample - last) % course.n + course.n) % course.n
    came += moved > course.n / 2 ? moved - course.n : moved
    last = game.me.sample
    if (!game.hazards.riding(car)) far = Math.max(far, Math.abs(course.locate(car.x, car.y, car.z, game.me.sample).lateral))
  }
  assert.ok(came >= course.n * 1.05, 'it got ' + (came / course.n).toFixed(2) + ' of a lap')
  assert.equal(game.me.recovery, before)
  assert.ok(far < 70, far.toFixed(1) + ' from the middle of the road')
})

test('the bubbles drift across the road and stay on it, and what carries a car lets it go the way this road goes', () => {
  const game = campaignEvent('nursery', 'task', { seed: 1 }), { course } = game.race, { edges } = nurseryLayouts.task(1)
  const began = game.pickups.map(({ x, y }) => ({ x, y })), widest = game.pickups.map(() => 0)
  while (game.run.phase === 'countdown') game.step({ left: false, right: false, gas: false, brake: false })
  for (let k = 0; k < 120 * 4; k++) {
    game.step({ left: false, right: false, gas: false, brake: false })
    game.pickups.forEach((pickup, i) => {
      const { x, y, heading } = course.pose(pickup.sample)
      assert.ok(Math.abs((pickup.x - x) * -Math.sin(heading) + (pickup.y - y) * Math.cos(heading) - pickup.off) < .01)
      assert.ok(Math.abs(pickup.off) <= edges[Math.round(pickup.sample)] - 30, `bubble ${i} is ${pickup.off.toFixed(0)} off a road of ${edges[Math.round(pickup.sample)]}`)
      widest[i] = Math.max(widest[i], Math.hypot(pickup.x - began[i].x, pickup.y - began[i].y))
    })
  }
  assert.ok(widest.filter(far => far > 12).length > game.pickups.length * .7, 'most of them move: ' + widest.map(Math.round))
  // One with no room either side of it stays where it is.
  const still = [{ sample: 10, off: 0, x: 0, y: 0 }], move = bubbleDrift(still, course.pose, () => 30)
  move(1)
  assert.equal(still[0].off, 0)
  // On the brick bridge the race goes one way and this road the other.
  const { x, y } = nursery.hazards.bubbles, at = course.locate(x - 175, y, 76), pose = course.pose(at.sample)
  const car = { x: pose.x, y: pose.y, z: pose.z, heading: pose.heading + Math.PI, vx: -100 * Math.cos(pose.heading), vy: -100 * Math.sin(pose.heading) }
  carriedAlong(course)(car)
  assert.ok(Math.abs(car.heading - pose.heading) < 1e-9 && Math.abs(car.vx - 100 * Math.cos(pose.heading)) < 1e-6 && Math.abs(car.vy - 100 * Math.sin(pose.heading)) < 1e-6)
})

test('a bubble holds the car that pops it for a moment, off the ground, and less long than the machine\'s do in the race', () => {
  const game = campaignEvent('nursery', 'task', { seed: 1 }), drive = campaignPilot(game, { pace: 1 })
  let held = 0, high = 0, holds = 0, was = false
  for (let k = 0; k < 120 * 30; k++) {
    const before = game.me.car.z
    game.step(drive())
    if (game.floating) { held++; high = Math.max(high, game.me.car.z - before) ; if (!was) holds++ }
    was = game.floating
  }
  assert.ok(holds >= 5 && game.run.taken >= holds, holds + ' holds')
  assert.ok(Math.abs(held / holds / 120 - rules.held.for) < .02 && rules.held.for < 1.4 / 2, (held / holds / 120).toFixed(2) + ' s each')
})
