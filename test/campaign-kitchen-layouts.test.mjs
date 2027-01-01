// The Kitchen's task and boss on roads of their own (src/campaign/layouts/kitchen.ts), driven by the game's computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { kitchenRace } from '../server/kitchen-race.ts'
import { rush } from '../src/campaign/crockery.ts'
import { eggRadius, eggSize, roofs } from '../src/campaign/egg-shape.ts'
import { eggs } from '../src/campaign/egg.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { dinnerLap, eggFloor, eggHumps, eggPlank, hobSide, isShortcut, kitchenLayouts, kitchenRoads } from '../src/campaign/layouts/kitchen.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { cameraPitch } from '../src/isometric.ts'
import { garageWorld } from '../src/garage/garage-physics.ts'
import { kitchen } from '../src/kitchen/kitchen-course.ts'

const gap = 21.8, race = kitchen.track.points, raceLong = race.length * gap
const egg = kitchenRoads.eggRun(), dinner = kitchenRoads.dinnerRound()
/** What of each is driven: the egg's road ends at the pan, and dinner at the sink. */
const roads = [{ name: 'the egg’s road', laid: egg, driven: egg.track.points.slice(0, egg.ends + 1) }, { name: 'dinner’s road', laid: dinner, driven: dinner.track.points.slice(0, dinner.ends + 1) }]
const fromBox = (box, [x, y]) => {
  const cos = Math.cos(box.heading), sin = Math.sin(box.heading), dx = x - box.x, dy = y - box.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY))
}
/** One try at an event. `clumsy` is how many times a second the driver's thumb lands on full lock for a moment, one way or the other. */
function play(event, { seed = 1, clumsy = 0, ...driver } = {}) {
  const game = campaignEvent('kitchen', event, { seed }), drive = campaignPilot(game, driver), put = game.me.recovery
  let state = seed * 7919 + 13, tap = 0, held = 0, crashes = 0, was = false
  const random = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296
  for (let k = 0; k < 400 * 120 && game.run.phase !== 'done'; k++) {
    const controls = drive()
    if (tap > 0) { tap--; controls.steering = held } else if (random() < clumsy / 120) { tap = Math.round(120 * (.15 + .25 * random())); held = random() < .5 ? -1 : 1 }
    game.step(controls)
    const crashed = game.me.car.phase === 'crashed'
    if (crashed && !was) crashes++
    was = crashed
  }
  assert.equal(game.run.phase, 'done', `kitchen ${event} is never stuck`)
  return { stars: game.run.result.stars, time: game.run.time, crashes, put: game.me.recovery - put, game }
}

