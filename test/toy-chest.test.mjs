import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runner, ramp, surface, atGate } from '../src/campaign/motion.ts'
import { mission, besidePip } from '../src/campaign/mission.ts'
import { guide, lid, onChest } from '../src/campaign/chest.ts'

test('the visible wooden sheet supports both ascent and descent, with the old boundary before a finish', () => {
  const r=runner()
  Object.assign(r.p,{x:-13,z:13})
  for(let i=0;i<100;i++) r.step(-1,0,1/120)
  assert.equal(r.p.x,-14)
  assert.equal(surface((ramp.foot+ramp.lip)/2,lid.z),3.6)
  assert.equal(surface(lid.x,lid.z),7.2)
})

test('the pennant route can be walked both ways using the normal jump', () => {
  const r=runner(true), p=r.p
  Object.assign(p,besidePip)
  for(const back of [false,true]) {
    let jumped=false
    for(let i=0;i<3000;i++) {
      const next=guide(p,back)
      const dx=next.x-p.x,dz=next.z-p.z,len=Math.hypot(dx,dz)||1
      if (!jumped && (back ? p.x > -32.8 : p.x < -29.5)) { r.jump(); jumped=true }
      r.step(dx/len,dz/len,1/120)
      if(p.x<ramp.foot) assert.ok(p.grounded)
      if(back ? atGate(p) : onChest(p)) break
    }
    assert.ok(back ? atGate(p) : onChest(p),JSON.stringify(p))
  }
})

test('existing results unlock the shelf and a better result can upgrade it once', () => {
  const p={...lid,y:ramp.height,grounded:true}
  const m=mission('{"flag":"returned","stars":7,"best":3}')
  assert.equal(mission().display(p),false)
  assert.equal(m.display({...p,grounded:false}),false)
  assert.equal(m.display(p),true)
  assert.equal(m.display(p),false)
  const saved=mission(m.serialize())
  assert.equal(saved.trophy,3)
  saved.finish(1)
  assert.equal(saved.display(p),true)
  saved.finish(2)
  assert.equal(saved.trophy,1)
  assert.equal(saved.stars,7)
  assert.equal(saved.press({...p,...besidePip,y:0}),'race')
})
