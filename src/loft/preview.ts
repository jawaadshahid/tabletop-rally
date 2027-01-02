import { prepareDecks } from './decks.ts'
import { daylight } from './daylight.ts'
import { SceneryWindow } from './stream.ts'
import { Primitives } from './primitives.ts'
import { monitor } from './monitor.ts'
import { loftDiagnostics } from './diagnostics.ts'
import { drawEverything } from '../garage/warm-up.ts'
import { watchRenderer, forgetPictures } from '../release-renderer.ts'
import { loftCamera, loftPitch } from './camera.ts'
import type { SharedView } from '../track-camera.ts'
import { floorOpenings } from './floor-layout.ts'
import { hazardArt } from './hazard-art.ts'
import { loftStorage } from './storage.ts'
import { sectionArt } from './art.ts'
import { connectLoft, present } from './network.ts'
import { carModels } from './models.ts'
import * as pc from 'playcanvas'
import '../touch-controls.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep, type Controls } from '../driving.ts'
import { negotiateSharedView } from '../track-camera.ts'
import { LoftRace } from './race.ts'
import { height, opening, spill, insulation, tapes, tilt } from './hazards.ts'
import { span, firstSection, type Part } from './route.ts'
import { transitionProfile, joistSupported, elevation, hatchBridge, forkOpening } from './elevation.ts'

const canvas = document.querySelector('canvas')!
const app = new pc.Application(canvas)
watchRenderer(app)
let destroyed=false
app.once('destroy',()=>{destroyed=true})
// The shared camera uses the negotiated viewport, so do not retain the
// canvas's default 2:1 intrinsic aspect ratio (300×150).
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW)
const decorate = sectionArt(app)
const pool = new Primitives()
const storage = loftStorage(app,pool)
const decks = prepareDecks(app,pool)
const hazardModels = hazardArt(app)
const camera = new pc.Entity()
camera.addComponent('camera', { projection: pc.PROJECTION_ORTHOGRAPHIC, farClip: 3000, toneMapping: pc.TONEMAP_NEUTRAL, gammaCorrection: pc.GAMMA_SRGB, clearColor: new pc.Color(.14,.11,.1) })
camera.setEulerAngles(-70,0,0)
app.root.addChild(camera)
const sun = daylight(app)
const materials = new Map<string,pc.StandardMaterial>()
function box(parent: pc.Entity, tint: string, x:number, y:number, z:number, w:number, d:number, h:number, angle=0) {
  let mat = materials.get(tint)
  if (!mat) {
    mat = new pc.StandardMaterial()
    mat.diffuse.fromString(tint)
    mat.update()
    materials.set(tint, mat)
  }
  const node = pool.take('box',mat)
  node.setLocalPosition(x,z,y)
  node.setLocalScale(w,h,d)
  node.setLocalEulerAngles(0,-angle*180/Math.PI,0)
  parent.addChild(node)
  return node
}

const colours = ['#ffb51b','#55baff','#f95d52','#72da98']
const models = colours.map(colour => {
  const car = new pc.Entity()
  const shadow = storage.carShadow()
  box(car,'#23212a',0,0,4,31,22,7)
  box(car,colour,0,0,8,38,19,8)
  box(car,'#293649',-3,0,14,20,16,6)
  box(car,colour,-5,0,17,10,15,2)
  for (const side of [-6,6]) box(car,'#fff8ce',17,side,12,4,5,2)
  app.root.addChild(car)
  return { car, shadow }
})

