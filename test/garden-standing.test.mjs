// Cars left standing all round the Garden: what comes by must not wreck, bury or pen them in. On its own because it takes longest.
import assert from 'node:assert/strict'
import test from 'node:test'
import { garden, gardenSession } from '../src/garden/garden-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const { points } = garden.track, n = points.length
/** Steers along the road, `off` to one side of the middle, from here for some seconds. */
function follow(session, seconds, { off = 0, top = 435, each = () => {} } = {}) {
  const { state, course } = session, { car } = state
  for (let i = 0; i < seconds * 120; i++) {
    const speed = Math.hypot(car.vx, car.vy), p = course.pose(state.sample + (70 + speed * .16) / 21.8)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading)), most = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435)
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * off - car.y, p.x - Math.sin(p.heading) * off - car.x) - car.heading)
    session.tick({ ...idle, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 })
    if (each(session, i / 120) === false) return
  }
}

test('a car left standing anywhere on the lap is never wrecked, buried or hit without end', () => {
  for (let i = 0; i < n; i += 14) {
    const session = gardenSession(), { car } = session.state, { course } = session
    session.startAt(((i - course.finishSample + n) % n) / n)
    let crashes = 0, was = ''
    for (let k = 0; k < 120 * 12; k++) {
      session.tick(idle)
      if (car.phase === 'crashed' && was !== 'crashed') crashes++
      was = car.phase
    }
    assert.ok(crashes <= 1, `point ${i} at ${(points[i][0] / metre + 4.375).toFixed(2)} ${(points[i][1] / metre + 3.385).toFixed(2)}: ${crashes} crashes`)
    if (car.phase === 'crashed') continue
    let away = 0
    const x = car.x, y = car.y
    follow(session, 4, { each: () => { away = Math.max(away, Math.hypot(car.x - x, car.y - y)) } })
    assert.ok(away > 150, `point ${i}: drives off only ${away.toFixed(0)}`)
  }
})
