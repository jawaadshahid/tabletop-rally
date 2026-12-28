import { advance, traverse, broken } from '../src/loft/hazards.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Loft, section, span, firstSection } from '../src/loft/route.ts'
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
    if (i%20 === 0) assert.equal(new Set(Array.from({length:20},(_,j) => section(42,i+j).kind)).size, 12)
  }
  road.stream(0)
  assert.deepEqual(road.at(0),start)
  assert.notDeepEqual(section(1,1),section(2,1))
})

test('four-car grids clear the boxes and drops even at crossing lips', () => {
  for (let seed = 0; seed < 8; seed++) {
    const race = new LoftRace(seed)
    for (let x = 0; x < span * 20; x += 25) {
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
  const start = span * firstSection(2,"joists")
  race.road.stream(start)
  race.restart(start+200)
  race.countdown = 0
  const gap = race.road.at(start).gap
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

test('every section can be approached from a standing grid with all four pilots', () => {
  for (let i = 0; i < 20; i++) {
    const race = new LoftRace(2,i)
    race.countdown = 0
    for (let j = 0; j < 540; j++) race.tick()
    for (const d of race.drivers) {
      assert.ok(d.active && d.car.x > (i+1)*span, section(2,i).id)
    }
  }
})

test('a fast car clears the storage jump and a slow car falls short', () => {
  for (const speed of [180,400,540]) {
    const start = firstSection(2,'jump')
    const race = new LoftRace(2,start)
    const car = race.drivers[0].car
    car.x = start*span+500
    car.vx = speed
    let safe = true
    let peak = 0
    while (safe && car.x < start*span+1100) {
      const before = car.x
      car.x += speed/120
      safe = race.constrain(car,before)
      peak = Math.max(car.z,peak)
    }
    assert.ok(peak>68)
    assert.equal(safe,speed>180)
    if (safe) assert.equal(car.z,0)
  }
})

test('the hatch has two clear lanes and the tunnel has three', () => {
  for (const id of ['hatch','tunnel']) {
    const start = firstSection(2,id)
    const race = new LoftRace(2,start)
    for (const y of [-100,0,100]) {
      const car = {x:start*span+600,y,vx:0,vy:0,heading:0}
      assert.equal(race.constrain(car),id==='tunnel'||y!==0)
      assert.equal(car.y,y)
    }
  }
})

test('a board waits before breaking and leaves the opposite lane intact', () => {
  const part = section(42,firstSection(42,'boards'))
  const board = part.boards[0]
  const car = {x:part.start+board.x,y:board.side*40}
  assert.ok(traverse(part,car,car.x))
  for (let i=0;i<broken*120+1;i++) advance(part,[],i/120)
  assert.equal(traverse(part,car,car.x),false)
  car.y *= -1
  assert.ok(traverse(part,car,car.x))
})

test('opposing weights balance the plank and a single load changes the slope and speed', () => {
  const part = section(42,firstSection(42,'seesaw'))
  const left = {x:part.start+450,vx:300}
  const right = {x:part.start+750}
  advance(part,[left,right],0)
  assert.equal(part.tilt,0)
  for (let i=0;i<60;i++) advance(part,[left],i/120)
  assert.ok(part.tilt>0 && part.tilt<=.19)
  traverse(part,left,left.x)
  assert.ok(left.vx<300)
})

test('packing slows a car and a moving roll deflects it', () => {
  const packing = section(2,firstSection(2,'packing'))
  const car = {x:packing.start+420,y:54,vx:400,vy:0}
  traverse(packing,car,car.x)
  assert.ok(car.vx<400)
  const rolls = section(2,firstSection(2,'rollers'))
  advance(rolls,[],.5)
  const roll = rolls.rollers[0]
  assert.notEqual(roll.y,0)
  car.x = rolls.start+roll.x-20
  car.y = roll.y+10
  traverse(rolls,car,car.x)
  assert.ok(car.vy>0)
})
