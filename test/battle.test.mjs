import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, advance, wrap } from '../src/projectiles.ts'
import { Battle } from '../server/battle.ts'
import { safe, switches, train } from '../src/arena.ts'
import { startRace, stepRoom, handleRoomAction } from '../server/rooms.ts'
import { idleControls } from '../src/room-protocol.ts'
const car = { x: 0, y: 0, vx: 435, vy: 0, heading: 0 }
const step = (m, b = [], boxes = [], r = 1500) => advance(m, b, boxes, r, () => 0)
const body = (slot, x, y = 0, z = 0) => ({ slot, x, y, z, from: { x, y, z } })
const play = (b) => b.step(() => idleControls)
const duel = () => new Battle([0, 1], [3, 3])
test('mirrored release, independence, wrapping, reverse floor, deterministic replay', () => {
  function run(sign) {
    const c = { ...car, vy: sign * 220 }
    const m = launch(c, sign * 1.1, 0)
    c.vx = 0
    c.heading = 1
    for (let i = 0; i < 60; i++) step(m)
    return m
  }
  const a = run(1),
    b = run(-1)
  assert.deepEqual(a, run(1))
  assert.equal(a.x, b.x)
  assert.equal(a.y, -b.y)
  assert.ok(Math.abs(wrap(Math.PI * 2 - 0.03) + 0.03) < 1e-8)
  assert.equal(launch({ ...car, vx: -500 }, 0, 0).speed, 50)
})
test('guidance radius, stable behind, departing target coasts', () => {
  for (const vx of [0, 435, 640]) {
    const m = launch({ ...car, vx }, 0, 0, 'homing', 1)
    m.age = 1
    step(m, [body(1, -900)])
    assert.ok(Math.abs(m.speed / (120 * m.heading) - m.speed ** 2 / 1600) < 1e-6)
    const h = m.heading
    step(m)
    step(m, [body(1, 0, -500)])
    assert.equal(m.heading, h)
  }
})
test('swept exit, moving third driver, shooter after clearance and height', () => {
  const m = () => launch(car, 0, 0)
  assert.equal(step(m(), [], [{ x: 20, y: 0, w: 2, h: 50, angle: 0, top: 90 }]), 'cover')
  assert.equal(step(m(), [body(1, 29)]), 1)
  const a = m()
  assert.equal(step(a, [body(0, 0), body(1, 30, 0, 90)]), undefined)
  assert.equal(step(a, [body(0, 50)]), 0)
  assert.equal(step(m(), [{ ...body(2, 38, 80), from: { x: 38, y: -80 } }]), 2)
})
test('bounce fourth contact and expiry', () => {
  const m = launch(car, 1, 0, 'bounce')
  let hit
  for (let i = 0; i < 960 && hit === undefined; i++) hit = step(m, [], [], 85)
  assert.equal(hit, 'wall')
  assert.equal(m.bounces, 3)
  assert.equal(m.yaw, 0)
  const n = launch(car, 0, 0)
  for (let i = 0; i < 480; i++) hit = step(n, [], [], 9999)
  assert.equal(hit, 'expired')
})
test('manual slot, sequence deduplication, ammo, shield and recovery', () => {
  const b = duel(),
    d = b.drivers[0]
  d.shield = true
  b.damage(d, 1, 'test')
  assert.equal(b.lives[0], 3)
  play(b)
  b.damage(d, 1, 'test')
  b.damage(d, 1, 'test')
  assert.equal(b.lives[0], 2)
  for (let i = 0; i < 73; i++) play(b)
  d.item = 'triple'
  d.ammo = 3
  b.action(0, 1)
  play(b)
  b.action(0, 1)
  play(b)
  assert.equal(d.ammo, 2)
  assert.equal(b.shots.length, 1)
  assert.equal(d.immune, 0)
})
test('all manual items are consumed on legal use only', () => {
  for (const item of ['normal', 'bounce', 'triple', 'homing', 'mine', 'pulse', 'oil', 'horn', 'jets']) {
    const b = duel(),
      d = b.drivers[0]
    d.item = item
    d.ammo = 1
    if (item === 'homing') {
      b.action(0, 1, 0)
      play(b)
      assert.equal(d.item, item)
    }
    b.action(0, d.ack + 1, 1)
    play(b)
    assert.equal(d.item, null, item)
    if (['mine', 'pulse', 'oil'].includes(item)) assert.equal(b.drops.length, 1)
    else if (item === 'jets') assert.ok(d.flight > 0)
    else if (item !== 'horn') assert.equal(b.shots.length, 1)
  }
})
test('train on entry, attribution, cooldown and no retrigger by camping', () => {
  const b = duel(),
    [a, d] = b.drivers
  Object.assign(a.car, switches[0])
  play(b)
  Object.assign(d.car, train(0.65))
  for (let i = 0; i < 230; i++) play(b)
  assert.equal(b.events[0][2], 0)
  assert.equal(b.events[0][3], 'Train')
  for (let i = 0; i < 1650; i++) play(b)
  assert.equal(b.serial, 1)
})
test('contraction knots and simultaneous final loss, rematch and mode switch', () => {
  for (const [s, r] of [
    [180, 1500],
    [240, 975],
    [300, 225],
    [315, 0],
  ])
    assert.ok(Math.abs(safe(s) - r) < 1e-6)
  for (const count of [2, 3, 4]) {
    const slots = Array.from({ length: count }, (_, i) => i)
    const room = {
      battleAvailable: true,
      round: 0,
      setup: { mode: 'battle', track: 'nursery', revision: 0, ready: [] },
      players: new Map(slots.map((slot) => [slot, { slot }])),
    }
    startRace(room, 0, 'battle')
    room.lives.fill(1)
    room.battle.tick = 315 * 120
    for (let t = 360; t < 480; t++) stepRoom(room, t)
    assert.equal(room.phase, 'finished')
    assert.deepEqual(room.order, [])
    const act = (slot, action, mode) =>
      handleRoomAction(room, 500, slot, { action, mode, revision: room.setup.revision })
    for (const s of slots) act(s, 'rematch')
    assert.equal(room.phase, 'countdown')
    assert.equal(room.battle.tick, 0)
    assert.equal(room.lives[0], 3)
    act(0, 'lobby')
    assert.equal(room.battle, undefined)
    for (const mode of ['laps', 'elimination']) {
      act(0, 'mode', mode)
      assert.equal(room.setup.mode, mode)
    }
  }
})

