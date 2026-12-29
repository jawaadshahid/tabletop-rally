// Puts a car back on the road that is jammed or has no room to turn: Home Office's rules (office/unstick.ts).
import type { Controls } from '../driving.ts'
import type { garageSession } from '../garage/garage-physics.ts'
import { officeUnstick } from '../office/unstick.ts'

export function bedroomRescue(session: ReturnType<typeof garageSession>) {
  const unstick = officeUnstick(session)
  return { step(controls: Controls) { unstick.step(controls) } }
}
