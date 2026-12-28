import { Color, Entity, StandardMaterial, Vec3, type Application } from 'playcanvas'
import { nursery } from '../nursery/nursery-course.ts'
import { books, surface, type spawn } from './motion.ts'
import { height } from './driver.ts'

const { start, unitsPerMetre } = nursery.track
const unit = 1/18
const origin = new Vec3(start.x/unitsPerMetre - 5*unit,0,start.y/unitsPerMetre)

// Local -Z follows the actual starting straight, along the room's +X axis.
export function walkScene(app: Application) {
  const stage = new Entity('Exploration',app)
  app.root.addChild(stage)
  stage.setPosition(origin)
  stage.setEulerAngles(0,-90,0)
  stage.setLocalScale(unit,unit,unit)
  function box(parent:Entity, colour:string, x:number,y:number,z:number,w:number,h:number,d:number) {
    const e = new Entity('Detail',app)
    parent.addChild(e)
    const material = new StandardMaterial()
    material.diffuse = new Color().fromString(colour)
    if (colour === '#ffc343') material.emissive = new Color(.7,.35,.04)
    material.update()
    e.addComponent('render',{type:'box',material})
    e.setLocalPosition(x,y,z)
    e.setLocalScale(w,h,d)
    return e
  }
  books.forEach(({x,z,w,d,top},i) => {
    const cover = ['#339b98','#de4935','#7764b4','#339b98'][i]
    box(stage,'#fff0cc',x,top/2,z,w-.1,top-.12,d-.08)
    for (const y of [.05,top-.05]) box(stage,cover,x,y,z,w,.1,d)
    box(stage,cover,x-w/2+.08,top/2,z,.16,top,d)
  })
  const tokens = [[0,3],[-9,4],[-8.64,.4]].map(([x,z]) => {
    const token = new Entity('Star',app)
    stage.addChild(token)
    const y = surface(x,z)+height*.76
    token.setLocalPosition(x,y,z)
    for (let i=0;i<4;i++) box(token,'#ffc343',0,0,0,.11,.45,.11).rotate(0,0,i*45)
    return { token,x,y,z }
  })
  function collect(p:ReturnType<typeof spawn>,time:number,mask:number) {
    for (const [i,{ token,x,y,z }] of tokens.entries()) {
      if (mask & (1<<i)) token.enabled=false
      token.setLocalEulerAngles(0,time*75,0)
      token.setLocalPosition(x,y+.055*Math.sin(time*4),z)
      if (Math.hypot(p.x-x,p.z-z)<.59 && Math.abs(p.y+height*.76-y)<.65) token.enabled=false
    }
    return tokens.reduce((bits,t,i)=>t.token.enabled ? bits : bits | (1<<i),0)
  }
  return { stage, collect }
}

// Blend into the renderer's own lens and orbit. Keep the floor steady on steps.
export function chaseCamera() {
  const followDistance = 5.7
  let floor = 0, distance = followDistance
  const focus = new Vec3(), eye = new Vec3(), target = new Vec3()
  return (camera:Entity,p:ReturnType<typeof spawn>,yaw:number,pitch:number,dt:number,blend:number) => {
    const lens = camera.camera!
    lens.nearClip = .002 + .048*blend
    if (blend>=1) return
    floor += (p.y-floor)*(1-Math.exp(-dt*10))
    const y = Math.max(p.y-.25,floor)+.63
    const s = Math.sin(yaw), c = Math.cos(yaw), h = Math.cos(pitch), up = Math.sin(pitch)
    let limit = .35
    for (;limit<followDistance;limit+=.08) {
      const x = p.x+s*limit*h, z = p.z+c*limit*h
      if (x>6.83 || z>19.6 || surface(x,z)>y+limit*up) break
    }
    distance = Math.min(limit,distance+(limit-distance)*(1-Math.exp(-dt*6)))
    focus.set(-p.z,y,p.x).mulScalar(unit).add(origin)
    target.copy(camera.getPosition()).sub(new Vec3(start.x/unitsPerMetre,0,start.y/unitsPerMetre))
    const from = Math.atan2(s,-c), turn = Math.atan2(target.z,target.x)-from
    const angle = from+Math.atan2(Math.sin(turn),Math.cos(turn))*blend
    const radius = distance*h*unit*(1-blend)+Math.hypot(target.x,target.z)*blend
    focus.lerp(focus,new Vec3(start.x/unitsPerMetre,0,start.y/unitsPerMetre),blend)
    eye.set(Math.cos(angle)*radius,distance*up*unit*(1-blend)+target.y*blend,Math.sin(angle)*radius)
    camera.setPosition(eye.add(focus))
    camera.lookAt(focus)
    lens.fov = 64+(lens.fov-64)*blend
  }
}
