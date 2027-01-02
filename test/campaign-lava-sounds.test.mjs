// A car that the lava burns is heard to sear and hiss, in one go: a sizzle that comes in puffs was taken for a gas lighter ticking.
import assert from 'node:assert/strict'
import test from 'node:test'
import { lavaSounds } from '../src/campaign/lava-sounds.ts'

test('a burn on the lava is one hiss with no beat to it, which goes with the soot', () => {
  const started = [], on = new Set(), hiss = [], car = { x: 3, y: 4 }
  const play = lavaSounds((id, now) => { if (!now) on.delete(id); else if (!on.has(id)) { on.add(id); started.push(id) } }, { hold(id, loud, view, source, hz) { assert.ok(loud >= 0 && loud < .5 && hz > 2000 && hz < 9000, id); hiss.push(loud) } })
  const run = (seconds, burnt, soot) => { hiss.length = 0; for (let k = 0; k < seconds * 60; k++) play(burnt, soot(k / 60), (clock += 1 / 60), car); return [...hiss] }
  let clock = 7
  assert.deepEqual([...new Set(run(1, false, () => 0))], [0])
  const burning = run(1.8, true, () => 1)
  assert.deepEqual(started, ['lava boom', 'lava whoomph', 'lava sear'], 'each once')
  // It never stops and starts: from one picture to the next it hardly changes, and it is never near silence.
  assert.ok(Math.min(...burning) > .6 * Math.max(...burning))
  for (let i = 1; i < burning.length; i++) assert.ok(Math.abs(burning[i] - burning[i - 1]) < .03)
  // No stretch of it is the same as the stretch before, however long that is taken to be.
  const middle = burning.reduce((a, b) => a + b) / burning.length
  for (let gap = 5; gap < 40; gap++) assert.ok(burning.slice(gap).some((v, i) => Math.abs(v - burning[i]) > .1 * middle), 'repeats every ' + gap)
  const after = run(.5, false, t => Math.max(0, 1 - t / .45))
  assert.ok(after.at(-1) === 0 && after[0] > after[12])
  // The next burn is heard as well.
  run(.5, true, () => 1)
  assert.equal(started.length, 6)
})
