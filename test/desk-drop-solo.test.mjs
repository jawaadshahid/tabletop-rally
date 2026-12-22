import assert from 'node:assert/strict'
import test from 'node:test'
import { bridges, circuit, courseProps, decks, deskDriver, ramp, soloCar, soloSession, soloSurface, soloTapeEdge, stepSoloCar } from '../src/desk-drop-solo-physics.ts'
import { roadHalfWidth } from '../src/driving.ts'
import { advanceDeskLead } from '../server/desk-drop-progress.ts'
import { startRace, stepRoom } from '../server/rooms.ts'

const angle = value => Math.atan2(Math.sin(value), Math.cos(value))
const coast = { gas: false, brake: false, left: false, right: false }
const accelerate = { ...coast, gas: true }

test('Desk Drop allows a near miss at each checkpoint and the finish', () => {
  const offsets = [180, 66, 185, 105, 180, 67, 195, 72, 110]
  for (const [index, offset] of offsets.entries()) {
    const sample = circuit.gateSamples[index] ?? circuit.finishSample
    const { x, y, heading } = circuit.pose(sample, offset)
    const car = soloCar(x - Math.cos(heading), y - Math.sin(heading), heading, 250)
    // Simulate leaving the side of a bridge while still at deck height.
    if (!soloSurface(car.x, car.y)) car.z = circuit.heightAt(sample)
    const run = deskDriver(car, [], undefined, index)
    run.tick(accelerate)
    assert.equal(run.gate, (index + 1) % offsets.length, String(index))
    assert.equal(run.laps, index === circuit.gateSamples.length ? 1 : 0)
  }
})

test('a wide desktop line counts, while skipping the first bridge reports the missed crossing', () => {
  const turn = circuit.pose(circuit.gateSamples[0], 130)
  const approach = ({ x, y, heading }) => soloCar(x - Math.cos(heading) * 4, y - Math.sin(heading) * 4, heading, 200)
  const run = deskDriver(approach(turn), [])
  for (let i = 0; i < 10; i++) run.tick(accelerate)
  assert.equal(run.gate, 1)

  Object.assign(run.car, approach(circuit.finish))
  for (let i = 0; i < 10; i++) run.tick(accelerate)
  assert.equal(run.laps, 0)
  assert.equal(run.missed, 'the clipboard crossing')
  assert.equal(run.gate, 0)
})

test('all bridge approaches meet the adjacent desktops at tyre height', () => {
  for (const b of bridges) {
    for (const edge of [0, b.run]) {
      const intoBridge = edge === 0 ? 1 : -1
      for (const cross of [-b.width / 3, 0, b.width / 3]) {
        const sample = offset => soloSurface(
          b.x + (edge + offset) * b.dx - cross * b.dy,
          b.y + (edge + offset) * b.dy + cross * b.dx)
        const deck = sample(-intoBridge)
        const bridge = sample(intoBridge)
        assert.equal(deck?.kind, 'desk')
        assert.equal(bridge?.kind, 'bridge')
        assert.ok(Math.abs(deck.height - bridge.height) < .3)
      }
    }
  }
})

test('a book makes contact at the bumper or door according to the car heading', () => {
  const run = soloSession()
  const book = run.props.find(p => p.asset === 'Navy-hardback')
  Object.assign(book, { cos: 1, sin: 0, heading: 0 })
  const edge = book.x - book.halfWidth
  const endOn = soloCar(edge - 18, book.y, 0)
  stepSoloCar(endOn, coast, [book])
  assert.ok(endOn.x <= edge - 19 + .01)
  const sideOn = soloCar(edge - 18, book.y, Math.PI / 2)
  stepSoloCar(sideOn, coast, [book])
  assert.equal(sideOn.x, edge - 18)
})

function lookAhead(sample, distance) {
  let edge = Math.floor(sample)
  let fraction = sample - edge
  while (true) {
    const a = circuit.points[edge % circuit.points.length]
    const b = circuit.points[(edge + 1) % circuit.points.length]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const remaining = length * (1 - fraction)
    if (remaining >= distance) return circuit.pose(edge + fraction + distance / length)
    distance -= remaining
    edge++
    fraction = 0
  }
}

function driveCircuit(car) {
  const sample = circuit.locate(car.x, car.y).sample
  const speed = Math.hypot(car.vx, car.vy)
  const target = lookAhead(sample, 25 + speed * .12)
  const desired = Math.atan2(target.y - car.y, target.x - car.x)
  const error = angle(desired - car.heading)
  const curve = Math.abs(angle(target.heading - desired))
  const speedLimit = sample >= 23.1 && sample < 26.5 ? 435
    : sample > 22.4 && sample < 23.1 ? 235
    : Math.max(130, 345 - 145 * curve - 180 * Math.abs(error))
  return { gas: speed < speedLimit, brake: speed > speedLimit + 28, left: error < -.025, right: error > .025 }
}

