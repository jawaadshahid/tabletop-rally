import * as pc from 'playcanvas'
import '../touch-controls.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep, type Controls } from '../driving.ts'
import { negotiateSharedView } from '../track-camera.ts'
import { LoftRace } from './race.ts'
import { span, type section } from './route.ts'

const canvas = document.querySelector('canvas')!
const app = new pc.Application(canvas)
const camera = new pc.Entity()
camera.addComponent('camera', { projection: pc.PROJECTION_ORTHOGRAPHIC, farClip: 3000, clearColor: new pc.Color(.14,.11,.1) })
camera.setEulerAngles(-70,0,0)
app.root.addChild(camera)
const sun = new pc.Entity()
sun.addComponent('light', { type: 'directional', intensity: 1.1 })
sun.setEulerAngles(-55,30,0)
app.root.addChild(sun)
app.scene.ambientLight.set(.62,.57,.53)
const materials = new Map<string,pc.StandardMaterial>()
function box(parent: pc.Entity, tint: string, x:number, y:number, z:number, w:number, d:number, h:number, angle=0) {
  let mat = materials.get(tint)
  if (!mat) {
    mat = new pc.StandardMaterial()
    mat.diffuse.fromString(tint)
    mat.update()
    materials.set(tint, mat)
  }
  const node = new pc.Entity()
  node.addComponent('render', { type:'box', material:mat })
  node.setLocalPosition(x,z,y)
  node.setLocalScale(w,h,d)
  node.setLocalEulerAngles(0,-angle*180/Math.PI,0)
  parent.addChild(node)
}

const colours = ['#ffb51b','#55baff','#f95d52','#72da98']
const models = colours.map(colour => {
  const car = new pc.Entity()
  box(car,'#312323',2,2,.6,41,23,1)
  box(car,'#23212a',0,0,4,31,22,7)
  box(car,colour,0,0,8,38,19,8)
  box(car,'#293649',-3,0,14,20,16,6)
  box(car,colour,-5,0,17,10,15,2)
  for (const side of [-6,6]) box(car,'#fff8ce',17,side,12,4,5,2)
  app.root.addChild(car)
  return car
})

function build(part: ReturnType<typeof section>) {
  const root = new pc.Entity()
  const { gap, kind } = part
  root.setPosition(part.start,0,0)
  for (let i = 0; i < 12; i++) {
    const x = i * 100 + 50
    if (gap && i >= 4 && i < 8) {
      for (const offset of [-34,34]) box(root,'#dfb57a',x,gap.y+offset,-6,100,67,12)
      continue
    }
    box(root,i%2 ? '#af8962':'#b99068',x,0,-6,99.6,850,12)
    if (i % 3 === 0) {
      const angle = Math.atan2(part.line[i+1]-part.line[i],100)
      for (const side of [-1,1]) {
        box(root,'#ffe6a8',x - side*6*Math.sin(angle),(part.line[i]+part.line[i+1])/2 + side*6*Math.cos(angle),1,22,5,1,angle-side*.6)
      }
    }
  }
  for (const wall of part.walls) {
    const x = wall.x - part.start
    const { y, heading, length } = wall
    const colour = ['#9f603b','#735054','#946138','#578486'][kind]
    box(root,'#694a37',x+2,y+4,1,length*2,94,2,heading)
    box(root,colour,x,y,19,length*2-5,91,36,heading)
    box(root,kind===1?'#bb9161':'#deae74',x,y,38,13,90,2,heading)
  }
  app.root.addChild(root)
  return root
}

const params = new URLSearchParams(location.search)
const auto = params.has('auto')
let race = new LoftRace(Number(params.get('seed') ?? 42) | 0)
const tiles = new Map<number,pc.Entity>()
function resize() {
  app.resizeCanvas(innerWidth,innerHeight)
  app.setCanvasResolution(pc.RESOLUTION_AUTO)
  race.view = negotiateSharedView([{width:innerWidth,height:innerHeight}])
  camera.camera!.orthoHeight = race.view.height / 2 * Math.sin(70*Math.PI/180)
}
window.addEventListener('resize',resize)
resize()
const buttons = bindDrivingButtons()
const keys = new Set<string>()
function reset(seed: number) {
  for (const tile of tiles.values()) tile.destroy()
  tiles.clear()
  started = false
  race = new LoftRace(seed)
  resize()
  keys.clear()
  buttons.clear()
}
document.querySelector('#reset')!.addEventListener('click',()=>reset(race.road.seed))
document.querySelector('#new')!.addEventListener('click',()=>{
  const seed = crypto.getRandomValues(new Int32Array(1))[0]
  params.set('seed',String(seed))
  history.replaceState(null,'','?'+params)
  reset(seed)
})
window.addEventListener('keydown', e => {
  if (e.code === 'KeyR' && !e.repeat) reset(race.road.seed)
  keys.add(e.code)
})
window.addEventListener('keyup', e => keys.delete(e.code))
window.addEventListener('blur',()=>keys.clear())
const info = document.querySelector('#info')!
const banner = document.querySelector('aside')!
const lives = document.querySelector('#lives')!
const counters = colours.map(colour => {
  const badge = document.createElement('span')
  badge.style.color = colour
  lives.append(badge)
  return badge
})
const names = [auto?'Gold':'You','Blue','Red','Green']
let lag = 0
let started = false
app.on('update', (dt:number) => {
  lag += Math.min(dt,.1)
  while (lag >= fixedStep) {
    const input: Controls = {
      gas:keys.has('ArrowUp') || keys.has('KeyW'), brake:keys.has('ArrowDown') || keys.has('KeyS'),
      left:keys.has('ArrowLeft') || keys.has('KeyA'), right:keys.has('ArrowRight') || keys.has('KeyD'),
      boost:keys.has('ShiftLeft') || keys.has('ShiftRight'),
    }
    buttons.apply(input)
    if (auto || input.gas || input.boost) started = true
    if (started) race.tick(auto ? undefined : input)
    lag -= fixedStep
  }
  for (const [i,tile] of tiles) if (!race.road.active.has(i)) {
    tile.destroy()
    tiles.delete(i)
  }
  for (const [i,part] of race.road.active) if (!tiles.has(i)) tiles.set(i,build(part))
  for (const {car,active,slot,lives} of race.drivers) {
    const model = models[slot]
    model.enabled = active
    model.setPosition(car.x,0,car.y)
    model.setEulerAngles(0,-car.heading*180/Math.PI,0)
    counters[slot].textContent = ' ●'+lives
  }
  const {x,y} = race.camera
  camera.setPosition(x,1000,y+1000/Math.tan(70*Math.PI/180))
  const me = race.drivers[0]
  buttons.meter(me.car.charge)
  info.textContent = 'R'+race.round+' · '+(1+Math.floor(x/span))+' / '+race.road.at(x).name
  banner.textContent = race.roundWinner !== undefined ?
    names[race.roundWinner]+' won the '+(race.winner === undefined?'round':'match') :
    !me.lives ? 'Out · Watching' : !me.active ? 'Life lost · Back next round' :
    !started ? 'Gold car · Hold gas to start' : race.countdown > 0 ? (auto?'Autopilot':'You drive gold')+' · '+Math.ceil(race.countdown) :
    me.outside ? 'Catch up!' : ''
})
app.start()
