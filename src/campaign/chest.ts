import { ramp, type spawn } from './motion.ts'

type Feet = ReturnType<typeof spawn>
const middle = (ramp.left+ramp.right)/2
export const lid = { x:ramp.centre, z:middle }
export const route = [
  { x:-1.5, z:-4.25 }, { x:-1.5, z:13.25 }, { x:-33.7, z:13.25 },
  { x:ramp.foot, z:middle }, lid,
]
export function onChest(p:Feet) {
  return p.grounded && p.y===ramp.height && Math.abs(p.x-lid.x)<3.7
}

// Aim a few strides along the closest stretch, so a detour or a missed jump
// never requires the player to cross an invisible checkpoint.
export function guide(p:Feet,back:boolean) {
  const path = back ? [...route].reverse() : route
  let nearest = Infinity, target = path[0]
  for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], dx=b.x-a.x, dz=b.z-a.z
    const length = Math.hypot(dx,dz)
    const progress = Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.z)*dz)/(length*length)))
    const distance = Math.hypot(p.x-a.x-dx*progress,p.z-a.z-dz*progress)
    if (distance>nearest) continue
    nearest=distance
    const ahead = Math.min(1,progress+2.8/length)
    target = { x:a.x+dx*ahead, z:a.z+dz*ahead }
    if (Math.hypot(p.x-b.x,p.z-b.z)<.85 && path[i+1]) target=path[i+1]
  }
  return target
}

export const medals = ['','Gold','Silver','Bronze']
export function chestHint(p:Feet,back:boolean) {
  if (p.x<-25 && p.x>-35) return 'Jump over the low block between the pennants'
  if (back) return p.x<ramp.foot ? 'Walk down the wooden ramp' : 'Follow the pennants back to Pip'
  if (p.x<ramp.foot) return 'Climb to the trophy shelf on the toy chest'
  if (p.x<-14) return 'Follow the pennants to the wooden ramp'
  return 'Pass the low end of the books and follow the pennants'
}
