import assert from 'node:assert/strict'
import test from 'node:test'
import { breakPanels, checkmateLayout, checkmateSurface, cm, kitInstances, snapshotProps } from '../src/checkmate-course.ts'
import { checkmateRace } from '../src/checkmate-race.ts'
import { courses } from '../src/courses.ts'
import { fixedStep } from '../src/driving.ts'
import { idleControls } from '../src/room-protocol.ts'
import { startRace, stepRoom } from '../server/rooms.ts'

const gas={...idleControls,gas:true}
const input=(controls=idleControls)=>[{slot:0,controls}]
const course=courses.games

function aimAt(sample,distance){
  let index=Math.floor(sample),fraction=sample-index
  for(;;){
    const a=course.points[index%course.points.length],b=course.points[(index+1)%course.points.length]
    const length=Math.hypot(b.x-a.x,b.y-a.y)
    const remaining=length*(1-fraction)
    if(distance<=remaining)return course.pose(index+fraction+distance/length)
    distance-=remaining
    index++;fraction=0
  }
}

test('a complete driving lap takes both card jumps and drives through the maze',()=>{
  const race=checkmateRace(()=>0),run=race.join(0)
  const takeoffs=new Set()
  let onMazeFloor=false
  let nudgedLanding=false
  let ticks=0
  const boards=new Set()
  for(;ticks<5500&&!run.laps;ticks++){
    const {car}=run,{sample}=course.locate(car.x,car.y)
    const speed=Math.hypot(car.vx,car.vy)
    const target=aimAt(sample,9+speed*.23)
    const desired=Math.atan2(target.y-car.y,target.x-car.x)
    const normalize=angle=>Math.atan2(Math.sin(angle),Math.cos(angle))
    const error=normalize(desired-car.heading)
    const bend=Math.abs(normalize(target.heading-desired))
    const limit=Math.max(62,385-205*bend-205*Math.abs(error))
    race.step(input({...idleControls,gas:speed<limit,brake:speed>limit+15,steering:Math.max(-1,Math.min(1,2.8*error))}))
    if(car.phase==='jump')for(const launch of run.launches)takeoffs.add(launch)
    if(!nudgedLanding && run.launches.has('jump-1-launch') && car.phase==='jump'){
      car.vx-=cm(14)
      nudgedLanding=true
    }
    const surface=checkmateSurface(car.x,car.y)
    if(car.phase==='surface'){
      if(surface?.item.asset==='chessboard')boards.add(surface.item.id)
      if(surface?.item.id==='maze-floor')onMazeFloor=true
    }
  }
  assert.deepEqual([...takeoffs],['jump-1-launch','jump-2-launch'])
  assert.ok(onMazeFloor)
  assert.ok(nudgedLanding)
  assert.equal(run.laps,1)
  assert.equal(run.recovery,0)
  assert.deepEqual([...boards],['board-opening','board'])
  assert.ok(ticks*fixedStep>=18&&ticks*fixedStep<=22,`Lap took ${ticks*fixedStep}s`)
})

test('room walls hold a wide car on the floor without despawning it',()=>{
  for(const [x,y,heading] of [[306,260,0],[-57,260,Math.PI],[115,13,-Math.PI/2],[115,279,Math.PI/2]]){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run.car,{x:cm(x),y:cm(y),heading,z:0,vx:250*Math.cos(heading),vy:250*Math.sin(heading)})
    for(let i=0;i<200;i++)race.step(input(gas),false)
    assert.equal(run.car.phase,'surface')
    assert.equal(run.recovery,0)
    assert.equal(checkmateSurface(run.car.x,run.car.y)?.item.id,'floor')
    assert.ok(run.car.x>cm(-69)&&run.car.x<cm(317)&&run.car.y>cm(1.5)&&run.car.y<cm(290.5))
  }
})

test('a missed maze entry cannot take a car underneath the tray',()=>{
  const race=checkmateRace(),run=race.join(0)
  Object.assign(run.car,{x:cm(209),y:cm(219),z:0,heading:Math.PI,vx:-260})
  for(let i=0;i<160;i++)race.step(input(gas),false)
  assert.ok(run.car.x>cm(190))
  assert.equal(run.car.phase,'surface')
  assert.equal(run.car.z,0)
})

test('a car can run wide across open tabletop and rejoin without a forced reset or gate credit',()=>{
  const race=checkmateRace(),run=race.join(0)
  const car=run.car
  Object.assign(car,{x:cm(78),y:cm(106),heading:0,vx:180})
  for(let i=0;i<170;i++)race.step(input(gas))
  assert.equal(car.phase,'surface')
  assert.ok(car.x>cm(135))
  assert.ok(course.locate(car.x,car.y).distance>cm(18))
  assert.equal(run.recovery,0)
  assert.equal(run.gate,0)
  Object.assign(car,{x:cm(184),y:cm(124),vx:0,vy:0,heading:Math.PI/2})
  for(let i=0;i<20;i++)race.step(input(gas))
  assert.equal(car.phase,'surface')
  assert.equal(run.recovery,0)
  assert.equal(run.gate,0)
})

