import assert from 'node:assert/strict'
import test from 'node:test'
import { checkmateLocation, checkmateMoving, checkmateRace, checkmateSupport } from '../server/checkmate-race.ts'
import { cardCrossing, checkmateLayout as layout } from '../src/checkmate-course.ts'
import { checkmateBranch, checkmateScale } from '../src/checkmate-route.ts'
import { courses } from '../src/courses.ts'
import { encodeSnapshot, decodeSnapshot, idleControls } from '../src/room-protocol.ts'
import { startRace,stepRoom } from '../server/rooms.ts'

const course=courses.games
const cm=checkmateScale/100
const input=slot=>[{slot,controls:idleControls}]

test('the Jenga crossing and ladder ride on the authored height profiles',()=>{
  assert.equal(checkmateSupport(81*cm,-120*cm),11*cm)
  assert.equal(checkmateSupport(81*cm,-150*cm),0)
  const crest = checkmateBranch[24]
  assert.ok(Math.abs(checkmateSupport(crest.x,crest.y)-13*cm)<1e-6)
  const first = checkmateLayoutSample(layout.raceGeometry.shortcut.splitSample)
  const last = checkmateLayoutSample(layout.raceGeometry.shortcut.mergeSample)
  assert.ok(Math.hypot(checkmateBranch[0].x-first.x,checkmateBranch[0].y-first.y)<1e-7)
  assert.ok(Math.hypot(checkmateBranch.at(-1).x-last.x,checkmateBranch.at(-1).y-last.y)<1e-7)
  const projected = checkmateLocation(crest.x,crest.y,true)
  assert.equal(projected.distance,0)
  assert.ok(projected.sample>252&&projected.sample<312)
})

function checkmateLayoutSample(sample) {
  const [x,,y]=layout.raceGeometry.main[sample]
  return {x:x*checkmateScale,y:y*checkmateScale}
}

test('dominoes transfer a physical hit along the row and stay fallen after recovery',()=>{
  const race=checkmateRace(), driver=race.join(0)
  const id=checkmateMoving.findIndex(prop=>prop.group==='domino-row')
  const [x,z,y]=checkmateMoving[id].position.map(value=>value*checkmateScale)
  Object.assign(driver.car,{x:x-56,y:y+2,z,vx:255,vy:0,heading:0})
  for(let i=0;i<22;i++) race.step(input(0),false)
  for(let i=0;i<250;i++)race.step([],false)
  const row=race.propChanges().find(prop=>prop[0]===id)
  assert.ok(row && Math.abs(Math.cos(row[5])*Math.cos(row[6]))<.85)
  const next = race.propChanges().find(prop=>prop[0]===id+1)
  assert.ok(next && Math.abs(Math.cos(next[5])*Math.cos(next[6]))<.75)
  driver.recover()
  assert.deepEqual(race.propChanges().find(prop=>prop[0]===id),row)
  const raceState={mode:'laps',setup:{track:'games',mode:'laps',revision:1,ready:[]},
    phase:'racing',countdown:0,order:[],interrupted:false}
  const decoded=decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({
    time:1,round:1,players:[],race:raceState,deskProps:race.propChanges()
  }))))
  assert.equal(decoded.race.setup.track,'games')
  assert.deepEqual(decoded.deskProps,race.propChanges())
})

test('four Checkmate drivers use a shared 3D race and an off-route follower loses a life',()=>{
  const players=new Map([0,1,2,3].map(slot=>[slot,{slot}]))
  const room={players,round:0,phase:'practice',setup:{track:'games',mode:'elimination',revision:0,ready:[]}}
  startRace(room,0,'elimination')
  const [first,second,third,fourth]=players.values()
  assert.equal(new Set([...players.values()].map(({car})=>car.x+','+car.y)).size,4)
  assert.ok([...players.values()].every(({car})=>car.z===0))
  const front=course.pose(9)
  Object.assign(first.car,front)
  Object.assign(second.car,course.pose(7))
  Object.assign(third.car,course.pose(5))
  Object.assign(fourth.car,{x:front.x+620,y:front.y-610})
  for(let tick=room.startTick;tick<room.startTick+123;tick++)stepRoom(room,tick)
  assert.equal(room.lives[3],2)
  assert.ok(room.outOfRound.includes(3))
})

