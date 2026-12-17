import assert from 'node:assert/strict'
import test from 'node:test'
import { breakPanels, checkmateSurface, cm, snapshotProps } from '../src/checkmate-course.ts'
import { checkmateRace } from '../src/checkmate-race.ts'
import { courses } from '../src/courses.ts'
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
  for(let i=0;i<5500&&!run.laps;i++){
    const {car}=run,{sample}=course.locate(car.x,car.y)
    const speed=Math.hypot(car.vx,car.vy)
    const target=aimAt(sample,9+speed*.10)
    const desired=Math.atan2(target.y-car.y,target.x-car.x)
    const normalize=angle=>Math.atan2(Math.sin(angle),Math.cos(angle))
    const error=normalize(desired-car.heading)
    const bend=Math.abs(normalize(target.heading-desired))
    const limit=Math.max(62,215-125*bend-130*Math.abs(error))
    race.step(input({...idleControls,gas:speed<limit,brake:speed>limit+15,steering:Math.max(-1,Math.min(1,2.8*error))}))
    if(car.phase==='jump')for(const launch of run.launches)takeoffs.add(launch)
    if(checkmateSurface(car.x,car.y)?.item.id==='maze-floor'&&car.phase==='surface')onMazeFloor=true
  }
  assert.deepEqual([...takeoffs],['jump-1-launch','jump-2-launch'])
  assert.ok(onMazeFloor)
  assert.equal(run.laps,1)
  assert.equal(run.recovery,0)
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
  Object.assign(second.car,{x:cm(118),y:cm(39),z:cm(4),heading:0,vx:200})
  for(let i=0;i<65;i++)race.step([{slot:1,controls:gas}],false)
  assert.ok(second.car.x>cm(140))
  assert.equal(second.car.z,cm(4))
})

test('a maze hole despawns even if forward momentum carries the car past it',()=>{
  const race=checkmateRace(),run=race.join(0)
  Object.assign(run.car,{x:cm(148),y:cm(136),z:cm(3.3),heading:-Math.PI/2,vx:0,vy:-180})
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


test('the optional card hop clears the interior maze wall and rejoins inside the tray',()=>{
  const race=checkmateRace(),run=race.join(0)
  Object.assign(run.car,{x:cm(123),y:cm(132.7),z:cm(3.3),heading:Math.PI,vx:-110})
  let crest=0
  for(let i=0;i<95&&run.car.x>cm(104);i++){
    race.step(input(gas))
    crest=Math.max(crest,run.car.z)
  }
  assert.ok(run.car.x<=cm(104))
  assert.ok(crest>cm(5.7))
  assert.equal(run.car.z,cm(3.3))
  assert.equal(run.recovery,0)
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
