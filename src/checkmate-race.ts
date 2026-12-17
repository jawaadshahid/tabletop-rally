import { carOverlap } from './car-bounds.ts'
import { breakPanels, checkmateLayout, checkmateSurface, cm, fitsBounds, kitInstances, localPoint, mazeTrap, movablePieces, snapshotProps } from './checkmate-course.ts'
import type { BridgePanel } from './checkmate-course.ts'
import { courses } from './courses.ts'
import { fixedStep as dt, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'
import type { DeskPropChange } from './room-protocol.ts'
import { resolveCarContact } from '../server/car-contact.ts'
import { advanceLap, crossesFinish, restartCar, safeSample } from '../server/laps.ts'

const course=courses.games
type Site = ReturnType<typeof course.pose> & { nextGate:number }
const grid={...course.start,nextGate:0}
const gravity=730
const gates=[...checkmateLayout.route.gates.slice(1),checkmateLayout.route.gates[0]]
const matchGate=(lateral:number,index:number)=>Math.abs(lateral)<=cm(gates[index].halfWidthCm)
const onSurface=(car:LabCar)=>car.phase==='surface'||car.phase==='landed'
const startCar=(site:Site,index:number):LabCar=>{
  const car=restartCar(site,index)
  return {...car,z:checkmateSurface(car.x,car.y)?.height ?? 0,vz:0,pitch:0,roll:0,phase:'surface',
    airborneFor:0,pitchAtTakeoff:0,tumble:1}
}

type Body = {id?:string;x:number;y:number;z:number;heading:number;length:number;width:number;height:number}
const fixtures=kitInstances.flatMap(item=>{
  const shape=item.shape
  if(item.role!=='fixed'||!shape)return []
  const base={id:item.id,x:item.x,y:item.y,z:item.z,heading:Math.PI/2-item.yaw}
  if(shape.type==='box'){
    const [width,height,length]=shape.sizeCm.map((value,i)=>cm(value*(item.collider===undefined ? item.scale?.[i]??1 : 1)))
    return [{...base,width:width/2,height,length:length/2}]
  }
  if(shape.type==='cylinder')return [{...base,width:cm(shape.radiusCm),length:cm(shape.radiusCm),height:cm(shape.heightCm??0)}]
  if(shape.type==='compound')return shape.boxes.map(({centerCm:[x,z,y],sizeCm:[width,height,length]})=>({
    ...base,x:base.x+cm(x),y:base.y+cm(y),z:base.z+cm(z),width:cm(width)/2,length:cm(length)/2,height:cm(height)
  }))
  return []
})
const { bridge, jumps, maze } = checkmateLayout
const bridgeHeight=cm(bridge.heightCm)
const [bridgeStart,,bridgeEnd]=bridge.deckBoundsCm
const bridgeMiddle=cm((bridgeStart+bridgeEnd)/2)
const makePawn=(item:typeof movablePieces[number])=>({
  x:item.x,y:item.y,z:item.z,heading:Math.PI/2-item.yaw,
  length:cm(2.1),width:cm(1.65),height:cm(2.9),vx:0,vy:0,spin:0,fallen:false
})
type Pawn = ReturnType<typeof makePawn>
function hit(car:LabCar,body:Body){
  if(car.z >= body.z+body.height || car.z+cm(1.8) <= body.z)return
  return carOverlap(car,body,body.length,body.width)
}
type Driver = {car:LabCar;laps:number;gate:number;recovery:number;missed?:string;missedFor:number;hint?:string;
  safe:Site;downFor:number;started:boolean;launches:Set<string>;crossedBridge:boolean;inMaze:boolean;trapped:boolean;recover:()=>void}

export function checkmateRace(random = Math.random) {
  const drivers=new Map<number,Driver>()
  const pawns=movablePieces.map(makePawn)
  const possible=[...breakPanels]
  const weakPanels: BridgePanel[]=[]
  while (possible.length && weakPanels.length<checkmateLayout.bridge.maxWeakPanels) {
    const index=Math.min(possible.length-1,Math.floor(random()*possible.length))
    weakPanels.push(possible.splice(index,1)[0])
  }
  const dropped = new Set<BridgePanel>()
  const tiles=new Map(weakPanels.flatMap(panel=>panel.tiles.map(id=>[id,panel] as const)))
  const timer=new Map<BridgePanel,number>()
  const bridgeFloor=(x:number,y:number)=>fitsBounds(bridge.boxBoundsCm,x,y)
  const fallingHere=(car:LabCar)=>bridgeFloor(car.x,car.y)&&car.z<bridgeHeight-cm(.2) ||
    car.z>cm(1.8)&&car.z<=cm(3.4)&&mazeTrap(car.x,car.y)
  function support(x:number,y:number,maxHeight=Infinity) {
    if([...dropped].some(panel=>panel.contains(x,y)))return
    return checkmateSurface(x,y,maxHeight)
  }
  function clear(car:LabCar) {
    const surface=support(car.x,car.y)
    return surface && !surface.item.id.startsWith('jump-') && !surface.item.id.startsWith('bridge-') &&
      !mazeTrap(car.x,car.y) && !fixtures.some(body=>hit(car,body)) && !pawns.some(body=>!body.fallen&&hit(car,body))
  }
  function recover(run:Driver) {
    const {safe}=run
    for(const offset of [0,-16,16,-30,30,-48,48]) {
      const car=startCar(safe,0)
      car.x=safe.x-Math.sin(safe.heading)*offset
      car.y=safe.y+Math.cos(safe.heading)*offset
      car.z=support(car.x,car.y)?.height ?? 0
      if (!clear(car) || [...drivers.values()].some(other=>other!==run&&onSurface(other.car)&&hit(car,{
        ...other.car,length:19,width:10,height:cm(1.8)
      }))) continue
      run.car=car
      run.recovery++
      run.downFor=0
      run.trapped=false
      return
    }
    run.car=startCar(grid,0)
    run.recovery++
    run.downFor=0
    run.trapped=false
    run.gate=0
    run.started=false
    run.launches.clear()
    run.crossedBridge=false
    run.inMaze=false
  }
  function join(slot:number,site=grid,index=slot) {
    const car=startCar(site,index)
    const run:Driver={car,laps:0,gate:site.nextGate,recovery:0,missedFor:0,safe:site,downFor:0,
      started:false,launches:new Set(),crossedBridge:false,inMaze:false,trapped:false,recover:()=>recover(run)}
    drivers.set(slot,run)
    return run
  }
  function bump(car:LabCar,body:Body,pawn?:Pawn) {
    const contact=hit(car,body)
    if(!contact)return
    const {nx,ny,depth}=contact
    const speed=Math.max(0,(car.vx-(pawn?.vx??0))*nx+(car.vy-(pawn?.vy??0))*ny)
    const share=pawn ? .35 : 0
    car.x-=nx*depth*(1-share);car.y-=ny*depth*(1-share)
    car.vx-=nx*speed*(pawn ? .65 : 1.09);car.vy-=ny*speed*(pawn ? .65 : 1.09)
    if(!pawn)return
    pawn.x+=nx*depth*share;pawn.y+=ny*depth*share
    pawn.vx+=nx*speed*.48;pawn.vy+=ny*speed*.48
    pawn.spin+=Math.max(-3,Math.min(3,((car.x-pawn.x)*ny-(car.y-pawn.y)*nx)*speed/900))
  }
  function movePawns() {
    for(const pawn of pawns) {
      if(pawn.fallen||!(pawn.vx||pawn.vy||pawn.spin))continue
      const x=pawn.x,y=pawn.y
      pawn.x+=pawn.vx*dt;pawn.y+=pawn.vy*dt;pawn.heading+=pawn.spin*dt
      const floor=support(pawn.x,pawn.y)
      if(!floor){pawn.fallen=true;continue}
      pawn.z=floor.height+cm(1.69)
      if(fixtures.some(body=>pawn.z<body.z+body.height&&carOverlap(pawn,body,body.length,body.width))){
        pawn.x=x;pawn.y=y;pawn.vx*=-.28;pawn.vy*=-.28
      }
      pawn.vx*=.956;pawn.vy*=.956;pawn.spin*=.954
      if(Math.hypot(pawn.vx,pawn.vy)<1)pawn.vx=pawn.vy=0
      if(Math.abs(pawn.spin)<.02)pawn.spin=0
    }
  }
  function move(run:Driver,controls:Controls,recoverFalls:boolean) {
    const car=run.car
    if(car.phase==='crashed'){
      run.downFor+=dt
      if(recoverFalls&&run.downFor>.50)recover(run)
      return
    }
    run.missedFor-=dt
    if(run.missedFor<=0)run.missed=undefined
    const prev={x:car.x,y:car.y}
    const before=support(car.x,car.y)
    const grounded=onSurface(car)
    if(grounded)stepCar(car,controls,course)
    else { car.x+=car.vx*dt;car.y+=car.vy*dt }
    const hop=maze.hops.find(hop=>before?.item.id.startsWith(hop.id)&&
      Math.abs(car.y-cm(hop.z))<cm(1.4)&&Math.abs(Math.cos(car.heading))>.86)
    for(const fixture of fixtures){
      if(hop&&fixture.id===hop.wall)continue
      bump(car,fixture)
    }
    for(const pawn of pawns)if(!pawn.fallen)bump(car,pawn,pawn)
    const after=support(car.x,car.y,car.z+cm(grounded?1.7:.35))
    if(grounded) {
      const launch=before && before.item.id.endsWith('-launch') && car.vy>cm(11) &&
        before.item.shape?.type==='surface' && localPoint(before.item,car.x,car.y).y>=cm(before.item.shape.lengthCm)/2
      if(launch) {
        car.phase='jump'
        car.vz=Math.max(70,car.vy*.29)
        run.launches.add(before.item.id)
      } else if(!after || fallingHere(car) ||
        (before?.height??car.z)-after.height>cm(1.7)){
        car.phase='fall'
        car.vz=0
      } else {
        car.z=after.height
        car.phase='surface'
        const pitch=-Math.max(-.32,Math.min(.32,(after.height-(before?.height??after.height))*.24))
        car.pitch+=(pitch-car.pitch)*.32
        car.roll*=.8
      }
    }
    if(!onSurface(car)){
      car.vz-=gravity*dt
      const z=car.z+car.vz*dt
      if (fallingHere(car)||[...dropped].some(panel=>panel.contains(car.x,car.y))&&car.z<bridgeHeight) run.trapped=true
      const trap=run.trapped
      if(after && !trap && car.vz<0 && z<=after.height && car.z>=after.height-2){
        car.z=after.height;car.vz=0;car.pitch=0;car.roll=0;car.phase='landed'
        const sideX=-Math.sin(car.heading),sideY=Math.cos(car.heading)
        const lateral=(car.vx*sideX+car.vy*sideY)*.55
        car.vx-=sideX*lateral;car.vy-=sideY*lateral
      } else {
        car.z=z
        car.pitch+=dt*.66
        if(car.phase==='fall')car.roll+=dt*1.2
        if(z<-cm(trap?3:18)){car.phase='crashed';car.vx=car.vy=0}
      }
    }
    if(onSurface(car)) {
      if(car.z>=bridgeHeight-cm(.2) && bridgeFloor(car.x,car.y) && car.x>bridgeMiddle)run.crossedBridge=true
      if(after?.item.id==='maze-floor' && car.x>cm(maze.interiorProgressX[0]) && car.x<cm(maze.interiorProgressX[1]))run.inMaze=true
      if(car.z>=bridgeHeight-cm(.1))for(const panel of weakPanels){
        if(!timer.has(panel)&&!dropped.has(panel)&&panel.contains(car.x,car.y))timer.set(panel,.075)
      }
    }

    const progress={laps:run.laps,nextGate:run.gate}
    const targetJump=jumps.find(jump=>jump.gate===gates[run.gate].id)
    run.hint=undefined
    if(targetJump&&onSurface(car)&&car.y>cm(targetJump.z+targetJump.length+2)&&
      car.y<cm(targetJump.exitZ+38)&&Math.abs(car.x-cm(targetJump.x))<cm(55)&&
      !run.launches.has(targetJump.id+'-launch')){
      run.hint='Return to card jump '+(jumps.indexOf(targetJump)+1)+'.'
    }
    const fraction=advanceLap(progress,prev,car,course,(index,_x,_y,lateral)=>{
      if(!matchGate(lateral,index)||car.phase==='fall'||car.phase==='crashed')return false
      switch(gates[index].id){
        case 'bridge-exit': return run.crossedBridge
        case 'jump-one-exit': return run.launches.has('jump-1-launch')
        case 'jump-two-exit': return run.launches.has('jump-2-launch')
        case 'maze-exit': return run.inMaze
        default: return true
      }
    })
    if(fraction!==undefined || crossesFinish(prev,car,course,(index,_x,_y,lateral)=>matchGate(lateral,index))){
      if(fraction===undefined&&run.started) {
        run.missed=gates[run.gate].id.replaceAll('-',' ')
        run.missedFor=4
      }
      run.started=true
      progress.nextGate=0
      run.launches.clear();run.crossedBridge=false;run.inMaze=false
    }
    run.laps=progress.laps;run.gate=progress.nextGate
    const location=course.locate(car.x,car.y)
    const inJumpGap=targetJump && car.y>=cm(targetJump.z-4) && car.y<=cm(targetJump.exitZ)
    if (onSurface(car)&&!inJumpGap&&location.distance<cm(3)&&safeSample(course,run.gate,location.sample)&&clear(car)) {
      const next=course.pose(location.sample)
      run.safe={...next,nextGate:run.gate}
    }
    return fraction
  }
  return {
    join, leave:(slot:number)=>drivers.delete(slot),driver:(slot:number)=>drivers.get(slot)!,
    restartNear(sample:number,size:number) {
      // Choose suitable grounded space for the whole grid, with the primary start as a fallback.
      for(const offset of [0,-1,1,-2,2,-3,3,-4,4,-5,5]){
        const at=(sample+offset+course.points.length)%course.points.length
        const nextGate=[...course.gateSamples,0].findIndex((_,index)=>safeSample(course,index,at))
        if(nextGate<0||nextGate===1||nextGate===2||nextGate===3||nextGate===5)continue
        const site={...course.pose(at),nextGate}
        if(Array.from({length:size},(_,i)=>startCar(site,i)).every(car=>clear(car)&&
          safeSample(course,nextGate,course.locate(car.x,car.y).sample)))return site
      }
      return grid
    },
    step(inputs:{slot:number;controls:Controls}[], recoverFalls=true) {
      movePawns()
      for(const [panel,time] of timer){
        if(time<=dt){dropped.add(panel);timer.delete(panel)}
        else timer.set(panel,time-dt)
      }
      const finishers=inputs.flatMap(({slot,controls})=>{
        const fraction=move(drivers.get(slot)!,controls,recoverFalls)
        return fraction===undefined?[]:[{slot,fraction}]
      })
      const cars=inputs.map(({slot})=>drivers.get(slot)!.car).filter(car=>car.phase!=='crashed'&&car.phase!=='fall')
      for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++)if(Math.abs(cars[i].z-cars[j].z)<cm(2)){
        resolveCarContact(cars[i],cars[j],course)
      }
      return finishers
    },
    get moving(){return timer.size>0||pawns.some(p=>!p.fallen&&(p.vx||p.vy||p.spin))},
    propChanges():DeskPropChange[]{
      const changes:DeskPropChange[]=[]
      for(const [id,pawn] of pawns.entries()){
        const item=movablePieces[id]
        if(pawn.fallen)changes.push([id])
        else if(pawn.x!==item.x||pawn.y!==item.y||pawn.z!==item.z||pawn.heading!==Math.PI/2-item.yaw){
          changes.push([id,pawn.x,pawn.y,pawn.z,pawn.heading])
        }
      }
      for(let id=movablePieces.length;id<snapshotProps.length;id++){
        const item=snapshotProps[id],panel=tiles.get(item.id)
        if(!panel)continue
        if(dropped.has(panel))changes.push([id])
        else changes.push([id,item.x,item.y,item.z-(timer.has(panel)?(1-timer.get(panel)!/.075)*3:0)])
      }
      return changes
    }
  }
}
