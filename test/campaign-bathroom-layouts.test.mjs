// The Bathroom's task and boss on roads of their own (src/campaign/layouts/bathroom.ts): between them they are the whole room out of the
// race's own road, they stand clear of the room, they can be seen, and the game's own driver can drive them. Nobody plays them here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { bathroom } from '../src/bathroom/bathroom-course.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { bathroomLayouts } from '../src/campaign/layouts/bathroom.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { garageWorld } from '../src/garage/garage-physics.ts'

/** The game's own driver at an event. `clumsy` lifts off for most of a second every few seconds. */
function play(event, driver, seed) {
  const game = campaignEvent('bathroom', event, { seed }), drive = campaignPilot(game, driver), before = game.me.recovery
  let crashes = 0, was = ''
  for (let k = 0; k < 150 * 120 && game.run.phase !== 'done'; k++) {
    const controls = drive()
    game.step(driver.clumsy && game.run.time % 4 > 3.1 ? { ...controls, gas: false, boost: false } : controls)
    if (game.me.car.phase === 'crashed' && was !== 'crashed') crashes++
    was = game.me.car.phase
  }
  assert.equal(game.run.phase, 'done')
  return { stars: game.run.result.stars, line: game.run.result.line, time: game.run.time, crashes, recoveries: game.me.recovery - before }
}
/** How far a spot is from a box, seen from above. */
function away(box, x, y) {
  const cos = Math.cos(box.heading ?? 0), sin = Math.sin(box.heading ?? 0), a = Math.abs((x - box.x) * cos + (y - box.y) * sin) - box.halfX, b = Math.abs((y - box.y) * cos - (x - box.x) * sin) - box.halfY
  return Math.hypot(Math.max(a, 0), Math.max(b, 0))
}
const round = points => points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]) }, 0)
const lap = bathroom.track.points, { sink, shower, pads } = bathroom.hazards
/** The point of the race's road that a point of this one lies on, and whether it is being driven the way the race goes. */
function onRace(points, i) {
  const [x, y, z] = points[i], at = lap.findIndex(p => Math.abs(p[2] - z) < 12 && Math.hypot(p[0] - x, p[1] - y) < 13)
  if (at < 0) return undefined
  const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length], p = lap[at], q = lap[(at + 1) % lap.length]
  return { at, same: (b[0] - a[0]) * (q[0] - p[0]) + (b[1] - a[1]) * (q[1] - p[1]) > 0 }
}
/** What a layout has put there to drive on, by itself: its boardwalks. Its spills are on the floor. */
const walks = layout => garageWorld({ ...layout.track, surfaces: layout.track.surfaces.slice(bathroom.track.surfaces.length).filter(({ kind }) => kind === 'ramp') })
const has = (points, on) => (name, here, least = 8) => assert.ok(points.filter((p, i) => on[i] && here(p)).length >= least, name)

/** It is drawn as a road all the way: a bed wherever it is on the floor, an edge or a kerb or a rail down both sides wherever there is
 *  something under them, and arrows. */
