import { advance, traverse, broken } from '../src/loft/hazards.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Loft, section, span, firstSection, sectionCount } from '../src/loft/route.ts'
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
    if (i%sectionCount === 0) assert.equal(new Set(Array.from({length:sectionCount},(_,j) => section(42,i+j).kind)).size, sectionCount)
  }
  road.stream(0)
  assert.deepEqual(road.at(0),start)
  assert.notDeepEqual(section(1,1),section(2,1))
})

test('four-car grids clear the boxes and drops even at crossing lips', () => {
  for (let seed = 0; seed < 8; seed++) {
    const race = new LoftRace(seed)
    for (let x = 0; x < span * sectionCount; x += 25) {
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
  for (let i = 0; i < sectionCount; i++) {
    const race = new LoftRace(2,i)
    race.countdown = 0
    const ticks = 540 + Math.ceil(((section(2,i).path?.length ?? span) - span) * 120 / 330)
    for (let j = 0; j < ticks; j++) race.tick()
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
    if (safe) assert.equal(car.z,race.road.at(car.x).entryHeight)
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
  for (let i=0;i<broken*120+1;i++) advance(part,i/120)
  assert.equal(traverse(part,car,car.x),false)
  car.y *= -1
  assert.ok(traverse(part,car,car.x))
})

test('missing planks force a lane change, with a safe side at each opening', () => {
  const p = section(2,firstSection(2,'gaps'))
  for (const {x,side} of p.boards) {
    const car = {x:p.start+x,y:side*50}
    assert.equal(traverse(p,car,car.x),false)
    car.y *= -1
    assert.ok(traverse(p,car,car.x))
  }
  assert.equal(p.boards[0].side,-p.boards[1].side)
})

test('a slow car can cross the padded bypass at the cost of speed', () => {
  const p = section(2,firstSection(2,'bypass'))
  const car = {x:p.start+550,y:p.sign*50,vx:180}
  assert.ok(traverse(p,car,car.x-1))
  assert.ok(car.vx<180)
  car.y *= -1
  assert.equal(traverse(p,car,car.x-1),false)
})

test('packing slows a car and a moving roll deflects it', () => {
  const packing = section(2,firstSection(2,'packing'))
  const car = {x:packing.start+420,y:54,vx:400,vy:0}
  traverse(packing,car,car.x)
  assert.ok(car.vx<400)
  const rolls = section(2,firstSection(2,'rollers'))
  advance(rolls,.5)
  const roll = rolls.rollers[0]
  assert.notEqual(roll.y,0)
  car.x = rolls.start+roll.x-20
  car.y = roll.y+10
  traverse(rolls,car,car.x)
  assert.ok(car.vy>0)
})

test('different seeds shuffle hazards, with the same density and no adjacent hazards', () => {
  const orders = new Set()
  const hazards = new Set(['joists','jump','hatch','rollers','boards','gaps','bypass','lamps','tapes','insulation','loft-fork','hatch-bridge'])
  for (let seed=0; seed<100; seed++) {
    const ids = Array.from({length:sectionCount*2},(_,i) => section(seed,i).id)
    assert.equal(ids.filter(id => hazards.has(id)).length,sectionCount)
    for (let i=1; i<ids.length; i++) assert.ok(!hazards.has(ids[i]) || !hazards.has(ids[i-1]))
    orders.add(ids.slice(0,sectionCount).filter(id => hazards.has(id)).join(','))
  }
  assert.ok(orders.size >= 95)
})

test('mirrored chicanes sweep across both sides and preserve progress',()=>{
  for (const seed of [1,4]) {
    const road = new Loft(seed)
    const start = firstSection(seed,'chicane')*span
    road.stream(start)
    const {path,sign} = road.at(start)
    assert.ok(path.pose(path.length*.32).y*sign>85)
    assert.ok(path.pose(path.length*.68).y*sign< -85)
    for (let d=0;d<path.length;d+=25) {
      const pos = path.pose(d)
      assert.ok(Math.abs(road.progress({x:start+pos.x,y:pos.y})-start-span*d/path.length)<.01)
    }
  }
})

test('lamps deflect a hit but leave the opposite edge clear',()=>{
  const p = section(2,firstSection(2,'lamps'))
  for (let t=0;t<2;t+=.05) {
    advance(p,t)
    for (const lamp of p.lamps) {
      const car = {x:p.start+lamp.x,y:-lamp.side*75,vx:350,vy:0}
      traverse(p,car,car.x)
      assert.equal(car.vx,350)
      car.y = lamp.y
      traverse(p,car,car.x)
      assert.ok(car.vx<350 && Math.abs(car.vy)>0 && Math.abs(car.y)<90)
    }
  }
})

test('the inside insulation costs speed while the outside line stays fast',()=>{
  for (const seed of [1,4]) {
    const p = section(seed,firstSection(seed,'insulation'))
    const car = {x:p.start+600,y:p.sign*180,vx:400,vy:0}
    traverse(p,car,car.x)
    assert.equal(car.vx,400)
    car.y = p.sign*96
    traverse(p,car,car.x)
    assert.ok(car.vx<400)
  }
})
