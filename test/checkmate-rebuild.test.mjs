import assert from 'node:assert/strict'
import test from 'node:test'
import { breakPanels, checkmateLayout, checkmateSurface, cm, kitInstances, localPoint, mazeTraps, snapshotProps } from '../src/checkmate-course.ts'
import { checkmateRace, selectBridgePanels } from '../src/checkmate-race.ts'
import { courses } from '../src/courses.ts'
import { fixedStep } from '../src/driving.ts'
import { bodyOverlap, carHalfLength } from '../src/car-bounds.ts'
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
    const target=aimAt(sample,9+speed*.30)
    const desired=Math.atan2(target.y-car.y,target.x-car.x)
    const normalize=angle=>Math.atan2(Math.sin(angle),Math.cos(angle))
    const error=normalize(desired-car.heading)
    const bend=Math.abs(normalize(target.heading-desired))
    const limit=Math.max(62,450-145*bend-145*Math.abs(error))
    race.step(input({...idleControls,gas:speed<limit,brake:speed>limit+15,steering:Math.max(-1,Math.min(1,2.8*error))}))
    if(car.phase==='jump')for(const launch of run.launches)takeoffs.add(launch)
    if(!nudgedLanding && run.launches.has('jump-1-launch') && car.phase==='jump'){
      car.vx-=cm(14)
      nudgedLanding=true
    }
    const surface=checkmateSurface(car.x,car.y)
    if(car.phase==='surface'){
      if(surface?.item.asset.startsWith('chessboard'))boards.add(surface.item.id)
      if(surface?.item.id==='maze-floor')onMazeFloor=true
    }
  }
  assert.deepEqual([...takeoffs],['jump-1-launch','jump-2-launch','maze-launch'])
  assert.ok(onMazeFloor)
  assert.ok(nudgedLanding)
  assert.equal(run.laps,1)
  assert.equal(run.recovery,0)
  assert.deepEqual([...boards],['board-first','board-opening','board'])
  assert.ok(ticks*fixedStep>=18&&ticks*fixedStep<=29,`Lap took ${ticks*fixedStep}s`)
})

test('ground-level cars cannot enter either exposed side of the three chessboards',()=>{
  const boards=kitInstances.filter(item=>item.asset.startsWith('chessboard'))
  assert.equal(boards.length,3)
  for(const board of boards)for(const side of [-1,1]){
    const race=checkmateRace(),{car}=race.join(0)
    const heading=Math.PI/2-board.yaw+(side===1?Math.PI:0)
    const dx=Math.cos(heading),dy=Math.sin(heading)
    const edge=cm(board.shape.lengthCm/2)
    Object.assign(car,{x:board.x-dx*(edge+cm(7)),y:board.y-dy*(edge+cm(7)),
      heading,z:0,vx:dx*410,vy:dy*410})
    assert.equal(checkmateSurface(car.x,car.y).item.id,'floor')
    for(let i=0;i<60;i++){
      race.step(input(gas),false)
      const distance=side*localPoint(board,car.x,car.y).y
      assert.ok(distance>=edge+carHalfLength-.001,board.id)
      assert.equal(car.z,0)
    }
  }
})

test('contact from another driver cannot push a car underneath the raised board',()=>{
  const board=kitInstances.find(item=>item.id==='board')
  const race=checkmateRace(),heading=Math.PI/2-board.yaw
  const edge=cm(board.shape.lengthCm/2)
  const cars=[0,1].map(slot=>{
    const {car}=race.join(slot)
    const distance=edge+carHalfLength+slot*carHalfLength*2
    const speed=slot*430
    return Object.assign(car,{x:board.x-Math.cos(heading)*distance,y:board.y-Math.sin(heading)*distance,
      z:0,heading,vx:speed*Math.cos(heading),vy:speed*Math.sin(heading)})
  })
  for(let i=0;i<30;i++){
    race.step([{slot:0,controls:idleControls},{slot:1,controls:gas}],false)
    assert.ok(-localPoint(board,cars[0].x,cars[0].y).y>=edge+carHalfLength-.001)
    assert.equal(cars[0].z,0)
  }
})