test('the egg goes from the egg box to the frying pan and dinner goes the other way round the room, both on the race’s road and long enough', () => {
  assert.equal(campaignEvent('kitchen', 'race', { seed: 3 }).race.course.n, race.length, 'the race keeps its lap')
  assert.equal(campaignEvent('kitchen', 'task', { seed: 3 }).race.course.n, kitchenLayouts.task(1).track.points.length)
  assert.equal(campaignEvent('kitchen', 'boss', { seed: 3 }).race.course.n, kitchenLayouts.boss(1).track.points.length)
  for (const { name, laid, driven } of roads) {
    const { points, start, gates } = laid.track
    assert.equal(gates.length, 0)
    assert.equal(laid.edges.length, points.length)
    assert.ok(laid.edges.every(half => half >= 46), name + ' is never narrower than the board')
    // It starts on its road, facing along it, with a straight ahead.
    const ahead = points[5]
    assert.deepEqual([start.x, start.y, start.z], points[0])
    assert.ok(Math.hypot(ahead[0] - start.x - Math.cos(start.heading) * 5 * gap, ahead[1] - start.y - Math.sin(start.heading) * 5 * gap) < 4, name + ' starts on a straight')
    // Evenly laid, and most of it is the race's own road: its worktops, table, leaf and floor.
    driven.slice(1).forEach((p, i) => assert.ok(Math.abs(Math.hypot(p[0] - driven[i][0], p[1] - driven[i][1]) - gap) < 1.5, `${name} at ${i}`))
    const shared = driven.filter(([x, y, z]) => race.some(p => Math.hypot(p[0] - x, p[1] - y) < 30 && Math.abs(p[2] - z) < 60)).length
    assert.ok(shared > driven.length * .5, `${name}: ${shared} of ${driven.length} points are on the race’s road`)
  }
  // The egg: three fifths of the race's lap, where the first version was a third of it. It starts beside the egg box and ends beside the pan,
  // clear of its burner, and the rest of the ring is the same road back, far overhead.
  const box = kitchen.track.colliders.find(({ name }) => name === 'Egg box'), [, , pan] = kitchen.hazards.burners, last = egg.track.points[egg.ends]
  assert.ok(egg.ends * gap > raceLong * .58, `${Math.round(egg.ends * gap)} units of ${Math.round(raceLong)}`)
  assert.ok(fromBox(box, egg.track.points[0]) < 190, 'beside the egg box')
  assert.ok(Math.hypot(last[0] - pan.x, last[1] - pan.y) > pan.reach + 30 && Math.hypot(last[0] - pan.x, last[1] - pan.y) < 150 && Math.abs(last[2] - pan.z) < 2, 'beside the pan, clear of its flame')
  assert.ok(egg.track.points.slice(egg.ends + 1).every(p => p[2] > 2500), 'nothing of the way back is where a car can be')
  // It goes against the race along the front of the room, and with it up the leaf and along the worktop.
  const way = i => Math.atan2(egg.track.points[i + 1][1] - egg.track.points[i][1], egg.track.points[i + 1][0] - egg.track.points[i][0])
  assert.ok(Math.cos(way(100)) > .5, 'east along the front, where the race goes west')
  // The new road on the floor, with its humps, and the board from the table to the worktop.
  const [from, to] = egg.fresh, [on, off] = egg.plank
  assert.ok((to - from) * gap > 4500 && egg.track.points.slice(from, to).every(p => p[2] <= eggHumps.high + .01), `${Math.round((to - from) * gap)} units of new road on the floor`)
  assert.equal(egg.humps.length, eggHumps.at.length)
  for (const top of egg.humps) assert.ok(top > from && top < to && Math.abs(egg.track.points[top][2] - eggHumps.high) < 5, 'a hump in the new road')
  assert.ok(egg.things.filter(thing => thing.kind === 'kerbRed' || thing.kind === 'kerbWhite').length > 180, 'kerbs down both sides of it')
  assert.ok(egg.track.points[on][2] > 403 && egg.track.points[off][2] < 491.01 && egg.track.points[off][2] > 480, 'the board goes up from the table to the worktop')
  for (let i = on; i < off; i++) assert.ok(egg.track.points[i + 1][2] >= egg.track.points[i][2], 'and never down')
  assert.equal(egg.things.filter(thing => thing.kind === 'pencil').length, 16, 'a rail down each side of it')
  assert.ok(eggPlank.half + 20 >= eggFloor.half)
  // Dinner: the whole lap the other way, served as far as the sink.
  assert.equal(dinner.track.points.length, race.length)
  assert.equal(rush.laps, dinnerLap)
  assert.ok(dinner.ends * gap > raceLong * .9)
  const [sink] = kitchen.track.gates.filter(gate => gate.label === 'the sink'), end = dinner.track.points[dinner.ends], first = dinner.track.points[0]
  assert.ok(Math.abs(end[0] - sink.x) < 5 && end[1] < sink.y - 300 && end[1] > sink.y - 500, 'past the sink')
  assert.ok(Math.cos(dinner.track.start.heading) < -.99 && first[2] > 490, 'west along the worktop, where the race goes east')
  assert.ok(dinner.edges.every(half => half >= 2 * rush.reach.plate - 3), 'room to move out from under a plate')
  // Neither is drawn past its end.
  for (const { laid, driven } of roads) assert.ok(laid.things.every(thing => thing.kind !== 'lane' || driven.some(p => Math.hypot(p[0] - thing.x, p[1] - thing.y) < 140)))
})

