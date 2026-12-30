import assert from 'node:assert/strict'
import test from 'node:test'
import { stepElimination as step } from '../server/elimination.ts'
import { fixedStep } from '../src/driving.ts'
import { groundScale } from '../src/isometric.ts'
import { deskSharedView as sharedView, deskCameraDistance, insideDeskView, negotiateSharedView } from '../src/track-camera.ts'
import { courses } from '../src/courses.ts'
import { carHalfLength } from '../src/car-bounds.ts'
import { eliminationGrace } from '../src/room-protocol.ts'
import { flatCourse } from './flat-course.mjs'

const stepElimination = (camera, drivers) => step(camera, drivers, flatCourse)

// Move along the screen's horizontal axis in world coordinates.
function horizontalOffset(centre, distance) {
  const delta = distance * Math.SQRT1_2
  return driver(1, centre.x + delta, centre.y - delta)
}

const graceTicks = Math.round(eliminationGrace / fixedStep)
const driver = (slot, x, y = 285, nextGate = 0) => ({
  slot, car: { x, y }, nextGate, laps: 0,
})

test('the follower gets one full second outside the shared view', () => {
  const camera = { x: 800, y: 285, outsideTicks: [] }
  const leader = { ...driver(0, 800), laps: 1 }
  const follower = horizontalOffset(leader.car, -sharedView.width / 2 - 1)
  for (let i = 1; i < graceTicks; i++) {
    assert.equal(stepElimination(camera, [leader, follower]), undefined)
  }
  assert.deepEqual(stepElimination(camera, [leader, follower]), { winner: leader, losers: [1] })
  assert.deepEqual(camera.recoveries, [])
})

test('returning to the shared view resets the grace period', () => {
  const camera = { x: 800, y: 285, outsideTicks: [] }
  const leader = { ...driver(0, 800), laps: 1 }
  const follower = horizontalOffset(leader.car, -sharedView.width / 2 - 1)
  for (let i = 0; i < graceTicks - 1; i++) stepElimination(camera, [leader, follower])
  assert.equal(stepElimination(camera, [leader, horizontalOffset(leader.car, -sharedView.width / 2 + 1)]), undefined)
  assert.deepEqual(camera.recoveries, [])
  assert.equal(stepElimination(camera, [leader, follower]), undefined)
  assert.equal(camera.outsideTicks[1], 1)
})

test('ordered checkpoint progress outranks proximity to the next gate', () => {
  const camera = { x: 800, y: 285, outsideTicks: [] }
  stepElimination(camera, [driver(0, 810), driver(1, 940, 355, 1)])
  assert.ok(camera.x > 805)
})

test('both vertical isometric edges match the visible frame', () => {
  const leader = { ...driver(0, 800), laps: 1 }
  for (const sign of [-1, 1]) {
    for (const margin of [-1, 1]) {
      const camera = { ...leader.car, outsideTicks: [] }
      const edge = sign * (sharedView.height / 2 + margin)
      const delta = edge / ((groundScale + edge * Math.sqrt(1-groundScale**2) / deskCameraDistance) * Math.SQRT2)
      stepElimination(camera, [leader, driver(1, camera.x + delta, camera.y + delta)])
      assert.equal(camera.outsideTicks[1], margin > 0 ? 1 : 0)
    }
  }
})

test('multiple off-screen drivers have independent recovery clocks', () => {
  const leader = { ...driver(0, 800), laps: 1 }
  const camera = { ...leader.car, outsideTicks: [] }
  const first = horizontalOffset(leader.car, -sharedView.width / 2 - 20)
  const second = { ...horizontalOffset(leader.car, -sharedView.width / 2 - 40), slot: 2 }
  stepElimination(camera, [leader, first])
  stepElimination(camera, [leader, first, second])
  const secondsBySlot = new Map(camera.recoveries)
  assert.equal(secondsBySlot.size, 2)
  assert.ok(secondsBySlot.get(1) < secondsBySlot.get(2))
  first.car = leader.car
  stepElimination(camera, [leader, first, second])
  assert.deepEqual(camera.recoveries.map(([slot]) => slot), [2])
  assert.equal(camera.outsideTicks[1], 0)
  assert.equal(camera.outsideTicks[2], 2)
})

test('leader tolerance increases to three car lengths beyond the road edge', () => {
  const roadWidth = 40
  // A straight road isolates the exact lateral threshold from real-track hairpins.
  const road = { ...flatCourse, widthAt: () => roadWidth, locate: (x, y) => ({ sample: 0, distance: Math.abs(y - 285) }) }
  const other = driver(1, 800)
  const limit = roadWidth + 6 * carHalfLength
  for (const [offset, expected] of [[roadWidth + 4 * carHalfLength + 1, 0], [limit, 0], [limit + 1, 1]]) {
    const leader = { ...driver(0, 800, 285 + offset), laps: 1 }
    const camera = { x: 800, y: 285, outsideTicks: [] }
    step(camera, [leader, other], road)
    assert.equal(camera.leaderSlot, expected)
  }
})

