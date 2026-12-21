import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { garageSession, garageWorld, garageCar, stepGarageCar } from '../src/garage/garage-physics.ts'

const track = JSON.parse(await readFile(new URL('../src/assets/garage/garage-track.json', import.meta.url), 'utf8'))
const metres = track.unitsPerMetre
const idle = { left: false, right: false, gas: false, brake: false }

// Autopilot: steer at a point a little way down the centreline. Flat out on the
// approach to the mower blade, steadier everywhere else.
export function autopilot(session, lookAhead = 5) {
  const { car, sample } = session.state
  const target = session.course.pose(sample + lookAhead)
  const want = Math.atan2(target.y - car.y, target.x - car.x)
  const error = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
  const speed = Math.hypot(car.vx, car.vy)
  const blade = car.y > 1.1 * metres && car.x < .5 * metres && car.x > -1.5 * metres
  return { ...idle, gas: speed < (blade ? 440 : 300), steering: Math.max(-1, Math.min(1, error * 3)) }
}

function drive(session, seconds, pilot = autopilot) {
  for (let step = 0; step < 120 * seconds; step++) {
    session.tick(pilot(session))
    session.frame()
  }
}

test('Blender export has the data the game needs', () => {
  assert.equal(track.id, 'garage')
  assert.ok(track.points.length > 600, 'a long course')
  assert.equal(track.points[0].length, 3, 'the centreline is three-dimensional')
  assert.ok(Math.max(...track.points.map(p => p[2])) > .6 * metres, 'the course climbs onto the workbench')
  assert.deepEqual(track.gates.map(g => g.label), ['the mower blade jump', 'the scooter', 'the paint tins',
    'the toolbox drawer', 'under the workbench', 'the garage door'])
  for (const kind of ['floor', 'bench', 'plank', 'scooter', 'blade', 'drawer', 'spill', 'tyre']) {
    assert.ok(track.surfaces.some(s => s.kind === kind), 'has a ' + kind + ' surface')
  }
  for (const prop of ['Screw', 'Nail', 'Screwdriver', 'Sponge']) {
    assert.ok(track.loose.some(p => p.name.startsWith(prop)), 'has a loose ' + prop)
  }
  assert.ok(track.shade.length && track.overhead.length)
  assert.equal(track.lightmap.encoding, 'rgbm')
})

test('the run under the workbench sits below the bench top', () => {
  const world = garageWorld(track)
  const x = -2.95 * metres, y = -2.75 * metres
  assert.equal(world.support(x, y, 0).kind, 'floor')
  assert.equal(world.support(x, y, .62 * metres).kind, 'bench')
  assert.ok(world.inZone(track.shade, x, y, 0).level < .5, 'it is dark under the bench')
  assert.ok(world.inZone(track.overhead, x, y, 0), 'the bench top fades while you are under it')
})

test('driving off the front of the workbench is a crash', () => {
  const world = garageWorld(track)
  const car = garageCar(world, .6 * metres, -2.4 * metres, Math.PI / 2, .62 * metres)
  car.vy = 250
  for (let step = 0; step < 240 && car.phase !== 'crashed'; step++) stepGarageCar(world, car, idle)
  assert.equal(car.phase, 'crashed')
})

test('the mower blade throws the car over the hose', () => {
  const world = garageWorld(track)
  const car = garageCar(world, -.6 * metres, 2.35 * metres, 0)
  car.vx = 435
  let flew = false
  for (let step = 0; step < 240; step++) {
    stepGarageCar(world, car, { ...idle, gas: true })
    if (car.phase === 'jump') flew = true
  }
  assert.ok(flew, 'took off from the blade')
  assert.ok(car.x > .7 * metres, 'cleared the hose, at x = ' + (car.x / metres).toFixed(2) + ' m')
  assert.equal(car.phase, 'surface')
})

test('a driver can lap the Garage Shed', () => {
  const session = garageSession(track)
  for (let step = 0; step < 120 * 200 && session.state.laps < 2; step++) {
    session.tick(autopilot(session))
    session.frame()
  }
  const { state } = session
  assert.equal(state.laps, 2, 'laps; stuck at ' + JSON.stringify({ x: state.car.x, y: state.car.y, z: state.car.z, gate: state.nextGate }))
  assert.equal(state.recoveries, 0)
  assert.ok(state.best > 30 && state.best < 120, 'lap time ' + state.best)
})

test('the tyre shortcut saves time but the gates still count', () => {
  const session = garageSession(track)
  const { car } = session.state
  // Put the car at the foot of the tyre ramp, pointing through the tyre.
  Object.assign(car, garageCar(session.world, 2.45 * metres, 2.3 * metres, -Math.PI / 2))
  session.state.sample = session.course.locate(car.x, 2.35 * metres, 0).sample
  car.vx = 0
  car.vy = -200
  const from = session.state.sample
  drive(session, 1.5, () => ({ ...idle, gas: true }))
  const gained = (session.state.sample - from + session.course.n) % session.course.n
  assert.ok(car.y > 1.0 * metres && car.y < 1.4 * metres, 'came out on the far leg, y = ' + (-car.y / metres).toFixed(2))
  assert.ok(gained > 40, 'skipped the hairpin (' + gained.toFixed(0) + ' samples)')
})

test('cutting back over the line does not count a lap', () => {
  const session = garageSession(track)
  drive(session, 3, () => ({ ...idle, gas: true }))
  drive(session, 6, () => ({ ...idle, brake: true }))
  drive(session, 4, () => ({ ...idle, gas: true }))
  assert.equal(session.state.laps, 0)
})
