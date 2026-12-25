// The Kitchen's hazards are heard before they strike, and each sound stays where it belongs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { burnerAt, hoodAt, iceAt, kettleAt, kitchenCycle, restingClock, toastAt } from '../src/kitchen/hazards.ts'
import { kitchen, kitchenSession } from '../src/kitchen/kitchen-course.ts'
import { kitchenSounds } from '../src/kitchen/kitchen-sounds.ts'

/** What starts to sound, and when, as hazardSounds in audio.ts tells it. */
function listen() {
  const active = new Set(), heard = [], { support } = kitchenSession().world
  let now = 0
  const play = kitchenSounds(kitchen.hazards, (id, on, view, source, hz, end, seconds) => {
    assert.ok(hz > 40 && end > 40 && seconds > 0, id)
    assert.ok(Number.isFinite(source.x) && Number.isFinite(source.y), id)
    if (!on) return void active.delete(id)
    if (!active.has(id)) heard.push([id, now])
    active.add(id)
  }, support)
  return { heard, at(time, clock = {}, cars = []) { now = time; play({ ...restingClock(), time: time % kitchenCycle, ...clock }, { x: 0, y: 0 }, cars) } }
}

test('each hazard can be heard before it strikes, and nothing drones on', () => {
  const { heard, at } = listen(), last = {}
  const strikes = { fan: t => hoodAt(t) > .8, lid: t => kettleAt(t).jet > .5, lever: t => toastAt(t).up > .9, bag: t => iceAt(t).out,
    ...Object.fromEntries(kitchen.hazards.burners.map((_, i) => ['click' + i, t => burnerAt(i, t).flame > .5])) }
  const on = {}, struck = {}
  // The first cycle warms up; the second is heard.
  for (let k = 0; k < 2 * kitchenCycle * 60; k++) {
    const time = k / 60
    at(time)
    for (const [id, when] of heard.splice(0)) last[id] = [...last[id] ?? [], when]
    for (const [id, strike] of Object.entries(strikes)) {
      const now = strike(time % kitchenCycle)
      if (now && !on[id] && time > kitchenCycle) {
        struck[id] = (struck[id] ?? 0) + 1
        assert.ok(last[id]?.some(when => time - when > .4 && time - when < 3), id + ' before ' + time.toFixed(2))
      }
      on[id] = now
    }
  }
  assert.deepEqual(Object.keys(struck).sort(), Object.keys(strikes).sort())
  for (const [id, times] of Object.entries(last)) assert.ok(times.length < 2 * kitchenCycle * 5, id + ' started ' + times.length + ' times')
})

test('a burnt car sounds once, and a crash elsewhere is not a burn', () => {
  const { heard, at } = listen(), [burner] = kitchen.hazards.burners
  const count = id => heard.filter(([one]) => one === id).length
  for (let k = 0; k < 120; k++) at(5, {}, [{ ...burner, phase: 'crashed', wreck: { angle: 0 } }, undefined, { ...burner, y: burner.y + 2000, phase: 'crashed', wreck: { angle: 0 } }, { ...burner, phase: 'surface' }])
  assert.equal(count('burnt0'), 1)
  assert.equal(count('sizzle2'), 0)
  assert.equal(count('burnt2'), 0)
  assert.equal(count('burnt3'), 0, 'one that drives past')
})
