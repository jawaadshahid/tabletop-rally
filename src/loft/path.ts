// Open polylines are in section-local driving units. Along is distance travelled,
// independent of the section's footprint and the direction of each straight.
export type Point = { x:number; y:number }
export function openPath(points:Point[]) {
  let length = 0
  const segments = points.slice(1).map((end,i) => {
    const start = points[i]
    const dx = end.x-start.x, dy = end.y-start.y
    const size = Math.hypot(dx,dy)
    const at = length
    length += size
    return { ...start, at, size, ux:dx/size, uy:dy/size, heading:Math.atan2(dy,dx) }
  })
  function pose(along:number, side=0) {
    const s = segments.find(s=>s.at+s.size>=along) ?? segments[segments.length-1]
    return {x:s.x+s.ux*(along-s.at)-side*s.uy,y:s.y+s.uy*(along-s.at)+side*s.ux,heading:s.heading}
  }
  function project(x:number,y:number) {
    let best = Infinity, along = 0
    for (const s of segments) {
      const dx = x-s.x, dy = y-s.y
      const t = Math.max(0,Math.min(s.size,dx*s.ux+dy*s.uy))
      const distance = (dx-t*s.ux)**2 + (dy-t*s.uy)**2
      if (distance < best) { best=distance; along=s.at+t }
    }
    return along
  }
  return { length,segments,pose,project }
}

// A pair of vertical straights joined by four quarter-circle bends.
export function rafters(sign:number) {
  const points = [{x:0,y:0},{x:200,y:0}]
  function arc(cx:number,cy:number,from:number,direction:number) {
    for (let i=1;i<=6;i++) {
      const angle = (from+direction*i/6)*Math.PI/2
      points.push({ x:cx+175*Math.cos(angle),y:sign*(cy+175*Math.sin(angle)) })
    }
  }
  arc(200,175,-1,1)
  points.push({x:375,y:340*sign})
  arc(550,340,2,-1)
  points.push({x:650,y:515*sign})
  arc(650,340,1,-1)
  points.push({x:825,y:175*sign})
  arc(1000,175,2,1)
  points.push({x:1200,y:0})
  return openPath(points)
}

// Constant-radius bends keep the inner wall clear through the direction change.
export function chicane(sign:number) {
  const points = [{x:0,y:0},{x:150,y:0}]
  const radius = 145
  const angle = Math.asin(900/(8*radius))
  let heading = 0
  for (const side of [sign,-sign]) {
    for (const turn of [side,-side,-side,side]) {
      const from = points.at(-1)!
      for (let i=1;i<=4;i++) {
        const a = heading+turn*angle*i/4
        points.push({
          x:from.x+radius*turn*(Math.sin(a)-Math.sin(heading)),
          y:from.y+radius*turn*(Math.cos(heading)-Math.cos(a)),
        })
      }
      heading += turn*angle
    }
  }
  return openPath([...points,{x:1200,y:0}])
}
