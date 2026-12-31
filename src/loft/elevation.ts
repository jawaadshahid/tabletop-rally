import type { Part } from './route.ts'

// Endpoints are flat and four-car grids fit on either side of each seam.
// The stepped climb has two long resting landings, not discontinuous steps.
export const climbProfile = [[0,0],[200,0],[380,32],[450,32],[630,64],[700,64],[880,96],[1200,96]] as const
export const descentProfile = [[0,96],[200,96],[1000,0],[1200,0]] as const
export const forkProfile = [[0,0],[320,0],[510,52],[690,52],[880,0],[1200,0]] as const
export const forkLane = { near:17, far:116, outer:160, left:320, right:880 }
export const hatchBridge = {left:420,right:780,half:66,bridgeHalf:29}
export const joistLane = {half:68,inner:15}
export const joistLinks = [10,200,390]
export function profileHeight(points:ReadonlyArray<readonly [number,number]>,x:number) {
  for(let i=1;i<points.length;i++) {
    const [a,h]=points[i-1], [b,j]=points[i]
    if(x<=b)return h+(j-h)*Math.max(0,(x-a)/(b-a))
  }
  return points[points.length-1][1]
}
export function transitionProfile(p:Part) {
  return p.id==='box-stairs'?climbProfile:p.id==='eaves'?descentProfile:undefined
}
// The eaves bank fades in and out within the descent, leaving both
// restart bays and the adjoining platforms level across their width.
export function eavesBank(p:Part,x:number) {
  return p.sign*.16*Math.max(0,Math.min(1,(x-200)/180,(1000-x)/180))
}
export function elevation(p:Part,x:number,y=0) {
  const profile=transitionProfile(p)
  if(profile) return profileHeight(profile,x)+(p.id==='eaves'?eavesBank(p,x)*Math.max(-105,Math.min(105,y)):0)
  return p.entryHeight+(p.id==='loft-fork' && y*p.sign>=forkLane.near ? profileHeight(forkProfile,x):0)
}
export function joistSupported(p:Part,x:number,y:number) {
  const gap=p.gap
  if(!gap || x<gap.left || x>=gap.right)return true
  const offset=Math.abs(y-gap.y)
  // Cross battens give drivers three opportunities to switch beams.
  return offset<=gap.half && (offset>=joistLane.inner || joistLinks.some(link=>Math.abs(x-gap.left-link)<=10))
}

export function forkOpening(p:Part,x:number,y:number) {
  return p.id==='loft-fork' && x>forkLane.left && x<forkLane.right && y*p.sign>forkLane.far && y*p.sign<forkLane.outer
}
