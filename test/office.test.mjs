import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { chairAt, cradleAt, fanAt, officeCycle, shredderAt } from '../src/office/hazards.ts'
import { office, officeSession } from '../src/office/office-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }

/** Drives like a careful person: looks a little way ahead, and brakes for the tight corners. */
function drive(session, laps, seconds) {
  const { state, course } = session, { car } = state
  let time = 0
  while (state.laps < laps && time < seconds) {
    const speed = Math.hypot(car.vx, car.vy)
    const turnTo = sample => {
      const p = course.pose(sample), angle = Math.atan2(p.y - car.y, p.x - car.x) - car.heading
      return Math.atan2(Math.sin(angle), Math.cos(angle))
    }
    const bend = course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading
    const sharp = Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))), most = sharp > 1.5 ? 260 : sharp > 1 ? 330 : 435
    session.tick({ ...idle, steering: Math.max(-1, Math.min(1, turnTo(state.sample + (70 + speed * .16) / 21.8) * 2.6)), gas: speed < most, brake: speed > most + 60 })
    time += 1 / 120
  }
  return time
}

test('the home office is a preview: it is not one of the courses', () => {
  assert.ok(!('office' in courses))
})

test('the home office track file is what its generator writes', () => {
  const file = new URL('../src/assets/office/office-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [new URL('../art/office/build-office.mjs', import.meta.url).pathname])
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('the home office lap is 60 to 80% of the Garage Shed, and starts on the desk', () => {
  const { points, start, unitsPerMetre } = office.track
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % points.length][0], p[1] - points[(i + 1) % points.length][1]), 0) / unitsPerMetre
  assert.ok(length > .6 * 53 && length < .8 * 53, length + ' m')
  const { state, course } = officeSession()
  assert.ok(Math.abs(state.car.z - start.z) < 1)
  assert.ok(Math.abs(course.pose(course.finishSample).z - start.z) < 1)
})

test('laps of the home office count whenever they are started, with the hazards running', () => {
  for (const wait of [0, 3, 7, 12]) {
    const session = officeSession()
    for (let i = 0; i < wait * 120; i++) session.tick(idle)
    const time = drive(session, 2, 200)
    assert.equal(session.state.laps, 2, `after ${time.toFixed(0)} s, waiting ${wait} s: ${session.state.missed ?? session.state.sample}`)
    assert.ok(session.state.last > 40 && session.state.last < 80, 'lap of ' + session.state.last)
  }
})

test('going over the edge of the desk is a crash, and the car comes back on it', () => {
  const session = officeSession(), { car } = session.state
  let crashed = false
  for (let i = 0; i < 120 * 8 && !(crashed && car.phase === 'surface'); i++) {
    session.tick({ ...idle, gas: !crashed })
    crashed ||= car.phase === 'crashed'
  }
  assert.ok(crashed)
  assert.ok(Math.abs(car.z - office.track.start.z) < 1)
})

test('the fans leave a parked car on the desk', () => {
  const session = officeSession(), { car } = session.state
  session.startAt(.148)
  for (let i = 0; i < 5 * 120; i++) session.tick(idle)
  assert.equal(car.phase, 'surface')
  assert.ok(Math.abs(car.z - office.track.points[130][2]) < 2)
})

test('every hazard is back where it started when the clock is', () => {
  const { cradle, chair } = office.hazards
  assert.ok(Math.abs(cradleAt(cradle, 0).x - cradleAt(cradle, officeCycle).x) < 1e-6)
  const [from, to] = [0, officeCycle].map(time => chairAt(chair, time))
  assert.ok(Math.hypot(from.wheels[0].x - to.wheels[0].x, from.wheels[0].y - to.wheels[0].y) < 1e-6)
  assert.deepEqual(fanAt({ time: 0, turbo: 0, pressed: false }), fanAt({ time: officeCycle, turbo: 0, pressed: false }))
  assert.deepEqual(shredderAt(0), shredderAt(officeCycle))
})
