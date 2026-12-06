import assert from 'node:assert/strict'
import test from 'node:test'
import { circuit, decks, soloCar, soloSession, soloSurface, stepSoloCar } from '../src/desk-drop-solo-physics.ts'
import { roadHalfWidth } from '../src/track.ts'

const angle = value => Math.atan2(Math.sin(value), Math.cos(value))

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

test('a driving lap uses all four desks, all three rulers and the gap jump', () => {
  const run = soloSession()
  const seenDecks = new Set()
  let onRuler = false
  let rulerCrossings = 0
  let tookOff = false
  let landedAfterJump = false
  assert.equal(circuit.widthAt(0), roadHalfWidth)
  for (let i = 0; i < 5800 && run.laps === 0; i++) {
    const car = run.car
    const support = soloSurface(car.x, car.y)
    const sample = circuit.locate(car.x, car.y).sample
    const speed = Math.hypot(car.vx, car.vy)
    const target = lookAhead(sample, 25 + speed * .12)
    const desired = Math.atan2(target.y - car.y, target.x - car.x)
    const error = angle(desired - car.heading)
    const curve = Math.abs(angle(target.heading - desired))
    const speedLimit = sample >= 23.1 && sample < 26.5 ? 435
      : sample > 22.4 && sample < 23.1 ? 235
      : Math.max(130, 345 - 145 * curve - 180 * Math.abs(error))
    if (support?.kind === 'bridge' && !onRuler) rulerCrossings++
    onRuler = support?.kind === 'bridge'
    if (support?.kind === 'desk') {
      const deck = decks.find(d => car.x >= d.x0 && car.x <= d.x1 && car.y >= d.y0 && car.y <= d.y1)
      if (deck && car.z === deck.height) seenDecks.add(deck.id)
    }
    if (car.phase === 'jump') tookOff = true
    if (tookOff && car.phase === 'landed') landedAfterJump = true
    assert.notEqual(car.phase, 'crashed')
    run.tick({ gas: speed < speedLimit, brake: speed > speedLimit + 28, left: error < -.025, right: error > .025 })
  }
  assert.equal(run.laps, 1)
  assert.equal(run.best, run.last)
  assert.ok(run.best > 25 && run.best < 48)
  assert.deepEqual([...seenDecks], ['A', 'B', 'C', 'D'])
  assert.equal(rulerCrossings, 3)
  assert.ok(landedAfterJump)
})

test('an edge fall drops to the floor and respawns without adding lap progress', () => {
  const deck = decks[0]
  const car = soloCar(deck.x0 + 2, deck.y0 + 45, Math.PI, 200)
  const coast = { gas: false, brake: false, left: false, right: false }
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
