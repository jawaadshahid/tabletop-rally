// What a car hits sounds like what it is made of, on every track and on a phone's speaker, and nothing that moves is silent.
import assert from 'node:assert/strict'
import test from 'node:test'
import { bathroom, bathroomSession } from '../src/bathroom/bathroom-course.ts'
import { bathroomSounds } from '../src/bathroom/bathroom-sounds.ts'
import { games } from '../src/games/games-course.ts'
import { garden } from '../src/garden/garden-course.ts'
import { impact, madeFrom, materialOf, materials } from '../src/garage/impacts.ts'
import { kitchen, kitchenSession } from '../src/kitchen/kitchen-course.ts'
import { nursery } from '../src/nursery/nursery-course.ts'
import { living } from '../src/living/living-course.ts'
import { bedroom } from '../src/bedroom/bedroom-course.ts'
import { beach } from '../src/beach/beach-course.ts'
import { office } from '../src/office/office-course.ts'
import { supermarket } from '../src/supermarket/supermarket-course.ts'
import { kitchenRace } from '../server/kitchen-race.ts'

test('somebody has said what everything on every indoor track is made of', () => {
  for (const { track } of [kitchen, bathroom, games, nursery, bedroom, office, living, supermarket, beach]) {
    const missing = new Set([...track.colliders, ...track.loose].map(({ name }) => name).filter(name => !madeFrom(name)))
    assert.deepEqual([...missing], [], track.name)
  }
  assert.deepEqual(garden.track.colliders.filter(({ name }) => !madeFrom(name)).map(({ name }) => name).filter(name => !name.startsWith('Trampoline leg')), [])
})

test('things sound like what they are', () => {
  for (const [name, material] of [['Lemon', 'food'], ['Milk', 'card'], ['Frying pan', 'steel'], ['Plates', 'china'], ['Pasta jar', 'glass'], ['Rolling pin', 'wood'], ['Knife', 'steel'],
    ['Bean bag', 'soft'], ['Chess queen', 'wood'], ['Coffee mug', 'china'], ['Books', 'card'], ['Trainers', 'rubber'], ['Toothbrush', 'plastic'], ['Kettlebell', 'steel']]) assert.equal(materialOf(name), material, name)
})

/** The same run of random numbers every time (mulberry32), so a knock's noise does not change from one test run to the next. */
function seeded(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 2 ** 32
  }
}

/** How loud each band is in one knock, of what a phone's speaker lets through. */
function bandPower(name, rate = 16000) {
  const wave = impact(name, rate), bands = [400, 630, 900, 1250, 1800, 2500, 3600, 5000, 7000], power = []
  for (const hz of bands) {
    let re = 0, im = 0, sum = 0
    // Several pitches in each band, or a single ring between two would be missed.
    for (let k = 0; k < 24; k++) {
      re = im = 0
      const at = hz * (1 + .4 * k / 24)
      wave.forEach((v, i) => { const turn = 2 * Math.PI * at * i / rate; re += v * Math.cos(turn); im += v * Math.sin(turn) })
      sum += re * re + im * im
    }
    power.push(sum)
  }
  return power
}

/** Each band as its share of the whole. */
function shares(power) {
  const all = Math.sqrt(power.reduce((sum, p) => sum + p * p, 0))
  return power.map(p => p / all)
}
const likeness = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)

/** How loud each band is over several knocks: one knock's noise is uneven by chance, the material is not. */
function heardOnPhone(name) {
  const each = Array.from({ length: 8 }, () => bandPower(name))
  return shares(each[0].map((_, band) => each.reduce((sum, knock) => sum + knock[band], 0)))
}

test('each material can be told from the others on a phone, which plays nothing low', t => {
  t.mock.method(Math, 'random', seeded(1))
  const names = ['rubber', 'wood', 'card', 'plastic', 'food', 'steel', 'glass'], heard = names.map(heardOnPhone)
  for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
    const alike = likeness(heard[a], heard[b])
    assert.ok(alike < .97, names[a] + ' and ' + names[b] + ' are ' + alike.toFixed(3) + ' alike')
  }
  for (const name of Object.keys(materials)) {
    const wave = impact(name, 16000)
    assert.ok(wave.every(v => Number.isFinite(v) && Math.abs(v) <= 1), name)
  }
})