function* features(root: pc.Entity, part: Part, updates: Array<() => void>) {
  const id = part.id
  yield* decks(root,part,updates,storage)
  if (id === 'tunnel') {
    const lid = storage.tunnel(root)
    updates.push(() => {
      lid.enabled = !race.drivers.some(d => d.active && Math.abs(d.car.x-part.start-600)<260)
    })
  }
  if (id === 'lamps') {
    for (const lamp of part.lamps) {
      const shade = new pc.Entity()
      root.addChild(shade)
      if(!hazardModels.make('LoftPendant',shade,0,0,0,50,50,35)) {
        box(shade,'#ce4826',0,0,12,48,48,14).render!.type = 'cylinder'
        box(shade,'#ffd376',0,0,6,50,50,3).render!.type = 'cylinder'
      }
      const [light,shadow] = storage.lamp(root,lamp.x)
      const cord = box(root,'#30272c',lamp.x,0,0,3,3,1)
      updates.push(()=>{
        const swing = lamp.y-lamp.side*39
        const rise = Math.sqrt(130**2-swing**2)
        shade.setLocalPosition(lamp.x,144-rise,lamp.y)
        shadow.setLocalPosition(lamp.x+6,.42,lamp.y+9)
        light.setLocalPosition(lamp.x,.48,lamp.y)
        cord.setLocalPosition(lamp.x,163-rise/2,lamp.y-swing/2)
        cord.setLocalScale(3,130,3)
        cord.setLocalEulerAngles(-Math.asin(swing/130)*180/Math.PI,0,0)
      })
    }
  }
  if (id === 'tapes') {
    for (const [i,x] of tapes.entries()) {
      yield
      const tape = new pc.Entity()
      root.addChild(tape)
      if(!hazardModels.make('LoftVHS',tape,0,0,0,65,12,70)) {
        box(tape,'#21202a',0,0,35,65,12,70)
        box(tape,'#eee0bf',0,-part.sign*6.5,49,48,1,14)
      }
      const reveal=storage.cassette(tape,i,part.sign)
      const shade=storage.cast(root,x,43*part.sign,.5,82,30)
      updates.push(()=>{
        const fallen=tilt(part,i)
        const lean=Math.sin(fallen*Math.PI/2)
        // The upright tape projects over cars behind it. Use the same
        // cutaway convention as the tunnel, retaining a translucent outline.
        // Project the 70-unit leading edge along the camera's 70° pitch.
        const reach=-part.sign*70*lean-25.48*Math.cos(fallen*Math.PI/2)
        reveal(fallen<1 && race.drivers.some(({active,car})=>active &&
          Math.abs(car.x-part.start-x)<53 &&
          Math.abs(car.y-3-part.sign*43-reach/2)<19+Math.abs(reach)/2))
        tape.setLocalPosition(x,.2+6.45*lean,43*part.sign)
        tape.setLocalEulerAngles(-part.sign*90*fallen,0,0)
        shade.setLocalPosition(x+9-6*lean,.5,part.sign*(43-35*lean)+14-10*lean)
        shade.setLocalScale(82,1,52+40*lean)
      })
    }
  }
  if (id === 'insulation') {
    if(!hazardModels.make('LoftInsulation',root,0,0,0,1,part.sign,1)) {
      for(let x=460;x<760;x+=40) box(root,'#df847c',x,insulation(x)*part.sign,3,40,84,6)
    }
  }
  if (id === 'packing') {
    for (const patch of spill) {
      storage.packing(root,patch.x,patch.y)
      if(!hazardModels.make('LoftPackingScatter',root,patch.x,patch.y,0,180,106,95,patch.x>500?Math.PI:0))
        for(let i=0;i<28;i++) {
          if(i%12===0)yield
          box(root,'#f4ecd9',patch.x+(i*71)%166-83,patch.y+(i*33)%92-46,4,16,8,6,i)
        }
    }
  }
  if (id === 'rollers') {
    for (const roll of part.rollers) {
      const drum=hazardModels.make('LoftPaperRoll',root,roll.x,0,16,32,32,32)
        ?? box(root,'#c64d32',roll.x,0,16,32,32,32)
      if(drum.render?.type==='box')drum.render.type='cylinder'
      const shade=storage.cast(root,roll.x,0,.5,46,42)
      updates.push(() => {
        drum.setLocalPosition(roll.x,16,roll.y)
        drum.setLocalEulerAngles(0,-roll.y/16*180/Math.PI,90)
        shade.setLocalPosition(roll.x+4,.5,roll.y+6)
      })
    }
  }
}

