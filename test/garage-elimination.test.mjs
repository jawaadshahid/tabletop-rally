import assert from 'node:assert/strict'
import test from 'node:test'
import { stepElimination } from '../server/elimination.ts'
import { courses } from '../src/courses.ts'
import { fixedStep } from '../src/driving.ts'
import { eliminationGrace } from '../src/room-protocol.ts'
import { insideDeskView } from '../src/desk-drop-camera.ts'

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

test('a driver past the legacy track boundary remains eligible immediately and indefinitely', () => {
  const a = driver(0, 900, 12, 2)
  const b = driver(1, 910)
  b.car = { x: -2235, y: -1744, z: 0, phase: 'surface' }
  assert.equal(course.allows(b.car), false)
  assert.ok(course.locate(b.car.x, b.car.y, b.car.z).sample > 900)
  const camera = cameraAt(900)
  for (let i = 0; i < Math.round(.6 / fixedStep); i++) step(camera, [a, b])
  assert.equal(camera.leaderSlot, 1)
  assert.equal(camera.leaderFarTicks, 0)
  assert.equal(camera.outsideTicks[1], 0)
})

test('falling cannot lead a driving car, while the shared boundary still controls follower loss', () => {
  const front = driver(0, 975), rear = driver(1, 970)
  const camera = cameraAt(975)
  front.car.phase = 'fall'
  step(camera, [front, rear])
  assert.equal(camera.leaderSlot, 1)
  assert.ok(insideDeskView(camera, front.car))
  for (let i = 0; i < Math.round(eliminationGrace / fixedStep) + 1; i++) {
    assert.equal(step(camera, [front, rear]), undefined)
  }
  front.car.phase = 'crashed'
  assert.deepEqual(step(camera, [front, rear]), { winner: rear, losers: [0] })
})
