import assert from 'node:assert/strict'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { deskCrashed, deskGrounded, deskScale, deskSurface } from '../src/desk-drop.ts'
import { fixedStep, stepCar } from '../src/driving.ts'
import { decodeSnapshot, encodeSnapshot, idleControls, spawnForSlot } from '../src/room-protocol.ts'
import { startRace, stepRoom } from '../server/rooms.ts'
import { restartSite, restartCar } from '../server/laps.ts'
import { decks, looseDeskProps, ramp, soloCar } from '../src/desk-drop-solo-physics.ts'
import { deskRace } from '../server/desk-drop-race.ts'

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

test('a short jump falls below the furniture and Lap Race returns to the ramp approach',()=>{
  const [driver,other]=[{slot:0},{slot:1}]
  const room={players:new Map([[0,driver],[1,other]]),setup:{mode:'laps',track:'desk',revision:0,ready:[]},round:0}
  startRace(room,0,'laps')
  const x = (ramp.x0 + ramp.x1) / 2
  Object.assign(driver.car, soloCar(x, ramp.y1 - 1, Math.PI / 2, 80))
  const falling = driver.car
  for (let i = 0; i < Math.round(2 / fixedStep) && driver.car === falling; i++) stepRoom(room, room.startTick + i)
  assert.notEqual(driver.car, falling)
  assert.equal(driver.laps,0)
  assert.equal(driver.nextGate,0)
  assert.equal(driver.car.z, decks[1].height)
  assert.equal(driver.car.x, x)
  assert.ok(driver.car.y < ramp.y0 - 120)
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

test('the room broadcasts prop movement and removal through car recovery', () => {
  const race = deskRace()
  const driver = race.join(0)
  const other = race.join(1)
  const id = looseDeskProps.findIndex(p => p.asset === 'Eraser')
  const eraser = looseDeskProps[id]
  Object.assign(driver.car, soloCar(eraser.x, eraser.y - 26, Math.PI / 2, 400))
  const inputs = [{ slot: 0, controls: idleControls }, { slot: 1, controls: idleControls }]
  const snapshot = () => decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({
    time: 50, round: 1, deskProps: race.propChanges(),
    players: [driver, other].map(({ car, laps, recovery }, slot) =>
      ({ slot, car, laps, desk: { recovery, phase: car.phase, pitch: car.pitch, roll: car.roll } })),
    race: { mode: 'laps', setup: { mode: 'laps', track: 'desk', revision: 1, ready: [] },
      phase: 'racing', countdown: 0, order: [], interrupted: false },
  }))))
  for (let i = 0; i < 10; i++) race.step(inputs)
  const moved = snapshot().deskProps.find(row => row[0] === id)
  assert.equal(moved.length, 4)
  assert.notDeepEqual(moved.slice(1), [eraser.x, eraser.y, eraser.height])
  driver.recover()
  assert.deepEqual(snapshot().deskProps.find(row => row[0] === id), moved)
  for (let i = 0; i < 200; i++) race.step(inputs)
  const removed = snapshot()
  assert.deepEqual(removed.deskProps.find(row => row[0] === id), [id])
  assert.equal(removed.players[0].desk.recovery, 1)
  assert.deepEqual(deskRace().propChanges(), [])
})
