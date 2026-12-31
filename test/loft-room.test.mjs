import { advance, tilt, traverse, tapes } from "../src/loft/hazards.ts"
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { attachRooms, stepRoom, startRace, addComputerDrivers } from '../server/rooms.ts'
import { LoftRoom } from '../server/loft-room.ts'
import { decodeSnapshot, idleControls } from '../src/room-protocol.ts'
import { LoftRace } from '../src/loft/race.ts'
import { firstSection, span } from '../src/loft/route.ts'
import { carOverlap } from '../src/car-bounds.ts'

function next(socket, match) {
  return new Promise(resolve => {
    const read = data => {
      const wire = JSON.parse(data)
      const msg = wire.s ? decodeSnapshot(wire) : wire
      if (!match(msg)) return
      socket.off('message',read)
      resolve(msg)
    }
    socket.on('message',read)
  })
}

test('Loft rooms reject lap setup and resume with the same seed, hazards and slots', {timeout:15000}, async t=>{
  const server = createServer()
  const close = attachRooms(server,()=>new LoftRoom())
  t.after(()=>{close();server.close()})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url = 'ws://127.0.0.1:'+server.address().port+'/rally-room?room=0123456789abcdef&preview=loft'
  const host = new WebSocket(url,'a'.repeat(32))
  await next(host,m=>m.slot===0)
  const guest = new WebSocket(url,'b'.repeat(32))
  const lobby = await next(guest,m=>m.loft && m.players.length===2)
  const revision = lobby.race.setup.revision
  host.send(JSON.stringify({revision,action:'mode',mode:'laps'}))
  guest.send(JSON.stringify({revision,action:'ready',ready:true}))
  const ready = await next(host,m=>m.race?.setup.ready.includes(1))
  assert.equal(ready.race.setup.mode,'elimination')
  host.send(JSON.stringify({revision,action:'start'}))
  const start = await next(host,m=>m.race?.phase==='countdown')
  const other = await next(guest,m=>m.race?.phase==='countdown')
  assert.deepEqual(start.loft,other.loft)
  const resumed = new WebSocket(url,'b'.repeat(32))
  await next(resumed,m=>m.slot===1)
  const running = await next(resumed,m=>m.race?.phase==='racing')
  assert.equal(running.loft.seed,start.loft.seed)
  resumed.send(JSON.stringify({round:running.round,controls:{...idleControls,gas:true},steeringProbe:17}))
  const moving = await next(host,m=>m.players?.some(p=>p.slot===1 && p.car.vx>0))
  assert.equal(moving.players.find(p=>p.slot===1).appliedSteeringProbe,17)
})

test('production server has no Loft endpoint without the development factory',async t=>{
  const server = createServer()
  const close = attachRooms(server)
  t.after(()=>{close();server.close()})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const peer = new WebSocket('ws://127.0.0.1:'+server.address().port+'/rally-room?room=0123456789abcdef&preview=loft')
  await assert.rejects(once(peer,'open'),/403/)
})

test('a vertical overtake outranks greater X, with clear rotated grids throughout the turn',()=>{
  const i = firstSection(2,'rafters')
  const race = new LoftRace(2,i)
  const start = i*span
  const {sign,path} = race.road.at(start)
  for (let d=0;d<path.length;d+=10) {
    const {x,y} = path.pose(d)
    race.restart(start+x,y)
    for (const {car,slot} of race.drivers) {
      const before = {...car}
      assert.ok(race.constrain(car))
      assert.deepEqual(car,before)
      for (const b of race.drivers.slice(slot+1)) assert.ok(!carOverlap(car,b.car))
    }
  }
  race.restart(start+375,250*sign)
  const [a,b] = race.drivers
  Object.assign(a.car,{x:start+410,y:200*sign})
  Object.assign(b.car,{x:start+355,y:310*sign})
  assert.equal(race.drive([a,b],()=>idleControls),b)
})