function drawn({ track: { points }, edges, things }, world) {
  const n = points.length, beside = kind => (p, far) => things.some(t => kind.includes(t.kind) && Math.abs(t.z - p[2]) < 30 && Math.hypot(t.x - p[0], t.y - p[1]) < far)
  const bed = beside(['bed']), edge = beside(['lane', 'kerbRed', 'kerbWhite', 'pencil']), plank = beside(['plank'])
  points.forEach((p, i) => {
    // The hairbrush lies on the race's road, which goes on under it.
    const brush = (world.support(p[0], p[1], p[2] + 40)?.height ?? 0) > p[2] + 2
    if ([-3, 0, 3].every(k => points[(i + k + n) % n][2] < 1) && !plank(p, 60) && !brush) assert.ok(bed(p, 40), `no bed at point ${i}`)
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n], heading = Math.atan2(b[1] - a[1], b[0] - a[0])
    const sides = [-1, 1].map(side => world.support(p[0] - Math.sin(heading) * edges[i] * side, p[1] + Math.cos(heading) * edges[i] * side, p[2] + 8)).filter(under => under && Math.abs(under.height - p[2]) < 6 && under.kind !== 'float')
    if (sides.length === 2 && Math.abs(b[2] - a[2]) < 2) assert.ok(edge(p, edges[i] + 60), `no edge at point ${i} at ${p}`)
  })
}
/** A road stands clear of the room, can be seen, and keeps its lanes apart. */
function clear(layout) {
  const { track, edges } = layout, { points } = track, n = points.length, world = garageWorld(track), own = walks(layout), room = bathroom.track.colliders
  const boarded = points.map(([x, y, z]) => { const board = own.support(x, y, z + 3); return !!board && Math.abs(board.height - z) < 3 })
  points.forEach(([x, y, z], i) => {
    const under = world.support(x, y, z + 8)
    // The bath's toys are things to land on, not a road.
    if (!pads.some(pad => Math.hypot(pad.x - x, pad.y - y) < 260)) assert.ok(under && Math.abs(under.height - z) <= (onRace(points, i) ? 30 : 6), `point ${i} at ${x}, ${y}, ${z} has ${under?.height} under it`)
    // As wide as the race's road, less a little, wherever it is the race's road; and never narrow where it is new.
    const race = onRace(points, i)
    assert.ok(edges[i] >= (boarded[i] || !race ? 46 : Math.min(80, bathroom.edges[race.at] - 8.5)), `point ${i} is ${edges[i]} wide`)
    // The race's own road is as the race left it, and the room already shows a car wherever the race goes.
    if (race) return
    // A new stretch on the floor keeps its kerbs off whatever a car there would run into. On a boardwalk it is the rails that do.
    if (!boarded[i]) for (const box of room) if (box.z1 >= z + 2 && box.z0 <= z + 26) assert.ok(away(box, x, y) >= edges[i] + 4, `point ${i} at ${x}, ${y} is ${away(box, x, y).toFixed(0)} from ${box.name}, with ${edges[i]} of road`)
    // Nothing stands between the car and the camera, which looks down from +x, +y at 70 degrees: the walls on that side are never drawn.
    for (const box of room) {
      if (/^Wall/.test(box.name) || box.z1 < z + 60) continue
      for (let s = 0; s < (box.z1 - z) / Math.tan(70 * Math.PI / 180); s += 4) {
        const high = z + s * Math.tan(70 * Math.PI / 180)
        assert.ok(!(high > box.z0 && away(box, x + s * Math.SQRT1_2, y + s * Math.SQRT1_2) === 0), `point ${i} at ${x}, ${y}, ${z} is behind ${box.name}`)
      }
    }
  })
  // A boardwalk is higher than anything it goes over, by more than it is thick, and no higher than the car under it can be seen past.
  for (const box of room) {
    const cos = Math.cos(box.heading), sin = Math.sin(box.heading)
    for (let u = -1; u <= 1; u += .25) for (let v = -1; v <= 1; v += .5) {
      const x = box.x + u * box.halfX * cos - v * box.halfY * sin, y = box.y + u * box.halfX * sin + v * box.halfY * cos, over = own.support(x, y, 1e4)
      if (over && box.z0 < over.height && over.height > 20) assert.ok(over.height - box.z1 > 5.5, `${box.name} at ${box.x}, ${box.y} reaches ${box.z1} under a boardwalk at ${over.height.toFixed(1)}`)
    }
  }
  points.forEach(([x, y, z], i) => { const over = own.support(x, y, 1e4); if (over && !boarded[i]) assert.ok(over.height - z < 60 && over.height - z > 50, `point ${i} is under a boardwalk ${over.height - z} above it`) })
  // Two stretches on a level are never nearer than two and a half half-widths, middle to middle, unless one is a boardwalk with its rails.
  for (let i = 0; i < n; i++) for (let j = i + 14; j < n; j++) {
    if (n - j + i < 14 || Math.abs(points[i][2] - points[j][2]) > 40 || boarded[i] || boarded[j]) continue
    const apart = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1])
    assert.ok(apart >= 1.25 * (edges[i] + edges[j]), `points ${i} and ${j} are ${apart.toFixed(0)} apart`)
  }
  return boarded
}
/** A lap at an easy pace, with nothing after the car. */
function easyLap(event) {
  const game = campaignEvent('bathroom', event, { seed: 2, ease: 9 }), { course } = game.race, { car } = game.me, mind = aiDriver(course, 5, .6), before = game.me.recovery
  let came = 0, last = game.me.sample
  for (let k = 0; k < 120 * 110 && came < course.n * 1.02; k++) {
    game.step(mind.drive(game.me))
    if (game.run.phase === 'done') { game.run.phase = 'running'; game.run.result = undefined }
    assert.ok(car.phase !== 'crashed' && car.phase !== 'fall', car.phase + ' at ' + [car.x, car.y, car.z].map(Math.round))
    const moved = ((game.me.sample - last) % course.n + course.n) % course.n
    came += moved > course.n / 2 ? moved - course.n : moved
    last = game.me.sample
  }
  assert.ok(came >= course.n * 1.02, 'it got ' + (came / course.n).toFixed(2) + ' of a lap')
  assert.equal(game.me.recovery, before)
}