test('ordered Checkmate gates credit a lap and reject an early finish',()=>{
  const race=checkmateRace(), run=race.join(0)
  const cross=sample=>{
    const p=course.pose(sample,sample===348 ? -40 : 0)
    Object.assign(run.car,p,{x:p.x-Math.cos(p.heading),y:p.y-Math.sin(p.heading),vx:Math.cos(p.heading)*320,
      vy:Math.sin(p.heading)*320,z:checkmateSupport(p.x,p.y)??0,phase:'surface'})
    race.step(input(0),false)
  }
  cross(0)
  assert.equal(run.laps,0)
  for(const [index,sample] of course.gateSamples.entries()){
    cross(sample)
    assert.equal(run.gate,index+1,'missed gate '+sample)
  }
  cross(0)
  assert.equal(run.laps,1)
})

test('the alternate lane rejoins the same lap gate with continuous progress',()=>{
  const race=checkmateRace(), run=race.join(0)
  run.gate=course.gateSamples.indexOf(layout.raceGeometry.shortcut.splitSample)+1
  for(const [i,p] of checkmateBranch.entries()){
    const next=checkmateBranch[i+1]??p
    Object.assign(run.car,p,{z:checkmateSupport(p.x,p.y)??0,vx:0,vy:0,heading:Math.atan2(next.y-p.y,next.x-p.x),phase:'surface'})
    race.step(input(0),false)
    if (i===24) assert.ok(run.branch)
  }
  assert.ok(!run.branch)
  assert.ok(run.branchProgress>=checkmateBranch.length-8)
})


test('Checkmate permits off-route driving on the floor and only recovers after a fall',()=>{
  const race=checkmateRace(), run=race.join(0)
  const first=run.safe
  const openFloor={x:56*cm,y:52*cm}
  Object.assign(run.car,{...openFloor,z:0,heading:0,vx:150,vy:0})
  assert.ok(course.locate(run.car.x,run.car.y).distance>122)
  for(let i=0;i<24;i++)race.step(input(0))
  assert.ok(run.car.x>openFloor.x+20)
  assert.equal(run.recovery,0)
  assert.equal(run.car.phase,'surface')
  assert.equal(run.laps,0)

  const rejoin=course.pose(60)
  Object.assign(run.car,rejoin,{vx:0,vy:0})
  for(let i=0;i<18;i++)race.step(input(0))
  assert.ok(Math.abs(run.safe-60)<1)
  assert.notEqual(run.safe,first)
  assert.equal(run.gate,0)

  const [,right]=layout.raceGeometry.floorBoundsCm
  Object.assign(run.car,{x:right*cm-2,y:0,z:0,heading:0,vx:330,vy:0,phase:'surface'})
  race.step(input(0))
  assert.equal(run.car.phase,'fall')
  for(let i=0;i<100 && run.car.phase!=='crashed';i++)race.step(input(0))
  assert.equal(run.car.phase,'crashed')
  for(let i=0;i<60;i++)race.step(input(0))
  assert.equal(run.recovery,0)
  for(let i=0;i<15;i++)race.step(input(0))
  assert.equal(run.car.phase,'surface')
  assert.equal(run.recovery,1)
  assert.ok(Math.abs(course.locate(run.car.x,run.car.y).sample-60)<2)
  assert.equal(run.gate,0)
})

test('a Checkmate driver can leave the shortcut and keep driving on the floor',()=>{
  const race=checkmateRace(), run=race.join(0)
  run.branch=true
  const openFloor={x:56*cm,y:52*cm}
  Object.assign(run.car,{...openFloor,z:0,heading:0,vx:120,vy:0})
  race.step(input(0))
  assert.equal(run.branch,false)
  assert.equal(run.recovery,0)
  assert.ok(run.car.x>openFloor.x)
})

test('the visible centre game boxes block a straight cut across the play area',()=>{
  const boxes=layout.instances.filter(prop=>prop.asset.startsWith('Centre-game-case-'))
  assert.equal(boxes.length,8)
  assert.ok(boxes.every(box=>box.role==='fixed' && box.collider.shape==='box'))
  for(const z of [-30,-3.325,23]){
    for(const direction of [-1,1]){
      const race=checkmateRace(), run=race.join(0)
      Object.assign(run.car,{x:-direction*78*cm,y:z*cm,z:0,vx:direction*325,vy:0,
        heading:direction===1?0:Math.PI})
      for(let i=0;i<120;i++){
        race.step([{slot:0,controls:{...idleControls,gas:true}}])
        assert.ok(run.car.x*direction<-45*cm)
      }
      assert.equal(run.recovery,0)
    }
  }
})