test('the Kitchen’s new road and boards are clear of all that stands in the room, and no stretch runs close beside another', () => {
  const { points } = egg.track, own = i => i >= egg.fresh[0] && i <= egg.fresh[1] || i >= egg.plank[0] - 6 && i <= egg.plank[1] + 8
  let tightest = Infinity
  points.slice(0, egg.ends + 1).forEach(([x, y, z], i) => {
    for (const box of kitchen.track.colliders) {
      if (box.z0 >= z + 30 || box.z1 <= z + 2) continue
      const clear = fromBox(box, [x, y])
      assert.ok(clear > 25, `the egg’s road at ${i}: ${clear.toFixed(0)} from ${box.name}`)
      if (own(i)) tightest = Math.min(tightest, clear - (i <= egg.fresh[1] ? eggFloor.half : eggPlank.half + 20))
    }
  })
  // Its kerbs are 10 wide, outside its edge.
  assert.ok(tightest >= 22, `${tightest.toFixed(1)} clear of the new road’s edge`)
  for (const { name, laid, driven } of roads) for (let i = 0; i < driven.length; i++) for (let j = i + 25; j < driven.length; j++) {
    if (Math.abs(driven[i][2] - driven[j][2]) > 40) continue
    const apart = Math.hypot(driven[i][0] - driven[j][0], driven[i][1] - driven[j][1])
    // The race's own lap comes nearer to itself than that under the table, between its rows of toys, and dinner's is that lap.
    assert.ok(apart >= (laid === egg ? 2.5 : 1.5) * Math.max(laid.edges[i], laid.edges[j]), `${name}: ${i} and ${j} are ${apart.toFixed(0)} apart`)
  }
})

test('nothing is left of the race’s shortcut on either road to drive on, run into or be set off, and the race keeps all of it', () => {
  const worktop = kitchen.shortcut.path[0][2], { toaster } = kitchen.hazards, all = garageWorld(kitchen.track)
  // Up the cheese, over the toaster, and out over the floor on the forks.
  const spots = [[toaster.x, 200], [toaster.x, toaster.y], [-1690, -420]], height = (world, [x, y]) => world.support(x, y, 720)?.height ?? 0
  for (const [x, y] of spots) assert.ok(isShortcut(x, y))
  for (const spot of spots) assert.ok(height(all, spot) > worktop + 20, 'the race has it: ' + height(all, spot))
  const shortcut = ({ name }) => name === 'Cheese' || name === 'Toaster'
  assert.equal(kitchen.track.colliders.filter(shortcut).length, 19)
  assert.equal(kitchenRace().garageState().noToaster, undefined)
  for (const { name, laid, driven } of roads) {
    const world = garageWorld(laid.track), floor = height(world, spots[2])
    assert.equal(laid.track.colliders.filter(shortcut).length, 0, name)
    for (const spot of spots.slice(0, 2)) assert.ok(Math.abs(height(world, spot) - worktop) < 1, `${name}: bare worktop at ${spot}, not ${height(world, spot)}`)
    assert.ok(floor < worktop + 1, `${name}: no forks, ${floor}`)
    // The road itself is all still there, the cheese up to the fridge as well.
    for (const [x, y, z] of driven) assert.ok(!isShortcut(x, y) || Math.abs(z - worktop) < 60, name)
    assert.equal(kitchenRace(laid).garageState().noToaster, true)
  }
})

