// The touch controls of the campaign's races: the game's own pedals, and its steering stick or bar, whichever this driver has chosen in the
// game's settings. The stick is what a driver gets who has never chosen.
import { aimHeading, bindDriveStick, saveSteering, savedSteering } from '../drive-stick.ts'
import type { Steering } from '../drive-stick.ts'
import { bindDrivingButtons } from '../driving-buttons.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar } from '../garage/garage-physics.ts'

/** The heading that a push straight up the screen points along. */
const up = aimHeading(0, -1)

export function drivingHands(shell: HTMLElement) {
  const buttons = bindDrivingButtons(), stick = bindDriveStick(shell.querySelector<HTMLElement>('[data-drive-stick]')!)
  const clear = () => { buttons.clear(); stick.clear() }
  let steering = savedSteering()
  const show = () => shell.classList.toggle('stick-steering', steering === 'stick')
  show()
  return {
    clear,
    meter: buttons.meter,
    get steering() { return steering },
    choose(choice: Steering) {
      steering = choice
      saveSteering(choice)
      clear()
      show()
    },
    /** Once for every picture, with the car as it stands: the stick points where to go, not which way to turn. `behind` is for a picture seen from
     *  behind the car, where up is straight on. */
    apply(controls: Controls, car: GarageCar, behind = false) {
      buttons.apply(controls, true)
      if (steering === 'stick') stick.apply(controls, behind ? { heading: up, vx: Math.cos(up), vy: Math.sin(up) } : car, true)
    },
  }
}
export type DrivingHands = ReturnType<typeof drivingHands>
