import test from 'node:test'
import assert from 'node:assert/strict'
import { move, spawn, atGate } from '../src/campaign/motion.ts'

function run(p, frames) {
  for (let i = 0; i < frames; i++) move(p, 0, -1, 1/120)
}

test('the straight leads to the Nursery grid without requiring stars', () => {
  const p = spawn()
  assert.equal(atGate(p), false)
  run(p,312)
  assert.equal(atGate(p), true)
  run(p,60)
  assert.equal(atGate(p), false)
})

test('walk up books, jump to the high book and then the track alphabet block', () => {
  const r = runner(), p = r.p
  Object.assign(p, { x:-9, z:13 })
  const forward = frames => {
    for (let i=0; i<frames; i++) r.step(0,-1,1/120)
  }
  forward(152)
  assert.equal(p.y,1.44)
  r.jump()
  forward(80)
  assert.equal(p.y,2.3)
  r.jump()
  forward(80)
  assert.ok(p.grounded && p.y > 3)
})

import { runner } from '../src/campaign/motion.ts'
import { nurserySprint } from '../src/campaign/event.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { readFileSync } from 'node:fs'

test('runner accelerates, coasts to a stop and cannot jump again in mid-air', () => {
  const r = runner()
  const first = r.step(0,-1,.016)
  for(let i=0;i<20;i++) r.step(0,-1,.016)
  assert.ok(r.step(0,-1,.016).distance > 4*first.distance)
  for(let i=0;i<30;i++) r.step(0,0,.016)
  assert.ok(r.step(0,0,.016).distance < .001)
  r.jump()
  r.step(0,0,.08)
  const before = r.p.vy
  r.jump()
  r.step(0,0,.08)
  assert.ok(r.p.vy < before)
})

test('the exported exploration skin contains each animated joint', () => {
  const file = readFileSync(new URL('../src/assets/campaign/driver.glb',import.meta.url))
  const model = JSON.parse(file.subarray(20,20+file.readUInt32LE(12)))
  const joints = model.skins[0].joints.map(i=>model.nodes[i].name)
  for(const name of ['Hips','Chest','Head',...['L','R'].flatMap(s=>['Arm','Elbow','Hand','Thigh','Knee','Foot'].map(b=>b+s))])
    assert.ok(joints.includes(name),name)
})

test('the local preset starts on the grid with two moving opponents and stops at one lap', () => {
  const event = nurserySprint(), pilot = aiDriver(event.race.course,33,.95)
  const grid = event.cars.map(c=>c.x)
  const step = () => event.advance(1/120,pilot.drive(event.drivers[0],event.cars))
  for(let i=0;i<120*180 && !event.order.includes(0);i++) step()
  assert.equal(event.cars.length,3)
  assert.ok(event.cars.every((c,i)=>c.x!==grid[i]))
  assert.equal(event.drivers[0].laps,1)
  const time = event.elapsed
  step()
  assert.equal(event.elapsed,time)
})

test('the campaign uses the same control elements as normal driving', () => {
  const panel = file => readFileSync(new URL(file,import.meta.url),'utf8')
    .match(/<div class="controls"[^]*?<\/footer>/)[0].replace(/\s+/g,' ')
  assert.equal(panel('../campaign.html'),panel('../index.html'))
})
