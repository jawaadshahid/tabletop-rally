import type { Part } from './route.ts'

// Collision rectangles deliberately overlap around bends. Separate the visible
// cartons while a low lapped timber batten follows the original inside edge,
// so the apparent driving limit and the collision boundary still agree.
type Wall=Part['walls'][number]
function separation(a:Wall,b:Wall,trim:number) {
  const dx=b.x-a.x,dy=b.y-a.y
  let gap=-Infinity
  for(const h of [a.heading,a.heading+Math.PI/2,b.heading,b.heading+Math.PI/2]) {
    const reach=(w:Wall)=>Math.abs(Math.cos(h-w.heading))*Math.max(1,w.length-2.5-trim)+
      Math.abs(Math.sin(h-w.heading))*(w.width-.5)
    gap=Math.max(gap,Math.abs(dx*Math.cos(h)+dy*Math.sin(h))-reach(a)-reach(b))
  }
  return gap
}
function needed(a:Wall,b:Wall) {
  if(separation(a,b,0)>=2) return 0
  let lo=0,hi=Math.min(a.length,b.length)-3.5
  for(let i=0;i<10;i++){
    const mid=(lo+hi)/2
    if(separation(a,b,mid)<2) lo=mid
    else hi=mid
  }
  return hi
}
export function cartonSize(part:Part,i:number) {
  const wall=part.walls[i]
  const trim=Math.max(...[-2,2].map(step=>part.walls[i+step] ? needed(wall,part.walls[i+step]):0))
  return {w:Math.max(2,wall.length*2-5-2*trim),d:wall.width*2-1,
    h:[32,41,35,44,38][Math.floor(i/2)%5]+(i%2)*.6}
}
