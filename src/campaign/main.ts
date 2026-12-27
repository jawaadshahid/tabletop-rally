import * as pc from 'playcanvas'
import { newRoomUrl } from '../launch.ts'
import { controls } from './input.ts'
import { atGate, books, move, scenery, spawn, surface } from './motion.ts'

const canvas = document.querySelector('canvas')!
const tip = document.querySelector<HTMLElement>('#tip')!
const race = document.querySelector<HTMLAnchorElement>('#race')!
const stars = document.querySelector<HTMLElement>('#stars')!
function start() {
  const app = new pc.Application(canvas, { graphicsDeviceOptions: { antialias: true } })
  const resize = () => {
    app.graphicsDevice.maxPixelRatio = Math.min(devicePixelRatio, 1.5)
    canvas.style.width = canvas.style.height = ""
    app.resizeCanvas(canvas.clientWidth, canvas.clientHeight)
  }
  app.setCanvasResolution(pc.RESOLUTION_AUTO)
  resize()
  window.addEventListener('resize', resize)
  app.scene.ambientLight = new pc.Color(.64, .60, .68)
  const group = (parent = app.root) => {
    const e = new pc.Entity()
    parent.addChild(e)
    return e
  }
  const camera = group()
  camera.addComponent('camera', { fov: 58, nearClip: .05, farClip: 170, clearColor: new pc.Color(.45,.47,.68) })
  const sun = group()
  sun.addComponent('light', { type: 'directional', color: new pc.Color(1,.87,.68), intensity: 1.35,
    castShadows: true, shadowDistance: 28, shadowResolution: 1024, normalOffsetBias: .035 })
  sun.setEulerAngles(-51, 33, 0)

  const palette = new Map<string, pc.StandardMaterial>()
  const cream = '#fff0cc', ink = '#19253c', gold = '#ffc343', red = '#ef4935', teal = '#339b98'
  function shape(color: string, x: number, y: number, z: number, w: number, h: number, d: number,
    kind: 'box' | 'sphere' | 'cylinder' = 'box', parent = app.root) {
    const e = group(parent)
    let mat = palette.get(color)
    if (!mat) {
      mat = new pc.StandardMaterial()
      mat.diffuse = new pc.Color().fromString(color)
      if (color === gold) mat.emissive = new pc.Color(.48,.23,.02)
      mat.update()
      palette.set(color, mat)
    }
    e.addComponent('render', { type: kind, material: mat, castShadows: z > -30 })
    e.setLocalScale(w,h,d)
    e.setLocalPosition(x,y,z)
    return e
  }
  // Face down the Nursery straight, with the generated track's actual edge blocks.
  shape('#d8c3a2',-65,-.2,-53,145,.4,148)
  shape('#b9a6d3',7.7,14,-53,1,28,148)
  shape('#dfe6e1',-65,14,20.7,145,28,1)
  shape('#dfe6e1',-65,14,-128,145,28,1)
  shape(cream,7,.5,-53,.4,1,148)
  for (let z = 18; z > -80; z -= 4) {
    shape('#eeb7b9',7.16,13,z,.1,26,1.7)
    shape('#f0cf7e',7.04,4,z,.15,1,1,'sphere')
  }
  for (const b of scenery) {
    shape(b.color,b.x,(b.top+b.base)/2,b.z,b.w,b.top-b.base,b.d,b.round?'cylinder':'box')
      .setEulerAngles(0,-b.angle*180/Math.PI,0)
  }
  books.forEach(({x,z,w,d,top},i) => {
    const cover = [teal,red,'#7764b4',teal][i]
    shape(cream,x,top/2,z,w-.1,top-.12,d-.08)
    for (const y of [.05,top-.05]) shape(cover,x,y,z,w,.1,d)
    shape(cover,x-w/2+.08,top/2,z,.16,top,d)
  })
  // A toy rabbit looks over the reading corner.
  for (const side of [-1,1]) {
    shape(cream,-19+side*1.2,10,1,1.65,6,1.3,'sphere').rotate(0,0,-side*12)
    shape('#eeb7b9',-19+side*1.2,10,1.55,.88,4.5,.4,'sphere').rotate(0,0,-side*12)
    shape(ink,-19+side,6.8,3.27,.44,.54,.44,'sphere')
  }
  shape(cream,-19,6.5,1,5.7,5,5,'sphere')
  shape('#e58a72',-19,6,3.47,.62,.45,.35,'sphere')
  shape('#9cc3dd',-19,2.7,1,6,6,6,'sphere')
  for (const x of [-3.95,3.95]) {
    shape(cream,x,.012,-44,.1,.02,94)
    shape(teal,x,2.55,-5,.38,5.1,.38)
    shape(gold,x,5.25,-5,.64,.64,.64,'sphere')
  }
  for(let i=0;i<16;i++) for(let row=0;row<2;row++) {
    const x = -3.75+i*.5, color = (i+row)%2 ? ink : cream
    shape(color,x,4.25+row*.5,-5,.501,.5,.24)
    shape(color,x,.019,-5+row*.5,.501,.03,.501)
  }
  function star(x: number,y: number,z: number,size: number) {
    const e = group()
    e.setPosition(x,y,z)
    for (let i=0;i<4;i++) shape(gold,0,0,0,.24,1,.24,'box',e).rotate(0,0,i*45)
    e.setLocalScale(size,size,size)
    return e
  }
  const mobile = Array.from({length:12},(_,i)=>{
    const x = Math.sin(i*4)*8-3, y = 6+i%4, z = 10-i*3
    shape(cream,x,y+8,z,.025,16,.025)
    return star(x,y,z,1.1)
  })
  const tokens = [[0,3],[-9,4],[-8.64,.4]].map(([x,z]) =>
    star(x,surface(x,z)+.75,z,.88))

  const driver = group()
  shape(red,0,.61,0,.57,.64,.43,'sphere',driver)
  shape(cream,0,.55,0,.56,.12,.44,'cylinder',driver)
  shape(red,0,1.18,0,.96,.94,.96,'sphere',driver)
  shape(cream,0,1.19,0,.23,.96,.975,'sphere',driver)
  shape(ink,0,1.17,-.19,.93,.47,.74,'sphere',driver)
  shape('#6bbdc8',0,1.26,-.51,.56,.07,.12,'sphere',driver)
  const limbs = [-1,1].map(side => {
    shape(gold,side*.45,1.15,0,.13,.29,.29,'sphere',driver)
    const arm = group(driver), leg = group(driver)
    arm.setLocalPosition(side*.33,.82,0)
    leg.setLocalPosition(side*.15,.43,0)
    shape(red,0,-.15,0,.19,.4,.22,'sphere',arm)
    shape(cream,0,-.33,0,.21,.22,.23,'sphere',arm)
    shape(ink,0,-.17,0,.21,.38,.22,'box',leg)
    shape(ink,0,-.34,-.05,.24,.18,.34,'box',leg)
    return {arm,leg,side}
  })
  const p = spawn()
  const input = controls(canvas, () => {
    if (p.grounded) { p.vy = 7.6; p.grounded = false }
  })
  const touch = navigator.maxTouchPoints > 0
  let time = 0, phase = 0
  race.href = newRoomUrl(new URL(location.href),'nursery',2).href
  document.querySelector<HTMLElement>('#reset')!.onclick = () => {
    Object.assign(p,spawn())
    input.yaw = time = phase = 0
    input.pitch = .32
    driver.setEulerAngles(0,0,0)
    tokens.forEach(t=>t.enabled=true)
  }
  app.on('update',(elapsed: number) => {
    const dt = Math.min(elapsed,.08)
    time += dt
    const key = (a:string,b:string) => Number(input.keys.has(a) || input.keys.has(b))
    const dx = input.x + key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
    const dz = input.z + key('KeyS','ArrowDown')-key('KeyW','ArrowUp')
    const c = Math.cos(input.yaw), s = Math.sin(input.yaw)
    const vx = dx*c+dz*s, vz = dz*c-dx*s
    for(let left=dt;left>0;left-=1/120) move(p,vx,vz,Math.min(left,1/120))
    const speed = Math.min(1,Math.hypot(dx,dz))
    phase += dt*speed*14
    driver.setPosition(p.x,p.y,p.z)
    if(speed>.05) driver.setEulerAngles(0,Math.atan2(-vx,-vz)*180/Math.PI,0)
    for(const {arm,leg,side} of limbs) {
      const swing = side*(p.grounded?Math.sin(phase)*speed*40:30)
      arm.setLocalEulerAngles(-swing,0,p.grounded?0:side*75)
      leg.setLocalEulerAngles(swing,0,0)
    }
    for(const e of mobile) e.rotate(0,dt*25,0)
    for(const t of tokens) {
      t.rotate(0,dt*90,0)
      const pos = t.getPosition()
      if(Math.hypot(pos.x-p.x,pos.z-p.z)<.87 && Math.abs(pos.y-p.y-.75)<1) t.enabled=false
    }
    const count = tokens.filter(t=>!t.enabled).length
    stars.textContent = '★ '+count+' / 3'
    race.hidden = !atGate(p)
    tip.textContent = !race.hidden ? 'Nursery grid · Open the race lobby' :
      time<5 && speed<.1 ? (touch?'Left stick to run · Swipe to look':'WASD to run · Drag to look · Space to jump') :
      p.z < -6 ? 'Turn back towards the chequered gate' :
      count===3 ? 'All stars found! Head to the grid' :
      p.x < -4 ? 'Jump from the books to the pink block' : 'Reach the gate · Bonus stars on the left'
    const horizontal = Math.cos(input.pitch)
    const height = p.y+1.1
    let distance = .7
    for(;distance<5.8;distance+=.1) {
      const x = p.x+s*distance*horizontal, z = p.z+c*distance*horizontal
      if(x>6.9 || z>19.8 || surface(x,z) > height+distance*Math.sin(input.pitch)) break
    }
    camera.setPosition(p.x+s*distance*horizontal,height+distance*Math.sin(input.pitch),p.z+c*distance*horizontal)
    camera.lookAt(p.x,height,p.z)
  })
  app.start()
}
try { start() } catch(error) {
  tip.textContent = 'Could not start 3D. Open in a WebGL 2 browser.'
  console.error(error)
}