test('the car is in sight all the way: nothing tall hides the road but what the Kitchen already makes clear for the race', () => {
  const toCamera = [Math.cos(cameraPitch) * Math.SQRT1_2, Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch)]
  const hides = (b, [x, y, z]) => {
    const cos = Math.cos(b.heading), sin = Math.sin(b.heading), dx = x - b.x, dy = y - b.y
    const from = [dx * cos + dy * sin, dy * cos - dx * sin, z + 14 - (b.z0 + b.z1) / 2], way = [toCamera[0] * cos + toCamera[1] * sin, toCamera[1] * cos - toCamera[0] * sin, toCamera[2]], size = [b.halfX, b.halfY, (b.z1 - b.z0) / 2]
    let near = 0, far = Infinity
    for (let i = 0; i < 3; i++) { const a = (-size[i] - from[i]) / way[i], c = (size[i] - from[i]) / way[i]; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)) }
    return near < far
  }
  // The table, the drawer, the dishwasher's rack and the rest fade when they hide a car (kitchen-render.ts), and what lies on them goes too.
  const boxes = kitchen.shapes.filter(shape => shape.k === 'box' && !shape.n.startsWith('Wall')), clears = new Set(boxes.filter(shape => shape.roof).map(shape => shape.g))
  assert.ok(clears.has('table') && clears.has('rack') && clears.has('hood'))
  for (const { name, driven } of roads) driven.forEach((point, i) => {
    const hidden = boxes.find(box => box.z1 > point[2] + 60 && !clears.has(box.g) && hides(box, point))
    assert.ok(!hidden, `${name} at ${i} (${point.map(Math.round)}) is behind ${hidden?.n}`)
  })
  // Things that stand in the room without being drawn from its shapes hide nothing either, save under that same table.
  for (const { name, driven } of roads) driven.forEach((point, i) => {
    const hidden = kitchen.track.colliders.find(box => !box.name.startsWith('Wall') && box.z1 > point[2] + 60 && hides(box, point) && !boxes.some(shape => shape.n === box.name && clears.has(shape.g)))
    assert.ok(!hidden, `${name} at ${i} is behind ${hidden?.name}`)
  })
})

test('both roads are driven cleanly at a careful pace: no crash, no fall, nothing to be put back from', () => {
  // The egg, by the driver who knows its humps and waits for the burners.
  const careful = play('task', { pace: .6 })
  assert.deepEqual([careful.crashes, careful.put], [0, 0])
  assert.ok(careful.stars >= 1)
  // Dinner's road with nothing coming down, as far as the sink, by one who keeps to the wall's side of the washing-up bottle.
  const run = kitchenRace(dinner)
  run.join(0)
  const me = run.driver(0), { course } = run, put = me.recovery
  const mind = aiDriver({ ...course, pose(sample) { const pose = course.pose(sample), side = hobSide(pose); return { ...pose, x: pose.x - Math.sin(pose.heading) * side, y: pose.y + Math.cos(pose.heading) * side } } }, 5, .6)
  let steps = 0
  for (; me.sample < dinner.ends && steps < 150 * 120; steps++) {
    run.step([{ slot: 0, controls: mind.drive(me) }], true, true)
    const { car } = me
    assert.ok(car.phase !== 'crashed' && car.phase !== 'fall', `dinner’s road: ${car.phase} at ${Math.round(car.x)}, ${Math.round(car.y)}, ${Math.round(car.z)}`)
  }
  assert.ok(me.sample >= dinner.ends, 'driven as far as the sink')
  assert.equal(me.recovery, put)
  assert.ok(steps / 120 > 45 && steps / 120 < 130)
})

