import assert from 'node:assert/strict'
import test from 'node:test'
import { garageRace } from '../server/garage-race.ts'
import { removeDriver, startRace, stepRoom } from '../server/rooms.ts'
import { carOverlap } from '../src/car-bounds.ts'
import { insideDeskView } from '../src/desk-drop-camera.ts'
import { fixedStep } from '../src/driving.ts'
import { boxOverlap, carBody, garageCar, garageCourse, garageWorld } from '../src/garage/garage-physics.ts'
import { decodeSnapshot, eliminationGrace, encodeSnapshot, startingLives } from '../src/room-protocol.ts'
import track from '../src/assets/garage/garage-track.json' with { type: 'json' }

const course = garageCourse(track), world = garageWorld(track), idle = { left: false, right: false, gas: false, brake: false }
const grace = Math.round(eliminationGrace / fixedStep)

/** A room at the moment the lights go green. */
function match(count) {
  const race = garageRace(), players = new Map()
  for (let slot = 0; slot < count; slot++) players.set(slot, { slot, car: race.join(slot).car, controls: idle, inputExpires: 0, laps: 0, nextGate: 0 })
  const room = { players, setup: { mode: 'elimination', track: 'garage', revision: 0, ready: [] }, phase: 'practice', round: 0, order: [], mode: 'laps' }
  startRace(room, 0, 'elimination')
  let tick = 0
  const go = () => { while (room.phase === 'countdown') stepRoom(room, tick++) }
  go()
  return { room, go, step: (times = 1) => { for (let i = 0; i < times; i++) stepRoom(room, tick++) }, get tick() { return tick },
    /** Drive a car with `controls` from now on. */
    drive(slot, controls) { Object.assign(players.get(slot), { controls, inputExpires: Infinity }) },
    car: slot => room.desk.driver(slot).car }
}
function steer(car, sample, fast) {
  const target = course.pose(sample + 5), want = Math.atan2(target.y - car.y, target.x - car.x)
  const error = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
  return { ...idle, gas: Math.hypot(car.vx, car.vy) < fast, steering: Math.max(-1, Math.min(1, error * 3)) }
}
function place(game, slot, at) {
  const pose = course.pose(course.finishSample + at), run = game.room.desk.driver(slot)
  Object.assign(run.car, garageCar(world, pose.x, pose.y, pose.heading, pose.z))
}

test('nobody loses a life on the grid, and the camera takes in all four', () => {
  const game = match(4), { room } = game
  assert.deepEqual(room.lives, [3, 3, 3, 3])
  game.step(grace * 3)
  assert.equal(room.phase, 'racing')
  for (const slot of [0, 1, 2, 3]) assert.ok(insideDeskView(room.elimination, game.car(slot)), 'driver ' + slot)
})

test('a driver left behind loses a life, and the next round starts near the winner', () => {
  const game = match(2), { room } = game
  let sample = room.desk.driver(0).car && course.locate(game.car(0).x, game.car(0).y, 0).sample
  for (let i = 0; i < 120 * 20 && room.phase === 'racing'; i++) {
    sample = course.locate(game.car(0).x, game.car(0).y, game.car(0).z, sample).sample
    game.drive(0, steer(game.car(0), sample, 260))
    game.step()
  }
  assert.equal(room.phase, 'countdown')
  assert.deepEqual(room.lives, [3, 2])
  assert.equal(room.roundWinner, 0)
  const cars = [0, 1].map(slot => game.car(slot))
  assert.equal(carOverlap(...cars), undefined)
  for (const car of cars) {
    assert.ok(Math.hypot(car.x - room.roundVictory.car.x, car.y - room.roundVictory.car.y) < 1500)
    assert.ok(insideDeskView(room.elimination, car))
  }
  assert.ok(Math.hypot(cars[0].x - track.start.x, cars[0].y - track.start.y) > 200, 'not back at the start')
})

test('three lives, then out; the last one left wins', () => {
  const game = match(3), { room } = game
  for (let round = 0; round < 9 && room.phase !== 'finished'; round++) {
    game.go()
    // Whoever has the highest slot still in it is left half the garage behind.
    const last = Math.max(...room.lives.flatMap((lives, slot) => lives && !room.outOfRound?.includes(slot) ? [slot] : []))
    game.car(last).x += 1500
    game.step(grace + 2)
    if (room.phase === 'racing') { game.car(1).x += 1500; game.step(grace + 2) }
  }
  assert.equal(room.phase, 'finished')
  assert.deepEqual(room.order, [0, 1, 2])
  assert.deepEqual(room.lives, [3, 0, 0])
})

