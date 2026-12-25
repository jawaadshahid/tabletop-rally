import assert from 'node:assert/strict'
import test from 'node:test'
import { bathroom, bathroomSession } from '../src/bathroom/bathroom-course.ts'
import { bathroomHazards, brushAt, bubbleAt, cycle, floatHolds, floatSpeed, flushAt, hazardFree, shaverAt, showerAtTime, waveAt } from '../src/bathroom/hazards.ts'

const metre = 545, idle = { left: false, right: false, gas: false, brake: false }, { hazards: spec, track } = bathroom
const plan = (x, y) => [(x - 3.2) * metre, (y - 2.6) * metre], where = car => `${(car.x / metre + 3.2).toFixed(2)}, ${(car.y / metre + 2.6).toFixed(2)}`
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const moments = Array.from({ length: 32 }, (_, i) => i * cycle / 32)
const seat = .42, bath = .52, vanity = .78, shelf = .88

/** Puts a car down here, on the move. */
function place(session, [x, y], z, heading, speed) {
  assert.ok(session.recoverNear(session.course.locate(x, y, z * metre).sample))
  Object.assign(session.state.car, { x, y, z: session.world.support(x, y, z * metre + 4).height, heading, vx: speed * Math.cos(heading), vy: speed * Math.sin(heading), phase: 'surface' })
}
/** Drives along these spots at a steady speed, holding the line. Says how far off it was pushed and whether it got there. */
function pass(line, z, { time = 0, speed = 330, clock = {} } = {}) {
  const session = bathroomSession(), { car } = session.state, spots = line.map(p => plan(...p)), [a, b] = spots
  place(session, a, z, Math.atan2(b[1] - a[1], b[0] - a[0]), Math.min(speed, 330))
  Object.assign(session.hazards.clock, { time, ...clock })
  const { recoveries } = session.state
  let aside = 0, seconds = 0, k = 1
  for (; seconds < 14 && k < spots.length; seconds += 1 / 120) {
    const [x, y] = spots[k], [px, py] = spots[k - 1], long = Math.hypot(x - px, y - py), along = ((car.x - px) * (x - px) + (car.y - py) * (y - py)) / long
    if (along > long - 15) { k++; continue }
    aside = Math.max(aside, Math.abs((car.x - px) * -(y - py) + (car.y - py) * (x - px)) / long)
    const now = Math.hypot(car.vx, car.vy), aim = Math.min(long, along + 60 + now * .12) / long
    session.tick({ ...idle, steering: limit(turned(Math.atan2(py + (y - py) * aim - car.y, px + (x - px) * aim - car.x) - car.heading) * 3), gas: now < speed, brake: now > speed + 50 })
    if (car.phase === 'crashed' || session.state.recoveries > recoveries) return { through: false, crashed: true, seconds, aside, at: where(car), session }
  }
  return { through: k >= spots.length, crashed: false, seconds, aside, at: where(car), session }
}
const always = (name, line, z, how) => { for (const time of moments) { const run = pass(line, z, { ...how, time }); assert.ok(run.through, `${name} at ${time.toFixed(1)} s: ${run.at}`) } }
const lane = side => [[2.55 + side * .05, 1.25], [2.59 + side * .22, 1.02], [2.59 + side * .22, .62]]

test('everything that runs by the clock repeats smoothly, and gives a second or more of warning where it can', () => {
  for (const at of [flushAt, bubbleAt, brushAt, showerAtTime, t => shaverAt(spec.shaver, t)]) {
    const end = at(cycle - 1e-6), start = at(0)
    for (const key of Object.keys(start)) if (typeof start[key] === 'number') assert.ok(Math.abs(end[key] - start[key]) < .02 || key === 'drip' || key === 'shake', key)
  }
  /** The shortest warning that comes before it starts. */
  const warning = (at, on) => {
    let since = 0, least = Infinity, was = true
    for (let t = 0; t < 2 * cycle; t += .01) {
      const now = at(t % cycle), active = now[on] > .02
      if (active && !was) least = Math.min(least, since)
      since = now.warning ? since + .01 : active ? 0 : since
      if (was && !active) since = 0
      was = active
    }
    return least
  }
  assert.ok(warning(flushAt, 'pull') > 1.2 && warning(bubbleAt, 'ready') > 1.5 && warning(showerAtTime, 'spray') > 1.4 && warning(brushAt, 'buzz') > .6)
  for (const [at, on] of [[flushAt, 'pull'], [bubbleAt, 'ready'], [showerAtTime, 'spray'], [brushAt, 'buzz']]) {
    const busy = moments.filter(t => at(t)[on] > 0).length / moments.length
    assert.ok(busy > .2 && busy < .65, 'busy ' + busy)
  }
})

