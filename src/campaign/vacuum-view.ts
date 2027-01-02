// Draws what swallow.ts says of the Garage's robot vacuum and of the car in its mouth. The renderer that the race has too places both of them;
// this only changes their size, and how the vacuum's brush turns.
import { Vec3 } from 'playcanvas'
import type { Entity } from 'playcanvas'
import { track } from '../garage/garage-course.ts'
import { unswallowed } from './swallow.ts'
import type { Swallow } from './swallow.ts'

export function vacuumView(app: { root: { findByName(name: string): unknown } }) {
  const { robot } = track.gym!, find = (name: string) => app.root.findByName(name) as Entity | null
  const body = find(robot.name), brush = find(robot.brush.name), car = find('Driver 1'), size = body?.getLocalScale().clone(), scale = new Vec3()
  // The renderer turns the brush to an angle that it works out from the clock. While it jams, it is turned on from where it was instead.
  let brushing = 1, asked = 0, turned = 0
  if (brush) {
    const turn = brush.setEulerAngles.bind(brush)
    brush.setEulerAngles = ((x: number, y: number, z: number) => {
      const by = ((y - asked) % 360 + 360) % 360
      asked = y
      turned = brushing === 1 ? y : (turned + by * brushing) % 360
      turn(x, turned, z)
    }) as typeof brush.setEulerAngles
  }
  let plain = true
  return (now: Swallow = unswallowed) => {
    if (plain && now === unswallowed) return
    plain = now === unswallowed
    brushing = now.brush
    car?.setLocalScale(now.car, now.car, now.car)
    // It swells as the car goes down.
    if (size) body!.setLocalScale(scale.set(size.x * (1 + .05 * now.bulge), size.y * (1 + .28 * now.bulge), size.z * (1 + .05 * now.bulge)))
  }
}
