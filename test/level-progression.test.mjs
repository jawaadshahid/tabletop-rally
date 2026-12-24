import assert from 'node:assert/strict'
import test from 'node:test'
import { stepElimination } from '../server/elimination.ts'
import { garageRace } from '../server/garage-race.ts'
import { courses } from '../src/courses.ts'
import { garageSession } from '../src/garage/garage-physics.ts'
import { track } from '../src/garage/garage-course.ts'
import { routeRecovery } from '../src/garage/route-recovery.ts'
import { office } from '../src/office/office-course.ts'
import { inHarmsWay } from '../src/garage/gym.ts'
import { idleControls } from '../src/room-protocol.ts'
import { restartCar } from '../server/laps.ts'

for (const [name, data, roomCourse, widths] of [
  ['Garage Shed', track, courses.garage, undefined],
  ['Home Office', office.track, courses.desk, at => office.edges[at]],
]) {
  test(name + ': local route progression does not require a passed lap gate', () => {
    const base = garageSession(data), { course } = base
    const gate = course.gates.find(g => g.label === (name === 'Garage Shed' ? 'the bicycle' : 'the long straight'))
    const from = gate.sample - 4, session = garageSession(data, undefined, course.pose(from))
    const guard = routeRecovery(session, widths), { state } = session
    const nextGate = course.gates.indexOf(gate)
    state.nextGate = nextGate // Deliberately not advanced by a lap simulation.
    for (let i = 0; i <= 16; i++) {
      Object.assign(state.car, course.pose(from + i * .5), { phase: 'surface' })
      guard.step()
      assert.equal(guard.blocked, false)
    }
    assert.ok(guard.sample > gate.sample + 2)
    assert.equal(state.nextGate, nextGate)
    assert.equal(guard.told.count, 0)
  })

  test(name + ': airborne leaders use horizontal progress, not the lap position', () => {
    const i = Math.floor(roomCourse.points.length * .35)
    const pose = (at, z = roomCourse.heightAt(at), phase = 'surface') => ({ ...roomCourse.pose(at), z, phase })
    const front = { slot: 0, car: pose(i), laps: 0, nextGate: 0, sample: i - 100 }
    const rear = { slot: 1, car: pose(i - 2), laps: 3, nextGate: 10, sample: i - 2 }
    const camera = { ...pose(i), outsideTicks: [] }
    stepElimination(camera, [front, rear], roomCourse)
    assert.equal(camera.leaderSlot, 0)
    front.car = pose(i + 2, roomCourse.heightAt(i + 2) + 80, 'jump')
    stepElimination(camera, [front, rear], roomCourse)
    assert.equal(camera.leaderSlot, 0)
    assert.ok(Math.abs(camera.garageProgress[0] - i - 2) < .1)
    rear.car = pose(i + 4)
    stepElimination(camera, [front, rear], roomCourse)
    assert.equal(camera.leaderSlot, 1)
  })
}

test('Garage cut past the bicycle is held before the landmark and recovered, not awarded lead', () => {
  const base = garageSession(track), { course } = base
  const gate = course.gates.find(g => g.label === 'the bicycle')
  const from = gate.sample - 30, a = course.pose(from), b = course.pose(gate.sample + 20)
  const session = garageSession(track, undefined, a), guard = routeRecovery(session), { state } = session
  // Deliberately stale lap checkpoint; branch detection must be independent of it.
  state.nextGate = 0
  const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10)
  let blocked = false
  for (let i = 1; i <= count + 30 && !guard.told.count; i++) {
    const t = Math.min(1, i / count)
    Object.assign(state.car, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 0, vx: 0, vy: 0, phase: 'surface' })
    session.tick(idleControls)
    guard.step()
    if (guard.blocked) {
      blocked = true
      assert.ok(guard.sample < gate.sample)
      // A cutter who had already been leading cannot drag the camera to the new branch.
      const front = { slot: 0, car: state.car, leadSample: guard.sample, blockedBranch: true, laps: 0, nextGate: 0 }
      const rear = { slot: 1, car: { ...course.pose(guard.sample - 2), phase: 'surface' }, laps: 0, nextGate: 0 }
      const anchor = course.pose(guard.sample), camera = { ...anchor, outsideTicks: [] }
      assert.equal(stepElimination(camera, [front, rear], courses.garage), undefined)
      assert.equal(camera.leaderSlot, 0)
      assert.ok(Math.hypot(camera.x - anchor.x, camera.y - anchor.y) < .01)
    }
  }
  assert.ok(blocked)
  assert.equal(guard.told.count, 1)
  assert.equal(guard.told.missed, gate.label)
  assert.ok(state.sample < gate.sample)
  assert.ok(Math.hypot(state.car.x - a.x, state.car.y - a.y) < 300)
})

test('Garage restart grids avoid moving gym hazards', () => {
  const race = garageRace(), { course } = garageSession(track)
  for (let i = 0; i < course.n; i += 24) {
    const site = race.restartNear(i, 4)
    for (let j = 0; j < 4; j++) assert.equal(inHarmsWay(track.gym, { ...restartCar(site, j), z: site.z }), false)
  }
})
