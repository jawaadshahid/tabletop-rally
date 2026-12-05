import { deskLayout } from './desk-drop-layout.ts'
import type { CarState } from './driving.ts'

export const deskScale = deskLayout.scale
export const deskTextureSize = deskLayout.size
const scale = deskScale
const floorThreshold = 17 * scale
const gravity = 2100

export const deskPoints = deskLayout.route.slice(0, -1).flatMap(([x,y], i) => {
  const [nextX,nextY] = deskLayout.route[i+1]
  const samples = Math.ceil(Math.hypot(nextX-x,nextY-y)/1.8)
  return Array.from({ length:samples }, (_, j) => ({
    x:(x+(nextX-x)*j/samples)*scale, y:(y+(nextY-y)*j/samples)*scale,
  }))
})

export const deskGates = deskPoints.flatMap(({x,y}, i) => {
  // Claim progress on either side of the jump, never while crossing its air gap.
  if (!i || i%24 || (Math.abs(x/scale-82)<16 && y/scale>-36 && y/scale<39)) return []
  return [i]
})

type Surface = { height:number; riseX:number; riseY:number; restart:boolean }
const bridges = deskLayout.bridges.map(b => ({...b, dx:Math.sin(b.yaw), dy:Math.cos(b.yaw)}))
const obstacles = deskLayout.obstacles.map(o => ({...o, cos:Math.cos(o.yaw), sin:Math.sin(o.yaw)}))

export function deskSurface(x:number,y:number): Surface | undefined {
  const cmX=x/scale, cmY=y/scale
  if (Math.abs(cmX-82)<=8 && cmY>=-32 && cmY<=-12) {
    return {height:(69+(cmY+32)*.15)*scale,riseX:0,riseY:.15,restart:false}
  }
  if (Math.abs(cmX-82)<=10 && cmY>=5 && cmY<=32) {
    return {height:(49+(32-cmY)*1.1/27)*scale,riseX:0,riseY:-1.1/27,restart:false}
  }
  for (const b of bridges) {
    const dx=cmX-b.x, dy=cmY-b.z
    const along=dx*b.dx+dy*b.dy
    if (along<0 || along>b.run || Math.abs(dx*b.dy-dy*b.dx)>b.width/2) continue
    const slope=b.rise/b.run
    return {height:(b.y+along*slope)*scale,riseX:slope*b.dx,riseY:slope*b.dy,restart:false}
  }
  const deck=deskLayout.decks.find(({bounds:[x0,x1,y0,y1]})=>cmX>=x0&&cmX<=x1&&cmY>=y0&&cmY<=y1)
  if (deck) return {height:deck.top*scale,riseX:0,riseY:0,restart:true}
}

export function deskGrounded(car:Pick<CarState,'x'|'y'|'z'>, restart=false) {
  const surface=deskSurface(car.x,car.y)
  return !!surface && (!restart || surface.restart) && Math.abs((car.z ?? surface.height)-surface.height)<2
}

export function deskCrashed(car:CarState) {
  return car.z !== undefined && car.z <= floorThreshold
}

export function stepDeskHeight(car:CarState, previous:Surface | undefined, dt:number) {
  const ground = deskSurface(car.x,car.y)
  const height = car.z ?? previous?.height ?? ground?.height ?? 0
  const grounded = previous && Math.abs(height-previous.height)<2
  if (grounded && ground && Math.abs(previous.height-ground.height)<4) {
    car.z=ground.height
    car.vz=0
    return
  }
  const velocity=grounded ? car.vx*previous.riseX+car.vy*previous.riseY : car.vz ?? 0
  const heightNext=height+(velocity-gravity*dt/2)*dt
  if (ground && velocity<=0 && height>=ground.height-1 && heightNext<=ground.height) {
    car.z=ground.height
    car.vz=0
  } else {
    car.z=Math.max(0,heightNext)
    car.vz=velocity-gravity*dt
  }
}

export function collideDeskProps(car:CarState) {
  const radius=10
  for (const o of obstacles) {
    if (Math.abs((car.z ?? o.y*scale)-o.y*scale)>16) continue
    const dx=car.x-o.x*scale,dy=car.y-o.z*scale
    const x=dx*o.cos-dy*o.sin,y=dx*o.sin+dy*o.cos
    const px=o.width*scale/2+radius-Math.abs(x),py=o.depth*scale/2+radius-Math.abs(y)
    if (px<=0||py<=0) continue
    const nx=px<py?Math.sign(x)||1:0,ny=px<py?0:Math.sign(y)||1
    const normalX=nx*o.cos+ny*o.sin,normalY=-nx*o.sin+ny*o.cos
    const separation=Math.min(px,py)
    car.x+=normalX*separation
    car.y+=normalY*separation
    const impact=Math.min(0,car.vx*normalX+car.vy*normalY)
    car.vx-=1.15*impact*normalX
    car.vy-=1.15*impact*normalY
  }
}
