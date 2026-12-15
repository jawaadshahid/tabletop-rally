import { AppBase, AppOptions, CollisionComponentSystem, Entity, NullGraphicsDevice,
  RigidBodyComponentSystem, Vec3 } from 'playcanvas'
import Ammo from 'sync-ammo/dist/ammo.module.js'
import { carHalfLength, carHalfWidth } from '../src/car-bounds.ts'
import { fixedStep } from '../src/driving.ts'
import type { LabCar } from '../src/desk-drop-lab-physics.ts'
import { checkmateScale as scale } from '../src/checkmate-route.ts'

type Domino = { x:number; y:number; z:number; heading:number; width:number; height:number; depth:number }
const world = (value:number) => value / scale
const degrees = 180/Math.PI
const ground = 1, tiles = 2, cars = 4
const carHalfHeight = 6

class DominoApp extends AppBase {
  // The race owns the fixed-step clock in the browser and on the server.
  override requestAnimationFrame() {}
}

export function createCheckmateDominoWorld(initial: Domino[]) {
  Object.assign(globalThis, { Ammo })
  const options = new AppOptions()
  options.graphicsDevice = new NullGraphicsDevice({width:1,height:1} as HTMLCanvasElement)
  options.componentSystems = [RigidBodyComponentSystem, CollisionComponentSystem]
  const app = new DominoApp(options.graphicsDevice.canvas)
  app.init(options)
  app.start()
  const system = app.systems.rigidbody!
  system.gravity.set(0,-1100/scale,0)
  system.fixedTimeStep = fixedStep/2

  function box(name:string, x:number,y:number,z:number, width:number,height:number,depth:number,
    type:'static'|'dynamic'|'kinematic', group:number,mask:number,heading=0) {
    const entity = new Entity(name,app)
    entity.setPosition(world(x),world(z),world(y))
    entity.setEulerAngles(0,heading*degrees,0)
    entity.addComponent('collision',{type:'box',halfExtents:new Vec3(world(width),world(height),world(depth))})
    entity.addComponent('rigidbody',{type,group,mask,mass:.09,friction:.78,restitution:.035,
      linearDamping:.40,angularDamping:.45})
    app.root.addChild(entity)
    return entity
  }

  box('Game room floor',0,0,-5,216*scale/100,5,150*scale/100,'static',ground,tiles)
  const dominoes = initial.map(p => box('Domino',p.x,p.y,p.z+p.height/2,p.width,p.height/2,p.depth,
    'dynamic',tiles,ground|tiles|cars,p.heading))
  // Bullet defaults to a four-centimetre margin, larger than a toy domino's thickness.
  for (const tile of dominoes) {
    const collision = tile.collision as unknown as { shape: { setMargin(margin:number):void } }
    collision.shape.setMargin(.001)
  }
  const drivers = Array.from({length:4},(_,i)=>{
    const node = box('Driver '+i,0,0,-500,carHalfLength,carHalfHeight,carHalfWidth,'kinematic',cars,tiles)
    const contact = { normal:new Vec3(),depth:0 }
    node.collision!.on('contact', ({contacts})=>{
      for (const point of contacts) {
        if (Math.abs(point.normal.y)>.75) continue
        const separation = point.pointOther.clone().sub(point.point).dot(point.normal)
        if (separation<=contact.depth) continue
        contact.depth=separation
        contact.normal.copy(point.normal)
      }
    })
    node.enabled=false
    return {node,contact,last:new Vec3()}
  })
  const offset = new Vec3()
  const euler = new Vec3()
  const moving=()=>dominoes.some(node=>node.enabled && node.rigidbody!.isActive())
  return {
    step(active: (LabCar | undefined)[]) {
      drivers.forEach(({node,contact,last},index)=>{
        const car = active[index]
        contact.depth=0
        if (!car) { node.enabled=false; return }
        const x=world(car.x),y=world(car.z+carHalfHeight),z=world(car.y)
        const teleport=!node.enabled || Math.hypot(x-last.x,y-last.y,z-last.z)>.08
        node.setPosition(x,y,z)
        node.setEulerAngles(0,-car.heading*degrees,0)
        node.enabled=true
        if (teleport) node.rigidbody!.teleport(node.getPosition(),node.getRotation())
        last.set(x,y,z)
      })
      if (!active.some(Boolean) && !moving()) return false
      app.update(fixedStep)
      drivers.forEach(({contact},index)=>{
        const car=active[index]
        if (!car || !contact.depth) return
        const {x,z}=contact.normal
        const into=Math.min(0,car.vx*x+car.vy*z)
        car.x+=x*scale*contact.depth*.65
        car.y+=z*scale*contact.depth*.65
        car.vx-=x*into*.24
        car.vy-=z*into*.24
      })
      return true
    },
    pose(index:number) {
      const node=dominoes[index], rotation=node.getRotation()
      rotation.transformVector(offset.set(0,-world(initial[index].height/2),0),offset)
      const centre=node.getPosition()
      rotation.getEulerAngles(euler)
      const spawn=initial[index]
      const x=(centre.x+offset.x)*scale,y=(centre.z+offset.z)*scale,z=(centre.y+offset.y)*scale
      if (Math.hypot(x-spawn.x,y-spawn.y,z-spawn.z)<.05 &&
          Math.abs(rotation.x)<.002 && Math.abs(rotation.z)<.002 &&
          Math.abs(Math.abs(rotation.y)-Math.abs(Math.sin(spawn.heading/2)))<.002) {
        return {...spawn,pitch:0,roll:0,removed:false}
      }
      if (centre.y<-.2) node.enabled=false
      return {x,y,z,pitch:euler.x/degrees,heading:euler.y/degrees,roll:euler.z/degrees,removed:!node.enabled}
    },
    get moving() { return moving() },
    destroy() { app.destroy() },
  }
}