// Puts a car back on the road that has come off something high: the duckboards, the plank ramp, the fish boxes, the groyne, the sandcastle's
// bridges or the rocks. On the sand below there is no way up again but the whole way round, and a car can push along the side of the ramp for
// a long time. The room's race and solo driving share this. Any other stuck car is helped by Home Office's rules (office/unstick.ts).
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { garageSession } from '../garage/garage-physics.ts'
import { officeUnstick } from '../office/unstick.ts'
import { project } from '../route.ts'
import { beach } from './beach-course.ts'
import { hazardFree } from './hazards.ts'

const lip = 6              // units: what a car climbs by itself. Less than this under the road, it is on it
const below = 12           // units: a car this far under the road beside it has come down from it
const fallen = .5          // s down there: long enough to see where the car has landed, and to roll on to where the road comes down to the sand
const window = 16          // points of the road either side of where it was, as the race follows it
const placed = 600         // units: further than this in one step it was not driven

export function beachRescue(session: ReturnType<typeof garageSession>) {
  const { state, course, world, recover, recoverNear } = session, { car } = state, { n, points } = course, help = officeUnstick(session)
  /** The point of the road that is nearest in plan, whatever its height, and how high the road was when the car was last on a level with it. */
  let beside = state.sample, height = car.z, time = 0, recoveries = state.recoveries, { x, y } = car
  /** Out of the way of the crab, the spray and the waves, and not on slippery weed. */
  const safe = (at: { x: number; y: number; z: number }) => hazardFree(beach.hazards, at) && (world.support(at.x, at.y, at.z)?.grip ?? 1) >= 1
  /** The race's own Recover: the last good place on the road, never further on. A little before that, if something would only have the car
   *  again there. All of the road along the water is in reach of the waves, so at the foot of the slab it is put where Recover puts it. */
  function back() {
    recover()
    if (safe(car)) return
    const from = state.sample
    for (let before = 1; before <= 12; before++) if (safe(course.pose(from - before))) return void recoverNear(from - before)
  }
  /** Is there a slope from here up to the road beside it, as there is on the sides of the bank before the drawbridge? */
  function wayUp(to: ReturnType<typeof course.pose>) {
    const steps = Math.ceil(Math.hypot(to.x - car.x, to.y - car.y) / 8)
    let { z } = car
    for (let i = 1; i <= steps; i++) z = world.support(car.x + (to.x - car.x) * i / steps, car.y + (to.y - car.y) * i / steps, z, lip)?.height ?? -Infinity
    return to.z - z < lip
  }
  function step(controls: Controls) {
    help.step(controls)
    if (recoveries !== state.recoveries || Math.hypot(car.x - x, car.y - y) > placed) {
      recoveries = state.recoveries
      beside = course.locate(car.x, car.y, car.z).sample
      height = car.z
      time = 0
    }
    ({ x, y } = car)
    const around = Math.floor(beside) + n
    beside = project(points, x, y, around - window, around + window).sample
    if (car.phase === 'jump' || car.phase === 'fall') return
    const road = course.pose(beside)
    if (road.z - car.z <= lip) height = road.z
    // Where the road lies on the sand, whoever is beside it can drive back onto it, and whoever was never up there has not fallen.
    time = height > lip && road.z - car.z > below && car.phase !== 'crashed' && !car.leaping && !car.caught ? time + fixedStep : 0
    if (time < fallen) return
    time = 0
    // It may have crossed to another stretch, which lies on the sand there.
    const spot = course.locate(x, y, car.z)
    if (spot.score <= course.halfWidth * .7) {
      beside = spot.sample
      height = 0
    } else if (!wayUp(road)) back()
  }
  return { step }
}
