import { SceneryWindow } from './stream.ts'
import { Primitives } from './primitives.ts'
import { monitor } from './monitor.ts'
import { drawEverything } from '../garage/warm-up.ts'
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
import { broken, height, opening, spill, insulation, tapes, tilt } from './hazards.ts'
import { span, firstSection, type Part } from './route.ts'

const canvas = document.querySelector('canvas')!
const app = new pc.Application(canvas)
// The shared camera uses the negotiated viewport, so do not retain the
// canvas's default 2:1 intrinsic aspect ratio (300×150).
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW)
const decorate = sectionArt(app)
const pool = new Primitives()
const storage = loftStorage(app,pool)
const camera = new pc.Entity()
camera.addComponent('camera', { projection: pc.PROJECTION_ORTHOGRAPHIC, farClip: 3000, toneMapping: pc.TONEMAP_NEUTRAL, gammaCorrection: pc.GAMMA_SRGB, clearColor: new pc.Color(.14,.11,.1) })
camera.setEulerAngles(-70,0,0)
app.root.addChild(camera)
const sun = new pc.Entity()
sun.addComponent('light', { type: 'directional', color: new pc.Color(1,.93,.84), intensity: 1.35 })
sun.setEulerAngles(-55,30,0)
app.root.addChild(sun)
app.scene.ambientLight.set(.31,.30,.29)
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
  function plank(a: number,b: number,tint: string) {
    const deck = box(root,tint,0,0,0,1,1,1)
    const rails = [-99,99].map(y => box(root,'#ffca5b',0,y,0,1,1,1))
    function position() {
      const from = height(part,a), to = height(part,b)
      const angle = Math.atan2(to-from,b-a)
      for (const node of [deck,...rails]) {
        const main = node === deck
        const offset = main ? -5 : 1
        node.setLocalScale(Math.hypot(b-a,to-from),main?10:2,main?210:9)
        node.setLocalPosition((a+b)/2-Math.sin(angle)*offset,(from+to)/2+Math.cos(angle)*offset,node.getLocalPosition().z)
        node.setLocalEulerAngles(0,0,angle*180/Math.PI)
      }
    }
    position()
  }
  if (id === 'jump' || id === 'bypass') {
    box(root,'#573824',380,0,13,120,200,26)
    box(root,'#76442c',726,0,30,228,202,60)
    plank(200,440,'#c59258')
    yield
    plank(440,opening.left,'#df8737')
    plank(opening.right,840,'#c99f64')
    plank(840,1040,'#af7542')
    yield
    for (const x of [318,374,430,685,744]) {
      for (const side of [-1,1]) box(root,'#fff2b4',x,side*14,height(part,x)+4,45,7,2,-side*.66)
    }
  }
  if (id === 'bypass') {
    const { left, right, height } = opening
    box(root,'#a66638',(left+right)/2,part.sign*52.5,height-6,right-left,105,12)
    for (let i=0;i<6;i++) box(root,'#ffe799',left+9+i*18,part.sign*52,height+1,8,100,2)
  }
  if (id === 'tunnel') {
    const lid = box(root,'#bc7742',600,0,49,310,142,8)
    const tape = box(root,'#ffcf88',600,0,54,32,142,2)
    updates.push(() => {
      lid.enabled = tape.enabled = !race.drivers.some(d => d.active && Math.abs(d.car.x-part.start-600)<260)
    })
  }
  if (id === 'lamps') {
    for (const lamp of part.lamps) {
      const shade = new pc.Entity()
      root.addChild(shade)
      box(shade,'#ffdb64',0,0,0,34,34,24).render!.type = 'sphere'
      box(shade,'#ce4826',0,0,12,48,48,14).render!.type = 'cylinder'
      box(shade,'#ffd376',0,0,6,50,50,3).render!.type = 'cylinder'
      box(shade,'#403137',0,0,23,16,16,10).render!.type = 'cylinder'
      const shadow = box(root,'#714535',lamp.x,0,1,52,50,1)
      shadow.render!.type = 'cylinder'
      const cord = box(root,'#30272c',lamp.x,0,0,3,3,1)
      updates.push(()=>{
        const swing = lamp.y-lamp.side*39
        const rise = Math.sqrt(130**2-swing**2)
        shade.setLocalPosition(lamp.x,144-rise,lamp.y)
        shadow.setLocalPosition(lamp.x,1,lamp.y+lamp.speed*.075)
        cord.setLocalPosition(lamp.x,170-rise/2,lamp.y-swing/2)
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
      tape.setLocalPosition(x,6,43*part.sign)
      box(tape,'#21202a',0,0,29,65,12,70)
      box(tape,['#ef6949','#53afa6','#eeaf3f'][i%3],0,0,65,62,10,2)
      box(tape,'#eee0bf',0,-part.sign*6.5,49,48,1,14)
      box(tape,'#fff3d9',0,part.sign*6.5,48,45,1,13)
      for (const offset of [-17,17]) {
        box(tape,'#b4aea1',offset,part.sign*6.5,24,16,1,16)
        box(tape,'#38343c',offset,part.sign*7.5,24,8,1,8)
      }
      updates.push(()=>tape.setLocalEulerAngles(-part.sign*90*tilt(part,i),0,0))
    }
  }
  if (id === 'insulation') {
    for (let x=460;x<760;x+=40) {
      if(x%80===60)yield
      const y = insulation(x)*part.sign
      box(root,'#df847c',x,y,1,40,84,2)
      for (let i=0;i<4;i++) {
        box(root,i%2?'#ffa998':'#ffc1a8',x,y+i*20-30,4,39,25,9,(x+i)*.07).render!.type='sphere'
      }
    }
  }
  if (id === 'packing') {
    for (const patch of spill) {
      box(root,'#d8b88e',patch.x,patch.y,1,180,106,2)
      for (let i=0;i<28;i++) {
        if(i%12===0) yield
        box(root,i%3?'#f4ecd9':'#fffbee',patch.x+(i*71)%166-83,patch.y+(i*33)%92-46,4,16,8,6,i)
      }
    }
  }
  if (id === 'hatch' || id === 'jump' || id === 'bypass') {
    const [a,b,w] = id === 'hatch' ? [420,780,54] : [opening.left,opening.right,105]
    box(root,'#241b1b',(a+b)/2,0,1,b-a,w*2,2)
    for (const side of [-1,1]) box(root,'#ed963f',(a+b)/2,side*w,3,b-a,6,4)
    yield
    for (const x of [a,b]) for (let y=-w+9;y<w;y+=19) box(root,'#ffbc51',x,y,3,15,9,3,.5)
  }
  if (id === 'boards' || id === 'gaps') {
    for (const board of part.boards) {
      yield
      const y = board.side*52
      box(root,'#261b17',board.x,y,1,140,105,2)
      const panel = new pc.Entity()
      root.addChild(panel)
      box(panel,'#9c6542',0,0,3,140,104,4)
      for (let i=0;i<5;i++) box(panel,'#45271c',i%2*9-5,i*20-40,6,34,5,2,i%2 ? .87 : -.87)
      for (const side of [-1,1]) box(panel,'#ffc059',side*64,0,6,7,103,2)
      updates.push(() => {
        panel.enabled = board.timer < broken
        panel.setLocalPosition(board.x,board.timer<0 ? 0 : Math.abs(5*Math.sin(board.timer*50)),y)
      })
    }
  }
  if (id === 'rollers') {
    for (const roll of part.rollers) {
      const drum = box(root,'#c64d32',roll.x,0,16,32,32,32)
      drum.render!.type = 'cylinder'
      const band = box(root,'#ffdc8a',roll.x,0,16,34,8,34)
      band.render!.type = 'cylinder'
      for (const node of [drum,band]) {
        node.setLocalEulerAngles(0,0,90)
        updates.push(() => node.setLocalPosition(roll.x,16,roll.y))
      }
    }
  }
}

function scene(part:Part) {
  const updates: Array<() => void> = []
  const root=new pc.Entity()
  root.setPosition(part.start,0,0)
  app.root.addChild(root)
  return {
    construct:build(part,root,updates),
    animate() { for(const update of updates) update() },
    retire() {
      // Hide the retired section even if the camera immediately reverses.
      root.enabled=false
      return pool.release(root)
    },
  }
}

function* build(part: Part, root:pc.Entity, updates:Array<()=>void>) {
  const { gap, kind } = part
  storage.floor(root,part)
  for (let i = 0; i < 12; i++) {
    if(i%5===0) yield
    const x = i * 100 + 50
    if (gap && i >= 4 && i < 8) {
      for (const offset of [-34,34]) box(root,'#dfb57a',x,gap.y+offset,-6,100,67,12)
      continue
    }
    box(root,i%2 ? '#af8962':'#b99068',x,0,-6,99.6,part.path ? 1700 : 850,12)
    if (!part.path && i % 3 === 0 && (kind<4 || i===0)) {
      const angle = Math.atan2(part.line[i+1]-part.line[i],100)
      for (const side of [-1,1]) {
        box(root,'#ffe6a8',x - side*6*Math.sin(angle),(part.line[i]+part.line[i+1])/2 + side*6*Math.cos(angle),1,22,5,1,angle-side*.6)
      }
    }
  }
  if (part.path) for (let d=120; d<part.path.length; d+=140) {
    if(d%420===120) yield
    const { x,y,heading } = part.path.pose(d)
    for (const side of [-1,1]) box(root,'#ffe6a8',x-side*8*Math.sin(heading),y+side*8*Math.cos(heading),1,28,6,1,heading-side*.6)
  }
  for (const [i,wall] of part.walls.entries()) {
    if(i%4===0) yield
    const x = wall.x - part.start
    const { y, heading, length } = wall
    const colour = ['#9f603b','#735054','#946138','#578486'][kind%4]
    if(storage.carton(root,part,i)) continue
    box(root,'#694a37',x+2,y+4,1,length*2,wall.width*2+2,2,heading)
    const lift = (Math.floor(i/2)%5)*.24
    box(root,colour,x,y,19+lift,length*2-5,wall.width*2-1,36,heading)
    if (storage.lid(root,part,i,lift)) continue
    if (part.path && part.walls.slice(Math.max(0,i-6),i).some(w=>Math.hypot(w.x-wall.x,w.y-wall.y)<24)) continue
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
function createRace(seed: number) {
  return new LoftRace(seed,firstSection(seed,params.get('section')))
}
const randomSeed = () => crypto.getRandomValues(new Int32Array(1))[0]
const supplied = params.get('seed')
let race = createRace(supplied && /^-?\d+$/.test(supplied) ? Number(supplied) | 0 : randomSeed())
const scenery = new SceneryWindow(scene,{synchronous:params.get('streaming')==='sync'})
const stats = params.get('stream')==='1' ? monitor() : undefined
function resize() {
  app.resizeCanvas(innerWidth,innerHeight)
  app.setCanvasResolution(pc.RESOLUTION_AUTO)
  race.view = negotiateSharedView([{width:innerWidth,height:innerHeight}])
  camera.camera!.orthoHeight = race.view.height / 2 * Math.sin(70*Math.PI/180)
}
window.addEventListener('resize',resize)
resize()
const buttons = bindDrivingButtons((direction,time)=>network?.room.steeringPointer(direction,time))
const keys = new Set<string>()
function reset(seed: number) {
  scenery.clear()
  stats?.reset()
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
let network:ReturnType<typeof connectLoft>
const selectModel = carModels(app)

let lag = 0
let started = false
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
    if (network) network.room.sendControls(input)
    else if (started) race.tick(auto ? undefined : input)
    lag -= fixedStep
  }
  if (network) {
    const frame = network.room.frame(dt*1000)
    if (!frame?.loft) return
    if (frame.loft.state.seed !== race.road.seed) reset(frame.loft.state.seed)
    const view = present(race,frame)
    if (view) camera.camera!.orthoHeight = view.height/2 * Math.sin(70*Math.PI/180)

  }
  const before=scenery.arrivals
  const busy=scenery.busy
  const start=stats ? performance.now() : 0
  const halfWidth=camera.camera!.orthoHeight*camera.camera!.aspectRatio
  scenery.step(race.road.active,race.camera.x,halfWidth)
  stats?.record(start,performance.now()-start,!!busy || scenery.arrivals!==before,scenery,pool.count)
  for (const {car,active,slot,lives} of race.drivers) {
    const { car:model, shadow } = models[slot]
    model.enabled = shadow.enabled = active
    counters[slot].textContent = lives ? (network?.read().slot===slot ? ' You ' : ' ●')+lives : ''
    if (!active || !race.road.at(car.x)) continue
    model.setPosition(car.x,car.z ?? 0,car.y)
    const surface = race.road.at(car.x)
    const local = car.x - surface.start
    const overGap = (surface.id === 'jump' || (surface.id === 'bypass' && car.y*surface.sign <= 0)) && local > opening.left && local < opening.right
    const floor = overGap ? 2 : height(surface,local)
    const air = Math.max(0,(car.z ?? 0)-floor)
    shadow.setPosition(car.x+2+air*.12,floor+1,car.y+2+air*.15)
    shadow.setEulerAngles(0,-car.heading*180/Math.PI,0)
    const slope = car.vz === undefined ? (height(surface,local+2)-height(surface,local-2))/4 : car.vz/Math.max(100,car.vx)
    model.setEulerAngles(0,-car.heading*180/Math.PI,Math.atan(slope)*180/Math.PI)
  }
  const {x,y} = race.camera
  camera.setPosition(x,1000,y+1000/Math.tan(70*Math.PI/180))
  const me = race.drivers[network?.read().slot ?? 0]
  buttons.meter(me.car.charge)
  info.textContent = 'R'+race.round+' · '+(1+Math.floor(x/span))+' / '+race.road.at(x).name
  // Optional browser art review: read-only location evidence for repeatable
  // mid-section screenshots, without driving or moving the camera for tests.
  if (import.meta.env.DEV && params.get('review') === '1') {
    const part = race.road.at(x)
    info.dataset.artReview = JSON.stringify({ seed:race.road.seed, index:part.index,
      id:part.id, sign:part.sign, localX:x-part.start, cameraX:x })
  }
  if (network) {
    if (params.has('metrics')) info.textContent += ' · Added RTT '+network.latency+' ms'
    return
  }
  banner.textContent = race.roundWinner !== undefined ?
    names[race.roundWinner]+' won the '+(race.winner === undefined?'round':'match') :
    !me.lives ? 'Out · Watching' : !me.active ? 'Life lost · Back next round' :
    !started ? 'Gold car · Hold gas to start' : race.countdown > 0 ? (auto?'Autopilot':'You drive gold')+' · '+Math.ceil(race.countdown) :
    me.outside ? 'Catch up!' : ''
})
async function boot() {
  banner.textContent='Preparing the Loft…'
  await Promise.all([storage.ready,decorate.ready,...models.map(({car},slot)=>selectModel(car,0,colours[slot]))])
  const samples = new pc.Entity()
  app.root.addChild(samples)
  storage.samples(samples)
  decorate.samples(samples)
  scenery.step(race.road.active,race.camera.x,camera.camera!.orthoHeight*camera.camera!.aspectRatio)
  camera.setPosition(race.camera.x,1000,race.camera.y+1000/Math.tan(70*Math.PI/180))
  drawEverything(app,camera.camera!,sun.light!)
  samples.destroy()
  banner.textContent=''
  network=connectLoft(async (field,shouldWarm)=>{
    await Promise.all(field.map(({slot,model})=>selectModel(models[slot].car,model??0,colours[slot])))
    if(shouldWarm()) drawEverything(app,camera.camera!,sun.light!)
  })
  app.start()
  canvas.style.visibility='visible'
}
void boot().catch(error=>{
  console.error('Loft startup failed',error)
  banner.textContent='Could not prepare the Loft. Refresh to retry.'
})