test('chessboard exit counts the full ramp and near misses but rejects reverse passes and wide bypasses',()=>{
  const ramp=kitInstances.find(item=>item.id==='board-out')
  const heading=-Math.PI/2-ramp.yaw
  const dx=Math.cos(heading),dy=Math.sin(heading)
  function cross(offset,reverse=false){
    const race=checkmateRace(),run=race.join(0)
    const along=reverse?7:-10
    const x=ramp.x+cm(along*dx-offset*dy),y=ramp.y+cm(along*dy+offset*dx)
    const speed=reverse?-250:250
    Object.assign(run.car,{x,y,z:checkmateSurface(x,y).height,heading:heading+(reverse?Math.PI:0),
      vx:speed*dx,vy:speed*dy})
    let usedRamp=false
    for(let i=0;i<45;i++){
      race.step(input(gas),false)
      if(checkmateSurface(run.car.x,run.car.y)?.item.id===ramp.id)usedRamp=true
    }
    return {gate:run.gate,usedRamp}
  }
  for(const offset of [-14.4,-12,-10,0,10,12,14.4]){
    assert.deepEqual(cross(offset),{gate:1,usedRamp:true},String(offset))
  }
  assert.deepEqual(cross(0,true),{gate:0,usedRamp:true})
  assert.deepEqual(cross(-18),{gate:1,usedRamp:false})
  assert.deepEqual(cross(-24),{gate:0,usedRamp:false})
})

test('wide bridge, card jump and finish crossings retain Checkmate lap credit',()=>{
  for(const gate of [1,2,3,6]){
    const race=checkmateRace(),run=race.join(0)
    const sample=course.gateSamples[gate]??course.finishSample
    const {x,y,heading}=course.pose(sample,cm(gate===1?13:16))
    run.gate=gate
    run.started=true
    run.crossedBridge=true
    run.launches.add('jump-1-launch')
    run.launches.add('jump-2-launch')
    const dx=Math.cos(heading),dy=Math.sin(heading)
    Object.assign(run.car,{x:x-dx,y:y-dy,z:0,heading,vx:250*dx,vy:250*dy})
    race.step(input(gas),false)
    assert.equal(run.gate,(gate+1)%7,String(gate))
    assert.equal(run.laps,gate===6?1:0)
  }
})

test('cars hugging either card stack launch instead of driving alongside the first ramp',()=>{
  const jump=checkmateLayout.jumps[0]
  for(const side of [-1,1])for(const offset of [13,14,15]){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run.car,{x:cm(jump.x+side*offset),y:cm(jump.z-6),z:0,heading:Math.PI/2,vy:260})
    for(let i=0;i<65;i++)race.step(input(gas),false)
    assert.ok(run.launches.has('jump-1-launch'),`offset ${side*offset}`)
  }
})

test('both sides of each card jump stop airborne cars at the lip and landing',()=>{
  for(const jump of checkmateLayout.jumps)for(const side of [-1,1]){
    for(const offset of [jump.length,31]){
      const race=checkmateRace(),{car}=race.join(0)
      // Send a wide car toward the boxes near the peak of a fast launch.
      Object.assign(car,{phase:'jump',x:cm(jump.x+side*10),y:cm(jump.z+offset),
        z:cm(9),vx:cm(45)*side,vy:0,vz:0,heading:Math.PI/2})
      for(let i=0;i<18;i++)race.step(input(),false)
      const label=jump.id+' side '+side+' at '+offset
      assert.equal(car.phase,'jump',label)
      assert.ok(side*car.vx<=0,label)
      assert.ok(side*(car.x-cm(jump.x))<cm(15),label)
    }
  }
})