function scene(part:Part) {
  const updates: Array<() => void> = []
  const root=new pc.Entity()
  root.setPosition(part.start,transitionProfile(part)?0:part.entryHeight,0)
  app.root.addChild(root)
  return {
    construct:build(part,root,updates),
    animate() { for(const update of updates) update() },
    retire() {
      // Hide the retired section even if the camera immediately reverses.
      root.enabled=false
      updates.length=0
      return pool.release(root)
    },
  }
}

function* build(part: Part, root:pc.Entity, updates:Array<()=>void>) {
  const { gap, kind } = part
  storage.floor(root,part)
  const profile=transitionProfile(part)
  // The upper boarded loft is carried by structural timbers. These sit
  // below the driving surface, rather than altering collision geometry.
  if(!profile && part.entryHeight) {
    for(const y of [-505,505]) {
      storage.timber(root,600,y,-part.entryHeight/2,1200,14,part.entryHeight,0,true)
      for(const x of [140,600,1060]) storage.timber(root,x,y,-part.entryHeight/2,20,36,part.entryHeight,0,true)
      yield
    }
  }
  const cuts=floorOpenings(part)
  // Reveal depth and structural timber below the actual visual cutout,
  // rather than painting a black square on an intact floor plane.
  for(const opening of cuts) {
    const {left,right,near,far}=opening
    const w=right-left,d=far-near,cx=(left+right)/2,cy=(near+far)/2
    storage.below(root,cx,cy,w,d)
    for(const x of [left-3,right+3]) storage.timber(root,x,cy,-10,6,d,20,0,true)
    for(const y of [near-3,far+3]) storage.timber(root,cx,y,-10,w,6,20,0,true)
    for(let x=left+30;x<right;x+=74) storage.timber(root,x,cy-15,-53,11,d+35,22,0,true)
    yield
  }
  if(gap) storage.joists(root,gap.y)
  for (let i = 0; i < 12; i++) {
    if(i%5===0) yield
    const x = i * 100 + 50
    if (gap && i >= 4 && i < 8) continue
    if (!profile && !part.path && i % 3 === 0 && (kind<4 || i===0)) {
      const angle = Math.atan2(part.line[i+1]-part.line[i],100)
      storage.mark(root,x,(part.line[i]+part.line[i+1])/2,angle)
    }
  }
  if (part.path) for (let d=120; d<part.path.length; d+=140) {
    if(d%420===120) yield
    const { x,y,heading } = part.path.pose(d)
    storage.mark(root,x,y,heading)
  }
  if (!part.path) for (const [i,wall] of part.walls.entries()) {
    if(i%4===0) yield
    const x = wall.x - part.start
    const { y, heading, length } = wall
    const colour = ['#9f603b','#735054','#946138','#578486'][kind%4]
    if(profile) {
      const a=x-wall.length,b=x+wall.length
      const side=Math.sign(y),edge=side*105
      const ha=elevation(part,a,edge),hb=elevation(part,b,edge),angle=Math.atan2(hb-ha,b-a)
      // Thin continuous rail shows the collision limit; actual stored boxes
      // and visible framing sit behind it instead of covering the ramp.
      const rail=storage.timber(root,x,edge+side*4,(ha+hb)/2+5,Math.hypot(b-a,hb-ha),8,10,0,true)
      rail.setLocalEulerAngles(0,0,angle*180/Math.PI)
      const h=Math.max(0,elevation(part,x,edge))
      if(part.id==='box-stairs') {
        for(let z=0;z<h;z+=32) storage.supportBox(root,x,y,z,93,86,Math.min(32,h-z),i)
        storage.supportBox(root,x,y,h,93,86,34+i%4*3,i,true)
      } else if(i%4<2) {
        if(h>12) storage.timber(root,x,y,h/2,82,70,h,0,true)
        storage.supportBox(root,x,y,h,86,76,29+i%3*6,i,true)
      } else storage.timber(root,x,y,h/2+10,15,84,h+20,0,true)
      continue
    }
    if(storage.carton(root,part,i)) continue
    box(root,'#694a37',x+2,y+4,1,length*2,wall.width*2+2,2,heading)
    const lift = (Math.floor(i/2)%5)*.24
    box(root,colour,x,y,19+lift,length*2-5,wall.width*2-1,36,heading)
    if (storage.lid(root,part,i,lift)) continue
    box(root,kind===1?'#bb9161':'#deae74',x,y,38+lift,13,wall.width*2-2,2,heading)
  }
  yield
  yield* features(root,part,updates)
  decorate.attach(part,root)
}

