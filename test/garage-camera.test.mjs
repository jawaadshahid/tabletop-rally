import assert from 'node:assert/strict'
import test from 'node:test'
import { followGarageCar } from '../src/garage/garage-camera.ts'
import { garageSession } from '../src/garage/garage-physics.ts'
import { track, garageRoomCourse as course } from '../src/garage/garage-course.ts'
import { fixedStep } from '../src/driving.ts'
import { stepElimination } from '../server/elimination.ts'
import { courses } from '../src/courses.ts'

// The race celebration is idle here; only its reduced motion setting needs a browser stub.
globalThis.matchMedia ??= () => ({ matches: false })
const { roomCamera } = await import('../src/room-camera.ts')

const dt = fixedStep * 1000
const pose = sample => ({ ...course.pose(sample), z: course.heightAt(sample) })
const drive = (session, fullSpeed = false) => {
  const { car, sample } = session.state
  const target = session.course.pose(sample + 5)
  const error = Math.atan2(target.y - car.y, target.x - car.x) - car.heading
  session.tick({ left: false, right: false, brake: false, gas: fullSpeed || Math.hypot(car.vx, car.vy) < 300,
    steering: Math.max(-1, Math.min(1, 3 * Math.atan2(Math.sin(error), Math.cos(error)))) })
}

function localCamera(surface, followGarageAirborne = true) {
  let drawn, marked
  const render = roomCamera((view, cars, desk, shared, marker) => {
    drawn = { ...view }
    marked = marker
  }, { surface, followJump: true, followGarageAirborne, victoryLift: 8, useVictoryOrigin: true })
  return (car, recovery = 0, round = 1) => {
    render({ cars: [{ ...car }], desk: { cars: [{ phase: car.phase, recovery }], round } }, 0, dt, true)
    return { view: drawn, marker: marked }
  }
}

for (const [name, sample, expectedPhase] of [
  ['mower blade jump', 72, 'jump'],
  ['drawer drop', 551, 'fall'],
]) {
  test(`Garage cameras in all three modes track the ${name} until safe landing`, () => {
    const start = pose(sample)
    const session = garageSession(track, undefined, start)
    const car = session.state.car
    const speed = expectedPhase === 'jump' ? 435 : 250
    car.vx = speed * Math.cos(car.heading)
    car.vy = speed * Math.sin(car.heading)
    const render = localCamera((x, y, z) => session.world.support(x, y, z))
    const solo = { x: car.x, y: car.y, z: car.z }
    followGarageCar(solo, car, dt, true)
    assert.deepEqual(render(car).view, solo)
    const rear = { slot: 0, car: { ...pose(sample - 2), phase: 'surface' }, nextGate: 0, laps: 0 }
    const front = { slot: 1, car, nextGate: 0, laps: 0 }
    const shared = { ...rear.car, outsideTicks: [] }
    stepElimination(shared, [rear, front], courses.garage)
    assert.equal(shared.leaderSlot, 1)
    let flew = false, landed = false, heightChanged = false
    for (let i = 0; i < 240; i++) {
      const previous = { ...solo }, previousShared = { ...shared }
      drive(session, expectedPhase === 'jump')
      assert.notEqual(car.phase, 'crashed')
      followGarageCar(solo, car, dt)
      const lap = render(car)
      stepElimination(shared, [rear, front], courses.garage)
      assert.equal(shared.leaderSlot, 1, 'airborne leader remains eligible through landing')
      assert.deepEqual(lap.view, solo, 'solo and Lap Race use the same camera update')
      if (car.phase === expectedPhase) {
        flew = true
        assert.ok(Math.hypot(solo.x - previous.x, solo.y - previous.y) > 0, 'camera continues following horizontally')
        assert.ok(lap.marker, 'airborne player can still be identified')
        if (Math.abs(solo.z - previous.z) > .001) heightChanged = true
        const expectedZ = previous.z + (car.z - previous.z) * (1 - Math.exp(-dt / 130))
        assert.ok(Math.abs(solo.z - expectedZ) < 1e-6, 'camera follows actual height, not ground beneath')
        const expectedSharedZ = previousShared.z + (car.z - previousShared.z) * (1 - Math.exp(-fixedStep / .15))
        assert.ok(Math.abs(shared.z - expectedSharedZ) < 1e-6, 'shared camera follows the leader height')
      }
      if (flew && car.phase === 'landed') { landed = true; break }
    }
    assert.ok(flew && landed && heightChanged, 'actual physics flight and safe landing')
  })
}

test('Garage camera holds on a confirmed crash and snaps to a recovered car', () => {
  const car = { x: 10, y: 20, z: 30, heading: 0, vx: 20, vy: 0, phase: 'surface' }
  const solo = { x: 0, y: 0, z: 0 }
  const render = localCamera(() => ({ height: 0 }))
  followGarageCar(solo, car, dt, true)
  const before = render(car).view
  Object.assign(car, { x: 80, z: 120, phase: 'crashed' })
  followGarageCar(solo, car, dt)
  assert.deepEqual(solo, before)
  assert.deepEqual(render(car).view, before)
  assert.equal(render(car).marker, undefined)
  Object.assign(car, { x: 300, y: 400, z: 155, phase: 'surface', vx: 0 })
  followGarageCar(solo, car, dt, true)
  assert.deepEqual(render(car, 1).view, solo)
  assert.deepEqual(solo, { x: 335, y: 400, z: 155 })
})

test('non-Garage room cameras keep the existing fall behavior', () => {
  const render = localCamera(() => ({ height: 10 }), false)
  const car = { x: 10, y: 20, z: 30, heading: 0, vx: 20, vy: 0, phase: 'surface' }
  const before = render(car).view
  Object.assign(car, { x: 80, z: 120, phase: 'fall' })
  const result = render(car)
  assert.deepEqual(result.view, before)
  assert.equal(result.marker, undefined)
})
