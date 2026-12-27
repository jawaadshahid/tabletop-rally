// What the Bathroom's hazards sound like, off the same clock that draws them, so that each warning is heard as well as seen.
import type { hazardSounds, hazardVoices } from '../audio.ts'
import { brushAt, flushAt, shaverAt, showerAtTime, tapAt } from './hazards.ts'
import type { BathroomClock, BathroomHazards, Splash } from './hazards.ts'

type Point = { x: number; y: number }

/** Call every frame. */
export function bathroomSounds(spec: BathroomHazards, sound: ReturnType<typeof hazardSounds>, { knock, hold }: ReturnType<typeof hazardVoices>) {
  const { flush, sink, brush, shaver, shower, paste, scales, pads } = spec
  const tube = { x: paste.pad.x, y: paste.pad.y }
  let newest = Infinity
  return ({ time, squeezed, sprung, pressed, under }: BathroomClock, splashes: readonly Splash[], view: Point) => {
    /** On and off again this often, for what drips, gurgles or beeps. */
    const every = (seconds: number) => time % seconds < seconds / 2

    // The handle clunks and the bowl gurgles; then all the water goes at once.
    const { warning, handle, pull } = flushAt(time)
    knock('handle', handle > .5, view, flush, 'steel', .4, .8)
    sound('gurgle', warning && every(.21), view, flush, 330, 720, .12)
    hold('flush', .75 * pull, view, flush, 620 + 500 * pull)

    const tap = tapAt(time)
    sound('drip', tap.warning && tap.drip > .8, view, sink, 1250, 2300, .07)
    hold('tap', .5 * tap.run, view, sink, 1700)

    // Two motors: the toothbrush whines, and the shaver never stops humming on its shelf.
    const bristles = brushAt(time)
    sound('ready', bristles.warning && every(.2), view, brush, 1900, 1850, .06)
    hold('brush', .2 * bristles.buzz, view, brush, 232 + 9 * bristles.shake, 'buzz')
    hold('shaver', .11, view, shaverAt(shaver, time), 148, 'buzz')

    const rain = showerAtTime(time)
    sound('patter', rain.warning && every(.24), view, shower, 2600, 1500, .05, true)
    hold('shower', .6 * rain.spray, view, shower, 3100)

    sound('squirt', squeezed > .12 && squeezed < .5, view, tube, 1500, 380, .42, true)
    knock('tube', squeezed < .12, view, tube, 'plastic', .4, .8)
    knock('scales', pressed > .5, view, scales, 'steel', .35, .7)
    sound('spring', sprung < .25, view, scales, 260, 940, .3)
    // The bath toys squeak as a car's weight comes on them.
    pads.forEach((pad, i) => sound('squeak' + i, under[i] > .35, view, pad, 780 + 90 * i, 1500 + 120 * i, .13))

    // The youngest splash is a new one if it is younger than the youngest was.
    const last = splashes.at(-1), fresh = !!last && last.age < newest
    newest = last?.age ?? Infinity
    if (last) {
      sound('splash', false, view, last, 0, 0, 0)
      sound('splash', fresh, view, last, 2300, 420, .6, true)
      sound('plop', false, view, last, 0, 0, 0)
      sound('plop', fresh, view, last, 520, 190, .2)
    }
  }
}
