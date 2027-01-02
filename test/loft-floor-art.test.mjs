import {test} from 'node:test'
import assert from 'node:assert/strict'
import {floorOpenings,floorRects} from '../src/loft/floor-layout.ts'
import {section,firstSection} from '../src/loft/route.ts'
const area=r=>(r.right-r.left)*(r.far-r.near)
const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.far,b.far)-Math.max(a.near,b.near))
test('Loft cutout mesh leaves exactly the intended visual openings in both directions',()=>{
  for(const id of ['hatch','hatch-bridge','loft-fork','jump','bypass','boards','gaps']) for(let seed=0;seed<100;seed++) {
    const p=section(seed,firstSection(seed,id)), cuts=floorOpenings(p), rects=floorRects(p)
    assert.equal(rects.reduce((s,r)=>s+area(r),0)+cuts.reduce((s,r)=>s+area(r),0),1200*1024)
    for(let i=0;i<rects.length;i++) {
      for(const c of cuts) assert.equal(overlap(rects[i],c),0)
      for(let j=i+1;j<rects.length;j++) assert.equal(overlap(rects[i],rects[j]),0)
    }
  }
})
