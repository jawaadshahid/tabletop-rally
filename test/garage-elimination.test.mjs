import assert from 'node:assert/strict'
import test from 'node:test'
import { stepElimination } from '../server/elimination.ts'
import { courses } from '../src/courses.ts'
import { fixedStep } from '../src/driving.ts'
import { eliminationGrace } from '../src/room-protocol.ts'
import { insideDeskView } from '../src/desk-drop-camera.ts'
import { track } from '../src/garage/garage-course.ts'
import { garageSession, garageWorld, garageCar, stepGarageCar } from '../src/garage/garage-physics.ts'
import { project } from '../src/route.ts'

const course = courses.garage
const pose = sample => ({ ...course.pose((sample % course.points.length + course.points.length) % course.points.length), z: course.heightAt((sample % course.points.length + course.points.length) % course.points.length), phase: 'surface' })
const driver = (slot, sample, nextGate = 0, laps = 0) => ({ slot, car: pose(sample), nextGate, laps })
const cameraAt = sample => ({ ...pose(sample), outsideTicks: [] })
const step = (camera, drivers) => stepElimination(camera, drivers, course)

test('Garage leadership uses route projection, not lap gates or laps', () => {
  const rear = driver(0, 900, 12, 3), front = driver(1, 910)
  const camera = cameraAt(900)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 1)
  front.car = pose(895)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 0, 'reversing loses actual progress')
  front.car = pose(935)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 1, 'a forward shortcut counts without gates')
})

test('Garage route progress wraps both ways across the finish without any gate count', () => {
  const n = course.points.length
  const rear = driver(0, n - 3, 12, 2), front = driver(1, n - 2)
  const camera = cameraAt(n - 4)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 1)
  front.car = pose(2)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 1)
  rear.car = pose(n + 3)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 0)
  rear.car = pose(n - 5)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 1)
  const regrid = cameraAt(0)
  step(regrid, [rear, front])
  assert.equal(regrid.leaderSlot, 1, 'a fresh round starts from its own grid')
})

test('height-aware route projection distinguishes the workbench from the lane below', () => {
  // Find a bench point projected to different route branches above and below.
  const sample = course.points.findIndex((p, i) => course.heightAt(i) > 300 &&
    Math.abs(course.locate(p.x, p.y, 0).sample - i) > 100)
  assert.ok(sample >= 0)
  const p = pose(sample)
  const lower = course.locate(p.x, p.y, 0).sample
  const camera = cameraAt(sample)
  const a = driver(0, sample), b = driver(1, sample)
  b.car = { ...p, z: 0 }
  step(camera, [a, b])
  assert.ok(Math.abs(camera.garageProgress[0] - camera.garageProgress[1]) > 100)
  assert.ok(Math.abs((camera.garageProgress[1] - lower) % course.points.length) < 1e-6)
})

test('a driver far out on the open floor remains eligible immediately and indefinitely', () => {
  const a = driver(0, 900, 12, 2)
  const b = driver(1, 910)
  b.car = { x: -2235, y: -1744, z: 0, phase: 'surface' }
  assert.ok(course.locate(b.car.x, b.car.y, b.car.z).sample > 900)
  const camera = cameraAt(900)
  for (let i = 0; i < Math.round(.6 / fixedStep); i++) step(camera, [a, b])
  assert.equal(camera.leaderSlot, 1)
  assert.equal(camera.leaderFarTicks, 0)
  assert.equal(camera.outsideTicks[1], 0)
})

test('an airborne leader stays eligible until a crash, and shared boundary loss remains unchanged', () => {
  const front = driver(0, 975), rear = driver(1, 970)
  const camera = cameraAt(975)
  step(camera, [front, rear])
  front.car = { ...pose(976), z: 100, phase: 'fall' }
  step(camera, [front, rear])
  assert.equal(camera.leaderSlot, 0)
  assert.ok(insideDeskView(camera, rear.car))
  for (let i = 0; i < Math.round(eliminationGrace / fixedStep) + 1; i++) {
    assert.equal(step(camera, [front, rear]), undefined)
  }
  assert.equal(camera.leaderSlot, 0)
  assert.ok(Math.abs(camera.garageProgress[0] - 976) < .01)
  assert.ok(camera.z > 0, 'camera follows elevation during the drop')
  front.car.phase = 'crashed'
  assert.deepEqual(step(camera, [front, rear]), { winner: rear, losers: [0] })
  assert.equal(camera.leaderSlot, 1)
})