test('a driving lap uses all four desks, all three rulers and the gap jump', () => {
  const run = soloSession()
  const removed = run.props.find(item => item.asset === 'Eraser')
  removed.fallen = true
  const seenDecks = new Set()
  let lead
  let onRuler = false
  let rulerCrossings = 0
  let tookOff = false
  let landedAfterJump = false
  assert.equal(circuit.widthAt(0), roadHalfWidth)
  for (let i = 0; i < 5800 && run.laps === 0; i++) {
    const car = run.car
    const support = soloSurface(car.x, car.y)
    if (support?.kind === 'bridge' && !onRuler) rulerCrossings++
    onRuler = support?.kind === 'bridge'
    if (support?.kind === 'desk') {
      const deck = decks.find(d => car.x >= d.x0 && car.x <= d.x1 && car.y >= d.y0 && car.y <= d.y1)
      if (deck && car.z === deck.height) seenDecks.add(deck.id)
    }
    if (car.phase === 'jump') tookOff = true
    if (tookOff && car.phase === 'landed') landedAfterJump = true
    assert.notEqual(car.phase, 'crashed')
    lead = advanceDeskLead(car, lead?.distance ?? 0, false, car.phase !== 'fall', lead)
    assert.equal(lead.bypassed, false, 'A clean lap must retain elimination camera eligibility')
    run.tick(driveCircuit(car))
  }
  assert.equal(run.laps, 1)
  assert.equal(run.best, run.last)
  assert.ok(run.best > 25 && run.best < 48)
  assert.deepEqual([...seenDecks], ['A', 'B', 'C', 'D'])
  assert.equal(rulerCrossings, 3)
  assert.ok(landedAfterJump)
  assert.equal(removed.fallen, true)
})

test('two drivers can finish three laps of the full desk circuit and rematch', () => {
  const drivers = [0, 1].map(slot => ({ slot }))
  const room = { players: new Map(drivers.map(p => [p.slot, p])),
    setup: { mode: 'laps', track: 'desk', revision: 0, ready: [] }, round: 0 }
  startRace(room, 0, 'laps')
  const firstStart = room.startTick
  const finishOrder = []
  assert.notEqual(drivers[0].car.x, drivers[1].car.x)
  for (let i = 0; i < 25000 && room.phase !== 'finished'; i++) {
    const tick = firstStart + i
    for (const driver of drivers) {
      if (driver.slot === 1 && i < 240) continue
      driver.controls = driveCircuit(driver.car)
      driver.inputExpires = tick + 1
    }
    stepRoom(room, tick)
    for (const driver of drivers) {
      if (driver.laps === 3 && !finishOrder.includes(driver.slot)) finishOrder.push(driver.slot)
    }
  }
  assert.equal(room.phase, 'finished')
  assert.deepEqual(drivers.map(driver => driver.laps), [3, 3])
  assert.deepEqual(room.order, finishOrder)
  const completed = room.desk
  startRace(room, firstStart + 25000, 'laps')
  assert.notEqual(room.desk, completed)
  assert.deepEqual(room.desk.propChanges(), [])
  assert.deepEqual(drivers.map(driver => driver.laps), [0, 0])
})

test('an edge fall drops to the floor and respawns without adding lap progress', () => {
  const deck = decks[0]
  const car = soloCar(deck.x0 + 2, deck.y0 + 45, Math.PI, 200)
  for (let i = 0; i < 120; i++) stepSoloCar(car, coast)
  assert.equal(car.z, 0)
  assert.equal(car.phase, 'crashed')
  assert.ok(car.pitch < -.9)

  const run = soloSession()
  const start = { ...run.car }
  Object.assign(run.car, car)
  for (let i = 0; i < 80; i++) run.tick(coast)
  assert.deepEqual([run.car.x, run.car.y, run.car.z, run.car.heading, run.car.phase],
    [start.x, start.y, start.z, start.heading, start.phase])
  assert.equal(run.gate, 0)
  assert.equal(run.laps, 0)
})

test('the main route tape does not cross itself or its opposite edge', () => {
  const lines = [-1, 1].flatMap(side => {
    const edge = soloTapeEdge(side)
    return edge.map((point, i) => [point, edge[(i + 1) % edge.length]])
  })
  const orientation = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  for (const [i, [a, b]] of lines.entries()) for (const [c, d] of lines.slice(i + 1)) {
    assert.ok(!(orientation(a, b, c) * orientation(a, b, d) < 0 &&
      orientation(c, d, a) * orientation(c, d, b) < 0))
  }
})