test('the room AI drives the open path and room rounds keep their seed and retire old sections',()=>{
  const loft = new LoftRoom()
  const i = firstSection(2,'rafters')
  loft.race = new LoftRace(2,i)
  const drivers = loft.race.drivers.map(d=>({...d,ai:{seed:1+d.slot,pace:.95}}))
  for (let j=0;j<900;j++) {
    const field = loft.race.drivers.filter(d=>d.active)
    const controls = drivers.map(p=>loft.computer(p,drivers.map(d=>d.car)))
    loft.race.drive(field,s=>controls[s])
  }
  assert.ok(drivers.every(d=>d.car.x>(i+1)*span))
  const room = {loft,players:new Map(),setup:{mode:'elimination',revision:0,ready:[]},round:0}
  room.players.set(0,{slot:0,controls:idleControls,car:loft.join(0).car,inputExpires:0})
  addComputerDrivers(room,3,11)
  startRace(room,0,'elimination')
  const seed = loft.race.road.seed
  for (let tick=1;tick<6000 && room.phase!=='finished';tick++) {
    stepRoom(room,tick)
    assert.equal(loft.race.road.active.size,3)
    assert.equal(loft.race.road.seed,seed)
  }
  assert.equal(room.phase,'finished')
  assert.equal(room.lives[0],0)
  assert.ok(room.round>=3)
  assert.ok(room.elimination.x>100)
})

test('VHS propagates from the struck tape and a room snapshot preserves the cascade',()=>{
  const room = new LoftRoom()
  const index = firstSection(4,'tapes')
  room.race = new LoftRace(4,index)
  const p = room.race.road.at(index*span)
  const car = {x:p.start+tapes[3],y:p.sign*43,vx:400,vy:0}
  traverse(p,car,car.x)
  assert.ok(car.vx<400)
  for (let i=0;i<25;i++) advance(p,i/120)
  assert.equal(tilt(p,3),1)
  assert.ok(tilt(p,2)>0 && tilt(p,2)<1)
  assert.equal(tilt(p,5),0)
  assert.deepEqual(room.snapshot().tapes,[[index,p.cascade,3]])
  car.y = -p.sign*70
  car.vx = 400
  traverse(p,car,car.x)
  assert.equal(car.vx,400)
  assert.equal(room.race.road.at(index*span).trigger,3)
})

test('fixed practice preserves the starting obstacle, layout and AI seeds through renewals',()=>{
  const make=()=>{
    const loft=new LoftRoom({seed:4,section:'rafters'})
    const room={loft,players:new Map([[0,{slot:0,name:'Host',car:loft.join(0).car}]]),setup:{mode:'elimination',revision:0,ready:[]}}
    addComputerDrivers(room,3)
    return {loft,room}
  }
  const a=make(),b=make()
  assert.deepEqual([...a.room.players.values()].map(p=>p.ai),[...b.room.players.values()].map(p=>p.ai))
  const start=a.loft.race.camera.x
  assert.equal(a.loft.race.road.at(start).id,'rafters')
  a.loft.race.restart(start+100)
  a.loft.renew()
  assert.equal(a.loft.race.road.seed,4)
  assert.equal(a.loft.race.camera.x,start)
})

test('a dev server honours the fixed seed only in a new private Loft practice room', {timeout:10000},async t=>{
  const server=createServer(), close=attachRooms(server,practice=>new LoftRoom(practice))
  t.after(()=>{close();server.close()})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const url='ws://127.0.0.1:'+server.address().port+'/rally-room?room=0123456789abcdef&preview=loft&cpu=3'
  const host=new WebSocket(url+'&loftPractice=1&seed=4&section=rafters','c'.repeat(32))
  await next(host,m=>m.slot===0)
  const lobby=await next(host,m=>m.loft && m.players.length===4)
  assert.equal(lobby.loft.seed,4)
  const guest=new WebSocket(url+'&loftPractice=1&seed=7','d'.repeat(32))
  const [code]=await once(guest,'close');assert.equal(code,4001)
  host.send(JSON.stringify({revision:lobby.race.setup.revision,action:'start'}))
  const start=await next(host,m=>m.race?.phase==='countdown')
  assert.equal(start.loft.seed,4)
  assert.equal(Math.floor(start.race.camera.x/span),firstSection(4,'rafters'))
  const resumed=new WebSocket(url+'&loftPractice=1&seed=7','c'.repeat(32))
  await next(resumed,m=>m.slot===0)
  const again=await next(resumed,m=>m.loft)
  assert.equal(again.loft.seed,4)
})
