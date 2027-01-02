// A car that the lava burns (lava-boss.ts), to hear: a low whoomph as it goes up, one sharp sear as it touches, and then a hiss that runs on
// and dies away with the smoke. The Kitchen's hob makes its own sizzle of short puffs (../kitchen/burnt.ts), which on the lava, with
// nothing else to hear, was taken for the ticking of a gas lighter: so here it is one sound all through, with no beat to it.
import type { hazardSounds, hazardVoices } from '../audio.ts'
import { scattered } from '../kitchen/burnt.ts'

/** From one number to another at random, a new one `pace` times a second, and smoothly between: never the same twice, so nothing repeats. */
const wander = (time: number, pace: number) => { const t = time * pace, i = Math.floor(t), f = t - i; return scattered(i, 5) + (scattered(i + 1, 5) - scattered(i, 5)) * f * f * (3 - 2 * f) }

/** To be called for every picture. `soot` is how much of it is left on the car, 1 while it burns and going as its smoke does. */
export function lavaSounds(sound: ReturnType<typeof hazardSounds>, { hold }: Pick<ReturnType<typeof hazardVoices>, 'hold'>) {
  return (burnt: boolean, soot: number, time: number, car: { x: number; y: number }) => {
    sound('lava boom', burnt, car, car, 82, 34, .6)
    sound('lava whoomph', burnt, car, car, 340, 70, .9, true)
    sound('lava sear', burnt, car, car, 7200, 2400, 1.5, true)
    // Fat spitting: it swells and sinks, and brightens as it swells.
    const spit = wander(time, 7)
    hold('lava hiss', .24 * soot * (.7 + .3 * spit), car, car, 4300 + 1500 * spit)
  }
}
