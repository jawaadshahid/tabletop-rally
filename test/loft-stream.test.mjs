import test from 'node:test'
import assert from 'node:assert/strict'
import { Loft, span } from '../src/loft/route.ts'
import { SceneryWindow } from '../src/loft/stream.ts'

function fixture() {
  let time=0
  const scenes=new Set(), completed=new Set()
  const road=new Loft(42)
  const stream=new SceneryWindow(part=>{
    const scene={}
    scenes.add(scene)
    return {
      construct:(function*(){
        for(let i=0;i<20;i++) { time+=.6; yield }
        completed.add(part)
      })(),
      animate() { assert.ok(completed.has(part)) },
      retire() {
        completed.delete(part)
        return (function*(){
          for(let i=0;i<10;i++) {time+=.6;yield}
          scenes.delete(scene)
        })()
      },
    }
  },{clock:()=>time})
  function frame(x) {
    road.stream(x)
    stream.step(road.active,x,380)
    for(const part of road.active.values()) {
      if(Math.abs(part.start+span/2-x)-span/2<=480) assert.ok(completed.has(part),'visible scene must be ready')
    }
    assert.ok(scenes.size<=6,'at most three live and three retiring scenes')
  }
  return {road,stream,frame,scenes,completed}
}

test('streaming completes distant scenery in batches before the next crossing',()=>{
  const {stream,frame}=fixture()
  frame(100)
  frame(span)
  assert.equal(stream.arrivals,1)
  assert.equal(stream.building,1)
  for(let i=0;i<100;i++) frame(span+10*i)
  assert.equal(stream.busy,0)
  assert.equal(stream.forced,0)
})

test('streaming handles 1024 crossings, repeated reversals and snapshot seeks',()=>{
  const {stream,frame,scenes,completed}=fixture()
  frame(0)
  for(let i=0;i<1024;i++) {
    const x=i*span
    frame(x)
    frame(x-1)
    frame(x)
    for(let j=1;j<48;j++) frame(x+j*20)
  }
  frame(30*span)
  frame(-span)
  for(let j=0;j<100;j++) frame(-span)
  assert.equal(stream.busy,0)
  assert.equal(scenes.size,3)
  assert.equal(completed.size,3)
  stream.clear()
  assert.equal(scenes.size,0)
  assert.equal(completed.size,0)
  assert.equal(stream.busy,0)
  assert.equal(stream.arrivals,0)
})

test('retiring unfinished scenes cancels their construction generators immediately',()=>{
  const road=new Loft(42), cancelled=new Set()
  const stream=new SceneryWindow(part=>({
    construct:(function*(){try{for(let i=0;i<100;i++) yield}finally{cancelled.add(part)}})(),
    animate(){},retire(){return (function*(){})()}
  }),{budgetMs:0,clock:()=>0})
  stream.step(road.active,0,380)
  road.stream(span);stream.step(road.active,span,380)
  stream.step(road.active,span,380)
  stream.step(road.active,span,380)
  const unfinished=road.active.get(2)
  assert.equal(stream.building,1)
  // It has executed at least one batch, but disappears on a reverse/seek.
  road.stream(-span);stream.step(road.active,-span,380)
  assert.ok(cancelled.has(unfinished))
  stream.clear();assert.equal(stream.busy,0)
})