test('special delivery: carried carefully and briskly the egg arrives whole, slowly it arrives lukewarm or not at all, and without care it is scrambled', () => {
  // Nothing in the room is left to chance, so it is the driver's pace that is varied.
  for (const pace of [1, .95, .9]) {
    const { stars, time, crashes, put, game } = play('task', { pace })
    assert.equal(stars, 3, 'pace ' + pace)
    assert.deepEqual([crashes, put], [0, 0])
    assert.ok(time > 40 && time < eggs.brisk[0] + eggs.served + .1, `${time.toFixed(0)} s`)
    assert.equal(game.done(), 1)
  }
  // One who never risks it: still whole, and worth a star and no more; and at half pace it is cold before it gets there.
  const gentle = play('task', { pace: .65 })
  assert.deepEqual([gentle.stars, gentle.game.rule.egg().cracks], [1, 0])
  assert.match(gentle.game.run.result.line, /lukewarm/)
  for (const pace of [.5, .35]) {
    const { stars, game } = play('task', { pace })
    assert.deepEqual([stars, game.rule.egg().cracks, game.rule.clock()], [0, 0, 0], 'pace ' + pace)
    assert.match(game.run.result.line, /cold/)
  }
  // Somebody new, who takes it steadily and knows nothing of the humps or the burners, gets there.
  assert.ok(play('task', { pace: .65, careless: true }).stars >= 1)
  // One who takes no notice of them flat out.
  for (const pace of [1, .97, .95]) assert.ok(play('task', { pace, careless: true }).stars <= 1, 'careless at pace ' + pace)
  // And one whose thumb keeps landing on full lock: into the kerbs.
  const clumsy = [1, 2, 3, 4, 5, 6].map(seed => play('task', { seed, clumsy: .6 }).stars)
  assert.ok(clumsy.every(stars => stars <= 1) && clumsy.filter(stars => !stars).length >= 4, 'clumsy: ' + clumsy)
})

test('the egg takes a brush with the kerb, and rocks at it, but not a knock', () => {
  for (const [material, brush, hit] of [['wood', 190, 210], ['bump', 125, 135], ['landing', 490, 520], ['steel', 390, 410], ['food', 430]]) {
    const { rule, run } = campaignEvent('kitchen', 'task', { seed: 1 }), cracks = speed => { rule.step([[0, material, speed]]); return rule.egg().cracks }
    assert.equal(cracks(brush), 0, `${material} at ${brush}`)
    if (hit) assert.equal(cracks(hit), 1, `${material} at ${hit}`)
    assert.equal(run.moments.filter(moment => moment === 'grab').length, hit ? 1 : 0)
  }
})

test('the egg is seen on the roof, cracks and rocks more where it is knocked, and ends in the pan or broken on the ground', () => {
  const game = campaignEvent('kitchen', 'task', { seed: 1 }), drive = campaignPilot(game, { pace: 1, careless: true }), cracked = [], rolled = [0, 0, 0], [, , pan] = kitchen.hazards.burners
  let far = 0, stopped = false, smashed = 0, knocks = 0
  for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    for (const moment of game.run.moments.splice(0)) { if (moment === 'smash') smashed++; if (moment === 'grab') knocks++ }
    const egg = game.rule.egg(), { car } = game.me
    if (cracked.at(-1) !== egg.cracks) cracked.push(egg.cracks)
    if (egg.state === 'riding') { far = Math.max(far, Math.hypot(egg.along, egg.across)); rolled[egg.cracks] = Math.max(rolled[egg.cracks], Math.abs(egg.roll)); assert.ok(egg.hop >= 0) }
    else stopped ||= Math.hypot(car.vx, car.vy) < 25
  }
  assert.deepEqual([cracked, knocks, smashed], [[0, 1, 2, 3], 3, 1])
  assert.ok(far > 3 && far < 10, `it slides about the roof, and stays on it: ${far.toFixed(1)}`)
  assert.ok(rolled[2] > rolled[0], `it rolls further the nearer it is to coming off: ${rolled.map(each => each.toFixed(2))}`)
  // It goes on without the car, comes down on something, and is looked at while it lies there.
  const { state, path, after } = game.rule.egg(), [off, land] = [path[0], path.at(-1)], long = (path.length - 1) / 120
  assert.equal(state, 'broken')
  assert.ok(land.z < off.z - 8 && Math.hypot(land.x - off.x, land.y - off.y) > 25, 'clear of the car')
  assert.ok(long > .3 && after - long > 1.5 && stopped)
  assert.equal(game.rule.threat(), land)
  assert.equal(game.run.result.stars, 0)
  assert.equal(game.rule.marks().length, 0)
  // Delivered, it is thrown into the pan.
  const whole = play('task').game.rule.egg()
  assert.deepEqual([whole.state, whole.cracks, whole.pan.x, whole.pan.y], ['served', 0, pan.x, pan.y])
})

