import assert from 'node:assert/strict'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { decodeSnapshot, encodeSnapshot } from '../src/room-protocol.ts'
import { handleRoomAction, startRace, stepRoom } from '../server/rooms.ts'
import { circuit, soloSurface } from '../src/desk-drop-solo-physics.ts'

function makeRoom(track,mode='laps') {
  const drivers = [{slot:0},{slot:1}]
  const room = { players:new Map(drivers.map(driver=>[driver.slot,driver])),
    round:0, phase:'practice', setup:{mode,track,revision:0,ready:[]} }
  startRace(room,0,mode)
  return {room,drivers}
}
test('only the two PlayCanvas tracks can be selected',()=>{
  assert.deepEqual(Object.keys(courses), ['desk','games'])
  const {room}=makeRoom('desk')
  room.phase='practice'
  const revision = room.setup.revision
  for(const track of ['workshop','garden','garage','pockets','dinner','beach','__proto__']){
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
  assert.ok(Math.hypot(car.x - circuit.start.x, car.y - circuit.start.y) < 20)
  assert.equal(car.z, soloSurface(car.x, car.y).height)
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
