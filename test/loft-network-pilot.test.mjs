import test from 'node:test'
import assert from 'node:assert/strict'
import { LoftNetworkPilot } from '../src/loft/network-pilot.ts'
import { LoftRace } from '../src/loft/race.ts'
import { firstSection, span } from '../src/loft/route.ts'
import { idleControls } from '../src/room-protocol.ts'
import { fixedStep } from '../src/driving.ts'

const state=(race,phase='racing')=>({slot:0,snapshot:{round:race.round,time:race.time*1000,
  loft:{seed:race.road.seed,time:race.time,boards:[],vertical:[]},
  players:race.drivers.map(d=>({slot:d.slot,car:{...d.car},computer:d.slot!==0})),
  race:{phase,lives:race.drivers.map(d=>d.lives),outOfRound:race.drivers.filter(d=>!d.active).map(d=>d.slot)}}})

function start() {return new LoftRace(4,firstSection(4,'rafters'))}

test('network pilot only drives an active host and limits control sampling, pausing on old snapshots',()=>{
  const driver=new LoftNetworkPilot(),race=start()
  const lobby=state(race,'practice')
  assert.equal(driver.sample(lobby,0),undefined)
  const racing=state(race)
  const input=driver.sample(racing,10)
  assert.equal(input.gas,true)
  assert.ok(Number.isFinite(input.steering))
  assert.equal(driver.sample(racing,25),undefined)
  assert.ok(driver.sample(racing,50))
  assert.deepEqual(driver.sample(racing,611),idleControls)
  assert.equal(driver.sample(racing,700),undefined)
  assert.ok(driver.sample(state(race),710))
  assert.deepEqual(driver.sample({...state(race),reconnecting:true},720),idleControls)
  assert.ok(driver.sample(state(race),800))
  assert.deepEqual(driver.sample(state(race),810,true),idleControls)
  assert.equal(driver.sample({...state(race),slot:1},820),undefined)
  assert.ok(driver.sample(state(race),850))
  race.drivers[0].active=false
  assert.deepEqual(driver.sample(state(race),860),idleControls)
  assert.equal(driver.sample(state(race,'finished'),900),undefined)
  race.drivers[0].active=true;race.round++
  assert.ok(driver.sample(state(race),910))
})

// Deterministic transport model: a 50 ms server snapshot cadence, one-way
// artificial RTT split and an ordered spike every twentieth snapshot. This is
// a driving-policy regression, not a physical-device or WebSocket benchmark.
function simulate(rtt,jitter) {
  const race=start(),pilot=new LoftNetworkPilot(),dt=fixedStep*1000
  race.countdown=0
  const startX=race.camera.x
  let inbound=[],outbound=[],lastReceive=0,snapshots=0,update,control=idleControls
  let maxX=startX,commands=0
  for(let tick=0;tick<120*90 && race.winner===undefined;tick++) {
    const now=tick*dt
    if(tick%6===0) {
      const phase=race.pause>0?'countdown':race.countdown>0?'countdown':'racing'
      const arrival=Math.max(lastReceive,now+rtt/2+(++snapshots%20===0?jitter:0))
      lastReceive=arrival;inbound.push({arrival,update:state(race,phase)})
    }
    while(inbound[0]?.arrival<=now) update=inbound.shift().update
    while(outbound[0]?.arrival<=now) control=outbound.shift().control
    if(tick%2===0 && update) {
      const input=pilot.sample(update,now)
      if(input) {outbound.push({arrival:now+rtt/2,control:input});commands++}
    }
    race.tick(control)
    maxX=Math.max(maxX,race.drivers[0].car.x)
  }
  return {distance:maxX-startX,commands}
}
for(const [rtt,jitter] of [[0,0],[80,0],[80,30]]) test(`automated host progresses through at least ten sections at ${rtt} ms / ${jitter} ms spike`,()=>{
  const result=simulate(rtt,jitter)
  assert.ok(result.commands>10)
  assert.ok(result.distance>10*span,JSON.stringify(result))
})
