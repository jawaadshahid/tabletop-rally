import data from '../assets/nursery/nursery-track.json' with { type: 'json' }

const scale = 18 / data.track.unitsPerMetre
const start = data.track.start
export const scenery = data.shapes.flatMap(s => {
  if (s.k === 'sheet' || s.x === undefined) return []
  const x = (s.y! - start.y) * scale, z = (start.x - s.x) * scale - 5
  if (x < -76 || z < -120 || x > 7 || z > 19) return []
  return [{ x, z, w: s.halfY! * 2 * scale, d: s.halfX! * 2 * scale,
    top: s.z1! * scale, base: s.z0! * scale, angle: s.heading!, color: s.c, name: s.n, round: s.k === 'can' }]
})
export const books = [
  { x: -9, z: 11, w: 5, d: 2, top: .48 },
  { x: -9, z: 9, w: 5, d: 2, top: .96 },
  { x: -9, z: 7, w: 5, d: 2, top: 1.44 },
  { x: -9, z: 4, w: 4, d: 3, top: 2.3 },
]
const solids = [...books.map(b => ({ ...b, angle: 0 })), ...scenery.filter(b =>
  b.base === 0 && b.z > -20 && b.name !== 'Climb' && b.name !== 'Toy chest')].map(b => ({...b, c:Math.cos(b.angle), s:Math.sin(b.angle)}))
export const spawn = () => ({ x: 0, y: 0, z: 8, vy: 0, grounded: true })
export const atGate = (p: ReturnType<typeof spawn>) =>
  p.grounded && p.y === 0 && Math.abs(p.x) < 1.7 && Math.abs(p.z + 5) < 1.35

// The Nursery climb is a sloping sheet. Its backing boxes are stair-stepped
// for car collisions, so use the visible sheet for both feet and camera.
const climb = data.shapes.find(b => b.k==='sheet' && b.n==='ramp' &&
  b.p && b.p[0][0]<start.x && b.p[0][2]===0 && b.p[1][2]>0)!
const [bottom,top,inner] = climb.p!
const chest = scenery.find(b => b.name==='Toy chest')!
export const ramp = {
  foot:(bottom[1]-start.y)*scale, lip:(top[1]-start.y)*scale,
  left:(start.x-bottom[0])*scale-5, right:(start.x-inner[0])*scale-5,
  height:top[2]*scale, centre:chest.x,
}
export function surface(x: number, z: number, radius = .22) {
  let height = 0
  if (x<=ramp.foot && x>=ramp.lip && z>=ramp.right && z<=ramp.left)
    height = ramp.height*(ramp.foot-x)/(ramp.foot-ramp.lip)
  if (x<=ramp.lip && x>=chest.x-chest.w/2 && Math.abs(z-chest.z)<=chest.d/2)
    height = ramp.height
  for (const b of solids) {
    const { c,s } = b
    const u = (x - b.x) * c + (z - b.z) * s
    const v = (z - b.z) * c - (x - b.x) * s
    if (Math.abs(u) < b.w / 2 + radius && Math.abs(v) < b.d / 2 + radius)
      height = Math.max(height, b.top)
  }
  return height
}

// Resolve axes separately so a glancing approach slides along the book edge.
export function move(p: ReturnType<typeof spawn>, dx: number, dz: number, dt: number, expanded = false) {
  const length = Math.max(1, Math.hypot(dx, dz))
  const reach = p.y + (p.grounded ? .5 : 0)
  const x = Math.min(6.6, Math.max(expanded ? ramp.centre-2.05 : -14, p.x + dx * dt * 5 / length))
  const z = Math.min(15, Math.max(-13, p.z + dz * dt * 5 / length))
  function inside(x:number,z:number) {
    if (x>=-14) return true
    if (x>ramp.foot) return z>=6
    if (x>ramp.lip) return z>ramp.right+.34 && z<ramp.left-.34
    return z>chest.z-chest.d/2+.35 && z<chest.z+chest.d/2-.35
  }
  if (inside(x,p.z) && surface(x, p.z) <= reach) p.x = x
  if (inside(p.x,z) && surface(p.x, z) <= reach) p.z = z
  p.vy -= 19 * dt
  p.y += p.vy * dt
  const floor = surface(p.x, p.z)
  p.grounded = p.y <= floor || (p.grounded && p.y-floor < .03)
  if (p.grounded) {
    p.y = floor
    p.vy = 0
  }
}

// Frame-independent acceleration. Keep enough air control to correct a missed takeoff.
export function runner(expanded = false) {
  const p = spawn()
  let vx = 0, vz = 0, heading = 0, grace = .09, buffer = 0
  return {
    p,
    jump() { buffer = .13 },
    step(dx: number, dz: number, dt: number) {
      const x = p.x, z = p.z
      for (let left=dt; left>0; left-=1/120) {
        const h = Math.min(left,1/120)
        grace = p.grounded ? .09 : grace-h
        if (grace>0 && buffer>0) {
          p.vy = 7
          p.grounded = false
          grace = buffer = 0
        }
        buffer -= h
        const strength = Math.hypot(dx,dz)
        const factor = Math.min(1,Math.max(0,(strength-.1)/.9)) / (strength || 1)
        const blend = 1-Math.exp(-h*(p.grounded ? strength>.1 ? 14 : 22 : 9))
        vx += (dx*factor-vx)*blend
        vz += (dz*factor-vz)*blend
        if (strength>.1) heading = Math.atan2(-dx,-dz)
        move(p,vx,vz,h,expanded)
      }
      return { distance: Math.hypot(p.x-x,p.z-z), heading }
    },
  }
}