test('the route-shaping props stop cars at their visible edges', () => {
  for (const prop of courseProps) {
    const fromLeft = soloSurface(prop.x - prop.halfWidth - 27, prop.y)?.height === prop.height
    const side = fromLeft ? -1 : 1
    const edge = prop.x + side * prop.halfWidth
    const car = soloCar(edge + side * 27, prop.y, fromLeft ? 0 : Math.PI, 200)
    for (let i = 0; i < 30; i++) stepSoloCar(car, accelerate)
    assert.equal(car.z, prop.height, prop.kind)
    const clearance = side * (car.x - edge)
    assert.ok(clearance >= 9 && clearance < 33, prop.kind)
  }
})

test('the drafting folder closes the shortcut beside the sketchbook', () => {
  const sketchbook = courseProps.find(prop => prop.kind === 'drafting sketchbook')
  const folder = courseProps.find(prop => prop.kind === 'drafting folder')
  const seam = (sketchbook.x + sketchbook.halfWidth + folder.x - folder.halfWidth) / 2
  const desk = decks.find(deck => deck.id === 'B')
  const edgeGap = (folder.x + folder.halfWidth + desk.x1) / 2
  for (const x of [seam, folder.x, edgeGap]) {
    const car = soloCar(x, folder.y - 85, Math.PI / 2, 210)
    for (let i = 0; i < 40; i++) stepSoloCar(car, accelerate)
    assert.equal(car.z, folder.height)
    assert.ok(car.y < folder.y - folder.halfDepth)
  }
})

test('a missed ramp jump resets far enough back to clear the gap from rest', () => {
  const run = soloSession()
  const x = (ramp.x0 + ramp.x1) / 2
  Object.assign(run.car, soloCar(x, ramp.y0 + 5, Math.PI / 2))
  run.tick(accelerate)
  for (let i = 0; i < 25; i++) run.tick(coast)
  const beforeFall = run.car
  Object.assign(beforeFall, soloCar(x, ramp.y1 - 1, Math.PI / 2, 80))
  for (let i = 0; i < 240 && run.car === beforeFall; i++) run.tick(coast)
  assert.notEqual(run.car, beforeFall)
  assert.ok(run.car.y < ramp.y0 - 120)
  assert.equal(run.car.x, x)
  assert.equal(run.car.heading, Math.PI / 2)
  assert.equal(run.car.vy, 0)
  for (let i = 0; i < 360 && run.car.phase !== 'landed'; i++) run.tick(accelerate)
  assert.equal(run.car.phase, 'landed')
  assert.equal(run.car.z, decks[2].height)
})

test('rejoining after skipping gates updates the respawn without earning lap progress', () => {
  const run = soloSession()
  const rejoin = circuit.pose(30.5)
  Object.assign(run.car, soloCar(rejoin.x, rejoin.y, rejoin.heading))
  run.tick(accelerate)
  for (let i = 0; i < 25; i++) run.tick(coast)
  assert.equal(run.gate, 0)
  const fallen = run.car
  Object.assign(fallen, { phase: 'crashed', z: 0 })
  for (let i = 0; i < 80 && run.car === fallen; i++) run.tick(coast)
  assert.notEqual(run.car, fallen)
  assert.ok(Math.hypot(run.car.x - rejoin.x, run.car.y - rejoin.y) < 15)
  assert.equal(run.car.z, decks[2].height)
  assert.equal(run.gate, 0)
  assert.equal(run.laps, 0)
})

test('stepping onto a ruler and falling sideways respawns on that ruler’s approach', () => {
  const run = soloSession()
  const y = -52 * 10.45
  Object.assign(run.car, soloCar(0, y + 57, Math.PI / 2, 240))
  assert.equal(soloSurface(run.car.x, run.car.y).kind, 'bridge')
  const before = run.car
  for (let i = 0; i < 220 && run.car === before; i++) run.tick(coast)
  assert.notEqual(run.car, before)
  assert.equal(run.car.y, y)
  assert.ok(run.car.x < -84 && run.car.x > -170)
  assert.equal(run.gate, 0)
})

test('a pencil and eraser give on impact and removed props stay gone across car recoveries', () => {
  for (const asset of ['Red-pencil', 'Eraser']) {
    const run = soloSession()
    const item = run.props.find(p => p.asset === asset)
    const desk = decks[0]
    const x = desk.x0 + 28, y = desk.y0 + 26
    Object.assign(item, { x, y, height: desk.height, heading: 0, cos: 1, sin: 0 })
    const car = run.car
    Object.assign(car, soloCar(x + item.halfWidth + 13, y, Math.PI, 180))
    for (let i = 0; i < 8; i++) run.tick(coast)
    assert.ok(item.x < x - 2, asset)
    assert.ok(Math.abs(car.vx) < 115, asset)
    const moved = item.x
    run.recover()
    assert.equal(item.x, moved)
    for (let i = 0; i < 200; i++) run.tick(coast)
    assert.equal(item.fallen, true)
    run.recover()
    assert.equal(item.fallen, true)
    assert.equal(soloSession().props.find(p => p.asset === asset).fallen, false)
  }
})
