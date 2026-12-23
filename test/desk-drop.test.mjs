import assert from 'node:assert/strict'
import test from 'node:test'
import { fixedStep } from '../src/driving.ts'
import { decodeSnapshot, encodeSnapshot, idleControls } from '../src/room-protocol.ts'
import { startRace, stepRoom } from '../server/rooms.ts'
import { circuit, createDeskProps, decks, floorScale, itemOverlap, looseDeskProps, obstacles, ramp, soloCar,
  soloSurface, stepLooseProps, stepSoloCar } from '../src/desk-drop-solo-physics.ts'
import { insideDeskView, deskSharedView } from '../src/desk-drop-camera.ts'
import { eliminationGrace } from '../src/room-protocol.ts'
import { stepElimination } from '../server/elimination.ts'
import { deskDistanceNear, deskRouteDistance, trackDeskProgress } from '../server/desk-drop-progress.ts'
import { deskRace } from '../server/desk-drop-race.ts'

function setUpEraserPush(car) {
  // This eraser has a clear path to the drafting desk's drop-off.
  const id = looseDeskProps.findIndex(p => p.asset === 'Eraser' && p.x === 53 * floorScale && p.y === -16 * floorScale)
  assert.notEqual(id, -1)
  const eraser = looseDeskProps[id]
  Object.assign(car, soloCar(eraser.x, eraser.y - 32, Math.PI / 2, 435))
  return { id, eraser }
}

test('loose stationery starts clear of loose and fixed obstacles', () => {
  for (const [i, prop] of looseDeskProps.entries()) {
    assert.equal(soloSurface(prop.x, prop.y)?.height, prop.height)
    for (const other of [...looseDeskProps.slice(i + 1), ...obstacles]) {
      assert.equal(itemOverlap(prop, other), undefined, `Overlapping ${prop.asset} at ${prop.x}, ${prop.y}`)
    }
  }
})

test('side impacts turn pencils, erasers, rulers and books according to where they are hit', () => {
  for (const asset of ['Graphite-pencil', 'Eraser', 'Loose-steel-ruler', 'Navy-hardback']) {
    function hit(offset) {
      const prop = createDeskProps().find(prop => prop.asset === asset)
      Object.assign(prop, { x: 85 * floorScale, y: 22 * floorScale, height: decks[2].height, heading: 0, cos: 1, sin: 0 })
      const driver = soloCar(prop.x - prop.halfWidth - 16, prop.y + prop.halfDepth * offset, 0, 420)
      stepSoloCar(driver, idleControls, [prop])
      assert.ok(prop.vx > 0)
      stepLooseProps([prop])
      return prop.heading
    }
    assert.equal(hit(0), 0)
    assert.ok(hit(-.75) > 0, asset)
    assert.ok(hit(.75) < 0, asset)
  }
})

test('all four Desk Drop grid slots start on a supported surface', () => {
  const race = deskRace()
  for (let slot = 0; slot < 4; slot++) {
    const {car} = race.join(slot)
    assert.equal(car.z, soloSurface(car.x,car.y).height)
  }
})
test('a short jump falls below the furniture and Lap Race returns to the ramp approach',()=>{
  const [driver,other]=[{slot:0},{slot:1}]
  const room={players:new Map([[0,driver],[1,other]]),setup:{mode:'laps',track:'desk',revision:0,ready:[]},round:0}
  startRace(room,0,'laps')
  const x = (ramp.x0 + ramp.x1) / 2
  Object.assign(driver.car, soloCar(x, ramp.y1 - 1, Math.PI / 2, 80))
  const falling = driver.car
  for (let i = 0; i < Math.round(2 / fixedStep) && driver.car === falling; i++) stepRoom(room, room.startTick + i)
  assert.notEqual(driver.car, falling)
  assert.equal(driver.laps,0)
  assert.equal(driver.nextGate,0)
  assert.equal(driver.car.z, decks[1].height)
  assert.equal(driver.car.x, x)
  assert.ok(driver.car.y < ramp.y0 - 120)
})

