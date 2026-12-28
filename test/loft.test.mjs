import test from 'node:test'
import assert from 'node:assert/strict'
import { Loft, section, span } from '../src/loft/route.ts'
import { LoftRace } from '../src/loft/race.ts'
import { carOverlap } from '../src/car-bounds.ts'

test('loft sections regenerate identically, meet at the seams and stay bounded', () => {
  const road = new Loft(42)
  const start = road.at(0)
  for (let i = 0; i < 1024; i++) {
    road.stream(i * span)
    assert.equal(road.active.size, 3)
    const part = road.at(i * span)
    assert.equal(part.line.at(-1), road.at((i+1)*span).line[0])
    assert.notEqual(part.kind, road.at((i+1)*span).kind)
    if (i%4 === 0) assert.equal(new Set([0,1,2,3].map(j => section(42,i+j).kind)).size, 4)
  }
  road.stream(0)
  assert.deepEqual(road.at(0),start)
  assert.notDeepEqual(section(1,1),section(2,1))
})

test('four-car grids clear the boxes and drops even at crossing lips', () => {
  for (let seed = 0; seed < 8; seed++) {
    const race = new LoftRace(seed)
    for (let x = 0; x < span * 4; x += 25) {
      race.restart(x)
      for (const {car,slot} of race.drivers) {
        const before = {...car}
        assert.ok(race.constrain(car))
        assert.deepEqual(car,before)
        for (const other of race.drivers.slice(slot+1)) assert.ok(!carOverlap(car,other.car))
      }
    }
  }
})

test('a joist fall removes one life, and a wall deflects a car', () => {
  const race = new LoftRace(2)
  const wall = race.road.at(0).walls[0]
  const car = race.drivers[0].car
  Object.assign(car,{x:wall.x,y:-100,vy:-100})
  race.constrain(car)
  assert.ok(car.vy > 0)
  race.restart(span+300)
  race.countdown = 0
  const gap = race.road.at(span).gap
  Object.assign(race.drivers[0].car,{x:gap.left+20,y:gap.y+gap.half+1})
  race.tick()
  race.tick()
  assert.equal(race.drivers[0].active,false)
  assert.equal(race.drivers[0].lives,2)
})

test('four pilots finish elimination and carry progress between rounds', () => {
  for (const seed of [0,2,42]) {
    const race = new LoftRace(seed)
    for (let i = 0; i < 20000 && race.winner === undefined; i++) {
      const round = race.round
      const x = race.camera.x
      race.tick()
      if (race.round !== round) assert.ok(Math.abs(race.camera.x - x) < span)
    }
    assert.ok(race.winner !== undefined)
    assert.equal(race.drivers.filter(d => d.lives > 0).length,1)
    assert.ok(race.camera.x > 10 * span)
  }
})
