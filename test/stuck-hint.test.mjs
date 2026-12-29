import assert from 'node:assert/strict'
import test from 'node:test'
import { stuckHint } from '../src/stuck-hint.ts'
import { garageDrivingSession } from '../src/garage/route-recovery.ts'
import { garageCar } from '../src/garage/garage-physics.ts'
import { track as shed } from '../src/garage/garage-course.ts'
import { office, officeSession } from '../src/office/office-course.ts'
import { games, gamesSession } from '../src/games/games-course.ts'
import { bathroom, bathroomSession } from '../src/bathroom/bathroom-course.ts'
import { garden, gardenSession } from '../src/garden/garden-course.ts'
import { kitchen, kitchenSession } from '../src/kitchen/kitchen-course.ts'
import { beach, beachSession } from '../src/beach/beach-course.ts'
import { nursery, nurserySession } from '../src/nursery/nursery-course.ts'
import { living, livingSession } from '../src/living/living-course.ts'
import { supermarket, supermarketSession } from '../src/supermarket/supermarket-course.ts'
import { bedroom, bedroomSession } from '../src/bedroom/bedroom-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, gas = { ...idle, gas: true }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const of = (data, make) => ({ make, widthAt: sample => data.edges[sample], helped: true, way: (data.shortcut ?? data.chute)?.path })
const tracks = {
  garage: { make: () => garageDrivingSession(shed), widthAt: () => shed.halfWidth, helped: false },
  office: of(office, officeSession), games: of(games, gamesSession), bathroom: of(bathroom, bathroomSession),
  garden: of(garden, gardenSession), kitchen: of(kitchen, kitchenSession), nursery: of(nursery, nurserySession), bedroom: of(bedroom, bedroomSession), living: of(living, livingSession),
  supermarket: of(supermarket, supermarketSession), beach: of(beach, beachSession),
}
const start = name => {
  const { make, widthAt, helped, way } = tracks[name], session = make(), hint = stuckHint(session, widthAt, helped, way)
  return { session, hint, widthAt, ...session }
}

for (const name of Object.keys(tracks)) {
  test(name + ': a driver who gets round is never asked, however wide or slow the line', () => {
    for (const { off = 0, top = 435 } of [{}, { off: .7 }, { off: -.7 }, { top: 170 }]) {
      const { session, hint, state, course, widthAt } = start(name), { car } = state
      let asked = 0, slow = 0, back = 0
      for (let k = 0; state.laps < 1 && k < 120 * 200; k++) {
        const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
        const side = off * widthAt(Math.floor(at) % course.n)
        const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
        const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
        // Flat out against the treadmill, as in garage.test.mjs.
        const belt = state.surface === 'treadmill', most = belt ? 440 : Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : top)
        slow = speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
        if (slow > 100) { back = 70; slow = 0 }
        const controls = back-- > 0 ? { ...idle, brake: true } : { ...idle, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 }
        session.tick(controls)
        hint.step(controls)
        if (hint.on) asked++
      }
      // Too slow or too wide, some jumps and corners cannot be made: then the car crashes and comes back, and is still not asked.
      if (!off && top > 400) assert.equal(state.laps, 1, 'got round')
      assert.equal(asked, 0, `asked at line ${off}, speed ${top}`)
    }
  })

  test(name + ': a driver who circles or waits far off the road is asked, and not once back', () => {
    const { session, hint, state, course, world, widthAt } = start(name), { car } = state
    let spot
    // A place on the floor well clear of any road. The Games Room and the Garden shut every way out, so there it may be on a table or the lawn beyond.
    for (let i = 0; i < course.n && !spot; i += 3) for (const side of [-1, 1]) for (let o = 60; o < 400 && !spot; o += 20) {
      const p = course.pose(i), x = p.x - Math.sin(p.heading) * o * side, y = p.y + Math.cos(p.heading) * o * side, z = world.support(x, y, p.z + 3)?.height
      if (z === undefined || Math.abs(z - p.z) > 5 || world.support(x, y, z)?.kind === 'pit') continue
      const at = course.locate(x, y, z)
      if (at.score > widthAt(Math.floor(at.sample)) + 60) spot = { x, y, z, sample: i }
    }
    assert.ok(spot, 'somewhere to be lost')
    const hold = () => { Object.assign(car, garageCar(world, spot.x, spot.y, 0, spot.z), { wreck: undefined }); state.sample = spot.sample }
    let seconds = 0
    for (; !hint.on && seconds < 12; seconds += 1 / 120) { hold(); hint.step(idle) }
    assert.ok(seconds > 4.5 && seconds < 7, 'asked after ' + seconds)
    session.recover()
    hint.step(idle)
    assert.ok(!hint.on, 'put back')
  })
}

