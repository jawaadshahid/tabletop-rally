import assert from 'node:assert/strict'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { deskCrashed, deskGrounded, deskScale, deskSurface } from '../src/desk-drop.ts'
import { fixedStep, stepCar } from '../src/driving.ts'
import { decodeSnapshot, encodeSnapshot, idleControls, spawnForSlot } from '../src/room-protocol.ts'
import { startRace, stepRoom } from '../server/rooms.ts'
import { restartSite, restartCar } from '../server/laps.ts'

const desk=courses.desk
const car=(x,y,vy)=>({x:x*deskScale,y:y*deskScale,z:deskSurface(x*deskScale,y*deskScale)?.height,
  heading:Math.PI/2,vx:0,vy})

test('Desk Drop keeps four grids on the tabletop and has three solid ruler crossings',()=>{
  for(let slot=0;slot<4;slot++)assert.ok(deskGrounded(spawnForSlot(slot,'desk'),true))
  assert.ok(deskSurface(0,-52*deskScale))
  assert.ok(deskSurface(10*deskScale,48*deskScale))
  assert.ok(deskSurface(-99*deskScale,11*deskScale))
  assert.equal(deskSurface(82*deskScale,-3*deskScale),undefined)
  assert.equal(desk.boost,undefined)
})

test('a speed-carrying jump crosses the gap and lands on the sorting table',()=>{
  const driver=car(82,-31,370)
  let airborne=false,landed=false
  for(let i=0;i<160;i++){
    stepCar(driver,{...idleControls,gas:true},desk)
    if(!deskGrounded(driver))airborne=true
    if(airborne&&deskGrounded(driver)&&driver.y>=5*deskScale){landed=true;break}
  }
  assert.ok(airborne)
  assert.ok(landed)
  assert.ok(driver.y<34*deskScale)
  assert.ok(driver.z<51*deskScale)
})

test('a short jump falls below the furniture and Lap Race returns to the safe segment',()=>{
  const [driver,other]=[{slot:0},{slot:1}]
  const room={players:new Map([[0,driver],[1,other]]),setup:{mode:'laps',track:'desk',revision:0,ready:[]},round:0}
  startRace(room,0,'laps')
  const safe=driver.lastSafe
  driver.car=car(82,-12.08,48)
  for(let i=0;i<Math.round(.95/fixedStep);i++)stepRoom(room,room.startTick+i)
  assert.equal(driver.lastSafe,safe)
  assert.equal(driver.laps,0)
  assert.equal(driver.nextGate,0)
  assert.ok(deskGrounded(driver.car,true))
})

test('a completed fall costs a life in Elimination',()=>{
  const [driver,other]=[{slot:0},{slot:1}]
  const room={players:new Map([[0,driver],[1,other]]),setup:{mode:'elimination',track:'desk',revision:0,ready:[]},round:0}
  startRace(room,0,'elimination')
  driver.car={...car(82,-3,0),z:16*deskScale,vz:-200}
  assert.ok(deskCrashed(driver.car))
  stepRoom(room,room.startTick)
  assert.deepEqual(room.lives,[2,3])
  assert.equal(room.phase,'countdown')
})

test('restart grids avoid ramps and keep four cars supported',()=>{
  const site=restartSite({x:82*deskScale,y:-12*deskScale},4,desk)
  for(let slot=0;slot<4;slot++)assert.ok(deskGrounded(restartCar(site,slot),true))
})

test('wire snapshots preserve jump heights without changing flat-car tuples',()=>{
  const player={slot:0,laps:0,car:car(82,-3,410)}
  player.car.z=322
  const setup={mode:'laps',track:'desk',revision:1,ready:[]}
  const snapshot={time:50,round:1,players:[player],race:{mode:'laps',setup,
    phase:'racing',countdown:0,order:[],interrupted:false}}
  const restored=decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(restored.players[0].car.z,322)
  assert.equal(restored.players[0].appliedSteeringProbe,undefined)
})