// The game makes one knock of each material when a track loads and plays it all visit, so an unlucky one would be heard all visit too.
test('any one knock of a material can be told from any one knock of another', t => {
  const random = t.mock.method(Math, 'random')
  // At a low rate there is less noise to even out by chance, so it is the harder test. 48,000 is what a phone plays.
  for (const [rate, names, knocks] of [[16000, ['rubber', 'wood', 'card', 'plastic', 'food', 'steel', 'glass'], 12], [48000, ['rubber', 'wood', 'card', 'plastic', 'food'], 6]]) {
    const heard = names.map((name, n) => Array.from({ length: knocks }, (_, seed) => {
      random.mock.mockImplementation(seeded(1000 * n + seed))
      return shares(bandPower(name, rate))
    }))
    for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
      const alike = Math.max(...heard[a].flatMap(one => heard[b].map(other => likeness(one, other))))
      assert.ok(alike < .97, `a knock of ${names[a]} and one of ${names[b]} are ${alike.toFixed(3)} alike at ${rate}`)
    }
  }
})

test('the rolling pin and the knife knock back, in a drive and in a room', () => {
  const session = kitchenSession(), { pin, knife } = kitchen.hazards, { car } = session.state
  const nothing = { left: false, right: false, gas: false, brake: false }
  Object.assign(car, { x: pin.x - 60, y: pin.y, z: pin.z, vx: 260, vy: 0, heading: 0, phase: 'surface' })
  const heard = new Set()
  for (let i = 0; i < 60; i++) { session.tick(nothing); for (const { name } of session.world.hits.splice(0)) heard.add(name) }
  assert.ok(heard.has('Rolling pin'))

  const race = kitchenRace(), driver = race.join(0)
  Object.assign(driver.car, { x: pin.x - 60, y: pin.y, z: pin.z, vx: 260, vy: 0, heading: 0, phase: 'surface' })
  let told
  for (let i = 0; i < 60 && !told; i++) { race.step([{ slot: 0, controls: nothing }], true, true); told = race.garageState().hits?.find(([slot, material]) => slot === 0 && material === 'wood') }
  assert.ok(told, 'a room hears of it')
  assert.ok(knife.halfX > 0)
})

test('every hazard in the bathroom is heard, and a splash once', () => {
  const heard = new Map(), running = new Set(), active = new Set(), { clock } = bathroomSession().hazards
  const start = (id, on) => { if (!on) return void active.delete(id); if (!active.has(id)) heard.set(id, (heard.get(id) ?? 0) + 1); active.add(id) }
  const play = bathroomSounds(bathroom.hazards, (id, on) => start(id, on), { knock: (id, on) => start(id, on), hold: (id, loud) => { assert.ok(loud >= 0 && loud < 1, id); if (loud > .02) running.add(id) } })
  for (let k = 0; k < 20 * 60; k++) {
    const time = k / 60, age = time - 5
    play({ ...clock, time: time % 19.2, sprung: time > 4 ? time - 4 : 9, pressed: time > 4 && time < 4.5 ? 1 : 0, under: clock.under.map((_, i) => time > 6 + i && time < 6.5 + i ? 1 : 0) },
      age >= 0 && age < 1.2 ? [{ x: 0, y: 0, z: 0, age }] : [], { x: 0, y: 0 })
  }
  for (const id of ['handle', 'gurgle', 'drip', 'ready', 'patter', 'spring', 'scales', 'squeak0', 'splash']) assert.ok(heard.get(id), id)
  assert.equal(heard.get('splash'), 1)
  assert.deepEqual([...running].sort(), ['brush', 'flush', 'shaver', 'shower', 'tap'])
})