test('room walls hold a wide car on the floor without despawning it',()=>{
  for(const [x,y,heading] of [[306,260,0],[-160,267,Math.PI],[140,13,-Math.PI/2],[160,279,Math.PI/2]]){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run.car,{x:cm(x),y:cm(y),heading,z:0,vx:250*Math.cos(heading),vy:250*Math.sin(heading)})
    for(let i=0;i<200;i++)race.step(input(gas),false)
    assert.equal(run.car.phase,'surface')
    assert.equal(run.recovery,0)
    assert.equal(checkmateSurface(run.car.x,run.car.y)?.item.id,'floor')
    assert.ok(run.car.x>cm(-175)&&run.car.x<cm(317)&&run.car.y>cm(1.5)&&run.car.y<cm(290.5))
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

test('card jumps block low approaches from the sides and the high face',()=>{
  const jump=checkmateLayout.jumps[0]
  const centerY=jump.z+jump.length/2
  const approaches=[
    {x:jump.x-jump.width/2-.5,y:centerY,heading:0,axis:'x',limit:jump.x-jump.width/2,side:-1},
    {x:jump.x+jump.width/2+.5,y:centerY,heading:Math.PI,axis:'x',limit:jump.x+jump.width/2,side:1},
    {x:jump.x,y:jump.z+jump.length+8,heading:-Math.PI/2,axis:'y',limit:jump.z+jump.length,side:1},
  ]
  for(const {x,y,heading,axis,limit,side} of approaches){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run.car,{x:cm(x),y:cm(y),z:0,heading,vx:180*Math.cos(heading),vy:180*Math.sin(heading)})
    for(let i=0;i<90;i++){
      race.step(input(gas),false)
      assert.ok(side*(run.car[axis]-cm(limit))>=0)
      assert.equal(run.car.z,0)
    }
    assert.equal(run.launches.size,0)
  }
})

test('loose dice and dominoes react to car hits and keep their new positions through recovery',()=>{
  for(const id of ['return-die','return-domino']){
    const item=kitInstances.find(prop=>prop.id===id)
    const index=snapshotProps.indexOf(item)
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run.car,{x:item.x,y:item.y+cm(7),z:0,heading:-Math.PI/2,vx:0,vy:-135})
    for(let i=0;i<24;i++)race.step(input(gas),false)
    const change=race.propChanges().find(row=>row[0]===index)
    assert.ok(change?.length===5,id)
    assert.ok(change[2]<item.y,id)
    run.recover()
    assert.deepEqual(race.propChanges().find(row=>row[0]===index),change)
  }
})

