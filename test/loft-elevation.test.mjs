import test from 'node:test'
import assert from 'node:assert/strict'
import { Loft, section, sectionCount, firstSection, span, raisedLevel } from '../src/loft/route.ts'
import { LoftRace } from '../src/loft/race.ts'
import { LoftRoom } from '../server/loft-room.ts'
import { height, traverse } from '../src/loft/hazards.ts'
import { joistSupported, joistLane, hatchBridge, forkLane } from '../src/loft/elevation.ts'
import { floorOpenings } from '../src/loft/floor-layout.ts'
import { loftPractice } from '../src/loft/practice.ts'

const car=(x,y=0,vx=400)=>({x,y,vx,vy:0,heading:0,z:0})
const partFor=(seed,id)=>section(seed,firstSection(seed,id))

test('persistent levels form a bounded, random-access continuous profile across negative and positive bags',()=>{
  for(const seed of [-2147483648,-31,0,4,2147483647]) {
    const road=new Loft(seed)
    for(let i=-sectionCount*3;i<sectionCount*4;i++) {
      const p=section(seed,i),next=section(seed,i+1)
      assert.equal(p.exitHeight,next.entryHeight)
      for(const y of [-100,0,100]) {
        assert.equal(height(p,0,y),p.entryHeight)
        assert.equal(height(p,span,y),p.exitHeight)
        assert.equal(height(p,span,y),height(next,0,y))
      }
      if(p.id==='box-stairs') assert.deepEqual([p.entryHeight,p.exitHeight],[0,raisedLevel])
      else if(p.id==='eaves') assert.deepEqual([p.entryHeight,p.exitHeight],[raisedLevel,0])
      else assert.equal(p.entryHeight,p.exitHeight)
      road.stream(p.start+600)
      const saved=road.at(p.start)
      road.stream(p.start+span*4)
      assert.ok(!road.active.has(i))
      road.stream(p.start+600)
      assert.equal(JSON.stringify(road.at(p.start)),JSON.stringify(saved))
    }
    for(let block=-3;block<4;block++) {
      const bag=Array.from({length:sectionCount},(_,j)=>section(seed,block*sectionCount+j))
      const climb=bag.findIndex(p=>p.id==='box-stairs'),descent=bag.findIndex(p=>p.id==='eaves')
      assert.ok(descent-climb>=10)
      assert.ok(bag.slice(climb+1,descent).every(p=>p.entryHeight===raisedLevel && p.exitHeight===raisedLevel))
    }
  }
})

test('the staircase rises in three stages and the eaves give a continuous downhill grade',()=>{
  const stairs=partFor(4,'box-stairs'),eaves=partFor(4,'eaves')
  for(const [x,z] of [[0,0],[380,32],[450,32],[630,64],[700,64],[880,96],[1200,96]]) assert.equal(height(stairs,x),z)
  assert.equal(height(eaves,200),raisedLevel)
  assert.equal(height(eaves,600),raisedLevel/2)
  assert.equal(height(eaves,1000),0)
  assert.equal(height(eaves,600,eaves.sign*100)-height(eaves,600,-eaves.sign*100),32)
  const banked=car(eaves.start+600,0)
  traverse(eaves,banked,banked.x-3)
  assert.equal(Math.sign(banked.vy),-eaves.sign)
  for(const [p,x,delta] of [[stairs,310,-1],[eaves,600,1]]) {
    const d=car(p.start+x)
    assert.ok(traverse(p,d,d.x-3))
    assert.equal(d.z,height(p,x))
    assert.equal(Math.sign(d.vx-400),delta)
  }
})

test('the two exposed joist beams are traversable but the middle and sides are actual drops',()=>{
  for(const seed of [1,4]) {
    const race=new LoftRace(seed,firstSection(seed,'joists')),p=race.road.at(race.camera.x)
    const {left,right,y}=p.gap,mid=left+100
    assert.ok(joistSupported(p,left+5,y))
    assert.ok(joistSupported(p,(left+right)/2,y))
    for(const side of [-1,1]) {
      const d=car(mid,y+side*(joistLane.half+joistLane.inner)/2)
      assert.ok(race.constrain(d))
      assert.equal(d.z,p.entryHeight)
      assert.ok(!race.constrain(car(mid,y+side*(joistLane.half+1))))
    }
    assert.ok(!race.constrain(car(mid,y)))
  }
})

test('hatch bridge and outside alternatives match the two real floor cutouts',()=>{
  for(const seed of [1,4]) {
    const p=partFor(seed,'hatch-bridge'),x=(hatchBridge.left+hatchBridge.right)/2
    const cuts=floorOpenings(p)
    assert.equal(cuts.length,2)
    for(const y of [-110,-45,0,45,110]) {
      const open=cuts.some(r=>x>r.left&&x<r.right&&y>r.near&&y<r.far)
      const d=car(p.start+x,y)
      assert.equal(traverse(p,d,d.x-2),!open)
      if(!open) assert.equal(d.z,p.entryHeight)
    }
  }
})

test('high and low fork routes meet at both ends; raised middle beats the padded low line',()=>{
  const signs=new Set()
  for(let seed=0;seed<15;seed++){
    const p=partFor(seed,'loft-fork')
    signs.add(p.sign)
    const high=car(p.start+600,p.sign*84),low=car(p.start+600,-p.sign*84)
    assert.ok(traverse(p,high,high.x-3) && traverse(p,low,low.x-3))
    assert.equal(high.z,p.entryHeight+52)
    assert.equal(low.z,p.entryHeight)
    assert.ok(low.vx<high.vx)
    const drop=car(p.start+600,p.sign*(forkLane.far+forkLane.outer)/2)
    assert.ok(!traverse(p,drop,drop.x-3))
    assert.ok(floorOpenings(p).some(r=>drop.y>r.near&&drop.y<r.far))
    for(const x of [0,200,900,1200]) assert.equal(height(p,x,high.y),height(p,x,low.y))
  }
  assert.equal(signs.size,2)
})

test('raised grids, room joins, practice and renewal reconstruct the same absolute elevation',()=>{
  for(const id of ['box-stairs','eaves','loft-fork','hatch-bridge','joists']) {
    const practice=loftPractice(new URLSearchParams('seed=4&section='+id))
    assert.equal(practice.section,id)
    const room=new LoftRoom(practice)
    for(let round=0;round<2;round++){
      const race=room.race,p=race.road.at(race.camera.x)
      assert.equal(p.id,id)
      for(let slot=0;slot<4;slot++){
        const d=room.join(slot)
        assert.equal(d.car.z,height(p,d.car.x-p.start,d.car.y))
        assert.ok(race.constrain(d.car))
      }
      room.renew()
    }
  }
})

test('all five requested hazards can be driven from a four-car start in both layout directions',()=>{
  const signs=new Map()
  for(const id of ['box-stairs','eaves','loft-fork','hatch-bridge','joists']) {
    for(let seed=0;seed<12;seed++){
      const i=firstSection(seed,id),p=section(seed,i)
      const race=new LoftRace(seed,i)
      race.countdown=0
      for(let j=0;j<540;j++) race.tick()
      const survivors=race.drivers.filter(d=>d.active && d.car.x>p.start+span)
      assert.equal(survivors.length,4,id+' seed '+seed)
      const set=signs.get(id)??new Set()
      set.add(p.sign);signs.set(id,set)
    }
    assert.equal(signs.get(id).size,2)
  }
})