test('a completed fall costs a life in Elimination',()=>{
  const [driver,other]=[{slot:0},{slot:1}]
  const room={players:new Map([[0,driver],[1,other]]),setup:{mode:'elimination',track:'desk',revision:0,ready:[]},round:0}
  startRace(room,0,'elimination')
  Object.assign(driver.car, { z: 0, phase: 'crashed' })
  stepRoom(room,room.startTick)
  assert.deepEqual(room.lives,[2,3])
  assert.equal(room.phase,'countdown')
})

test('the Desk Drop camera follows an on-route driver and gives off-screen cars one second', () => {
  const onRoute = soloCar(circuit.start.x, circuit.start.y, circuit.start.heading)
  const camera = { x: onRoute.x, y: onRoute.y, z: onRoute.z, outsideTicks: [] }
  const leader = { slot: 1, car: onRoute, laps: 0, nextGate: 0 }
  const straying = { slot: 0, car: { ...onRoute, x: onRoute.x - 800 }, laps: 1, nextGate: 0 }
  const ticks = Math.round(eliminationGrace / fixedStep)
  for (let i = 0; i < ticks - 1; i++) {
    assert.equal(stepElimination(camera, [leader, straying], circuit), undefined)
  }
  assert.equal(camera.x, onRoute.x)
  assert.equal(camera.z, onRoute.z)
  assert.deepEqual(stepElimination(camera, [leader, straying], circuit), { winner: leader, losers: [0] })
  const edge = deskSharedView.width / 2 * Math.SQRT1_2
  const atSide = { x: edge * 1.01, y: -edge * 1.01 }
  assert.equal(insideDeskView({ x: 0, y: 0, z: 200 }, { ...atSide, z: 200 }), false)
  assert.equal(insideDeskView({ x: 0, y: 0, z: 200 }, { ...atSide, z: 120 }), true)
})

test('four-car Desk Drop rounds preserve moved props and sit drivers out until the next grid', () => {
  const entrants = [0, 1, 2, 3].map(slot => ({ slot }))
  const room = { players: new Map(entrants.map(player => [player.slot, player])),
    setup: { mode: 'elimination', track: 'desk', revision: 0, ready: [] }, round: 0 }
  startRace(room, 0, 'elimination')
  const round = room.round
  const world = room.desk
  const { id } = setUpEraserPush(entrants[0].car)
  for (let i = 0; i < 220; i++) world.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(world.propChanges().find(row => row[0] === id), [id])
  const anchor = circuit.pose(20.8)
  for (const entrant of entrants) Object.assign(entrant.car, soloCar(anchor.x, anchor.y, anchor.heading))
  Object.assign(entrants[3].car, { z: 0, phase: 'crashed' })
  room.elimination = { x: anchor.x, y: anchor.y, z: entrants[0].car.z, outsideTicks: [] }
  const tick = room.startTick
  stepRoom(room, tick)
  assert.deepEqual(room.lives, [3, 3, 3, 2])
  assert.deepEqual(room.outOfRound, [3])
  assert.equal(room.round, round)
  Object.assign(entrants[1].car, { z: 0, phase: 'crashed' })
  Object.assign(entrants[2].car, { z: 0, phase: 'crashed' })
  stepRoom(room, tick + 1)
  assert.equal(room.phase, 'countdown')
  assert.equal(room.round, round + 1)
  assert.deepEqual(room.lives, [3, 2, 2, 2])
  assert.equal(room.desk, world)
  assert.deepEqual(world.propChanges().find(row => row[0] === id), [id])
  for (const { car } of entrants) {
    assert.equal(soloSurface(car.x, car.y)?.kind, 'desk')
    assert.ok(Math.hypot(car.x - anchor.x, car.y - anchor.y) < 340)
  }
  for (let round = 0; round < 2; round++) {
    for (const entrant of entrants.slice(1)) Object.assign(entrant.car, { z: 0, phase: 'crashed' })
    stepRoom(room, room.startTick)
  }
  assert.equal(room.phase, 'finished')
  assert.equal(room.order[0], 0)
  assert.deepEqual(room.lives, [3, 0, 0, 0])
  startRace(room, room.startTick + 1, 'elimination')
  assert.deepEqual(room.lives, [3, 3, 3, 3])
  assert.deepEqual(room.desk.propChanges(), [])
})