test('toilet: a car that keeps going gets round either side during a flush; one that dawdles is dragged into the bowl', () => {
  for (const side of [-1, 1]) for (const speed of [200, 330]) always(`side ${side} at ${speed}`, lane(side), seat, { speed })
  for (const x of [2.42, 2.76]) {
    const runs = moments.map(time => pass([[x, 1.05], [x, .62]], seat, { time, speed: 70 }))
    const caught = runs.filter(run => run.crashed).length
    assert.ok(caught > 6 && caught < 24, `${caught} of ${runs.length} caught at ${x}: there is time to wait it out`)
  }
})

test('sink: the bubble carries whoever touches it across and sets them down on the road; the front strip goes round it', () => {
  let rides = 0
  for (const speed of [120, 230, 330, 435]) for (const time of moments) {
    const run = pass([[4.4, .78], [5.3, .78]], vanity, { time, speed })
    assert.ok(run.through, `basin at ${speed}, ${time.toFixed(1)} s: ${run.at}`)
    rides += run.session.hazards.clock.caught < 3
  }
  assert.ok(rides > 30 && rides < 110, rides + ' rides')
  for (const time of moments) {
    const run = pass([[4.3, 1.08], [5.25, 1.08]], vanity, { time, speed: 250 })
    assert.ok(run.through && run.session.hazards.clock.caught > 5, 'the front strip never meets it')
  }
  // Parked under it: carried off, set down on the counter, and left alone there.
  const session = bathroomSession(), { car } = session.state
  place(session, plan(4.82, .78), vanity - .06, 0, 0)
  session.hazards.clock.time = 0
  let high = 0
  for (let i = 0; i < 120 * 4; i++) { session.tick(idle); high = Math.max(high, car.z) }
  assert.ok(high > vanity * metre + 25 && car.phase === 'surface' && car.x > plan(5.05, 0)[0], where(car))
})

test('sink: a bubble takes one car at a time', () => {
  const session = bathroomSession(), { hazards } = session, { sink } = spec
  const cars = [-15, 15].map(off => ({ ...session.state.car, x: sink.x + off, y: sink.y, z: sink.z, phase: 'surface', vx: 0, vy: 0 }))
  hazards.clock.time = 2
  for (let i = 0; i < 60; i++) hazards.step(cars)
  assert.deepEqual(cars.map(car => car.phase).sort(), ['jump', 'surface'])
})

test('toothpaste: driving over the tube makes a slippery stripe that fades; going round it does nothing', () => {
  const over = pass([[4.0, .7], [4.28, .7]], vanity), round = pass([[4.0, .98], [4.5, 1.02]], vanity)
  assert.ok(over.session.hazards.clock.squeezed < 1 && round.session.hazards.clock.squeezed > 5)
  const { gel } = spec.paste, grip = squeezed => { const h = bathroomHazards(spec); h.clock.squeezed = squeezed; return h.gripAt(gel.x, gel.y, gel.z) }
  assert.equal(grip(.1), 1)
  assert.ok(grip(1) < .3 && grip(4.4) > grip(2) && grip(6) === 1)
  const { x, y, z } = gel, h = bathroomHazards(spec)
  h.clock.squeezed = 1
  assert.equal(h.gripAt(x, y + gel.halfY + 10, z), 1, 'the front of the lane stays dry')
  assert.ok(pass([[4.0, .75], [5.25, .78]], vanity).through)
})

test('toothbrush: makes the steering tremble near its head, never off the edge, and hardly touches one that keeps wide', () => {
  const near = moments.map(time => pass([[5.2, .74], [5.72, .74]], vanity, { time, speed: 300 })), wide = moments.map(time => pass([[5.2, .98], [5.72, .98]], vanity, { time, speed: 300 }))
  assert.ok([...near, ...wide].every(run => run.through))
  assert.ok(Math.max(...near.map(r => r.aside)) > 12, 'pushed off line by ' + Math.max(...near.map(r => r.aside)))
  assert.ok(Math.max(...wide.map(r => r.aside)) < 8)
  always('the very edge', [[5.2, 1.07], [5.72, 1.07]], vanity, { speed: 300 })
})