test('freestanding props have clearance from each other on their starting surfaces',()=>{
  const props=kitInstances.flatMap(item=>{
    const {shape}=item
    if(!['fixed','movable'].includes(item.role)||item.id.startsWith('wall-')||item.id==='maze-base'||!shape)return []
    const scale=item.collider?[1,1,1]:item.scale??[1,1,1]
    const size=shape.type==='box'?shape.sizeCm:shape.type==='cylinder'?[shape.radiusCm*2,shape.heightCm,shape.radiusCm*2]:
      shape.type==='capsule'?[shape.radiusCm*2,shape.radiusCm*2,shape.lengthCm]:null
    if(!size)return []
    const [w,height,l]=size.map((value,i)=>cm(value*scale[i]))
    const z=item.z-(shape.type==='capsule'?cm(shape.radiusCm):0)
    return [{...item,z,width:w/2,length:l/2,height,heading:Math.PI/2-item.yaw}]
  })
  for(const [index,a] of props.entries())for(const b of props.slice(index+1)){
    if(a.z+a.height<=b.z||b.z+b.height<=a.z)continue
    const overlap=bodyOverlap(a,a.length,a.width,b,b.length,b.width)
    assert.ok(!overlap||overlap.depth<cm(.015),`${a.id} overlaps ${b.id}`)
  }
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

test('the centre bridge panel always drops and a clear lane remains beside it',()=>{
  const race=checkmateRace(()=>0), run=race.join(0)
  const panel=breakPanels.find(candidate=>candidate.guaranteed)
  const [left,top,right,bottom]=panel.boundsCm
  assert.ok(top<39&&bottom>39)
  Object.assign(run.car,{x:cm((left+right)/2),y:cm((top+bottom)/2),z:cm(4)})
  for(let i=0;i<60;i++)race.step(input(),false)
  assert.equal(run.car.phase,'crashed')
  assert.ok(run.car.z>0)
  assert.ok(panel.contains(run.car.x,run.car.y))
  assert.deepEqual(race.propChanges().filter(row=>row.length===1).map(row=>snapshotProps[row[0]].id),panel.tiles)
  const second=race.join(1)
  Object.assign(second.car,{x:cm(left-6),y:cm(43.3),z:cm(4),heading:0,vx:200})
  for(let i=0;i<65;i++)race.step([{slot:1,controls:gas}],false)
  assert.ok(second.car.x>cm(right))
  assert.equal(second.car.z,cm(4))
})

test('first-lap bridge falls return to permanent timber even with a stale grid save',()=>{
  const weak=selectBridgePanels(()=>0)
  for(const panel of weak){
    const race=checkmateRace(()=>0),run=race.join(0)
    const [left,top,right,bottom]=panel.boundsCm
    Object.assign(run,{gate:1,started:true})
    Object.assign(run.car,{x:cm((left+right)/2),y:cm((top+bottom)/2),z:cm(4),heading:0})
    for(let tick=0;tick<160;tick++)race.step(input())
    assert.equal(run.recovery,1)
    assert.equal(run.gate,1)
    assert.equal(run.laps,0)
    assert.ok(run.started)
    assert.equal(run.car.z,cm(4))
    assert.ok(run.car.x<cm(left)&&run.car.x>cm(left-10))
    assert.ok(!weak.some(p=>p.contains(run.car.x,run.car.y)))
    for(let tick=0;tick<130&&run.car.x<=cm(right);tick++)race.step(input(gas))
    assert.ok(run.car.x>cm(right))
    assert.ok(!run.hole)
  }
})

test('bridge recovery finds another lane when the first return spot is occupied',()=>{
  const race=checkmateRace(()=>0),run=race.join(0)
  Object.assign(run,{gate:1,started:true})
  Object.assign(run.car,{x:cm(175),y:cm(39),z:cm(4),heading:0})
  const other=race.join(1).car
  Object.assign(other,{x:cm(165),y:cm(42.75),z:cm(4),heading:0})
  for(let i=0;i<160;i++)race.step(input())
  assert.equal(run.recovery,1)
  assert.equal(run.car.z,cm(4))
  assert.ok(run.car.x>cm(155)&&run.car.x<cm(169))
  assert.equal(bodyOverlap(run.car,19,10,other,19,10),undefined)
})

test('maze trap recovery stays on the tray behind each hole and preserves lap progress',()=>{
  for(const hole of mazeTraps){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run,{gate:5,laps:1,started:true})
    Object.assign(run.car,{x:hole.x,y:hole.y,z:hole.lip,heading:Math.PI})
    for(let tick=0;tick<160;tick++)race.step(input())
    assert.equal(run.recovery,1)
    assert.equal(run.gate,5)
    assert.equal(run.laps,1)
    assert.equal(checkmateSurface(run.car.x,run.car.y).item.id,'maze-floor')
    assert.ok(run.car.x>=hole.x&&run.car.x<hole.x+cm(20))
    assert.ok(mazeTraps.every(h=>Math.hypot(h.x-run.car.x,h.y-run.car.y)>cm(6)))
  }
})

test('a wide maze line is remembered and an occupied return spot is skipped',()=>{
  for(const occupied of [false,true]){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run,{gate:5,started:true})
    Object.assign(run.car,{x:cm(185),y:cm(232),z:cm(3.3),heading:Math.PI})
    race.step(input())
    if(occupied)Object.assign(race.join(1).car,run.car)
    Object.assign(run.car,{x:cm(178),y:cm(227.4)})
    for(let i=0;i<160;i++)race.step(input())
    assert.equal(run.recovery,1)
    assert.ok(run.car.x>=cm(178))
    assert.equal(run.car.y===cm(232),!occupied)
  }
})

test('a maze hole captures forward momentum and despawns the car in the shaft above the room floor',()=>{
  const race=checkmateRace(),run=race.join(0)
  Object.assign(run.car,{x:cm(178),y:cm(230.9),z:cm(3.3),heading:-Math.PI/2,vx:0,vy:-180})
  for(let i=0;i<70;i++)race.step(input(),false)
  assert.equal(run.car.phase,'crashed')
  assert.ok(Math.hypot(run.car.x-cm(178),run.car.y-cm(227.4))<cm(.15))
  assert.ok(run.car.z>0)
})

