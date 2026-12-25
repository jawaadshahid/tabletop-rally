import test from 'node:test'
import assert from 'node:assert/strict'
import track from '../src/assets/garage/garage-track.json' with { type: 'json' }
import { garageCar, garageWorld, stepGarageCar, worn } from '../src/garage/garage-physics.ts'
import { paintedTyres } from '../src/garage/paint-tracks.ts'

const floor = { height: 0, grip: 1, kind: 'floor', gx: 0, gy: 0 }
const washer = { jet: { x: 0, y: 0, z0: -1, z1: 1, halfX: 20, halfY: 30 } }

test('after leaving a spill oil slides most, water is intermediate and paint drags', () => {
  function drive(kind) {
    const world = garageWorld(track)
    world.solidsNear = () => []
    world.washer = washer
    if (kind === 'water') world.water.clock = 1
    world.support = () => kind === 'spill' || kind === 'oil' ? { ...floor, kind, paint: [1,0,0] } : floor
    const car = garageCar(world, 0, 0, 0)
    world.support = () => floor
    world.water.clock = Infinity
    car.vx = 300
    for (let i = 0; i < 24; i++) stepGarageCar(world, car, { gas: true, steering: .6 })
    if (kind) assert.ok(car.tyres.every(t => t.kind === kind && t.amount < 1))
    return { turn: Math.atan2(car.vy, car.vx), speed: Math.hypot(car.vx, car.vy) }
  }
  const dry = drive(), oil = drive('oil'), water = drive('water'), paint = drive('spill')
  assert.ok(oil.turn < water.turn && water.turn < paint.turn && paint.turn < dry.turn)
  assert.ok(paint.speed < dry.speed)
})

test('washer prints wear out at the same distance as grip recovers', () => {
  const roll = paintedTyres(() => floor, washer)
  const prints = []
  for (let x = 0; x < 1900; x += 10) {
    if (roll({ x, y: 0, z: 0, heading: 0, phase: 'surface' }, { clock: 1 }).length) prints.push(x)
  }
  assert.ok(prints.at(-1) > 1650 && prints.at(-1) < 1720)
  assert.equal(worn(1, 1700), 0)
  assert.equal(worn(1, 0), 1)
})