test('shaver: its open side is always clear, its heads sling a car round and past it, and it traps nobody', () => {
  always('open side', [[5.7, .32], [3.0, .32]], shelf)
  let slowed = 0
  for (const time of moments) {
    // One driver keeps pressing into it and the other moves over once bumped. Neither is thrown off, and the second always gets by.
    for (const stubborn of [true, false]) {
      const session = bathroomSession(), { car } = session.state, shaver = () => shaverAt(spec.shaver, session.hazards.clock.time)
      place(session, plan(5.7, .15), shelf, Math.PI, 330)
      session.hazards.clock.time = time
      const { recoveries } = session.state
      let bumped = false, seconds = 0
      for (; seconds < 14 && car.x > plan(3.2, 0)[0]; seconds += 1 / 120) {
        const near = Math.hypot(car.x - shaver().x, car.y - shaver().y) < spec.shaver.radius + 24
        bumped ||= near
        const [, y] = plan(0, bumped && !stubborn ? .33 : .15), backwards = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading) < -5, off = turned(Math.atan2(y - car.y, -90) - car.heading)
        session.tick({ ...idle, steering: limit(off * 3) * (backwards ? -1 : 1), gas: Math.hypot(car.vx, car.vy) < (bumped ? 200 : 330) })
        assert.ok(car.z > shelf * metre - 3, `thrown off the shelf at ${where(car)}, ${time} s`)
      }
      if (!stubborn) assert.ok(session.state.recoveries === recoveries && car.x <= plan(3.2, 0)[0] && seconds < 11, `still behind it at ${time}: ${where(car)} after ${seconds.toFixed(1)} s, put back ${session.state.recoveries - recoveries} times`)
      slowed += bumped
    }
    // Whoever has been stopped by it can back off and go round.
    const session = bathroomSession(), { car } = session.state, shaver = shaverAt(spec.shaver, time)
    place(session, [shaver.x + spec.shaver.radius + 22, shaver.y], shelf, Math.PI, 0)
    session.hazards.clock.time = time
    for (let i = 0; i < 70; i++) session.tick({ ...idle, brake: true })
    let back = 0, still = 0
    for (let i = 0; i < 120 * 8 && car.x > shaverAt(spec.shaver, session.hazards.clock.time).x - 60; i++) {
      const [, y] = plan(0, .33), speed = Math.hypot(car.vx, car.vy)
      still = speed < 20 && back <= 0 ? still + 1 : 0
      if (still > 40) back = 60
      // Steering works the other way round while it rolls backwards, and nobody turns round at full speed on a shelf.
      const off = turned(Math.atan2(y - car.y, -90) - car.heading), backwards = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading) < -5
      session.tick({ ...idle, steering: limit(off * 3) * (backwards ? -1 : 1), brake: back-- > 0, gas: back < 0 && speed < (Math.abs(off) > .6 ? 90 : 250) })
    }
    assert.ok(car.phase === 'surface' && car.x < shaverAt(spec.shaver, session.hazards.clock.time).x, `stuck behind it at ${time}: ${where(car)}`)
  }
  assert.ok(slowed > 3, 'it does get in the way')
})

test('bath: what floats there carries a car at speed on every line, and a slow one goes in', () => {
  for (const y of [.18, .3, .42, .54, .66, .8]) {
    for (const speed of [230, 330, 435]) {
      const run = pass([[1.95, y], [.55, y]], bath, { speed })
      assert.ok(run.through, `${y} at ${speed}: ${run.at}`)
    }
    for (const speed of [70, 120, 160]) assert.ok(pass([[1.95, y], [.55, y]], bath, { speed }).crashed, `${y} at ${speed} gets over`)
  }
  assert.ok(floatSpeed < 330 * .65, 'well under the pace of a careful driver')
  // Slowing down half way is what does it.
  const session = bathroomSession(), { car } = session.state
  place(session, plan(1.95, .42), bath, Math.PI, 330)
  let least = 330
  for (let i = 0; i < 480 && car.phase !== 'crashed'; i++) {
    session.tick({ ...idle, gas: car.x > plan(1.4, 0)[0], brake: car.x < plan(1.4, 0)[0] && Math.hypot(car.vx, car.vy) > 60 })
    if (car.phase === 'surface') least = Math.hypot(car.vx, car.vy)
  }
  assert.ok(car.phase === 'crashed' && least < floatSpeed && car.x > plan(.63, 0)[0], where(car))
})