test('the exit line clears the shifted hole but an early turn still falls in',()=>{
  for(const [lane,fall] of [[203,false],[211.9,true]]){
    const race=checkmateRace(),{car}=race.join(0)
    Object.assign(car,{x:cm(105),y:cm(lane),z:cm(3.3),heading:Math.PI,vx:-195,vy:0})
    for(let tick=0;tick<110&&car.x>cm(69);tick++)race.step(input(gas),false)
    if(fall)assert.equal(car.phase,'crashed')
    else {
      assert.ok(car.x<=cm(69))
      assert.equal(car.phase,'surface')
      assert.equal(car.z,0)
    }
  }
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


test('the freestanding maze wedge launches off-centre cars across the hole onto clear wood',()=>{
  const wedge=kitInstances.find(item=>item.id==='maze-launch')
  const dx=Math.sin(wedge.yaw),dy=Math.cos(wedge.yaw)
  for(const offset of [-4,0,4])for(const speed of [165,320,440]){
    const race=checkmateRace(),run=race.join(0),car=run.car
    Object.assign(car,{x:wedge.x-cm(10*dx+offset*dy),y:wedge.y-cm(10*dy-offset*dx),
      z:cm(3.3),heading:Math.atan2(dy,dx),vx:dx*speed,vy:dy*speed})
    let crest=0
    for(let i=0;i<160&&car.phase!=='landed';i++){
      race.step(input(gas),false)
      crest=Math.max(crest,car.z)
    }
    assert.ok(run.launches.has('maze-launch'))
    assert.ok(crest>cm(8.7))
    assert.equal(car.phase,'landed')
    assert.ok(car.x<cm(135)&&car.x>cm(106))
    assert.equal(checkmateSurface(car.x,car.y).item.id,'maze-floor')
    assert.equal(run.recovery,0)
  }
})

test('flared ramps accept angled approaches on both shoulders',()=>{
  for(const id of ['bridge-in','maze-in']){
    const ramp=kitInstances.find(item=>item.id===id)
    const dir=Math.sign(ramp.yaw)
    for(const side of [-1,1])for(const degrees of [0,12,23]){
      const race=checkmateRace(),{car}=race.join(0)
      const heading=(dir===1?0:Math.PI)-dir*side*degrees*Math.PI/180
      Object.assign(car,{x:ramp.x-dir*cm(ramp.shape.lengthCm/2+1),y:ramp.y+side*cm(ramp.shape.widthCm/2-2),
        z:0,heading,vx:225*Math.cos(heading),vy:225*Math.sin(heading)})
      const end=ramp.x+dir*cm(ramp.shape.lengthCm/2)
      for(let i=0;i<120&&dir*(car.x-end)<cm(2);i++)race.step(input(gas),false)
      assert.ok(dir*(car.x-end)>=cm(2),[id,side,degrees,car.x/cm(1),car.y/cm(1)].join(' '))
      assert.equal(car.z,cm(ramp.shape.endHeightCm))
      assert.equal(car.phase,'surface')
    }
  }
})

test('a wide line along the upper domino tray rejoins the bridge ramp',()=>{
  const race=checkmateRace(),{car}=race.join(0)
  const heading=Math.atan2(-.32,1)
  Object.assign(car,{x:cm(89),y:cm(28),z:0,heading,vx:300*Math.cos(heading),vy:300*Math.sin(heading)})
  for(let i=0;i<90;i++)race.step(input(gas),false)
  assert.equal(checkmateSurface(car.x,car.y).item.id,'bridge-in')
  assert.ok(car.z>cm(3))
})

test('wide turns after the first jump slide past the domino tray and clear the dice',()=>{
  for(const y of [157,158,159]){
    const race=checkmateRace(),run=race.join(0)
    Object.assign(run.car,{x:cm(279),y:cm(y),z:0,heading:Math.PI-.18,vx:-325,vy:60})
    for(let i=0;i<65;i++)race.step(input(gas),false)
    assert.ok(run.car.x<cm(250))
    assert.ok(run.car.vx < -250)
    assert.equal(run.recovery,0)
  }
})

test('the start case stays flush along the first board without overlapping it',()=>{
  const board=kitInstances.find(item=>item.id==='board-first')
  const box=kitInstances.find(item=>item.id==='storage-start-side')
  const halfLength=cm(box.shape.sizeCm[0]*box.scale[0]/2)
  const halfDepth=cm(box.shape.sizeCm[2]*box.scale[2]/2)
  for(const end of [-halfLength,halfLength]){
    const x=box.x+end*Math.cos(box.yaw)+halfDepth*Math.sin(box.yaw)
    const y=box.y-end*Math.sin(box.yaw)+halfDepth*Math.cos(box.yaw)
    const gap=-localPoint(board,x,y).x-cm(board.shape.widthCm/2)
    assert.ok(gap>0 && gap<cm(1))
  }
})

test('missed approaches block bypasses and leave enough space to reverse',()=>{
  // Start on the floor facing each former gap. The limit is measured along the driving axis.
  for(const [id,x,y,dx,dy,axis,limit] of [
    ['chessboard',-161,117,0,-1,'y',98],
    ['lower bridge',87,53,1,.22,'x',101],
    ['left of second jump',237,149,-1,0,'x',213],
    ['right of second jump',293,135,0,1,'y',157],
    ['maze',220,254,-1,0,'x',206],
  ]){
    const race=checkmateRace(),run=race.join(0),car=run.car
    const heading=Math.atan2(dy,dx),direction=Math.sign(axis==='x'?dx:dy)
    Object.assign(car,{x:cm(x),y:cm(y),z:0,heading,vx:300*Math.cos(heading),vy:300*Math.sin(heading)})
    for(let i=0;i<90;i++){
      race.step(input(gas),false)
      assert.ok(direction*(car[axis]-cm(limit))<0,id)
    }
    const stopped=car[axis]
    for(let i=0;i<85;i++)race.step(input({...idleControls,brake:true}),false)
    assert.ok(direction*(stopped-car[axis])>cm(4),id)
    assert.equal(car.phase,'surface',id)
    assert.equal(run.recovery,0,id)
  }
})

test('random bridge layouts keep a clear approach, exit and run of deck between holes',()=>{
  const [first,,last]=checkmateLayout.bridge.deckBoundsCm
  let seed=42
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  const layouts=new Set()
  for(let i=0;i<128;i++){
    const panels=selectBridgePanels(random).sort((a,b)=>a.boundsCm[0]-b.boundsCm[0])
    assert.equal(panels.filter(panel=>panel.guaranteed).length,1)
    assert.ok(panels.length>1)
    assert.ok(panels[0].boundsCm[0]>=first+7.5)
    assert.ok(panels.at(-1).boundsCm[2]<=last-7.5)
    for(let j=1;j<panels.length;j++)assert.ok(panels[j].boundsCm[0]-panels[j-1].boundsCm[2]>=10)
    layouts.add(panels.map(panel=>panel.id).join(','))
  }
  assert.ok(layouts.size>1)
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

test('checker rows follow the visible discs and leave the racing line clear',()=>{
  const discs=kitInstances.filter(item=>item.asset.startsWith('checker-')&&/-\d+$/.test(item.id))
  const rails=discs.filter(item=>item.role==='fixed')
  assert.ok(rails.length>0)
  for(const disc of discs){
    assert.ok(course.locate(disc.x,disc.y).distance>=cm(13.5),disc.id)
    const rail=rails.find(item=>item.id.slice(0,-1)===disc.id.slice(0,-1))
    assert.ok(rail,disc.id)
    const dx=disc.x-rail.x,dy=disc.y-rail.y
    assert.ok(Math.abs(dx*Math.cos(rail.yaw)-dy*Math.sin(rail.yaw))<.001)
    assert.ok(Math.hypot(dx,dy)+cm(1.5)<=cm(rail.shape.sizeCm[2]/2)+.001)
    assert.equal(disc.z,rail.z)
  }
})

test('a head-on shortcut between discs is blocked by the entry row',()=>{
  const race=checkmateRace(),run=race.join(0)
  const checker=kitInstances.find(item=>item.id==='checker-entry-2')
  const {x,y,z}=checker
  Object.assign(run.car,{x:x-cm(9),y:y+cm(1.875),z,vx:290,vy:0,heading:0})
  for(let i=0;i<45;i++)race.step(input(gas))
  assert.ok(run.car.x<x-cm(4.5))
  assert.equal(run.recovery,0)
})

test('a shallow scrape slides past successive checkers without snagging',()=>{
  const race=checkmateRace(),run=race.join(0)
  const {x,y,z}=kitInstances.find(item=>item.id==='checker-entry-2')
  const heading=Math.atan2(-15,2)+.13
  Object.assign(run.car,{x:x-cm(5),y:y+cm(7),z,heading,
    vx:220*Math.cos(heading),vy:220*Math.sin(heading)})
  for(let i=0;i<36;i++)race.step(input(gas))
  assert.ok(run.car.y<y-cm(6))
  assert.ok(run.car.vy < -180)
  assert.ok(run.car.x<x-cm(2))
  assert.equal(run.recovery,0)
})