for (const [name, { way }] of Object.entries(tracks)) if (way) test(name + ': the shortcut, taken slowly, is not being lost', () => {
  const { hint, state, course, world } = start(name), { car } = state, speed = 150 / 120
  state.sample = course.locate(...way[0].slice(0, 2), way[0][2] ?? 0).sample
  for (let i = 1; i < way.length; i++) {
    const [ax, ay, az = 0] = way[i - 1], [bx, by, bz = 0] = way[i], steps = Math.ceil(Math.hypot(bx - ax, by - ay) / speed)
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      Object.assign(car, { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z: az + (bz - az) * t, phase: 'surface' })
      hint.step(gas)
      assert.ok(!hint.on, `asked on its way, ${i}`)
    }
  }
})

for (const [name, { way }] of Object.entries(tracks)) if (way) test(name + ': nobody on the shortcut is told they are off the course', () => {
  const { hint, state, course, world, session } = start(name), { car } = state
  let tried = 0, far = 0
  for (let i = 1; i < way.length; i++) {
    const [ax, ay, az = 0] = way[i - 1], [bx, by, bz = 0] = way[i]
    for (let t = 0; t <= 1; t += .05) for (const side of [-20, 0, 20]) {
      const heading = Math.atan2(by - ay, bx - ax), x = ax + (bx - ax) * t - Math.sin(heading) * side, y = ay + (by - ay) * t + Math.cos(heading) * side
      const under = world.support(x, y, az + (bz - az) * t + 8)
      if (!under) continue
      Object.assign(car, garageCar(world, x, y, heading, under.height), { wreck: undefined })
      state.sample = course.locate(...way[0].slice(0, 2), way[0][2] ?? 0).sample
      session.tick(idle)
      tried++
      if (state.lost) far++
      assert.ok(!state.lost || hint.onShortcut, `told off at ${x.toFixed()}, ${y.toFixed()}`)
    }
  }
  assert.ok(tried > 30, 'tried ' + tried)
  // These three are high up and far from the road: only knowing the shortcut keeps the message away.
  if (['garden', 'kitchen', 'games'].includes(name)) assert.ok(far > 0)
})

test('a driver shut out beside the road is asked, though the road there leads on past them', () => {
  const { hint, state, course } = start('garden'), { car } = state, from = course.locate(722, 1523, 0).sample
  let asked
  for (let k = 0; k < 120 * 17; k++) {
    // On the sprinkler's lawn, slowly along the far side of the edging.
    const at = from + k / 120 * 4.4, p = course.pose(at)
    Object.assign(car, { x: p.x - Math.sin(p.heading) * 260, y: p.y + Math.cos(p.heading) * 260, z: 0, vx: 96, vy: 0, phase: 'surface' })
    state.sample = at
    hint.step(gas)
    if (hint.on) asked ??= k / 120
    else assert.ok(asked === undefined, 'the question went again')
  }
  assert.ok(asked < 12.1, 'asked after ' + asked)
})

test('in the Garage Shed a car jammed against something is asked after two seconds, on the road or not; a parked one is not', () => {
  const { hint, state } = start('garage')
  for (let k = 0; k < 120 * 20; k++) hint.step(idle)
  assert.ok(!hint.on, 'waiting on the grid')
  for (let k = 0; k < 235; k++) hint.step(gas)
  assert.ok(!hint.on)
  for (let k = 0; k < 10; k++) hint.step(gas)
  assert.ok(hint.on)
  state.car.x += 60
  hint.step(gas)
  assert.ok(hint.on, 'still scraping along')
  state.car.x += 60
  hint.step(gas)
  assert.ok(!hint.on, 'it got away')
})

test('on the other tracks a jammed car is put back by the game, which then has nothing to ask', () => {
  const { hint } = start('office')
  for (let k = 0; k < 120 * 6; k++) hint.step(gas)
  assert.ok(!hint.on)
})
