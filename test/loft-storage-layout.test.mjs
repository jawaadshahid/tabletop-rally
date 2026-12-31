import { arrangement, cartonSize } from '../src/loft/storage-layout.ts'
import { section, sectionCount } from '../src/loft/route.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('Turned parcels fit their separated slots and clear the rail and swinging shades',()=>{
  for(let seed=0;seed<100;seed++) for(let index=-1;index<sectionCount;index++) {
    const part=section(seed,index)
    if(part.path) continue
    for(let i=0;i<(part.gap?16:24);i++) {
      const wall=part.walls[i],slot=cartonSize(part,i)
      const {x,y,w,d,heading}=arrangement(part,i)
      const dx=x-(wall.x-part.start),dy=y-wall.y
      const sin=Math.sin(wall.heading),cos=Math.cos(wall.heading)
      const along=dx*cos+dy*sin,across=(dy*cos-dx*sin)*(i%2?1:-1)
      const u=Math.abs(Math.cos(heading-wall.heading)),v=Math.abs(Math.sin(heading-wall.heading))
      const near=across-(w*v+d*u)/2
      assert.ok(Math.abs(along)+(w*u+d*v)/2<=slot.w/2+1e-6)
      assert.ok(across+(w*v+d*u)/2<=slot.d/2+1e-6)
      assert.ok(near>=-wall.width+10)
      if(part.id==='lamps' && part.lamps.some(l=>Math.abs(l.x-x)<25+slot.w/2)) {
        assert.ok(Math.abs(wall.y)+near>91+25)
      }
    }
  }
})
