import assert from 'node:assert/strict'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { fixedStep } from '../src/driving.ts'
import { decodeSnapshot, encodeSnapshot } from '../src/room-protocol.ts'
import { advanceLap, portalGate } from '../server/laps.ts'
import { handleRoomAction, startRace, stepRoom } from '../server/rooms.ts'
import { stepElimination } from '../server/elimination.ts'
import { circuit, soloSurface } from '../src/desk-drop-solo-physics.ts'

function makeRoom(track,mode='laps') {
  const drivers = [{slot:0},{slot:1}]
  const room = { players:new Map(drivers.map(driver=>[driver.slot,driver])),
    round:0, phase:'practice', setup:{mode,track,revision:0,ready:[]} }
  startRace(room,0,mode)
  return {room,drivers}
}

test('the original flat routes and Desk Drop are longer than Workshop and can score a complete lap',()=>{
  for(const course of Object.values(courses).filter(course=>course.open && course.id!=='games')) {
    assert.ok(course.length > courses.workshop.length*1.25,course.id)
    const progress={nextGate:0,laps:0}
    for(let sample=12;sample<course.points.length+14;sample+=.25) {
      advanceLap(progress,course.pose(sample),course.pose(sample+.25),course)
    }
    assert.equal(progress.laps,1,course.id)
  }
})

test('the host selects the same track for the room and clears readiness',()=>{
  const {room}=makeRoom('workshop')
  room.phase='practice'
  room.setup.ready=[1]
  const revision=room.setup.revision
  handleRoomAction(room,0,1,{action:'track',track:'desk',revision})
  assert.equal(room.setup.track,'workshop')
  handleRoomAction(room,0,0,{action:'track',track:'desk',revision})
  assert.equal(room.setup.track,'desk')
  assert.deepEqual(room.setup.ready,[])
  const car = room.players.get(0).car
  assert.ok(Math.hypot(car.x - circuit.start.x, car.y - circuit.start.y) < 20)
  assert.equal(car.z, soloSurface(car.x, car.y).height)
  handleRoomAction(room, 0, 0, { action: 'mode', mode: 'elimination', revision: room.setup.revision })
  assert.equal(room.setup.track, 'desk')
  assert.equal(room.players.get(0).car, car)
  handleRoomAction(room, 0, 0, { action: 'track', track: 'workshop', revision: room.setup.revision })
  assert.equal(room.setup.track, 'workshop')
  assert.equal(room.desk, undefined)
  handleRoomAction(room, 0, 0, { action: 'track', track: 'desk', revision: room.setup.revision })
  assert.equal(room.setup.track, 'desk')
  assert.deepEqual(room.players.get(0).car, car)
})

test('Lap Race returns a car to its last safe segment without awarding progress',()=>{
  const {room,drivers}=makeRoom('dinner')
  const [driver]=drivers
  const course=courses.dinner
  driver.lastSafe=16
  Object.assign(driver.car,{x:-100,y:-100})
  stepRoom(room,room.startTick)
  assert.ok(course.locate(driver.car.x,driver.car.y).distance < 50)
  assert.equal(driver.lastSafe,16)
  assert.equal(driver.nextGate,0)
  assert.equal(driver.laps,0)
})

test('the Elimination camera prefers a car on the course to a leader far outside it',()=>{
  const course=courses.dinner
  const near=course.pose(22)
  const camera={...near,outsideTicks:[]}
  const off={slot:0,laps:1,nextGate:0,car:{x:near.x,y:near.y-650}}
  const on={slot:1,laps:0,nextGate:0,car:near}
  for(let i=1;i<Math.round(1/fixedStep);i++)assert.equal(stepElimination(camera,[off,on],course),undefined)
  assert.deepEqual(stepElimination(camera,[off,on],course).losers,[0])
})

test('Lap Race transfers a driver immediately through a pocket',()=>{
  const course=courses.pockets
  const {room,drivers}=makeRoom('pockets')
  const [driver]=drivers
  Object.assign(driver.car,course.pose(course.portal.entrance))
  driver.nextGate=portalGate(course)
  stepRoom(room,room.startTick)
  assert.ok(Math.abs(course.locate(driver.car.x,driver.car.y).sample-course.portal.exit)<3)
  assert.equal(driver.nextGate,portalGate(course))
  assert.ok(!driver.inPortal)
})

test('Elimination waits for the active field and releases cars in entry order',()=>{
  const course=courses.pockets
  const {room,drivers}=makeRoom('pockets','elimination')
  const [second,first]=drivers
  const entrance=course.pose(course.portal.entrance)
  room.elimination.x=entrance.x
  room.elimination.y=entrance.y
  Object.assign(first.car,entrance)
  Object.assign(second.car,course.pose(course.portal.entrance-2))
  first.nextGate=second.nextGate=portalGate(course)
  const tick=room.startTick
  stepRoom(room,tick)
  assert.equal(first.inPortal,true)
  assert.ok(!second.inPortal)
  assert.equal(room.portal.releaseAt,undefined)
  Object.assign(second.car,entrance)
  stepRoom(room,tick+1)
  assert.equal(second.inPortal,true)
  const release=room.portal.releaseAt
  assert.ok(release>tick)
  stepRoom(room,release)
  assert.ok(!first.inPortal)
  assert.equal(second.inPortal,true)
  stepRoom(room,room.portal.releaseAt)
  assert.ok(!second.inPortal)
  assert.equal(room.portal,undefined)
})

test('wire snapshots keep track selection and waiting drivers',()=>{
  const snapshot={time:1,round:1,players:[{slot:0,laps:0,inPortal:true,
    car:{x:1,y:2,heading:0,vx:0,vy:0}}],race:{mode:'laps',phase:'racing',
    setup:{mode:'laps',track:'pockets',revision:2,ready:[]},order:[],countdown:0,interrupted:false}}
  const decoded=decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(decoded.race.setup.track,'pockets')
  assert.equal(decoded.players[0].inPortal,true)
})
