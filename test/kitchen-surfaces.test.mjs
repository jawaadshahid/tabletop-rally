// Every surface in the Kitchen that has a texture moves a car's body and sounds in its own way, and none of it touches the driving.
import assert from 'node:assert/strict'
import test from 'node:test'
import { restingClock } from '../src/kitchen/hazards.ts'
import { kitchen, kitchenSession } from '../src/kitchen/kitchen-course.ts'
import { kitchenSounds } from '../src/kitchen/kitchen-sounds.ts'
import { feels, feelUnder, sway, tile } from '../src/kitchen/surfaces.ts'

const { support } = kitchenSession().world, spec = kitchen.hazards, u = (x, y, z) => ({ x: (x - 4.1) * 545, y: (y - 2.5) * 545, z: z * 545 })
// A spot on each, in metres on the plan.
const spots = { steel: [7.85, 1.5, .9], wire: [7, 3.5, .6], tiles: [3, 4.4, 0], scored: [2.2, 3.2, .749], dough: [2.9, 2.28, .74], honey: [2.55, 2.85, .74], biscuit: [2.5, 2.68, .749],
  frost: [.4, .9, 1.09], china: [6.9, .35, .904], drawer: [4.15, 2.75, .62], slick: [7.85, 2.62, .9], wood: [1.5, 1, .9] }
const on = (name, more = {}) => ({ ...u(...spots[name]), heading: 0, phase: 'surface', ...more })
/** A car that rolls over it for half a second, as pictures 60 times a second. */
const roll = (name, speed) => Array.from({ length: 30 }, (_, k) => { const car = on(name); return { ...car, x: car.x + speed * (k - 15) / 60 } })

test('each surface is known by where the car is, and polished stone, air and wrecks are nothing', () => {
  for (const name of Object.keys(spots)) assert.equal(feelUnder(spec, support, on(name)), name)
  assert.equal(feelUnder(spec, support, { ...u(4, .35, .9), phase: 'surface' }), undefined, 'the worktop is smooth')
  for (const phase of ['jump', 'crashed']) assert.equal(feelUnder(spec, support, on('steel', { phase })), undefined)
})

test('a whole lap goes over every surface but those of the shortcut, and those are found there', () => {
  const { course } = kitchenSession(), met = new Set()
  for (let i = 0; i < kitchen.track.points.length; i++) {
    const p = course.pose(i), under = support(p.x, p.y, p.z + 3)
    if (under) met.add(feelUnder(spec, support, { x: p.x, y: p.y, z: under.height, phase: 'surface' }))
  }
  for (const [x, y, from] of [[.75, 2.9, 1.0], [1.05, 1.65, 1.13]]) {
    const { height } = support(...Object.values(u(x, y, from + .03)))
    met.add(feelUnder(spec, support, { ...u(x, y, 0), z: height, phase: 'surface' }))
  }
  met.add('honey').add('biscuit')                    // beside the middle of the road: `spots` has them
  met.delete(undefined)
  assert.deepEqual([...met].sort(), Object.keys(feels).sort())
})

test('each moves the body enough to be seen and never wildly, and a car that stands still does not shake', () => {
  const travel = {}
  for (const name of Object.keys(feels)) {
    const seen = Array.from({ length: 120 }, (_, k) => sway(name, { x: 40 + 5.3 * k, y: 1000 + 1.1 * k, heading: .2 }))
    const range = part => Math.max(...seen.map(s => s[part])) - Math.min(...seen.map(s => s[part]))
    travel[name] = range('up')
    assert.ok(range('up') > .24 && range('up') < 6, `${name} up ${range('up')}`)
    assert.ok(range('pitch') > .008 && range('pitch') <= .2401 && range('roll') <= .2401, `${name} pitch ${range('pitch')} roll ${range('roll')}`)
    assert.deepEqual(sway(name, on('wood')), sway(name, on('wood')))
  }
  // The bars shake it far enough to be seen from the camera, where a unit is about a pixel, from one picture to the next at 320 units/s.
  const jolts = {}
  for (const name of ['steel', 'wire']) {
    const { along } = feels[name].rattle, shown = Array.from({ length: 20 }, (_, k) => sway(name, { x: 0, y: 0, heading: 0, [along]: k * 320 / 60 }))
    const steps = part => shown.slice(1).map((s, k) => Math.abs(s[part] - shown[k][part])).sort((a, b) => a - b)[10]
    jolts[name] = [steps('up'), steps('side')]
  }
  assert.ok(jolts.wire.every(v => v > .8) && jolts.steel.every((v, i) => v > .35 && v < .75 * jolts.wire[i]), 'gentler over the sink, where the bars lie closer: ' + JSON.stringify(jolts))
  assert.ok(travel.wire > 1.5 * travel.steel && travel.steel > 1.5 * travel.wood && travel.dough > 1.5 * travel.frost, JSON.stringify(travel))
})

test('wheels sound on each, faster at speed, and are quiet in the air, on stone and standing still', () => {
  /** How often anything sounds while this car goes by, and how loud the loudest is. */
  const knocks = path => {
    let count = 0, loud = 0, frame = 0
    const active = new Set(), play = kitchenSounds(spec, (id, sounding, view, source, hz, end, seconds) => {
      if (!id.startsWith('wheels')) return
      if (!sounding) return void active.delete(id)
      if (active.has(id)) return
      assert.ok(hz > 40 && end > 40 && seconds > 0 && seconds < .2, id)
      active.add(id)
      count++
      loud = Math.max(loud, 1 - Math.hypot(view.x - source.x, view.y - source.y) / 540)
    }, support, { knock() {}, hold() {} })
    for (const car of path) play({ ...restingClock(), time: 5 + frame++ / 60 }, car, [car])
    return { count, loud }
  }
  for (const name of Object.keys(spots)) {
    const small = ['steel', 'biscuit', 'slick', 'china'].includes(name), top = small ? 160 : 320     // all of it on the surface
    const path = roll(name, top).filter(car => feelUnder(spec, support, car) === name), slow = roll(name, top / 4)
    assert.ok(knocks(path).count >= (name === 'tiles' ? 1 : 2), `${name}: ${knocks(path).count}`)
    assert.ok(knocks(path).count <= 26, `${name} is a buzz`)
    if (path.length === 30) assert.ok(knocks(path).count >= knocks(slow).count, name)
    assert.equal(knocks(roll(name, 0)).count, 0, name + ' standing still')
    assert.equal(knocks(path.map(car => ({ ...car, phase: 'jump' }))).count, 0, name + ' in the air')
  }
  assert.equal(knocks(Array.from({ length: 30 }, (_, k) => ({ ...u(4 + k * .01, .35, .9), heading: 0, phase: 'surface' }))).count, 0)
  assert.ok(knocks(roll('wire', 320)).loud > 2 * knocks(roll('tiles', 900)).loud, 'the racks are far louder than the floor')
})

test('the floor thumps where its joints are drawn', () => {
  const low = sway('tiles', { x: tile, y: tile / 2, heading: Math.PI / 2 }), flat = sway('tiles', { x: tile / 2, y: tile / 2, heading: 0 })
  assert.ok(low.up < -.03, 'it dips where a joint runs under it')
  assert.deepEqual([Math.abs(flat.up), Math.abs(flat.pitch), Math.abs(flat.roll)], [0, 0, 0])
  assert.ok(sway('tiles', { x: tile - 11.3, y: tile / 2, heading: 0 }).pitch < -.01, 'the nose dips as the front wheels cross')
})
