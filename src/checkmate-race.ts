import { bodyOverlap, carHalfLength, carHalfWidth, carOverlap } from './car-bounds.ts'
import { breakPanels, bridgeDrop, checkmateLayout, checkmateSurface, cm, fitsBounds, kitInstances, localPoint, mazeTrap, mazeTraps, movablePieces, rampHalfWidth, ramps, snapshotProps } from './checkmate-course.ts'
import type { BridgePanel, CheckmateDrop } from './checkmate-course.ts'
import { courses } from './courses.ts'
import { clearDrift, fixedStep as dt, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'
import type { DeskPropChange } from './room-protocol.ts'
import { resolveCarContact } from '../server/car-contact.ts'
import { advanceLap, crossesFinish, gateAllowance, restartCar, safeSample } from '../server/laps.ts'

const course=courses.games
type Site = ReturnType<typeof course.pose> & { nextGate:number }
const grid={...course.start,nextGate:0}
const gravity=730
const gates=[...checkmateLayout.route.gates.slice(1),checkmateLayout.route.gates[0]]
const matchGate=(lateral:number,index:number)=>Math.abs(lateral)<=cm(gates[index].halfWidthCm)+gateAllowance
const onSurface=(car:LabCar)=>car.phase==='surface'||car.phase==='landed'
const startCar=(site:Site,index:number):LabCar=>{
  const car=restartCar(site,index)
  return {...car,z:checkmateSurface(car.x,car.y)?.height ?? 0,vz:0,pitch:0,roll:0,phase:'surface',
    airborneFor:0,pitchAtTakeoff:0,tumble:1}
}

type Body = {id?:string;x:number;y:number;z:number;heading:number;length:number;width:number;height:number}
// The overlapping board tops remain driveable. Close the space beneath
// their exposed edges all the way down to the room floor.
const boardBases=kitInstances.flatMap(item=>{
  const {shape}=item
  if(!item.asset.startsWith('chessboard')||shape?.type!=='surface')return []
  return [{x:item.x,y:item.y,z:0,heading:Math.PI/2-item.yaw,
    length:cm(shape.lengthCm/2),width:cm(shape.widthCm/2),height:item.z+cm(shape.endHeightCm)}]
})
const lowestBoard=Math.min(...boardBases.map(board=>board.height))
const fixtures=kitInstances.flatMap(item=>{
  const shape=item.shape
  if(item.role!=='fixed'||!shape)return []
  const base={id:item.id,x:item.x,y:item.y,z:item.z,heading:Math.PI/2-item.yaw}
  if(shape.type==='box'){
    const [width,height,length]=shape.sizeCm.map((value,i)=>cm(value*(item.collider===undefined ? item.scale?.[i]??1 : 1)))
    return [{...base,width:width/2,height,length:length/2}]
  }
  if(shape.type==='cylinder')return [{...base,width:cm(shape.radiusCm*(item.scale?.[0]??1)),
    length:cm(shape.radiusCm*(item.scale?.[2]??1)),height:cm((shape.heightCm??0)*(item.scale?.[1]??1))}]
  if(shape.type==='compound')return shape.boxes.map(({centerCm:[x,z,y],sizeCm:[width,height,length]})=>({
    ...base,x:base.x+cm(x),y:base.y+cm(y),z:base.z+cm(z),width:cm(width)/2,length:cm(length)/2,height:cm(height)
  }))
  return []
})
const { bridge, jumps, maze } = checkmateLayout
const bridgeHeight=cm(bridge.heightCm)
const [bridgeStart,,bridgeEnd]=bridge.deckBoundsCm
const bridgeMiddle=cm((bridgeStart+bridgeEnd)/2)
function makeProp(item:typeof movablePieces[number]){
  const shape=item.shape
  const [width,height,length]=shape?.type==='box'?shape.sizeCm:[3.38,3.38,4.15]
  return {x:item.x,y:item.y,z:item.z,heading:Math.PI/2-item.yaw,
    length:cm(length/2),width:cm(width/2),height:cm(height),pivot:shape?.type==='capsule'?cm(1.69):0,
    vx:0,vy:0,spin:0,fallen:false}
}
type Prop = ReturnType<typeof makeProp>
const propBase=(prop:Prop)=>prop.z-prop.pivot
const propContact=(a:Prop,b:Body,z=b.z)=>propBase(a)<z+b.height&&propBase(a)+a.height>z&&
  bodyOverlap(a,a.length,a.width,b,b.length,b.width)
const propBody=(prop:Prop)=>({...prop,z:propBase(prop)})
function hit(car:LabCar,body:Body){
  if(car.z >= body.z+body.height || car.z+cm(1.8) <= body.z)return
  return carOverlap(car,body,body.length,body.width)
}
type Driver = {car:LabCar;laps:number;gate:number;recovery:number;missed?:string;missedFor:number;hint?:string;
  safe:Site;mazeHistory:Site[];downFor:number;started:boolean;launches:Set<string>;crossedBridge:boolean;inMaze:boolean;trapped:boolean;
  hole?:CheckmateDrop;recover:()=>void}

export function selectBridgePanels(random:()=>number) {
  const weakPanels=breakPanels.filter(panel=>panel.guaranteed)
  const [first,,last]=bridge.deckBoundsCm
  const laneSeparation=10
  const endClearance=7.5
  let possible=breakPanels.filter(panel=>!panel.guaranteed&&panel.boundsCm[0]>=first+endClearance&&panel.boundsCm[2]<=last-endClearance)
  const separated=(a:BridgePanel,b:BridgePanel)=>
    a.boundsCm[2]+laneSeparation<=b.boundsCm[0]||b.boundsCm[2]+laneSeparation<=a.boundsCm[0]
  while (possible.length && weakPanels.length<checkmateLayout.bridge.maxWeakPanels) {
    possible=possible.filter(panel=>weakPanels.every(existing=>separated(panel,existing)))
    if(!possible.length)break
    const index=Math.min(possible.length-1,Math.floor(random()*possible.length))
    weakPanels.push(possible[index])
  }
  return weakPanels
}

export function checkmateRace(random = Math.random) {
  const drivers=new Map<number,Driver>()
  const props=movablePieces.map(makeProp)
  const weakPanels=selectBridgePanels(random)
  const dropped = new Set<BridgePanel>()
  const tiles=new Map(weakPanels.flatMap(panel=>panel.tiles.map(id=>[id,panel] as const)))
  const timer=new Map<BridgePanel,number>()
  const bridgeFloor=(x:number,y:number)=>fitsBounds(bridge.boxBoundsCm,x,y)
  const fallingHere=(car:LabCar)=>bridgeFloor(car.x,car.y)&&car.z<bridgeHeight-cm(.2)
  function support(x:number,y:number,maxHeight=Infinity) {
    if([...dropped].some(panel=>panel.contains(x,y)))return
    return checkmateSurface(x,y,maxHeight)
  }
  function permanentDeck(x:number,y:number){
    const [left,top,right,bottom]=bridge.deckBoundsCm.map(cm)
    return x-carHalfLength>=left && x+carHalfLength<=right && y-carHalfWidth>=top && y+carHalfWidth<=bottom &&
      !weakPanels.some(({boundsCm:[a,b,c,d]})=>
        x+carHalfLength>cm(a)&&x-carHalfLength<cm(c)&&y+carHalfWidth>cm(b)&&y-carHalfWidth<cm(d))
  }
  function clear(car:LabCar,recovering=false) {
    const surface=support(car.x,car.y)
    if(!surface||surface.item.id.endsWith('-launch')||surface.item.id.startsWith('jump-'))return false
    if(surface.item.id.startsWith('bridge-')){
      if(!recovering)return false
      if(surface.item.id!=='bridge-in'&&!permanentDeck(car.x,car.y))return false
    }
    return !mazeTrap(car.x,car.y) && !fixtures.some(body=>hit(car,body)) && !props.some(prop=>!prop.fallen&&hit(car,propBody(prop)))
  }
  // The whole car must fit on permanent timber, even if a nearby panel
  // has not yet started to drop. Try the clear lanes before backing up.
  function* bridgeReturns(run:Driver,panel:BridgePanel) {
    const [left,top,,bottom]=panel.boundsCm
    const [,near,,far]=bridge.deckBoundsCm
    const middle=(near+far)/2
    const lanes=panel.guaranteed ? [bottom+2.5,top-2.5,middle] : [middle,middle+4,middle-4]
    const first=cm(bridgeStart)+carHalfLength
    for(let x=cm(left)-carHalfLength-cm(.2);x>=first;x-=cm(4)){
      for(const lane of lanes){
        const y=cm(lane)
        yield {x,y,heading:0,nextGate:run.gate}
      }
    }
    // A crowded first row can leave no room on the deck.
    const ramp=ramps.find(item=>item.id==='bridge-in')!
    for(const lane of [0,5,-5])yield {x:ramp.x,y:ramp.y+cm(lane),heading:0,nextGate:run.gate}
  }
  function awayFromHoles(x:number,y:number){
    return mazeTraps.every(h=>Math.hypot(h.x-x,h.y-y)>cm(6.5))
  }
  function* recoverySites(run:Driver){
    const {hole}=run
    const panel=hole && weakPanels.find(p=>p.contains(hole.x,hole.y))
    if(panel)yield* bridgeReturns(run,panel)
    else if(hole){
      // The maze runs towards decreasing X. Never move a driver past a trap.
      for(const site of run.mazeHistory)if(site.x>=hole.x&&site.nextGate===run.gate)yield site
      // Back up along the current section if the recorded positions are occupied.
      const at=course.locate(hole.x,hole.y).sample
      for(let sample=at;sample>=0 && safeSample(course,run.gate,sample);sample-=.25){
        const site=course.pose(sample)
        if(site.x<hole.x || !awayFromHoles(site.x,site.y))continue
        if(support(site.x,site.y)?.item.id==='maze-floor')yield {...site,nextGate:run.gate}
      }
      const entry=ramps.find(item=>item.id==='maze-in')!
      for(const lane of [0,5,-5])yield {x:entry.x,y:entry.y+cm(lane),heading:Math.PI,nextGate:run.gate}
    }
    const {safe}=run
    for(const offset of [0,-16,16,-30,30,-48,48]){
      yield {...safe,x:safe.x-Math.sin(safe.heading)*offset,y:safe.y+Math.cos(safe.heading)*offset}
    }
  }
  function recover(run:Driver) {
    for(const site of recoverySites(run)) {
      const car=startCar(site,0)
      car.x=site.x;car.y=site.y
      car.z=support(car.x,car.y)?.height ?? 0
      if (!clear(car,true) || [...drivers.values()].some(other=>other!==run&&onSurface(other.car)&&hit(car,{
        ...other.car,length:carHalfLength,width:carHalfWidth,height:cm(1.8)
      }))) continue
      if(run.hole){
        run.safe=site
        run.mazeHistory.length=0
      }
      run.hole=undefined
      car.charge=run.car.charge
      run.car=car
      run.recovery++
      run.downFor=0
      run.trapped=false
      return
    }
    run.hole=undefined
    run.mazeHistory=[]
    run.safe=grid
    run.car={...startCar(grid,0),charge:run.car.charge}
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
    const run:Driver={car,laps:0,gate:site.nextGate,recovery:0,missedFor:0,safe:site,mazeHistory:[],downFor:0,
      started:false,launches:new Set(),crossedBridge:false,inMaze:false,trapped:false,recover:()=>recover(run)}
    drivers.set(slot,run)
    return run
  }
  function propBlocked(prop:Prop){
    return fixtures.some(body=>propContact(prop,body))||
      props.some(other=>other!==prop&&!other.fallen&&propContact(prop,other,propBase(other)))
  }
  function bump(car:LabCar,body:Body,prop?:Prop) {
    const contact=hit(car,body)
    if(!contact)return
    const {nx,ny,depth}=contact
    const speed=Math.max(0,(car.vx-(prop?.vx??0))*nx+(car.vy-(prop?.vy??0))*ny)
    let share=prop?.pivot ? .35 : .55
    if(prop){
      prop.x+=nx*depth*share;prop.y+=ny*depth*share
      if(propBlocked(prop)){
        prop.x-=nx*depth*share;prop.y-=ny*depth*share
        share=0
      }
    } else share=0
    car.x-=nx*depth*(1-share);car.y-=ny*depth*(1-share)
    car.vx-=nx*speed*(share ? .65 : 1.09);car.vy-=ny*speed*(share ? .65 : 1.09)
    if(!prop||!share)return
    prop.vx+=nx*speed*share*1.35;prop.vy+=ny*speed*share*1.35
    prop.spin+=Math.max(-5,Math.min(5,((car.x-prop.x)*ny-(car.y-prop.y)*nx)*speed/900))
  }
  function blockBoardEdges(car:LabCar,before:ReturnType<typeof checkmateSurface>){
    // Cars on the boards can cross the small steps between layers. On the
    // slopes the nose reaches the board before the centre reaches the lip.
    if(car.z>=lowestBoard)return
    if((before?.item.id==='board-in'||before?.item.id==='board-out')&&car.z>=before.height-cm(.24))return
    for(const board of boardBases)bump(car,board)
  }
  function moveProps() {
    for(const prop of props) {
      if(prop.fallen||!(prop.vx||prop.vy||prop.spin))continue
      const {x,y,z,heading}=prop
      prop.x+=prop.vx*dt;prop.y+=prop.vy*dt;prop.heading+=prop.spin*dt
      const floor=support(prop.x,prop.y,propBase(prop)+cm(.75))
      if(!floor || (mazeTrap(prop.x,prop.y)&&z>cm(2)&&z<cm(5))){
        prop.fallen=true
        continue
      }
      prop.z=floor.height+prop.pivot
      if(propBlocked(prop)){
        Object.assign(prop,{x,y,z,heading})
        prop.vx*=-.28;prop.vy*=-.28;prop.spin*=-.28
      }
      prop.vx*=.956;prop.vy*=.956;prop.spin*=.954
      if(Math.hypot(prop.vx,prop.vy)<1)prop.vx=prop.vy=0
      if(Math.abs(prop.spin)<.02)prop.spin=0
    }
  }
  function blockRampFaces(car:LabCar,prev:{x:number;y:number},before:ReturnType<typeof checkmateSurface>) {
    for(const ramp of ramps){
      const {shape}=ramp, halfX=cm(shape.widthCm/2), halfY=cm(shape.lengthCm/2)
      if(Math.abs(car.x-ramp.x)>halfX+halfY+cm(5)||Math.abs(car.y-ramp.y)>halfX+halfY+cm(5))continue
      const from=localPoint(ramp,prev.x,prev.y), at=localPoint(ramp,car.x,car.y)
      const high=ramp.z+cm(shape.endHeightCm)
      const faceHeight=ramp.z+cm(shape.startHeightCm)+(high-ramp.z-cm(shape.startHeightCm))*
        Math.max(0,Math.min(1,(at.y+halfY)/(2*halfY)))
      const xAxis=[Math.cos(ramp.yaw),-Math.sin(ramp.yaw)] as const
      const yAxis=[Math.sin(ramp.yaw),Math.cos(ramp.yaw)] as const
      const extent=([x,y]:readonly [number,number])=>{
        const along=x*Math.cos(car.heading)+y*Math.sin(car.heading)
        const across=y*Math.cos(car.heading)-x*Math.sin(car.heading)
        return carHalfLength*Math.abs(along)+carHalfWidth*Math.abs(across)
      }
      const width=extent(xAxis),length=extent(yAxis)
      const pushOut=([x,y]:readonly [number,number],side:number,depth:number)=>{
        if(depth<=0)return
        car.x+=x*side*depth;car.y+=y*side*depth
        const inward=Math.min(0,(car.vx*x+car.vy*y)*side)
        car.vx-=1.09*x*side*inward;car.vy-=1.09*y*side*inward
      }
      const edge=rampHalfWidth(shape,at.y)
      for(const side of [-1,1]){
        if(shape.endWidthCm && before?.item.id===ramp.id && onSurface(car) && Math.abs(at.y)<=halfY){
          // Follow the inside of the tapered timber strip, preserving forward speed.
          const taper=(shape.widthCm-shape.endWidthCm)/(2*shape.lengthCm)
          const scale=Math.hypot(1,taper)
          const normal=[(side*xAxis[0]+taper*yAxis[0])/scale,(side*xAxis[1]+taper*yAxis[1])/scale] as const
          pushOut(normal,-1,(at.x*side-edge+cm(.55))/scale+extent(normal))
          continue
        }
        if(from.x*side<rampHalfWidth(shape,from.y)||Math.abs(at.y)>halfY+cm(4)||car.z>=faceHeight-cm(.24))continue
        pushOut(xAxis,side,edge+width-at.x*side)
      }
      if(from.y>=halfY&&Math.abs(at.x)<edge+width&&car.z<high-cm(.24)){
        pushOut(yAxis,1,halfY+length-at.y)
      }
    }
  }
  function fallIntoHole(run:Driver,hole:CheckmateDrop){
    const {car}=run
    car.phase='fall'
    car.vx=car.vy=0
    car.airborneFor+=dt
    car.x+=(hole.x-car.x)*.2
    car.y+=(hole.y-car.y)*.2
    if(hole.heading!==undefined){
      const target=Math.cos(car.heading-hole.heading)<0?hole.heading+Math.PI:hole.heading
      const turn=target-car.heading
      car.heading+=Math.atan2(Math.sin(turn),Math.cos(turn))*.17
    }
    car.pitch+=(Math.PI*.42-car.pitch)*.14
    car.roll*=.82
    if(car.airborneFor<.085)return
    car.vz-=gravity*.76*dt
    const bottom=hole.lip-hole.depth
    car.z=Math.max(bottom,car.z+car.vz*dt)
    if(car.z<=bottom)car.phase='crashed'
  }
  function move(run:Driver,controls:Controls,recoverFalls:boolean) {
    const car=run.car
    if(car.phase==='crashed'){
      run.downFor+=dt
      if(recoverFalls&&run.downFor>.50)recover(run)
      return
    }
    if(run.hole){fallIntoHole(run,run.hole);return}
    run.missedFor-=dt
    if(run.missedFor<=0)run.missed=undefined
    const prev={x:car.x,y:car.y}
    const before=support(car.x,car.y)
    const grounded=onSurface(car)
    if(grounded)stepCar(car,controls)
    else { car.brakeHeld=controls.brake;car.x+=car.vx*dt;car.y+=car.vy*dt }
    for(const fixture of fixtures)bump(car,fixture)
    for(const prop of props)if(!prop.fallen)bump(car,propBody(prop),prop)
    blockRampFaces(car,prev,before)
    blockBoardEdges(car,before)
    const after=support(car.x,car.y,car.z+cm(grounded?1.7:.35))
    const panel=car.z>=bridgeHeight-cm(.35)&&car.z<=bridgeHeight+cm(.5)
      ?[...dropped].find(candidate=>candidate.contains(car.x,car.y)):undefined
    const hole=panel?bridgeDrop(panel):mazeTrap(car.x,car.y)
    if(hole&&car.z>=hole.lip-cm(.3)&&car.z<=hole.lip+cm(.45)&&car.vz<=0){
      run.hole=hole
      car.vz=0
      car.airborneFor=0
      fallIntoHole(run,hole)
      return
    }
    if(grounded) {
      const forward=before?.item.id.endsWith('-launch') ? car.vx*Math.sin(before.item.yaw)+car.vy*Math.cos(before.item.yaw) : 0
      const launch=before && forward>cm(11) &&
        before.item.shape?.type==='surface' && localPoint(before.item,car.x,car.y).y>=cm(before.item.shape.lengthCm)/2
      if(launch) {
        car.phase='jump'
        car.vz=before.item.id==='maze-launch'?105:Math.max(82,forward*.36)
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
      if(grounded)clearDrift(car)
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
      if(!matchGate(lateral,index)||car.phase==='crashed')return false
      // A wheel over the board edge can start a short drop on the crossing tick.
      if(car.phase==='fall'&&gates[index].id!=='chessboard-exit')return false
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
    // Save actual wheel positions on the tray, including wide lines that
    // never touch the centreline. Keep several alternatives for busy rooms.
    if(after?.item.id!=='maze-floor') {
      if(onSurface(car)&&after?.item.id!=='maze-launch')run.mazeHistory.length=0
    } else if(onSurface(car)){
      const last=run.mazeHistory[0]
      if((!last||Math.hypot(last.x-car.x,last.y-car.y)>cm(4))&&
        awayFromHoles(car.x,car.y)){
        const heading=course.pose(location.sample).heading
        if(clear({...car,heading})){
          run.mazeHistory.unshift({x:car.x,y:car.y,heading,nextGate:run.gate})
          if(run.mazeHistory.length>32)run.mazeHistory.pop()
        }
      }
    }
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
      moveProps()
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
        resolveCarContact(cars[i],cars[j])
      }
      // Contact resolution can move a stopped car after its own physics step.
      if(cars.length>1)for(const car of cars){
        if(car.z<lowestBoard)blockBoardEdges(car,support(car.x,car.y))
      }
      return finishers
    },
    get moving(){return timer.size>0||props.some(p=>!p.fallen&&(p.vx||p.vy||p.spin))},
    propChanges():DeskPropChange[]{
      const changes:DeskPropChange[]=[]
      for(const [id,prop] of props.entries()){
        const item=movablePieces[id]
        if(prop.fallen)changes.push([id])
        else if(prop.x!==item.x||prop.y!==item.y||prop.z!==item.z||prop.heading!==Math.PI/2-item.yaw){
          changes.push([id,prop.x,prop.y,prop.z,prop.heading])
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