test('Desk Drop keeps the actual leader even if they missed a lap checkpoint', () => {
  const at = sample => {
    const { x, y, heading } = circuit.pose(sample)
    return soloCar(x, y, heading)
  }
  const leader = { slot: 0, car: at(16.2), laps: 0, nextGate: 0 }
  const trailing = { slot: 1, car: at(13.5), laps: 0, nextGate: 2 }
  const camera = { x: trailing.car.x, y: trailing.car.y, z: trailing.car.z, outsideTicks: [] }
  let result
  for (let i = 0; !result && i < 240; i++) result = stepElimination(camera, [leader, trailing], circuit)
  assert.deepEqual(result, { winner: leader, losers: [1] })
  assert.equal(camera.outsideTicks[0], 0)
})

test('a driver who skips the drafting loop cannot pull the elimination camera', () => {
  function at(sample) {
    const { x, y, heading } = circuit.pose(sample)
    return soloCar(x, y, heading)
  }
  const shortcut = { slot: 0, car: at(12), laps: 0, nextGate: 2 }
  const legal = { slot: 1, car: at(12), laps: 0, nextGate: 2 }
  const camera = { x: legal.car.x, y: legal.car.y, z: legal.car.z, outsideTicks: [] }
  stepElimination(camera, [shortcut, legal], circuit)
  shortcut.car = at(22.8)
  legal.car = at(13)
  let result
  for (let i = 0; !result && i < Math.round(eliminationGrace / fixedStep); i++) {
    legal.car = at(13 + i * .085)
    result = stepElimination(camera, [shortcut, legal], circuit)
  }
  assert.equal(camera.deskProgress[0].bypassed, true)
  assert.equal(camera.deskProgress[1].bypassed, false)
  assert.ok(camera.deskProgress[1].distance > deskRouteDistance(15.5))
  assert.equal(camera.leaderSlot, legal.slot)
  assert.equal(insideDeskView(camera, shortcut.car), true)
  assert.equal(camera.outsideTicks[shortcut.slot], 0)
  assert.equal(result, undefined, 'skipping a guarded gate is not in itself a life loss')
})

test('route progress stays on the current leg at a nearby hairpin and wraps at the finish', () => {
  const beforeHairpin = deskRouteDistance(19)
  const adjacentLeg = circuit.pose(23)
  const projected = trackDeskProgress(adjacentLeg, beforeHairpin, true)
  assert.ok(Math.abs(projected - beforeHairpin) <= 100)
  assert.ok(Math.abs(projected - deskRouteDistance(23)) > 500)
  const beforeFinish = deskRouteDistance(circuit.points.length - .1)
  const afterFinish = trackDeskProgress(circuit.pose(.08), beforeFinish, true)
  assert.ok(afterFinish > beforeFinish)
  assert.ok(afterFinish > deskRouteDistance(circuit.points.length - .01))
})

