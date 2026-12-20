import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { garageSession } from '../src/garage/garage-physics.ts'
import { pose, project } from '../src/route.ts'

const track = JSON.parse(await readFile(new URL('../src/assets/garage/garage-track.json', import.meta.url), 'utf8'))

// Simple autopilot: steer towards a point a little way down the centreline.
function autopilot(session, lookAhead = 6) {
  const { car, sample } = session.state
  const target = pose(session.course.points, sample + lookAhead)
  const want = Math.atan2(target.y - car.y, target.x - car.x)
  const error = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
  const speed = Math.hypot(car.vx, car.vy)
  return { left: false, right: false, gas: speed < 300, brake: false, steering: Math.max(-1, Math.min(1, error * 3)) }
}

test('Blender export has the data the game needs', () => {
  assert.equal(track.id, 'garage')
  assert.ok(track.points.length > 100)
  assert.ok(track.halfWidth > 60, 'road wide enough for a car')
  assert.equal(track.gates.length, 3)
  assert.equal(track.lightmap.encoding, 'rgbm')
})

test('centreline never folds back near itself', () => {
  const points = track.points.map(([x, y]) => ({ x, y }))
  const n = points.length
  for (let i = 0; i < n; i++) {
    for (let j = i + 20; j < n - 20 + i && j < n; j++) {
      if (Math.abs(i - j) < 20 || n - Math.abs(i - j) < 20) continue
      const d = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)
      assert.ok(d > track.halfWidth * 2 + track.railWidth * 2, `samples ${i} and ${j} overlap (${d.toFixed(1)})`)
    }
  }
})

test('a driver can lap the Garage Shed and the rails hold the car', () => {
  const session = garageSession(track)
  for (let step = 0; step < 120 * 90 && session.state.laps < 2; step++) {
    session.tick(autopilot(session))
    const { car } = session.state
    const { distance } = project(session.course.points, car.x, car.y)
    assert.ok(distance <= session.course.limit + 1, 'car left the road at step ' + step)
  }
  assert.equal(session.state.laps, 2)
  assert.ok(session.state.best > 10 && session.state.best < 60, 'lap time ' + session.state.best)
})

test('cutting back over the line does not count a lap', () => {
  const session = garageSession(track)
  for (let step = 0; step < 120 * 3; step++) session.tick({ left: false, right: false, gas: true, brake: false })
  for (let step = 0; step < 120 * 6; step++) session.tick({ left: false, right: false, gas: false, brake: true })
  for (let step = 0; step < 120 * 4; step++) session.tick({ left: false, right: false, gas: true, brake: false })
  assert.equal(session.state.laps, 0)
})