const params = new URLSearchParams(location.search)
const picker = document.querySelector<HTMLSelectElement>('#sections')!
picker.onchange = () => {
  params.set('section',picker.value)
  params.delete('seed')
  location.search = params.toString()
}
const auto = params.has('auto')
// Opt-in dev inspection only: a stationary render camera, not a race restart,
// and never a network camera. Normal gameplay and autopilot are untouched.
const inspected=import.meta.env.DEV && params.get('review')==='1' && !auto && !params.has('network')
  ? Number(params.get('inspect')) : 0
const staticInspection=Number.isFinite(inspected) && inspected>=100 && inspected<=1100
function createRace(seed: number) {
  return new LoftRace(seed,firstSection(seed,params.get('section')))
}
const randomSeed = () => crypto.getRandomValues(new Int32Array(1))[0]
const supplied = params.get('seed')
let race = createRace(supplied && /^-?\d+$/.test(supplied) ? Number(supplied) | 0 : randomSeed())
const scenery = new SceneryWindow(scene,{synchronous:params.get('streaming')==='sync'})
const stats = params.get('stream')==='1' ? monitor(app.graphicsDevice) : undefined
let diagnostics:ReturnType<typeof loftDiagnostics>|undefined
const edge = document.querySelector<HTMLElement>('#loftBoundary')!
let network:ReturnType<typeof connectLoft>
let boundary:SharedView|undefined
let previousNetworkTime:number|undefined
let previousNetworkPhase:string|undefined
let halfWidth=0
function fitCamera() {
  const fit=loftCamera(boundary??race.view,canvas.clientWidth || innerWidth,canvas.clientHeight || innerHeight)
  camera.camera!.orthoHeight=fit.orthoHeight
  halfWidth=fit.halfWidth
  edge.hidden=canvas.style.visibility!=='visible' || staticInspection || (!!network && !boundary)
  Object.assign(edge.style,{width:fit.widthFraction*100+'%',height:fit.heightFraction*100+'%'})
}
app.once('destroy',()=>{scenery.clear();pool.destroy();stats?.destroy()})
function resize() {
  if(destroyed) return
  app.resizeCanvas(innerWidth,innerHeight)
  app.setCanvasResolution(pc.RESOLUTION_AUTO)
  race.view = negotiateSharedView([{width:innerWidth,height:innerHeight}])
  fitCamera()
}
window.addEventListener('resize',resize)
resize()
const buttons = bindDrivingButtons((direction,time)=>network?.room.steeringPointer(direction,time))
const keys = new Set<string>()
function reset(seed: number) {
  scenery.clear()
  stats?.reset()
  diagnostics?.matchFinished(false)
  started = false
  race = createRace(seed)
  info.setAttribute('title', 'Seed ' + seed)
  resize()
  if (!network) {
    keys.clear()
    buttons.clear()
  }
}
document.querySelector('#reset')!.addEventListener('click',()=>reset(race.road.seed))
function newLoft() {
  params.delete('seed')
  params.delete('section')
  history.replaceState(null,'',location.pathname + (params.size ? '?' + params : ''))
  reset(randomSeed())
}
document.querySelector('#new')!.addEventListener('click',newLoft)
window.addEventListener('keydown', e => {
  if (!network && e.code === 'KeyR' && !e.repeat) newLoft()
  keys.add(e.code)
})
window.addEventListener('keyup', e => keys.delete(e.code))
window.addEventListener('blur',()=>keys.clear())
const info = document.querySelector<HTMLElement>('#info')!
info.setAttribute('title', 'Seed ' + race.road.seed)
const banner = document.querySelector('#banner')!
const lives = document.querySelector('#lives')!
const counters = colours.map(colour => {
  const badge = document.createElement('span')
  badge.style.color = colour
  lives.append(badge)
  return badge
})
const names = [auto?'Gold':'You','Blue','Red','Green']
const selectModel = carModels(app)

