import type { CarState, Controls } from '../driving.ts'
import { laneOffset } from './hazards.ts'
import type { Loft } from './route.ts'

// Share the existing offline pilot's driving policy with private network practice.
export function loftPilot(road: Loft, car: CarState, slot: number): Controls {
  const part = road.at(car.x+105)
  const lane = laneOffset(part, car.x+105-part.start, slot%2 ? 1 : -1)
  const here = road.at(car.x)
  const target = here.path?.pose(here.path.project(car.x-here.start,car.y)+105,lane)
  const aim = (target ? Math.atan2(target.y-car.y,here.start+target.x-car.x)
    : Math.atan2(road.centre(car.x + 105) + lane - car.y, 105)) - car.heading
  const steering = Math.max(-1, Math.min(1, 3 * Math.atan2(Math.sin(aim), Math.cos(aim))))
  const pace = [416, 400, 365, 331][slot]
  return { left: false, right: false, gas: (here.path ? Math.hypot(car.vx,car.vy) : car.vx) < pace, brake: false, steering }
}