test('the next grid uses the surviving leader’s route position even with the camera on an earlier leg', () => {
  const [leader, trailing] = [{ slot: 0 }, { slot: 1 }]
  const room = { players: new Map([[0, leader], [1, trailing]]),
    setup: { mode: 'elimination', track: 'desk', revision: 0, ready: [] }, round: 0 }
  startRace(room, 0, 'elimination')
  const position = (driver, sample) => {
    const { x, y, heading } = circuit.pose(sample)
    Object.assign(driver.car, soloCar(x, y, heading))
  }
  position(leader, 23)
  position(trailing, 19)
  Object.assign(room.elimination, { x: trailing.car.x, y: trailing.car.y, z: trailing.car.z })
  stepRoom(room, room.startTick)
  assert.ok(room.elimination.deskProgress[0].distance > room.elimination.deskProgress[1].distance)
  const finish = { x: leader.car.x, y: leader.car.y, z: leader.car.z, heading: leader.car.heading, vx: 0, vy: 0 }
  Object.assign(trailing.car, { z: 0, phase: 'crashed' })
  const endTick = room.startTick + 1
  stepRoom(room, endTick)
  assert.equal(room.phase, 'countdown')
  assert.equal(room.startTick - endTick, Math.round(3 / fixedStep))
  assert.deepEqual(room.lives, [3, 2])
  assert.deepEqual(room.roundVictory.car, finish)
  assert.notDeepEqual({ x: leader.car.x, y: leader.car.y }, { x: finish.x, y: finish.y })
  const celebration = {
    time: 50, round: room.round, players: [leader, trailing], race: {
      mode: 'elimination', setup: room.setup, phase: room.phase, countdown: 3,
      order: [], lives: room.lives, camera: room.elimination, interrupted: false,
      roundWinner: room.roundWinner, roundVictory: room.roundVictory,
    },
  }
  const received = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(celebration))))
  assert.deepEqual(received.race.roundVictory, room.roundVictory)
  const grid = deskRouteDistance(circuit.locate(room.elimination.x, room.elimination.y).sample)
  const leaderDistance = deskRouteDistance(23)
  assert.ok(Math.abs(deskDistanceNear(grid, leaderDistance) - leaderDistance) < 150)
  assert.ok(Math.abs(grid - deskRouteDistance(19)) > 450)
})

test('restart grids avoid ramps and keep four cars supported',()=>{
  const race = deskRace()
  const site = race.restartNear(deskRouteDistance(12),4)
  for(let slot=0;slot<4;slot++){
    const {car} = race.join(slot,site,slot)
    const surface=soloSurface(car.x,car.y)
    assert.equal(surface.height,car.z)
    assert.notEqual(surface.kind,'ramp')
  }
})
test('wire snapshots preserve jump heights and steering probes',()=>{
  const player={slot:0,laps:0,car:soloCar(82*floorScale,-3*floorScale,Math.PI/2,410)}
  player.car.z=322
  const setup={mode:'laps',track:'desk',revision:1,ready:[]}
  const snapshot={time:50,round:1,players:[player],race:{mode:'laps',setup,
    phase:'racing',countdown:0,order:[],interrupted:false}}
  const restored=decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(restored.players[0].car.z,322)
  assert.equal(restored.players[0].appliedSteeringProbe,undefined)
})

test('the room broadcasts prop movement, rotation and removal through car recovery', () => {
  const race = deskRace()
  const driver = race.join(0)
  const other = race.join(1)
  const { id, eraser } = setUpEraserPush(driver.car)
  driver.car.x += 6
  const inputs = [{ slot: 0, controls: idleControls }, { slot: 1, controls: idleControls }]
  const snapshot = () => decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({
    time: 50, round: 1, deskProps: race.propChanges(),
    players: [driver, other].map(({ car, laps, recovery }, slot) =>
      ({ slot, car, laps, desk: { recovery, phase: car.phase, pitch: car.pitch, roll: car.roll } })),
    race: { mode: 'laps', setup: { mode: 'laps', track: 'desk', revision: 1, ready: [] },
      phase: 'racing', countdown: 0, order: [], interrupted: false },
  }))))
  for (let i = 0; i < 10; i++) race.step(inputs)
  const moved = snapshot().deskProps.find(row => row[0] === id)
  assert.equal(moved.length, 5)
  assert.notDeepEqual(moved.slice(1, 4), [eraser.x, eraser.y, eraser.height])
  assert.notEqual(moved[4], eraser.heading)
  driver.recover()
  assert.deepEqual(snapshot().deskProps.find(row => row[0] === id), moved)
  for (let i = 0; i < 210; i++) race.step(inputs)
  const removed = snapshot()
  assert.deepEqual(removed.deskProps.find(row => row[0] === id), [id])
  assert.equal(removed.players[0].desk.recovery, 1)
  assert.deepEqual(deskRace().propChanges(), [])
})

