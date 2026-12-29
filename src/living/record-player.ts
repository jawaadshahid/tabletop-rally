// The Living Room's record player plays the race's song, so a driver whose car runs over the record hears it bend, like a hand on the
// vinyl. Where the record carries the car forwards the song hurries; where it carries it backwards the song drags. Only the driver of
// that car hears it, and nothing here is simulated or sent: how the record moves a car is in hazards.ts.
import type { hazardVoices } from '../audio.ts'

type Disc = { x: number; y: number; z: number; radius: number }
export type Driven = { x: number; y: number; z: number; heading: number; phase: string }
type Voices = Pick<ReturnType<typeof hazardVoices>, 'ready' | 'play' | 'bend'>
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** The song's pace at the strongest pull forwards, and backwards. */
export const fastest = 1.45, slowest = .55
const easesIn = .12, easesBack = .3             // seconds until the song is nearly there
const apart = 1                                 // second at least between two scratches
const varies = .08                              // of a scratch's pitch, either way
const ducked = .7                               // of the song's level under a scratch
const heardFrom = .35, needleFrom = .12         // of the full pull: a clipped edge wobbles the song, but is no scratch
const levels = { fast: .57, slow: .52, needle: .8 }, lasts = { fast: .72, slow: .86 }
const rim = 16                                  // units: how far in from the edge a car's weight is wholly on the record
const away = .1                                 // seconds off the record before it counts as left, not as a bump
const jumped = 80                               // units in one frame: put back on the road, not driven there

/** How strongly the record carries this car along the way it points: 1 forwards, -1 backwards, 0 off the record or across its heading.
 *  The record turns so that a spot (dx, dy) from its middle moves along (-dy, dx), as in hazards.ts. */
export function pullOn({ x, y, z, radius }: Disc, car: Driven) {
  if (car.phase !== 'surface' || Math.abs(car.z - z) > 14) return 0
  const dx = car.x - x, dy = car.y - y, far = Math.hypot(dx, dy)
  if (far >= radius) return 0
  const along = (dx * Math.sin(car.heading) - dy * Math.cos(car.heading)) / radius
  return clamp(along / .5, -1, 1) * Math.min(1, (radius - far) / rim)
}
export const paceOf = (pull: number) => pull > 0 ? 1 + (fastest - 1) * pull : 1 + (1 - slowest) * pull

/** Call `step` every frame with the car of whoever is listening, or nothing if they have none. `pace` is how fast the record goes. */
export function recordPlayer(record: Disc, { ready, play, bend }: Voices, files: { fast: string; slow: string; needle: string }, random = Math.random) {
  /** `off`: seconds since the car was on it. `strongest`: the most it was pulled this time over. */
  let last: { x: number; y: number } | undefined, pace = 1, sinceScratch = 9, scratched = false, off = 9, strongest = 0, ducks = 0
  const vary = () => 1 + varies * (2 * random() - 1)
  return { get pace() { return pace }, step(car: Driven | undefined, seconds: number) {
    ready(Object.values(files))
    const pull = car ? pullOn(record, car) : 0, over = pull !== 0
    sinceScratch += seconds
    ducks = Math.max(0, ducks - seconds)
    off = over ? 0 : off + seconds
    // Only a car that is driven off sets the needle down again. One that crashed or was put back on the road is simply gone.
    if (!car || car.phase === 'crashed' || last && Math.hypot(car.x - last.x, car.y - last.y) > jumped) {
      strongest = 0
      scratched = false
    }
    last = car && { x: car.x, y: car.y }
    if (over) {
      strongest = Math.max(strongest, Math.abs(pull))
      // Once each time over: a car that stands or spins there keeps the song bent, but does not scratch again and again.
      if (!scratched && Math.abs(pull) >= heardFrom && sinceScratch >= apart) {
        scratched = true
        const way = pull > 0 ? 'fast' : 'slow', rate = vary()
        if (play(files[way], levels[way] * (.6 + .4 * Math.abs(pull)), rate)) {
          sinceScratch = 0
          ducks = lasts[way] / rate
        }
      }
    } else if (off >= away && strongest) {
      if (strongest >= needleFrom) play(files.needle, levels.needle * (.4 + .6 * strongest), vary())
      strongest = 0
      scratched = false
    }
    pace += (paceOf(pull) - pace) * (1 - Math.exp(-3 * seconds / (over ? easesIn : easesBack)))
    if (!over && Math.abs(pace - 1) < .003) pace = 1
    bend(pace, ducks ? ducked : 1)
  } }
}