test('bath: whoever goes in anywhere is back on the near side, with room to get up speed from a standstill', () => {
  for (const f of spec.floats) {
    const session = bathroomSession(), { car } = session.state
    place(session, plan(1.95, .3), bath, Math.PI, 0)
    Object.assign(car, { x: f.x, y: f.y, z: f.z, vx: 0, vy: 0 })
    let sank = 0, back = 0, over = 0, was = car.phase
    for (let t = 0; t < 12 && !over; t += 1 / 120) {
      const p = session.course.pose(session.state.sample + (70 + Math.hypot(car.vx, car.vy) * .16) / 21.8)
      session.tick(back ? { ...idle, gas: true, steering: limit(turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading) * 2.6) } : idle)
      if (car.phase === 'crashed' && was !== 'crashed') { assert.ok(!sank, 'goes in again after a standing start: ' + where(car)); sank = t }
      if (sank && !back && car.phase === 'surface') {
        back = t
        assert.ok(car.x > plan(1.83, 0)[0], 'on the near side: ' + where(car))
      }
      if (back && car.x < plan(.58, 0)[0]) over = t
      was = car.phase
    }
    assert.ok(Math.abs(sank - floatHolds) < .3, 'sinks after ' + sank)
    assert.ok(back - sank < 2.5 && over, `back after ${back - sank}, over after ${over}`)
  }
})

test('bath: four cars crossing side by side are all carried, and only the one that slows goes in', () => {
  const session = bathroomSession(), { hazards, world } = session, [x] = plan(1.33, 0)
  const cars = [.24, .36, .48, .60].map(y => ({ ...session.state.car, x, y: plan(0, y)[1], z: spec.floats[0].z, phase: 'surface', vx: -floatSpeed - 20, vy: 0 }))
  assert.ok(cars.every(car => Math.abs(world.support(car.x, car.y, car.z).height - car.z) < 1), 'there is room for four abreast')
  for (let i = 0; i < 480; i++) hazards.step(cars)
  assert.ok(cars.every(car => car.phase === 'surface'), 'moving cars are carried')
  cars[2].vx = -100
  for (let i = 0; i < 240 && cars[2].phase === 'surface'; i++) hazards.step(cars)
  assert.deepEqual(cars.map(car => car.phase), ['surface', 'surface', 'fall', 'surface'])
})

test('scales: anyone with some speed clears the rolls, whenever they come; too slow and they are in the way', () => {
  for (const speed of [270, 350, 435]) {
    const { through, session } = pass([[1.0, 2.65], [1.75, 2.65]], 0, { speed })
    assert.ok(through && session.hazards.clock.sprung < 1, 'at ' + speed)
    assert.ok(!session.world.hits.some(hit => hit.name === 'Toilet rolls'), 'touched the rolls at ' + speed)
  }
  assert.ok(!pass([[1.0, 2.65], [1.75, 2.65]], 0, { speed: 130 }).through)
})