test('the dry run is the race’s floor, the other way round, and the big wave everything that is up high', () => {
  assert.ok(campaignEvent('bathroom', 'task').own && campaignEvent('bathroom', 'boss').own && !campaignEvent('bathroom', 'race').own)
  const race = round(lap)
  const task = bathroomLayouts.task(1), boss = bathroomLayouts.boss(1)
  for (const [layout, name] of [[task, 'task'], [boss, 'boss']]) {
    const { track, edges, things } = layout, long = round(track.points)
    assert.equal(edges.length, track.points.length)
    assert.equal(track.gates.length, 0)
    // At least seven tenths as long as the race's lap, and driven once.
    assert.ok(long > race * .7 && long < race, `${name}: ${long.toFixed(0)} of ${race.toFixed(0)}`)
    drawn(layout, garageWorld(track))
    assert.ok(things.filter(t => t.kind === 'grid').length > 80)
    assert.ok(things.filter(t => t.kind.startsWith('kerb')).length > 140, name + ' kerbs')
  }
  {
    // The dry run: all of it on the floor, most of it the race's road and every bit of that backwards.
    const { points } = task.track, on = points.map((_, i) => onRace(points, i)), raced = on.filter(Boolean), find = has(points, on)
    assert.ok(points.every(([, , z]) => z < 60))
    assert.ok(raced.length > points.length * .7 && raced.every(({ same }) => !same), `${raced.length} of ${points.length}`)
    find('the long straight', ([x, y]) => y > 1150 && Math.abs(x) < 900, 60)
    find('the right-hand side', ([x, y]) => x > 1400 && Math.abs(y) < 700, 40)
    find('under the vanity', ([x, y]) => y < -900 && x > 700)
    find('the four lanes', ([x, y]) => y > 200 && y < 600 && x > -30 && x < 1200, 60)
    find('the shower', ([x, y]) => Math.abs(x - shower.x) < shower.halfX && Math.abs(y - shower.y) < shower.halfY)
    // Its start is at the foot of the lanes, facing up the first.
    assert.ok(Math.abs(Math.sin(task.track.start.heading) - 1) < .05 && task.track.start.x > -30 && task.track.start.x < 80)
    // Wet in the middle of the road in four places on the floor, besides the shower.
    const world = garageWorld(task.track), wet = points.map(([x, y, z]) => world.support(x, y, z + 6)?.kind === 'wet')
    assert.equal(wet.filter((is, i) => is && !wet[(i + points.length - 1) % points.length]).length, 4, 'two puddles and two spills')
  }
  {
    // The big wave: the race's road the way the race goes, with the floor between the bath and the lanes its own.
    const { points } = boss.track, on = points.map((_, i) => onRace(points, i)), raced = on.filter(Boolean), find = has(points, on)
    assert.ok(raced.length > points.length * .6 && raced.every(({ same }) => same), `${raced.length} of ${points.length}`)
    assert.ok(on.filter(at => !at).length > 130)
    find('the basin', ([x, y, z]) => z > 380 && Math.abs(x - sink.x) < sink.rx)
    find('the shelf', ([x, y, z]) => z > 470 && y < -1250, 60)
    find('the bath', ([x, y, z]) => z > 270 && z < 290 && x < -600)
    find('the toilet seat', ([x, y, z]) => Math.abs(z - 228) < 4 && x < 0)
    find('the four lanes', ([x, y]) => y > 200 && y < 600 && x > -30 && x < 1200, 60)
    // It starts just past the plughole and ends at it, once round.
    const game = campaignEvent('bathroom', 'boss', { seed: 1 }), { course } = game.race, there = course.locate(sink.x, sink.y, sink.z).sample
    assert.ok(boss.track.start.z > 380 && boss.track.start.x > sink.x && boss.track.start.x < sink.x + sink.rx)
    assert.ok(there > course.n * .97, `the plughole is at ${there.toFixed(0)} of ${course.n}`)
  }
})