test('mower blade jump retains actual forward progress throughout a safe flight', () => {
  const m = track.unitsPerMetre
  const idle = { left: false, right: false, gas: false, brake: false }
  for (const speed of [435, 550]) {
    const world = garageWorld(track)
    const front = driver(1, 72), rear = driver(0, 70)
    front.car = garageCar(world, .3 * m, 2.35 * m, 0, .401 * m)
    rear.car = garageCar(world, .2 * m, 2.35 * m, 0, .401 * m)
    front.car.vx = speed
    rear.car.vx = 300
    const camera = cameraAt(70)
    step(camera, [rear, front])
    let flew = false, landed = false
    for (let i = 0; i < 240; i++) {
      for (const { car } of [front, rear]) stepGarageCar(world, car, idle)
      step(camera, [rear, front])
      assert.notEqual(front.car.phase, 'crashed')
      assert.ok(front.car.x > rear.car.x)
      assert.equal(camera.leaderSlot, 1, `front stays leader at tick ${i}, speed ${speed}`)
      if (front.car.phase === 'jump') {
        flew = true
        const expected = project(course.points, front.car.x, front.car.y).sample
        assert.ok(Math.abs(camera.garageProgress[1] - expected) < .01, 'airborne progress follows the horizontal route')
      }
      if (front.car.phase === 'landed') { landed = true; break }
    }
    assert.ok(flew && landed, 'the actual physics jump landed safely')
  }
})

test('an airborne Garage leader can still be overtaken and cross the finish seam', () => {
  const n = course.points.length
  const front = driver(1, n - 2), rear = driver(0, n - 3)
  const camera = cameraAt(n - 4)
  step(camera, [rear, front])
  front.car = { ...pose(n + 1), z: 100, phase: 'jump' }
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 1)
  assert.ok(Math.abs(camera.garageProgress[1] - (n + 1)) < .01)
  rear.car = pose(n + 2)
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 0, 'a real overtake still changes the leader')
})

test('a jump above a stacked route retains its current branch', () => {
  const sample = course.points.findIndex((p, i) => course.heightAt(i) > 300 &&
    Math.abs(course.locate(p.x, p.y, 0).sample - i) > 100)
  assert.ok(sample >= 0)
  const front = driver(1, sample), rear = driver(0, sample - 3)
  const camera = cameraAt(sample - 3)
  step(camera, [rear, front])
  front.car = { ...pose(sample + 1), z: course.heightAt(sample + 1) + 80, phase: 'jump' }
  step(camera, [rear, front])
  assert.equal(camera.leaderSlot, 1)
  assert.ok(Math.abs(camera.garageProgress[1] - (sample + 1)) < .01)
})

test('a car behind, wide and up against a ladder, does not take the lead from the lane on its other side', () => {
  const metre = track.unitsPerMetre, session = garageSession(track), { state, world } = session
  const from = course.locate(1.95 * metre, -1.35 * metre, 0).sample
  state.sample = from
  // Out from the road to the row of ladders between it and the gym.
  for (let x = 1.95; x > 1.19; x -= .05) {
    Object.assign(state.car, garageCar(world, x * metre, -1.35 * metre, Math.PI))
    session.tick({ gas: false, brake: false, left: false, right: false, boost: false })
  }
  const beside = { ...state.car }
  assert.ok(Math.abs(course.locate(beside.x, beside.y, 0).sample - from) > 400, 'the nearest road is the one past the ladder')
  const front = { ...driver(0, from + 20), sample: from + 20 }, rear = { slot: 1, car: beside, sample: state.sample, nextGate: 0, laps: 0 }
  const camera = cameraAt(from)
  for (let i = 0; i < 12; i++) step(camera, [front, rear])
  assert.equal(camera.leaderSlot, 0)
})