test('the central boxes leave the marked road and its normal shoulders clear',()=>{
  const props=layout.instances.filter(prop=>prop.asset.startsWith('Centre-game-case-'))
  for(const [x,,z] of layout.raceGeometry.main){
    for(const node of props){
      const [dx,,dz]=node.position
      const [width,,depth]=node.collider.sizeCm
      const clearance=Math.hypot(Math.max(0,Math.abs(x-dx)-width/200),Math.max(0,Math.abs(z-dz)-depth/200))
      assert.ok(clearance>.17,node.name+' encroaches on the open route')
    }
  }
})


test('a side hit can fell a single domino without animating the rest of the row',()=>{
  const race=checkmateRace(), {car}=race.join(0)
  const id=checkmateMoving.findIndex(prop=>prop.group==='domino-row')
  const [x,z,y]=checkmateMoving[id].position.map(v=>v*checkmateScale)
  Object.assign(car,{x,y:y-15,z,vx:0,vy:255,heading:Math.PI/2})
  race.step(input(0),false)
  for(let i=0;i<130;i++)race.step([],false)
  const before=race.propChanges().find(row=>row[0]===id)
  assert.ok(Math.abs(before[6])>1.2)
  const neighbour=race.propChanges().find(row=>row[0]===id+1)
  assert.ok(!neighbour || Math.cos(neighbour[5])*Math.cos(neighbour[6])>.98)
  Object.assign(car,{x,y:y+33,z,vx:0,vy:-245,heading:-Math.PI/2})
  race.step(input(0),false)
  for (let i=0;i<18;i++) race.step(input(0),false)
  const after=race.propChanges().find(row=>row[0]===id)
  assert.ok(Math.abs(after[2]-before[2])>.1)
})


test('the fixed card crossing carries cars up, over and back to the floor',()=>{
  const race=checkmateRace(), {car}=race.join(0)
  const [start,,crest,end]=cardCrossing.profileCm
  const heading=Math.atan2(end[2]-start[2],end[0]-start[0])
  Object.assign(car,{x:start[0]*cm,y:start[2]*cm,z:0,vx:180*Math.cos(heading),vy:180*Math.sin(heading),heading})
  let high=0
  for(let i=0;i<260;i++){
    race.step([{slot:0,controls:{...idleControls,gas:true}}],false)
    high=Math.max(high,car.z)
    if(Math.hypot(car.x-end[0]*cm,car.y-end[2]*cm)<5)break
  }
  assert.ok(high>=crest[1]*cm-1)
  assert.ok(car.z<5)
  assert.equal(car.phase,'surface')
  assert.ok(Math.hypot(car.x-end[0]*cm,car.y-end[2]*cm)<5)
})

test('a wide line through both card gates keeps lap credit',()=>{
  for(const offset of [-70,70]){
    const race=checkmateRace(), run=race.join(0)
    run.gate=course.gateSamples.indexOf(204)
    for(const [n,sample] of [204,228].entries()){
      const p=course.pose(sample,offset)
      Object.assign(run.car,p,{x:p.x-Math.cos(p.heading),y:p.y-Math.sin(p.heading),vx:Math.cos(p.heading)*250,
        vy:Math.sin(p.heading)*250,z:checkmateSupport(p.x,p.y)??0,phase:'surface'})
      race.step(input(0),false)
      assert.equal(run.gate,course.gateSamples.indexOf(204)+n+1)
    }
  }
})

test('both loose chess pieces slide and stay on the board when struck',()=>{
  for(const asset of ['Fallen-pawn','Fallen-knight']){
    const race=checkmateRace(),{car}=race.join(0)
    const id=checkmateMoving.findIndex(prop=>prop.asset===asset)
    const [x,z,y]=checkmateMoving[id].position.map(value=>value*checkmateScale)
    Object.assign(car,{x:x-15,y:y+3,z,vx:230,vy:0,heading:0})
    race.step(input(0),false)
    for(let i=0;i<90;i++)race.step([],false)
    const row=race.propChanges().find(prop=>prop[0]===id)
    assert.ok(row && Math.hypot(row[1]-x,row[2]-y)>8)
    assert.equal(row[3],0)
    assert.equal(row[5],0)
    assert.equal(row[6],0)
  }
})