test('armed mines can hit their owner, pulse respects height and solid cover', () => {
  const b = duel(),
    [a, d] = b.drivers
  Object.assign(a.car, { x: 700, y: 0, heading: 0 })
  a.item = 'mine'
  a.ammo = 1
  b.action(0, 1)
  play(b)
  for (let i = 0; i < 71; i++) play(b)
  assert.equal(b.lives[0], 3)
  play(b)
  assert.equal(b.lives[0], 2)
  for (const [x, y, flight, expected] of [
    [360, 480, 0, 3],
    [580, 350, 90, 3],
    [580, 350, 0, 2],
  ]) {
    Object.assign(d.car, { x, y })
    d.flight = b.tick + flight
    b.drops.push({ x: 612, y: 480, z: 0, kind: 'pulse', start: b.tick - 59, owner: 0 })
    play(b)
    assert.equal(b.lives[1], expected)
  }
})

test('manual pickups stay available when full, horn removes nearby missiles, dead drivers spectate', () => {
  const b = duel(),
    [a, d] = b.drivers
  Object.assign(a.car, { x: 875, y: 0 })
  a.item = 'horn'
  a.ammo = 1
  play(b)
  assert.equal(b.pads[0], 0)
  b.shots.push(launch(a.car, 0, 1))
  b.action(0, 1)
  play(b)
  assert.equal(b.shots.length, 0)
  assert.equal(a.item, 'normal')
  assert.equal(b.pads[0], b.tick + 1200)
  b.lives[0] = 0
  b.action(0, 2)
  play(b)
  assert.equal(a.ack, 1)
  assert.deepEqual(b.alive(), [d])
})

test('tower clears, barrage interrupts steering, hand hits its activator, zero radius ignores shields', () => {
  for (const i of [1, 2, 3]) {
    const b = duel(),
      [a] = b.drivers
    Object.assign(a.car, switches[i])
    play(b)
    if (i === 1) Object.assign(a.car, { x: 0, y: 1060 })
    for (let j = 0; j < 120; j++) play(b)
    if (i === 1) {
      assert.ok(a.stun > b.tick)
      assert.equal(b.lives[0], 3)
    }
    if (i === 2) {
      assert.equal(b.lives[0], 2)
      assert.equal(b.events[0][2], 0)
    }
    if (i === 3) {
      assert.equal(b.boxes().length, 5)
      b.tick += 600
      assert.equal(b.boxes().length, 4)
    }
  }
  const b = duel(),
    [a] = b.drivers
  Object.assign(a.car, { x: 0, y: 0, z: 54 })
  a.shield = true
  b.tick = 315 * 120
  for (let i = 0; i < 120; i++) play(b)
  assert.equal(b.lives[0], 2)
})
