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
  const trim=Math.max(...[-2,2].map(step=>i+step>=0 && i+step<(part.gap?16:24) && part.walls[i+step] ? needed(wall,part.walls[i+step]):0))
  return {w:Math.max(2,wall.length*2-5-2*trim),d:wall.width*2-1,
    h:[32,41,35,44,38][Math.floor(i/2)%5]+(i%2)*.6}
}

// Larger storage behind (never within) the physical wall. Only sparse,
// separated clusters and never across the joist opening or path turns.
export function backdrop(part:Part,i:number) {
  if(part.path || part.gap || ![3,8,15,20].includes(i)) return
  const wall=part.walls[i]
  if(Math.abs(wall.heading)>.5)return
  const side=i%2?1:-1, w=132, d=104, gap=wall.width+d/2+12
  const item={x:wall.x-Math.sin(wall.heading)*side*gap,
    y:wall.y+Math.cos(wall.heading)*side*gap,w,d,heading:wall.heading}
  if(item.x-part.start<90 || item.x-part.start>1110)return
  // A bend can send the outside row towards another bay. Skip the cluster
  // if it would intersect any of the original solid rectangles.
  for(const a of part.walls) {
    const dx=item.x-a.x,dy=item.y-a.y
    const separated=[a.heading,a.heading+Math.PI/2,item.heading,item.heading+Math.PI/2].some(h=>{
      const aReach=Math.abs(Math.cos(h-a.heading))*a.length+Math.abs(Math.sin(h-a.heading))*a.width
      const bReach=Math.abs(Math.cos(h-item.heading))*w/2+Math.abs(Math.sin(h-item.heading))*d/2
      return Math.abs(dx*Math.cos(h)+dy*Math.sin(h))>aReach+bReach+3
    })
    if(!separated)return
  }
  return item
}

// Pick independently of the section shuffle. A shorter parcel can move and
// rotate within its own separated footprint, never into a neighbour or lane.
export function arrangement(part:Part,i:number) {
  const wall=part.walls[i]
  const bounds=cartonSize(part,i)
  const n=Math.abs(part.index*73+part.kind*31+i*17+Math.floor(i/3)*11)
  // C carton, L luggage, B books, T timber crate.
  const theme=part.id==='luggage'||part.id==='island' ? 'LLBLCLTL'
    : part.id==='shelves' ? 'BBCLBTBC'
    : part.id==='slalom'||part.id==='joists' ? 'CTTBCTLT'
    : part.id==='tapes'||part.id==='packing' ? 'CCLBCTCC'
    : part.id==='box' ? 'CTCCCLCB' : 'CLTBCCTL'
  const style=theme[n%theme.length]
  const lamp=part.id==='lamps' && (Math.abs(wall.x-part.start-425)<80 || Math.abs(wall.x-part.start-775)<80)
  // Reserve space for the low batten and the pendant at full swing.
  const depth=bounds.d-(lamp?17:10)
  const w=Math.min(bounds.w,style==='L'?96:style==='B'?93:70+n%29)
  const d=Math.min(depth,w*(style==='L'?.76:1.23),style==='C'?60+n*7%30:85)
  const yaw=((n*13%17)-8)*.016
  const cos=Math.cos(yaw),sin=Math.abs(Math.sin(yaw))
  const scale=Math.min(1,bounds.w/(cos*w+sin*d),depth/(cos*d+sin*w))
  const margin=(depth-scale*(cos*d+sin*w))*.5
  const offset=(i%2?1:-1)*((bounds.d-depth)/2+margin*((n%5)-2)/2)
  const h=style==='B'?20+n%14:style==='L'?24+n%16:style==='T'?42+n%18:32+n%29
  return {style,n,w:w*scale,d:d*scale,h,heading:wall.heading+yaw,
    x:wall.x-part.start-Math.sin(wall.heading)*offset,y:wall.y+Math.cos(wall.heading)*offset}
}