test('the egg lies on the roof of every car there is to drive', () => {
  const folder = new URL('../src/assets/garage/', import.meta.url), { long, wide } = eggSize, listed = [...readFileSync(new URL('../src/garage/cars.ts', import.meta.url), 'utf8').matchAll(/\{ id: '(\w+)'/g)].map(([, id]) => id)
  assert.deepEqual(Object.keys(roofs).sort(), listed.sort())
  assert.ok(Math.abs(eggRadius(-eggSize.shift) * 2 - wide) < .05 && eggRadius(-long * .4) > eggRadius(long * .4) + .5, 'blunt at one end and pointed at the other')
  for (const id of listed) {
    // The model's triangles, in units: 10 to each of its metres, along, up and across.
    const file = readFileSync(new URL(id === 'coupe' ? 'garage-car.glb' : `garage-car-${id}.glb`, folder)), size = file.readUInt32LE(12), { accessors, bufferViews, meshes } = JSON.parse(file.subarray(20, 20 + size)), start = 28 + size
    const read = (index, each) => { const { bufferView, byteOffset = 0, count, componentType } = accessors[index], view = bufferViews[bufferView], bytes = componentType === 5123 ? 2 : 4, step = view.byteStride ?? each * bytes, at = start + (view.byteOffset ?? 0) + byteOffset
      return Array.from({ length: count * each }, (_, i) => { const p = at + Math.floor(i / each) * step + i % each * bytes; return componentType === 5126 ? file.readFloatLE(p) * 10 : bytes === 2 ? file.readUInt16LE(p) : file.readUInt32LE(p) }) }
    const faces = meshes[0].primitives.flatMap(({ attributes, indices }) => { const at = read(attributes.POSITION, 3), order = read(indices, 1); return Array.from({ length: order.length / 3 }, (_, i) => [0, 1, 2].map(k => at.slice(order[i * 3 + k] * 3, order[i * 3 + k] * 3 + 3))) })
    const top = (x, z) => faces.reduce((best, [a, b, c]) => {
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d
      return u >= 0 && v >= 0 && u + v <= 1 ? Math.max(best, u * a[1] + v * b[1] + (1 - u - v) * c[1]) : best
    }, -9)
    // How high it has to be not to go into anything under it.
    const [along, high] = roofs[id]
    let rests = -9
    for (let x = -10; x <= 10; x++) for (const z of [-6.01, -4.01, -2.01, .01, 2.01, 4.01, 6.01]) { const r = eggRadius(x); if (Math.abs(z) < r) rests = Math.max(rests, top(along + x, z) - (wide / 2 - Math.sqrt(r * r - z * z))) }
    assert.ok(Math.abs(rests - high) < .35, `${id}: it lies at ${high}, and the roof is ${rests.toFixed(2)} high there`)
  }
})

test('dinner rush: three courses in most of one lap, a driver who moves over gets through it and one who does not is served', () => {
  const tries = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => play('boss', { seed }))
  assert.ok(tries.filter(({ stars }) => stars === 3).length >= 4 && tries.every(({ stars }) => stars >= 1), 'stars: ' + tries.map(({ stars }) => stars))
  for (const { time } of tries) assert.ok(time > 45 && time < 90, `${time.toFixed(0)} s`)
  const slow = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => play('boss', { seed, pace: .7 }).stars)
  assert.ok(slow.filter(stars => stars < 3).length >= 5, 'slowly: ' + slow)
  for (const seed of [1, 2, 3, 4]) assert.equal(play('boss', { seed, careless: true }).stars, 0)
  // All three courses come down.
  const { game } = tries[0]
  assert.match(game.rule.hud(), /^Dessert/)
})