test('an incumbent leader has half a second of continuous off-track grace', () => {
  const roadWidth = 40
  const road = { ...flatCourse, widthAt: () => roadWidth, locate: (x, y) => ({ sample: 0, distance: Math.abs(y - 285) }) }
  const leader = { ...driver(0, 800), laps: 1 }
  const other = driver(1, 800)
  const camera = { x: 800, y: 285, outsideTicks: [] }
  const delay = Math.round(.5 / fixedStep)
  const straying = 285 + roadWidth + 6 * carHalfLength + 1
  step(camera, [leader, other], road)
  leader.car.y = straying
  for (let i = 1; i < delay; i++) {
    assert.equal(step(camera, [leader, other], road), undefined)
    assert.equal(camera.leaderSlot, 0)
  }
  leader.car.y = 285
  step(camera, [leader, other], road)
  assert.equal(camera.leaderFarTicks, 0)
  leader.car.y = straying
  for (let i = 1; i < delay; i++) {
    step(camera, [leader, other], road)
    assert.equal(camera.leaderSlot, 0)
  }
  assert.equal(step(camera, [leader, other], road), undefined)
  assert.equal(camera.leaderSlot, 1)
  assert.equal(camera.outsideTicks[0], 0, 'still within the race boundary')
  assert.deepEqual(camera.recoveries, [])
  leader.car.y = 285
  step(camera, [leader, other], road)
  assert.equal(camera.leaderSlot, 0, 'eligible again immediately on return')
})

test('authored course boundaries may keep a wide but legal driver eligible to lead', () => {
  const road = { ...flatCourse, widthAt: () => 40,
    locate: (x, y) => ({ sample: 0, distance: Math.abs(y - 285) }),
    allows: car => car.y < 500 }
  const leader = { ...driver(0, 800, 490), laps: 1 }
  const other = driver(1, 800)
  const camera = { x: 800, y: 285, outsideTicks: [] }
  step(camera, [leader, other], road)
  assert.equal(camera.leaderSlot, 0, 'legal authored area takes precedence over the centreline limit')
  leader.car.y = 501
  for (let i = 0; i < Math.round(.5 / fixedStep); i++) step(camera, [leader, other], road)
  assert.equal(camera.leaderSlot, 1)
})

for (const id of Object.keys(courses)) {
  test(id + ': the same shared frame, not track-distance eligibility, determines life loss', () => {
    const course = courses[id]
    // The start of Home Office has road on every side, so there it is a stretch with open floor beside it. The Games Room's,
    // the Bathroom's and the Garden's are near a bend, where a spot beside the road can be further round the lap. The Bedroom's
    // is a broad road with a wall behind it: there it is the run past the speaker, with open floor beside it. The Living Room's
    // start faces the other way along a road too wide for the search below: there it is the stretch under the bookcase. The Supermarket's
    // faces that way too: there it is the aisle between the freezers and the shelves. The
    // Beach's start has the towel's road ahead of it for longer than the search looks: there it is the straight along the sea.
    const from = { desk: 930, games: 10, bathroom: 10, garden: 210, bedroom: 900, living: 342, supermarket: 400, beach: 500 }[id] ?? .2
    const p = course.pose(from)
    const car = { x: p.x, y: p.y, z: course.heightAt(from), phase: 'surface' }
    const leader = { slot: 0, car: { ...car }, laps: 1, nextGate: 0 }
    const follower = { slot: 1, car: { ...car }, laps: 0, nextGate: 0 }
    const camera = { ...car, outsideTicks: [] }
    step(camera, [leader, follower], course)
    // Find an off-route point inside the actual projected frame rather than pinning
    // this shared rule to a particular track's artwork / route revision.
    let outsideTrack
    for (let dx = -220; dx <= 220 && !outsideTrack; dx += 20) {
      for (let dy = -220; dy <= 220 && !outsideTrack; dy += 20) {
        const candidate = { ...car, x: car.x + dx, y: car.y + dy }
        const l = course.locate(candidate.x, candidate.y, candidate.z)
        if (l.distance > course.widthAt(l.sample) + 6 * carHalfLength &&
            (course.levels || !course.allows?.(candidate)) && insideDeskView(camera, candidate)) outsideTrack = candidate
      }
    }
    assert.ok(outsideTrack, 'a test point beyond the track limit but still on screen')
    follower.car = outsideTrack
    for (let i = 0; i < graceTicks * 2; i++) {
      assert.equal(step(camera, [leader, follower], course), undefined)
      assert.equal(camera.leaderSlot, 0)
      assert.equal(camera.outsideTicks[1], 0)
      assert.deepEqual(camera.recoveries, [])
    }
    follower.car.x = car.x - 800
    follower.car.y = car.y
    assert.equal(insideDeskView(camera, follower.car), false)
    for (let i = 1; i < graceTicks; i++) assert.equal(step(camera, [leader, follower], course), undefined)
    assert.deepEqual(step(camera, [leader, follower], course), { winner: leader, losers: [1] })
  })
}


test('negotiated boundaries control the actual life-loss threshold on both axes', () => {
  const leader = { ...driver(0, 800), laps: 1 }
  for (const viewport of [{ width: 840, height: 280 }, { width: 280, height: 840 }, { width: 570, height: 570 }]) {
    const boundary = negotiateSharedView([viewport])
    for (const axis of ['horizontal', 'vertical']) {
      for (const sign of [-1, 1]) {
        const at = margin => {
          if (axis === 'horizontal') return horizontalOffset(leader.car, sign * (boundary.width / 2 + margin))
          const edge = sign * (boundary.height / 2 + margin)
          const delta = edge / ((groundScale + edge * Math.sqrt(1-groundScale**2) / deskCameraDistance) * Math.SQRT2)
          return driver(1, leader.car.x + delta, leader.car.y + delta)
        }
        const camera = { ...leader.car, boundary, outsideTicks: [] }
        for (let i = 0; i < graceTicks + 1; i++) {
          assert.equal(stepElimination(camera, [leader, at(-1)]), undefined)
          assert.equal(camera.outsideTicks[1], 0)
        }
        for (let i = 1; i < graceTicks; i++) assert.equal(stepElimination(camera, [leader, at(1)]), undefined)
        assert.deepEqual(stepElimination(camera, [leader, at(1)]), { winner: leader, losers: [1] })
      }
    }
  }
})