test('weak bridge tiles drop and the protected centre stays driveable',()=>{
  const race=checkmateRace(()=>0), run=race.join(0)
  const panel=breakPanels[0]
  const [left,top,right,bottom]=panel.boundsCm
  Object.assign(run.car,{x:cm((left+right)/2),y:cm((top+bottom)/2),z:cm(4)})
  for(let i=0;i<60;i++)race.step(input(),false)
  assert.equal(run.car.phase,'crashed')
  assert.deepEqual(race.propChanges().filter(row=>row.length===1).map(row=>snapshotProps[row[0]].id),panel.tiles)
  const second=race.join(1)
  Object.assign(second.car,{x:cm(checkmateLayout.bridge.deckBoundsCm[0]+7),y:cm(39),z:cm(4),heading:0,vx:200})
  for(let i=0;i<65;i++)race.step([{slot:1,controls:gas}],false)
  assert.ok(second.car.x>cm(checkmateLayout.bridge.deckBoundsCm[0]+23))
  assert.equal(second.car.z,cm(4))
})

test('a maze hole despawns even if forward momentum carries the car past it',()=>{
  const race=checkmateRace(),run=race.join(0)
  Object.assign(run.car,{x:cm(180),y:cm(231.5),z:cm(3.3),heading:-Math.PI/2,vx:0,vy:-180})
  for(let i=0;i<70;i++)race.step(input(),false)
  assert.equal(run.car.phase,'crashed')
})

test('a room selecting Checkmate Chase uses the same 3D course and grid',()=>{
  const players=new Map([0,1].map(slot=>[slot,{slot}]))
  const room={players,round:0,setup:{track:'games',mode:'elimination',revision:0,ready:[]}}
  startRace(room,0,'elimination')
  assert.equal(room.desk.driver(0).car,players.get(0).car)
  assert.equal(room.elimination.z,0)
  assert.ok(players.get(0).car.x<players.get(1).car.x)
  for(let tick=room.startTick;tick<room.startTick+150;tick++)stepRoom(room,tick)
  assert.equal(room.phase,'racing')
  assert.ok(room.players.get(0).car.z!==undefined)
})


test('both card shortcuts clear an interior wall and rejoin on the maze floor',()=>{
  for(const hop of checkmateLayout.maze.hops){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run.car,{x:cm(hop.x+11),y:cm(hop.z),z:cm(3.3),heading:Math.PI,vx:-110})
    let crest=0
    for(let i=0;i<110&&run.car.x>cm(hop.x-9);i++){
      race.step(input(gas))
      crest=Math.max(crest,run.car.z)
    }
    assert.ok(run.car.x<=cm(hop.x-9),hop.id)
    assert.ok(crest>cm(5.7),hop.id)
    assert.equal(run.car.z,cm(3.3))
    assert.equal(run.recovery,0)
  }
})

test('a wide Checkmate follower can remain visible without losing a life',()=>{
  const players=new Map([0,1].map(slot=>[slot,{slot}]))
  const room={players,round:0,setup:{track:'games',mode:'elimination',revision:0,ready:[]}}
  startRace(room,0,'elimination')
  const leader=players.get(0), follower=players.get(1)
  for(const [player,x,y] of [[leader,71,131],[follower,111,102]]){
    Object.assign(player.car,{x:cm(x),y:cm(y),z:0,vx:0,vy:0,phase:'surface'})
  }
  Object.assign(room.elimination,{x:leader.car.x,y:leader.car.y,z:0})
  assert.ok(course.locate(follower.car.x,follower.car.y).distance>course.widthAt(40)+76)
  for(let tick=room.startTick;tick<room.startTick+150;tick++)stepRoom(room,tick)
  assert.equal(room.phase,'racing')
  assert.deepEqual(room.lives,[3,3])
})

test('missing a card ramp prompts a return before the lap ends, and rejoining earns the gate',()=>{
  const race=checkmateRace(),run=race.join(0)
  const jump=checkmateLayout.jumps[1]
  run.gate=course.gateSamples.indexOf(course.gateSamples[3])
  Object.assign(run.car,{x:cm(jump.x-24),y:cm(jump.exitZ-4),z:0,vx:0,vy:180,heading:Math.PI/2})
  for(let i=0;i<23;i++)race.step(input(gas))
  assert.equal(run.gate,3)
  assert.equal(run.hint,'Return to card jump 2.')
  assert.equal(run.recovery,0)
  Object.assign(run.car,{x:cm(jump.x+6),y:cm(jump.z-2),z:0,vx:0,vy:170,heading:Math.PI/2})
  for(let i=0;i<160&&run.gate===3;i++)race.step(input(gas))
  assert.equal(run.gate,4)
  assert.equal(run.recovery,0)
})

test('chessboard checkers physically hold their position when hit',()=>{
  const race=checkmateRace(),run=race.join(0)
  const checker=kitInstances.find(item=>item.id==='checker-1')
  assert.ok(checker)
  Object.assign(run.car,{x:checker.x,y:checker.y-21,z:cm(1.2),vx:0,vy:130,heading:Math.PI/2})
  for(let i=0;i<26;i++)race.step(input(gas))
  assert.ok(run.car.y<checker.y-14)
  assert.equal(run.recovery,0)
})