test('a crash is seen through, then costs the life, and nobody is put back', () => {
  const game = match(2), { room } = game, car = game.car(1)
  Object.assign(car, { z: 360, peak: 360, phase: 'fall', launchKind: 'plank' })
  let crashed = 0
  while (room.phase === 'racing' && game.tick < 3000) {
    game.step()
    if (room.phase === 'racing' && car.phase === 'crashed') crashed++
  }
  assert.ok(crashed * fixedStep > .8, 'the tumble is watched for ' + crashed * fixedStep)
  assert.deepEqual(room.lives, [3, 2])
  assert.equal(room.desk.driver(1).recovery, 0)
})

test('the lead passes on when the leader falls off', () => {
  const game = match(2), { room } = game
  place(game, 0, 12)
  game.step(60)
  assert.ok(room.elimination.x > track.start.x + 100)
  Object.assign(game.car(0), { z: 400, peak: 400, phase: 'fall', launchKind: 'plank' })
  while (game.car(0).phase !== 'crashed') game.step()
  game.step(120)
  assert.ok(Math.abs(room.elimination.x - game.car(1).x) < 5, 'the camera is on the one still driving')
})

test('leaving out a gate does not win the camera', () => {
  const game = match(2), { room } = game, second = course.ahead(course.gates[1].sample)
  // Both over the line, and one of them suddenly past the first two gates.
  for (const slot of [0, 1]) { game.car(slot).x = track.start.x + 200 + slot * 60; game.car(slot).vx = 60 }
  game.step(5)
  const run = room.desk.driver(1)
  assert.equal(run.cut, false)
  const pose = course.pose(course.finishSample + second + 12)
  Object.assign(run.car, garageCar(world, pose.x, pose.y, pose.heading, pose.z))
  for (let i = 0; i < 20 && !run.cut; i++) game.step()
  assert.ok(run.cut, 'it is noticed')
  game.step(30)
  assert.ok(Math.abs(room.elimination.x - game.car(0).x) < 60, 'the camera stays with the driver on the course')
  run.forgive()
  assert.equal(run.cut, false)
})

test('there is room to restart wherever the round ends', () => {
  const race = garageRace()
  let furthest = 0
  for (let progress = 0; progress < course.n; progress += 5) {
    const site = race.restartNear(progress, 4)
    const cars = [0, 1, 2, 3].map(slot => race.join(slot, site, slot).car)
    for (const [i, car] of cars.entries()) {
      const ground = world.support(car.x, car.y, car.z)
      assert.ok(ground && Math.abs(ground.height - site.z) < 6, 'on the ground at ' + progress)
      assert.ok(![...world.solidsNear(car.x, car.y)].some(solid => boxOverlap(carBody(car), solid)), 'clear at ' + progress)
      for (const other of cars.slice(i + 1)) assert.equal(carOverlap(car, other), undefined)
      assert.equal(race.driver(i).cut, false, 'on the course at ' + progress)
    }
    const at = course.ahead(course.locate(site.x, site.y, site.z).sample)
    const away = Math.abs(((at - progress) % course.n + course.n * 1.5) % course.n - course.n / 2)
    furthest = Math.max(furthest, away)
  }
  assert.ok(furthest < course.n / 6, 'at most ' + furthest + ' points away')
})

test('the match goes on, or ends, when a driver leaves', () => {
  const game = match(3), { room } = game
  removeDriver(room, 2, game.tick)
  assert.equal(room.phase, 'racing')
  game.car(1).x += 1500
  game.step(grace + 2)
  assert.deepEqual(room.lives, [3, 2, 0])
  assert.equal(room.phase, 'countdown')

  const three = match(3)
  three.car(2).x += 1500
  three.step(grace + 2)
  removeDriver(three.room, 1, three.tick)
  assert.equal(three.room.phase, 'countdown', 'the one still in the round has won it')
  assert.deepEqual(three.room.lives, [3, 0, 2])
  three.go()
  removeDriver(three.room, 2, three.tick)
  assert.equal(three.room.phase, 'practice', 'nobody left to race')
})

test('lives and the shared camera reach the page', () => {
  const { room } = match(2)
  const players = [...room.players.values()].map(({ slot, car }) => ({ slot, car, laps: 0, desk: { pitch: 0, roll: 0, phase: 'surface', recovery: 0 } }))
  const race = { mode: 'elimination', setup: room.setup, camera: room.elimination, phase: 'racing', countdown: 0, order: [], interrupted: false, lives: room.lives }
  const back = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({ time: 0, round: 1, players, race, deskProps: [], garage: room.desk.garageState() }))))
  assert.deepEqual(back.race.lives, [startingLives, startingLives])
  assert.equal(back.race.camera.z, room.elimination.z)
})
