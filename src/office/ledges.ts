// Low things that cars drive over but that stop what lies beside them: the laptop and the gaming keyboard. To the shared physics
// they are only a raised piece of ground, which a pencil would slide into. Here it bounces off the side instead; and one that a
// car keeps pressing against it rides up on top, so that it never holds the car.
import { fixedStep } from '../driving.ts'
import { boxOverlap, carBody } from '../garage/garage-physics.ts'
import type { GarageCar, garageScene } from '../garage/garage-physics.ts'
import type { OfficeShape } from './office-course.ts'

type Loose = ReturnType<typeof garageScene>['props'][number]
const names = ['Laptop', 'Gaming keyboard']
const bounce = .35, slide = .9                  // of its speed: what it comes back with, and what it keeps along the side
const pressedFor = .06                          // s of being squeezed before it rides up
const over = 1.5                                // units: lower than this it is as good as on top
const drag = .975                               // a step, as on any other ground

export function officeLedges(shapes: OfficeShape[]) {
  const ledges = shapes.flatMap(s => s.k === 'box' && names.includes(s.n) ? [{ ...s, cos: Math.cos(s.heading), sin: Math.sin(s.heading) }] : [])
  const pressed = new Map<Loose, number>(), riding = new Map<Loose, typeof ledges[number]>()
  const touching = (item: Loose, other: Parameters<typeof boxOverlap>[1], gap = 1) => boxOverlap({ ...item, halfX: item.halfX + gap, halfY: item.halfY + gap }, other)
  function step(cars: GarageCar[], loose: Loose[]) {
    for (const item of loose) {
      if (item.fallen) continue
      const under = riding.get(item)
      if (under) {
        // One end of it may still reach out over the desk.
        if (Math.abs(item.z0 - under.z1) < 12 && boxOverlap({ ...item, z0: under.z0, z1: under.z1 }, under)) {
          if (item.z0 < under.z1) {
            item.z0 = under.z1
            item.vz = 0
            item.vx *= drag
            item.vy *= drag
            item.spin *= .963
          }
          item.z1 = item.z0 + item.top
          continue
        }
        riding.delete(item)
      }
      const ledge = ledges.find(l => item.z0 < l.z1 - over && item.vz <= 0 && touching(item, l))
      if (!ledge) {
        pressed.delete(item)
        continue
      }
      const time = cars.some(car => car.phase !== 'crashed' && touching(item, carBody(car))) ? (pressed.get(item) ?? 0) + fixedStep : 0
      pressed.set(item, time)
      if (time > pressedFor) {
        pressed.delete(item)
        riding.set(item, ledge)
        item.z0 = ledge.z1
        item.z1 = item.z0 + item.top
        item.vz = 0
        continue
      }
      const contact = boxOverlap(item, ledge)
      if (!contact) continue
      const { nx, ny, depth } = contact, into = item.vx * nx + item.vy * ny
      item.x += nx * (depth + .01)
      item.y += ny * (depth + .01)
      if (into < 0) {
        item.vx = (item.vx - into * nx) * slide - bounce * into * nx
        item.vy = (item.vy - into * ny) * slide - bounce * into * ny
        item.spin *= -.5
      }
    }
  }
  return { step }
}