let lag = 0
let started = false
// The simulation treats fallen tapes as a slowdown at floor level. Raise
// only the model and its contact shadow to the thickness of the cassette.
function tapeSurface(part:Part,x:number,y:number) {
  let lift=0
  for(let i=0;i<tapes.length;i++) {
    const fall=tilt(part,i)
    if(!fall) continue
    const edge=Math.max(Math.abs(x-tapes[i])-34,Math.abs(y*part.sign-8)-35)
    const support=Math.max(0,Math.min(1,1-edge/15))
    lift=Math.max(lift,13.4*support*fall)
  }
  return lift
}

function renderView() {
  if(!staticInspection || started || network) return race.camera
  const part=race.road.at(race.camera.x)
  if(part.path) {
    const pose=part.path.pose(part.path.length*inspected/span)
    return {x:part.start+pose.x,y:pose.y}
  }
  const x=part.start+inspected
  return {x,y:race.road.centre(x)}
}
app.on('update', (dt:number) => {
  lag += network ? fixedStep : Math.min(dt,.1)
  while (lag >= fixedStep) {
    const input: Controls = {
      gas:keys.has('ArrowUp') || keys.has('KeyW'), brake:keys.has('ArrowDown') || keys.has('KeyS'),
      left:keys.has('ArrowLeft') || keys.has('KeyA'), right:keys.has('ArrowRight') || keys.has('KeyD'),
      boost:keys.has('ShiftLeft') || keys.has('ShiftRight'),
    }
    buttons.apply(input)
    if (auto || input.gas || input.boost) started = true
    if (network) network.drive(input)
    else if (started) race.tick(auto ? undefined : input)
    lag -= fixedStep
  }
  if (network) {
    const frame = network.room.frame(dt*1000)
    if (!frame?.loft) return
    const {state,race:result}=frame.loft
    diagnostics?.matchFinished(result.phase==='finished')
    const newMatch=result.phase==='countdown' && (previousNetworkPhase==='practice'||previousNetworkPhase==='finished')
    if (state.seed!==race.road.seed || newMatch || (previousNetworkTime!==undefined && state.time<previousNetworkTime)) reset(state.seed)
    previousNetworkTime=state.time
    previousNetworkPhase=result.phase
    const view=present(race,frame)
    if (view?.width!==boundary?.width || view?.height!==boundary?.height) { boundary=view;fitCamera() }

  }
  if(!network) diagnostics?.matchFinished(race.winner!==undefined)
  const before=scenery.arrivals
  const busy=scenery.busy
  const start=stats ? performance.now() : 0
  scenery.step(race.road.active,renderView().x,halfWidth)
  stats?.record(start,performance.now()-start,!!busy || scenery.arrivals!==before,scenery,pool.count)
  for (const {car,active,slot,lives} of race.drivers) {
    const { car:model, shadow } = models[slot]
    model.enabled = shadow.enabled = active
    counters[slot].textContent = lives ? (network?.read().slot===slot ? ' You ' : ' ●')+lives : ''
    if (!active || !race.road.at(car.x)) continue
    const surface = race.road.at(car.x)
    const local = car.x - surface.start
    const lift=surface.id==='tapes'?tapeSurface(surface,local,car.y):0
    model.setPosition(car.x,(car.z??0)+lift,car.y)
    const overHatch=surface.id==='hatch-bridge' && local>hatchBridge.left && local<hatchBridge.right && Math.abs(car.y)>hatchBridge.bridgeHalf && Math.abs(car.y)<hatchBridge.half
    const overGap = overHatch || forkOpening(surface,local,car.y) || !joistSupported(surface,car.x,car.y) || (surface.id === 'jump' || (surface.id === 'bypass' && car.y*surface.sign <= 0)) && local > opening.left && local < opening.right
    shadow.enabled = !overGap
    const floor = height(surface,local,car.y)
    const air = Math.max(0,(car.z ?? 0)-floor)
    const grade = (height(surface,local+2,car.y)-height(surface,local-2,car.y))/4
    const dx=2+air*.12
    shadow.setPosition(car.x+dx,floor+lift+1+grade*dx,car.y+2+air*.15)
    const bank=(height(surface,local,car.y+2)-height(surface,local,car.y-2))/4
    shadow.setEulerAngles(-Math.atan(bank)*180/Math.PI,-car.heading*180/Math.PI,Math.atan(grade)*180/Math.PI)
    const slope = car.vz === undefined ? grade : car.vz/Math.max(100,car.vx)
    model.setEulerAngles(-Math.atan(bank)*180/Math.PI,-car.heading*180/Math.PI,Math.atan(slope)*180/Math.PI)
  }
  const {x,y} = renderView()
  const cameraPart=race.road.at(x)
  camera.setPosition(x,1000+elevation(cameraPart,x-cameraPart.start),y+1000/Math.tan(loftPitch))
  const me = race.drivers[network?.read().slot ?? 0]
  buttons.meter(me.car.charge)
  info.textContent = (staticInspection && !started && !network ? 'Art view · ' : 'R'+race.round+' · ')+(1+Math.floor(x/span))+' / '+race.road.at(x).name
  // Optional browser art review: read-only location evidence for repeatable
  // mid-section screenshots, without driving or moving the camera for tests.
  if (import.meta.env.DEV && params.get('review') === '1') {
    const part = race.road.at(x)
    info.dataset.artReview = JSON.stringify({ seed:race.road.seed, index:part.index,
      id:part.id, sign:part.sign, localX:x-part.start, cameraX:x, entryHeight:part.entryHeight, exitHeight:part.exitHeight,
      mode:staticInspection&&!started&&!network?'static':'drive' })
  }
  if (network) {
    if (network.auto) info.textContent += ' · Autopilot'
    if (params.has('metrics')) info.textContent += ' · Added RTT '+network.latency+' ms' + (network.jitter?' / jitter '+network.jitter+' ms':'') + ' / seed '+race.road.seed
    return
  }
  if(staticInspection&&!started&&!network) { banner.textContent=''; return }
  banner.textContent = race.roundWinner !== undefined ?
    names[race.roundWinner]+' won the '+(race.winner === undefined?'round':'match') :
    !me.lives ? 'Out · Watching' : !me.active ? 'Life lost · Back next round' :
    !started ? 'Gold car · Hold gas to start' : race.countdown > 0 ? (auto?'Autopilot':'You drive gold')+' · '+Math.ceil(race.countdown) :
    me.outside ? 'Catch up!' : ''
})
async function boot() {
  banner.textContent='Preparing the Loft…'
  await Promise.all([storage.ready,decorate.ready,hazardModels.ready,...models.map(({car},slot)=>selectModel(car,0,colours[slot]))])
  if(destroyed) return
  const samples = new pc.Entity()
  app.root.addChild(samples)
  storage.samples(samples)
  decks.samples(samples)
  decorate.samples(samples)
  hazardModels.samples(samples)
  const view=renderView()
  scenery.step(race.road.active,view.x,halfWidth)
  const cameraPart=race.road.at(view.x)
  camera.setPosition(view.x,1000+elevation(cameraPart,view.x-cameraPart.start),view.y+1000/Math.tan(loftPitch))
  drawEverything(app,camera.camera!,sun.light!)
  samples.destroy()
  forgetPictures(app)
  banner.textContent=''
  network=connectLoft(async (field,shouldWarm)=>{
    await Promise.all(field.map(({slot,model})=>selectModel(models[slot].car,model??0,colours[slot])))
    if(!destroyed && shouldWarm()) { drawEverything(app,camera.camera!,sun.light!);forgetPictures(app) }
  })
  diagnostics=loftDiagnostics(document)
  app.start()
  canvas.style.visibility='visible'
  fitCamera()
}
window.addEventListener('graphicslost',()=>{banner.textContent='Graphics unavailable. Refresh to retry.'})
void boot().catch(error=>{
  console.error('Loft startup failed',error)
  banner.textContent='Could not prepare the Loft. Refresh to retry.'
})
