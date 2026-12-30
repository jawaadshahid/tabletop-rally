// Example: node art/loft/layout.mjs rafters 2 > rafters.json
import { cartonSize } from '../../src/loft/storage-layout.ts'
import { firstSection, section, span } from '../../src/loft/route.ts'
const [, , id = 'rafters', number = '2'] = process.argv
const seed = Number(number)
const part = section(seed,firstSection(seed,id))
if (!Number.isInteger(seed) || part.id !== id) throw new Error('Expected a Loft section ID and an integer seed')
const units = 545
const xyz = (x,y,z=0) => [x/units,-y/units,z/units]
const centre = part.path ? part.path.segments.map(s=>xyz(s.x,s.y)).concat([xyz(span,0)]) :
  part.line.map((y,i)=>xyz(i*100,y))
const walls = part.walls.map((w,i)=>({
  centre: xyz(w.x-part.start,w.y,18), size: [2*w.length/units,2*w.width/units,36/units], yaw: -w.heading,
  ...((id==='box'||id==='luggage') ? {carton:cartonSize(part,i)} : {}),
}))
console.log(JSON.stringify({
  seed, file:id+'-'+(part.sign>0?'down':'up')+'.glb', units:'Blender metres', centre, walls,
},null,2))
