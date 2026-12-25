// What the Kitchen's hazards sound like, off the same clock that draws them, so that each warning is heard as well as seen.
import type { hazardSounds } from '../audio.ts'
import { burnerAt, hoodAt, iceAt, kettleAt, knifeAt, susanAt, toastAt } from './hazards.ts'
import type { KitchenClock, KitchenHazards } from './hazards.ts'

type Sound = ReturnType<typeof hazardSounds>
type Point = { x: number; y: number }

/** Call every frame. `crashed`: each car that has, in its own place. */
export function kitchenSounds({ burners, hood, bottle, ice, susan, pin, kettle, toaster, knife }: KitchenHazards, sound: Sound) {
  let rolled = 0, rolledAt = 0
  return ({ time, squirted, pin: far }: KitchenClock, view: Point, crashed: (Point | undefined)[]) => {
    /** On and off again this often, for what clicks, rattles or whirs. */
    const every = (seconds: number) => time % seconds < seconds / 2
    for (const [i, burner] of burners.entries()) {
      const { spark, gas, flame } = burnerAt(i, time)
      sound('click' + i, spark && every(.15), view, burner, 2600, 1500, .035)
      sound('gas' + i, gas > .3, view, burner, 420, 900, .5, true)
      sound('fire' + i, flame > .3, view, burner, 1100, 260, 1.5, true)
    }
    crashed.forEach((car, i) => sound('burnt' + i, !!car && burners.some(b => Math.hypot(car.x - b.x, car.y - b.y) < b.reach + 60), view, car ?? view, 620, 90, .55, true))

    // The fan whirs faster and higher as it winds up.
    const pull = hoodAt(time)
    sound('fan', pull > .03 && every(.3), view, hood, 200 + 420 * pull, 320 + 700 * pull, .42, true)

    const { rumble, jet } = kettleAt(time)
    sound('lid', rumble > .15 && every(.14), view, kettle, 1250, 620, .06)
    sound('whistle', jet > .1, view, kettle, 1700, 2350, .9)
    sound('steam', jet > .1, view, kettle, 5200, 2300, 2, true)

    const { glow, up } = toastAt(time)
    sound('lever', glow > 0, view, toaster, 460, 170, .09)
    sound('toast', up > .5, view, toaster, 520, 1320, .2)

    const bag = iceAt(time)
    sound('bag', bag.shaking && every(.24), view, ice.from, 3600, 1900, .12, true)
    sound('ice', bag.out && bag.since < .9 && every(.16), view, ice, 2900, 1700, .06)

    sound('squirt', squirted < 1, view, bottle, 380, 1500, .4, true)

    // Steel sings as the knife lifts; then the chop, on wood.
    const chop = knifeAt(time)
    sound('knife', chop.warning && chop.up < .9, view, knife, 2900, 3700, .3)
    sound('chop', chop.since >= 0 && chop.since < .1, view, knife, 210, 70, .11)

    const { warning, spin } = susanAt(time)
    sound('ratchet', warning && every(.25), view, susan, 760, 540, .05)
    sound('turntable', Math.abs(spin) > .3, view, susan, 130, 260, 1.8, true)
    // Wood trundling over dough, for as long as the pin is rolling.
    if (time !== rolledAt) {
      const speed = Math.abs(far - rolled) / Math.abs(time - rolledAt)
      sound('pin', speed > 20 && every(.44), view, { x: pin.x + far, y: pin.y }, 170, 110, .34, true)
      rolled = far
      rolledAt = time
    }
  }
}
