import assert from 'node:assert/strict'
import test from 'node:test'
import { bobble, onStuds, studSounds } from '../src/nursery/bricks.ts'
import { nursery } from '../src/nursery/nursery-course.ts'

const { studs } = nursery.hazards, area = studs[0]
const middle = { x: (area.x0 + area.x1) / 2, y: (area.y0 + area.y1) / 2, z: 40, phase: 'surface' }
/** A car driven straight this way over studs, as each picture at 60 a second shows it. */
const drive = (heading, speed, frames = 60) => Array.from({ length: frames }, (_, i) => {
  const vx = speed * Math.cos(heading), vy = speed * Math.sin(heading)
  return { ...middle, heading, vx, vy, x: middle.x - 150 + vx * i / 60, y: middle.y + vy * i / 60 }
})
const spread = values => Math.max(...values) - Math.min(...values)

test('a car is on studs only with its wheels on the bricks', () => {
  assert.ok(onStuds(studs, middle))
  assert.ok(!onStuds(studs, { ...middle, phase: 'jump' }))
  assert.ok(!onStuds(studs, { ...middle, z: 0 }), 'on the floor below')
  assert.ok(!onStuds(studs, { ...middle, x: area.x0 - 5000 }))
})

test('studs bobble a car slightly whichever way it drives, and one that stands is flat', () => {
  for (let k = 0; k < 24; k++) {
    const shown = drive(k * Math.PI / 12, 380).map(bobble)
    const [up, pitch, roll] = ['up', 'pitch', 'roll'].map(part => spread(shown.map(s => s[part])))
    // From the camera a unit is about a pixel; the car's nose is 19 units from its middle.
    assert.ok(up + pitch * 19 > .8, `${k}: enough to see: ${up} and ${pitch}`)
    assert.ok(shown.every(s => s.up >= 0 && s.up <= 2.2 && Math.abs(s.pitch) < .06 && Math.abs(s.roll) < .065), `${k}: slight`)
    assert.ok(pitch > .035, `${k}: rocks nose to tail: ${pitch}`)
    // On a few diagonals the wheels on both sides rise nearly together; along the roads they never do.
    if (k % 6 === 0) assert.ok(roll > .02, `${k}: leans: ${roll}`)
  }
  const still = bobble({ ...middle, heading: 1, vx: 0, vy: 0 })
  assert.ok(Object.values(still).every(v => Math.abs(v) === 0))
})

test('wheels clack on studs, faster at speed, and not in the air, wrecked or standing', () => {
  const clacks = cars => {
    let heard = 0
    const play = studSounds(studs, (id, on) => { if (on && id.startsWith('clack')) heard++ })
    cars.forEach(car => play(0, car, car))
    return heard
  }
  const slow = clacks(drive(0, 120)), fast = clacks(drive(0, 380))
  assert.ok(slow >= 3 && slow <= 6, 'slow: ' + slow)
  assert.ok(fast >= 13 && fast <= 17, 'fast: ' + fast)
  assert.equal(clacks(drive(0, 0)), 0)
  assert.equal(clacks(drive(0, 380).map(car => ({ ...car, phase: 'jump' }))), 0)
  assert.equal(clacks(drive(0, 380).map(car => ({ ...car, wreck: {} }))), 0)
})
