import assert from 'node:assert/strict'
import test from 'node:test'
import { courses, listedCourses } from '../src/courses.ts'
import { decodeSnapshot, encodeSnapshot } from '../src/room-protocol.ts'
import { handleRoomAction, startRace, stepRoom } from '../server/rooms.ts'

function makeRoom(track,mode='laps') {
  const drivers = [{slot:0},{slot:1}]
  const room = { players:new Map(drivers.map(driver=>[driver.slot,driver])),
    round:0, phase:'practice', setup:{mode,track,revision:0,ready:[]} }
  startRace(room,0,mode)
  return {room,drivers}
}
test('only the PlayCanvas tracks can be selected, and the picker leaves out the one still being tried',()=>{
  assert.deepEqual(Object.keys(courses), ['desk','games','garage','bathroom','nursery'])
  assert.deepEqual(listedCourses.map(course => course.id), ['desk','games','garage','bathroom'])
  const {room}=makeRoom('desk')
  room.phase='practice'
  const revision = room.setup.revision
  for(const track of ['workshop','garden','pockets','dinner','beach','__proto__']){
    handleRoomAction(room,0,0,{ action:'track', track, revision })
    assert.equal(room.setup.track,'desk')
    assert.equal(room.setup.revision,revision)
  }
})

test('the host selects the same track for the room and clears readiness',()=>{
  const {room}=makeRoom('games')
  room.phase='practice'
  room.setup.ready=[1]
  const revision=room.setup.revision
  handleRoomAction(room,0,1,{action:'track',track:'desk',revision})
  assert.equal(room.setup.track,'games')
  handleRoomAction(room,0,0,{action:'track',track:'desk',revision})
  assert.equal(room.setup.track,'desk')
  assert.deepEqual(room.setup.ready,[])
  const car = room.players.get(0).car
  assert.ok(Math.hypot(car.x - courses.desk.start.x, car.y - courses.desk.start.y) < 20)
  assert.ok(Math.abs(car.z - courses.desk.start.z) < 1)
  handleRoomAction(room, 0, 0, { action: 'mode', mode: 'elimination', revision: room.setup.revision })
  assert.equal(room.setup.track, 'desk')
  assert.equal(room.players.get(0).car, car)
  handleRoomAction(room, 0, 0, { action: 'track', track: 'games', revision: room.setup.revision })
  assert.equal(room.setup.track, 'games')
  assert.equal(room.desk.driver(0).car,room.players.get(0).car)
  handleRoomAction(room, 0, 0, { action: 'track', track: 'desk', revision: room.setup.revision })
  assert.equal(room.setup.track, 'desk')
  assert.deepEqual(room.players.get(0).car, car)
})
for (const track of Object.keys(courses)) test(track+' survives a room wire round trip',()=>{
  const snapshot={time:50,round:1,players:[],race:{mode:'laps',phase:'practice',
    setup:{mode:'laps',track,revision:2,ready:[]},order:[],countdown:0,interrupted:false}}
  const decoded=decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(decoded.race.setup.track ?? 'desk',track)
})

for (const mode of ['laps', 'elimination']) test('the gym hazards keep going in ' + mode + ' while every driver stands still', () => {
  const { room } = makeRoom('garage', mode)
  for (let i = 0; i < 240; i++) stepRoom(room, room.startTick + i)
  assert.equal(room.phase, 'racing')
  assert.ok(Math.abs(room.desk.garageState().gym - 2) < .01)
})

test('Garage Shed elimination loses a life on a crash and restarts the field together', () => {
  const { room, drivers } = makeRoom('garage', 'elimination')
  const lives = room.lives[1]
  const round = room.round
  drivers[1].car.phase = 'crashed'
  stepRoom(room, room.startTick)
  assert.equal(room.lives[1], lives - 1)
  assert.equal(room.round, round + 1)
  assert.equal(room.phase, 'countdown')
  assert.equal(room.roundWinner, 0)
  assert.ok(drivers.every(p => p.car.phase === 'surface'))
  assert.ok(Math.hypot(drivers[0].car.x - drivers[1].car.x, drivers[0].car.y - drivers[1].car.y) >= 30)
  stepRoom(room, room.startTick)
  assert.equal(room.phase, 'racing')
})