test('shower: its waves carry cars along the tray and leave it slippery; the duckboard stays dry and still', () => {
  const middle = [[1.6, 3.9], [.7, 3.9]], board = [[1.6, 4.07], [.7, 4.07]]
  always('middle', middle, 0)
  always('duckboard', board, 0)
  // Coasting in at the same speed, with the wave and without.
  const quickest = y => Math.max(...moments.map(time => {
    const session = bathroomSession(), { car } = session.state
    place(session, plan(1.5, y), 0, Math.PI, 330)
    session.hazards.clock.time = time
    let most = 0
    for (let i = 0; i < 120; i++) { session.tick(idle); if (car.x > plan(.8, 0)[0]) most = Math.max(most, Math.hypot(car.vx, car.vy)) }
    return most
  }))
  assert.ok(quickest(3.9) > 400 && quickest(3.9) < 500, 'surfing at ' + quickest(3.9))
  assert.ok(quickest(4.07) < 335, 'on the duckboard ' + quickest(4.07))
  // It washes a parked car out of the tray, and lets it be.
  const session = bathroomSession(), { car } = session.state
  place(session, plan(1.2, 3.9), 0, Math.PI, 0)
  session.hazards.clock.time = moments.find(t => waveAt(t).strength)
  for (let i = 0; i < 120 * 5; i++) session.tick(idle)
  assert.ok(car.x < plan(1.0, 0)[0] && car.phase === 'surface', where(car))
  const { gripAt, clock } = bathroomHazards(spec), { x, y, z, dry } = spec.shower
  clock.time = moments.find(t => showerAtTime(t).wet === 1)
  assert.ok(gripAt(x, y - 20, z) < .35 && gripAt(x, dry + 10, z) === 1)
  clock.time = moments.find(t => !showerAtTime(t).wet)
  assert.equal(gripAt(x, y - 20, z), 1, 'and it dries')
})

test('wet floor slides and dry floor grips: the same swerve carries on sideways in a puddle', () => {
  const slide = (x, y) => {
    const session = bathroomSession(), { car } = session.state
    place(session, plan(x, y), 0, Math.PI / 2, 0)
    Object.assign(car, { vx: 200, vy: 0 })
    const from = car.x
    for (let i = 0; i < 24; i++) session.tick(idle)
    return car.x - from
  }
  const wet = slide(4.63, 3.25), dry = slide(4.5, 3.25)
  assert.ok(wet > dry * 1.25, `${wet.toFixed(0)} against ${dry.toFixed(0)}`)
})

test('less than a third of the lap is ever slippery, and never the start or a landing', () => {
  const { world, course } = bathroomSession(), all = bathroomHazards(spec), n = track.points.length
  all.clock.squeezed = 1
  let most = 0
  const slippery = i => { const [x, y, z] = track.points[i]; return Math.min(all.gripAt(x, y, z), ...[-40, 0, 40].map(off => { const p = course.pose(i); return world.support(x - Math.sin(p.heading) * off, y + Math.cos(p.heading) * off, z + 2)?.grip ?? 1 })) < .95 }
  for (const time of moments) {
    all.clock.time = time
    most = Math.max(most, track.points.filter((_, i) => slippery(i)).length / n)
    for (const [x, y] of [[1.0, 4.8], [1.35, 4.8], [2.5, 4.8], [5.25, 3.0], [5.25, 3.2], [1.62, 2.65], [1.75, 2.8]]) {
      assert.equal(Math.min(all.gripAt(...plan(x, y), 0), world.support(...plan(x, y), 3).grip), 1, `dry at ${x}, ${y}`)
    }
  }
  assert.ok(most > .03 && most < .33, (most * 100).toFixed(0) + '% of the lap')
})

test('Recover never puts a car where a hazard has it again: left alone there for a whole cycle, it stays', () => {
  for (let i = 0; i < track.points.length; i += 24) {
    const session = bathroomSession(), { car } = session.state
    assert.ok(session.recoverNear(i))
    assert.ok(hazardFree(spec, car), 'near a hazard at ' + where(car))
    const { x, y } = car
    for (let k = 0; k < cycle * 120; k += 1) session.hazards.step([car])
    assert.ok(Math.hypot(car.x - x, car.y - y) < 25 && car.phase === 'surface', 'moved to ' + where(car))   // the toothbrush may tremble it a little
  }
})

test('ear buds: a car scatters them and skates a little, but they never stop it', () => {
  for (const speed of [150, 330, 435]) {
    const { through, seconds, session } = pass([[3.25, 3.9], [3.25, 3.2]], 0, { speed })
    assert.ok(through && seconds < 1.15 * .7 * metre / Math.min(speed, 330) + .2, `${speed}: ${seconds.toFixed(2)} s`)
    const moved = session.props.filter((p, i) => Math.hypot(p.x - track.loose[i].x, p.y - track.loose[i].y) > 12).length
    assert.ok(moved > 4, moved + ' moved')
    assert.ok(session.props.every(p => !p.fallen))
  }
})