test('both roads stand clear of the room, keep their lanes apart, and can be seen', () => {
  const task = bathroomLayouts.task(1), boss = bathroomLayouts.boss(1)
  assert.ok(clear(task).filter(Boolean).length > 30)
  const boarded = clear(boss), { points } = boss.track
  // The wave's road goes under its own bridge once, on its way to the toilet roll, and never crosses itself on a level.
  const own = walks(boss), under = points.filter(([x, y, z], i) => !boarded[i] && own.support(x, y, 1e4))
  assert.ok(under.length > 4 && under.length < 14 && under.every(([x, y]) => Math.hypot(x + 332, y - 122) < 130), under.length + ' under the bridge')
})

test('the dry run: the quick driver stays dry in time, a slow one is dry but slow, and one who never moves over is soaked', () => {
  // The room does the same whatever the seed, so the pace is varied as well.
  for (const [seed, pace] of [[1, 1], [2, 1], [3, .95], [4, .95], [5, .9], [6, .9], [7, .85], [8, .85]]) {
    const good = play('task', { pace }, seed), lazy = play('task', { careless: true }, seed)
    assert.deepEqual([good.stars, good.line, good.crashes, good.recoveries], [3, 'Bone dry!', 0, 0], `seed ${seed}, pace ${pace}`)
    assert.ok(good.time > 45 && good.time < 90, good.time.toFixed(1) + ' s')
    assert.ok(lazy.stars === 0 && /Soaked/.test(lazy.line), 'seed ' + seed + ': ' + lazy.line)
  }
  for (const [seed, pace, stars] of [[1, .8, 2], [2, .75, 2], [3, .7, 2], [4, .7, 2], [5, .65, 1], [6, .6, 1]]) assert.equal(play('task', { pace }, seed).stars, stars, 'pace ' + pace)
})

test('the big wave: the quick driver gets round dry, a slower one is caught, and one who keeps lifting off is washed away', () => {
  for (const [seed, pace] of [[1, 1], [2, 1], [3, .95], [4, .95], [5, .9], [6, .9], [7, .85], [8, .8]]) {
    const good = play('boss', { pace }, seed)
    assert.deepEqual([good.stars, good.crashes, good.recoveries], [3, 0, 0], `seed ${seed}, pace ${pace}`)
    assert.ok(good.time > 45 && good.time < 90, good.time.toFixed(1) + ' s')
  }
  for (const [seed, pace, most] of [[1, .7, 2], [2, .7, 2], [3, .65, 1], [4, .6, 0]]) assert.ok(play('boss', { pace }, seed).stars <= most, 'pace ' + pace)
  // Nothing here to move over for, so the careless driver is a clumsy one.
  for (const seed of [1, 2, 3]) assert.ok(play('boss', { pace: 1, clumsy: true }, seed).stars <= 1, 'seed ' + seed)
})

test('a lap of each road at an easy pace is clean: no crash, no fall, no being put back', () => {
  easyLap('task')
  easyLap('boss')
})
