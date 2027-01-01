// What the Living Room's hazards sound like, off the same clock that draws them, so that each warning is heard as well as seen.
import type { hazardSounds, hazardVoices } from '../audio.ts'
import { bassAt, bookAt, emberAt, footrestAt, keyUnder, vacuumAt } from './hazards.ts'
import type { LivingClock, LivingHazards } from './hazards.ts'

type Sound = ReturnType<typeof hazardSounds>
type Point = { x: number; y: number }
type Driven = Point & { z: number; phase: string }
/** The white keys from middle C up, as semitones over it: three octaves of the scale of C, less one note. */
const scale = [0, 2, 4, 5, 7, 9, 11]
export const noteOf = (key: number) => 261.63 * 2 ** ((12 * Math.floor(key / 7) + scale[key % 7]) / 12)

/** Call every frame, with each car in its own place. */
export function livingSounds(spec: LivingHazards, sound: Sound, { knock, hold }: ReturnType<typeof hazardVoices>) {
  const { vacuum, embers, books, footrest, speaker, record, clock: longcase } = spec
  /** For each car: the key it was on last, and which of its two voices sounds next. */
  const played: { key?: number; turn: number }[] = []
  return ({ time, embers: [coal], books: [volume], rest, parked }: LivingClock, view: Point, cars: (Driven | undefined)[]) => {
    /** On and off again this often, for what clicks, rattles or whirs. */
    const every = (seconds: number) => time % seconds < seconds / 2

    // The vacuum hums all the time, and bleeps as it turns towards the road.
    const robot = vacuumAt(vacuum, time, parked), soon = vacuumAt(vacuum, time + 1.2, parked)
    hold('vacuum', parked ? 0 : .22, view, robot, 196, 'buzz')
    hold('vacuum air', .16, view, robot, 2700)
    sound('vacuum bleep', Math.abs(soon.vy) > Math.abs(soon.vx) && Math.abs(robot.vy) <= Math.abs(robot.vx) && every(.4), view, robot, 1870, 1870, .09)

    // The fire crackles; a louder crack, and the ember hisses out over the hearth.
    const fire = emberAt(time), landing = embers.spots[coal] ?? embers.from
    hold('fire', .13 + .12 * fire.flare, view, embers.from, 900)
    sound('crackle', every(.37) && Math.sin(time * 12.9) > .2, view, embers.from, 3200, 1400, .04, true)
    sound('spit', fire.out && fire.fly < 1, view, embers.from, 2600, 900, .16, true)
    knock('ember', fire.fly >= 1 && fire.glow > .5, view, landing, 'ping', .9)
    sound('ember hiss', fire.hot && every(.3), view, landing, 6200, 4200, .12, true)

    // A book scrapes out of its shelf, and slaps down flat.
    const turn = bookAt(time), spot = books.spots[volume] ?? books.spots[0]
    sound('book scrape', turn.out > .15 && turn.fall <= 0 && every(.22), view, spot, 1250, 820, .08, true)
    knock('book', turn.lies, view, spot, 'card', 1)

    // The footrest's catch goes with a clunk under a car and its spring creaks, and then it goes.
    const kick = footrestAt(rest)
    knock('catch', kick.give > 0, view, footrest, 'steel', .8)
    sound('lever', kick.give >= 1 && every(.1), view, footrest, 330, 520, .07)
    knock('footrest', kick.up > .4, view, footrest, 'wood', 1, .8)
    sound('spring', kick.up > .4, view, footrest, 420, 1500, .22)

    // The bass: a knock that small speakers can play, over the thump that big ones can.
    const bass = bassAt(time)
    sound('bass', bass.thump > .5, view, speaker, 150, 62, .2)
    knock('bass knock', bass.thump > .5, view, speaker, 'drum', .9)
    sound('hi-fi', bass.lights > 0 && !bass.on && every(.25), view, speaker, 1320, 1320, .05)

    // The record crackles a little under its needle, and the clock ticks, one way and then the other.
    hold('record', .06, view, record, 5200)
    knock('tick', time % 2 < .12, view, longcase, 'wood', .4, 1.5)
    knock('tock', time % 2 >= 1 && time % 2 < 1.12, view, longcase, 'wood', .45, 1.2)

    // Each white key sounds as a car comes on to it, but for the campaign's tune, which has its own notes. Two voices take turns, so that one note can start before the last has ended.
    cars.forEach((car, i) => {
      const was = played[i] ??= { turn: 0 }, key = !parked && car && car.phase !== 'crashed' ? keyUnder(spec, car) : undefined
      if (key !== undefined && key !== was.key && car) {
        const name = 'note.' + i + '.' + was.turn, hz = noteOf(key)
        was.turn = 1 - was.turn
        sound(name, false, view, car, hz, hz, .5)
        sound(name, true, view, car, hz, hz * .996, .5)
      }
      was.key = key
    })
  }
}