test('the drafting case stops a straight run off the bridge towards the launch', () => {
  const car = soloCar(9 * floorScale, -52 * floorScale, 0, 435)
  const barrier = obstacles.find(o => o.kind === 'drafting case')
  for (let i = 0; i < 160; i++) stepSoloCar(car, { ...idleControls, gas: true })
  assert.equal(car.phase, 'surface')
  const gap = barrier.x - barrier.halfWidth - car.x
  assert.ok(gap >= 18 && gap <= 25)
})

test('a full-speed jump lands before the organiser and cannot drive straight through it', () => {
  const car = soloCar(82 * floorScale, ramp.y0 - 5, Math.PI / 2, 435)
  const barrier = obstacles.find(o => o.kind === 'sorting organiser')
  const phases = new Set()
  for (let i = 0; i < 250; i++) {
    stepSoloCar(car, { ...idleControls, gas: true })
    phases.add(car.phase)
    assert.ok(car.y < barrier.y - barrier.halfDepth)
  }
  assert.ok(phases.has('jump') && phases.has('landed'))
  assert.equal(car.z, decks[2].height)
  assert.ok(barrier.y - barrier.halfDepth - car.y < 25)
})

test('the pen compartment closes the diagonal cut across the landing desk', () => {
  const car = soloCar(82 * floorScale, 24 * floorScale, Math.PI, 410)
  for (let i = 0; i < 90; i++) stepSoloCar(car, { ...idleControls, gas: true })
  const pen = obstacles.find(o => o.kind === 'pen compartment')
  assert.ok(car.x >= pen.x + pen.halfWidth + 18)
  assert.ok(car.x < pen.x + pen.halfWidth + 25)
})

test('skipping the sorting loop cannot eliminate the other three drivers', () => {
  const at = (sample, side = 0) => {
    const { x, y, heading } = circuit.pose(sample, side)
    return soloCar(x, y, heading)
  }
  const field = [0, 1, 2, 3].map(slot => ({
    slot, car: at(26, (slot - 1.5) * 32), laps: 0, nextGate: 4,
  }))
  const camera = { ...at(26), outsideTicks: [] }
  stepElimination(camera, field, circuit)
  // Even if a car gets past the solid organiser, it must earn the far turn.
  field[0].car = at(32)
  let result
  for (let i = 0; i < Math.round(eliminationGrace / fixedStep); i++) {
    for (const driver of field.slice(1)) driver.car = at(26 + i * .035, (driver.slot - 2) * 32)
    result = stepElimination(camera, field, circuit)
    assert.equal(camera.deskProgress[0].bypassed, true)
    assert.ok(field.slice(1).every(driver => !camera.deskProgress[driver.slot].bypassed))
    assert.notEqual(camera.leaderSlot, 0, 'a bypassed driver cannot lead')
    assert.equal(result, undefined, 'the shortcut driver has not been outside the square long enough')
  }
  assert.equal(insideDeskView(camera, field[0].car), true)
  assert.equal(camera.outsideTicks[0], 0)
  assert.ok(camera.deskProgress[1].distance > deskRouteDistance(29.65))
})
test('a Desk Drop driver outside the track limit but inside the shared view keeps their life', () => {
  const p = circuit.pose(.2)
  const car = soloCar(p.x, p.y, p.heading)
  const leader = { slot: 0, car: { ...car }, laps: 0, nextGate: 0 }
  const follower = { slot: 1, car: { ...car }, laps: 0, nextGate: 0 }
  const camera = { x: car.x, y: car.y, z: car.z, outsideTicks: [] }
  stepElimination(camera, [leader, follower], circuit)
  follower.car.x -= 220
  follower.car.y -= 120
  const location = circuit.locate(follower.car.x, follower.car.y, follower.car.z)
  assert.ok(location.distance > circuit.widthAt(location.sample) + 114)
  assert.equal(insideDeskView(camera, follower.car), true)
  for (let i = 0; i < 2 * Math.round(eliminationGrace / fixedStep); i++) {
    assert.equal(stepElimination(camera, [leader, follower], circuit), undefined)
    assert.equal(camera.leaderSlot, 0)
    assert.equal(camera.deskProgress[1].far, true)
    assert.equal(camera.outsideTicks[1], 0)
    assert.deepEqual(camera.recoveries, [])
  }
})
