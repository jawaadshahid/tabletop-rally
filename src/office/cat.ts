// The cat: where it plays, and what mood it is in. It plays with its yarn, looks up when a car comes near, gets ready, swipes
// once and then washes. For now that is only to look at: nothing here touches a car. How it moves is in cat-moves.ts, and
// its model comes from art/office/build_office_cat.py.
import { fixedStep } from '../driving.ts'
import type { GarageCar } from '../garage/garage-physics.ts'

const m = 545                                   // units in a metre, as in the track's data
/** Where it plays, in metres on the plan, and which way it faces (degrees): beside the road, always looking at it.
 *  What it lies `under` goes see-through for a car on the floor within `catSeenFrom`, so nobody comes upon it unseen. */
export const catSpots = [
  { name: 'open floor', x: -1.35, y: .28, faces: 90 },
  { name: 'under the gaming side desk', x: 2.34, y: -1.18, faces: 180, under: 'game' },
  { name: 'by the work desk', x: -2.66, y: -1.05, faces: 0 },
].map(({ name, x, y, faces, under }) => ({ name, under, x: x * m, y: y * m, heading: faces * Math.PI / 180 }))
export const catSeenFrom = 1.1 * m
/** Which spot it has on each lap, over and over: never the same one twice running. */
const spotOrder = [0, 1, 2, 0, 2, 1]
const moveBeyond = 1.7 * m                      // how far a car has to be from where it is and where it goes

export type CatMood = 'play' | 'watch' | 'ready' | 'swipe' | 'wash'
const watchFrom = 1.35 * m, forgetAt = 1.5 * m
const readyFrom = .95 * m, relaxAt = 1.1 * m, readyWide = 75 * Math.PI / 180     // only for a car in front of it
const swipeFrom = .72 * m
export const catWarning = .6                    // s it is ready for before it ever swipes
export const swipeSeconds = .5
const washSeconds = 4

/** What of it touches the floor, for the dark line round its foot: metres ahead and to its right, and half sizes. */
export const catFeet = [
  { x: -.075, y: 0, halfX: .125, halfY: .062, round: .055 },
  { x: -.095, y: -.092, halfX: .062, halfY: .018, round: .017 },
  { x: -.095, y: .092, halfX: .062, halfY: .018, round: .017 },
  { x: .125, y: .048, halfX: .078, halfY: .017, round: .016 },
]

/** `bearing` is how far to its left the car it has seen is, in radians; `since` how long it has been in this mood. `only` keeps it in one spot. */
export function officeCat(only?: number) {
  const cat = { spot: only ?? spotOrder[0], mood: 'play' as CatMood, since: 0, bearing: 0 }
  function turn(mood: CatMood) {
    cat.mood = mood
    cat.since = 0
  }
  /** After the cars have been stepped. `laps` is how many have been driven. */
  function step(cars: GarageCar[], laps: number) {
    cat.since += fixedStep
    const next = only ?? spotOrder[laps % spotOrder.length]
    const clear = (spot: number) => cars.every(car => Math.hypot(car.x - catSpots[spot].x, car.y - catSpots[spot].y) > moveBeyond)
    if (next !== cat.spot && clear(cat.spot) && clear(next)) {
      cat.spot = next
      turn('play')
    }
    const { x, y, heading } = catSpots[cat.spot]
    let far = Infinity
    for (const car of cars) {
      const away = Math.hypot(car.x - x, car.y - y)
      if (car.z > 60 || car.phase === 'crashed' || car.phase === 'fall' || away >= far) continue
      far = away
      const turned = heading - Math.atan2(car.y - y, car.x - x)
      cat.bearing = Math.atan2(Math.sin(turned), Math.cos(turned))
    }
    const ahead = Math.abs(cat.bearing) < readyWide
    if (cat.mood === 'play') {
      if (far < watchFrom) turn('watch')
    } else if (cat.mood === 'watch') {
      if (far > forgetAt) turn('play')
      else if (far < readyFrom && ahead && cat.since > .3) turn('ready')
    } else if (cat.mood === 'ready') {
      if (far > relaxAt || !ahead) turn('watch')
      else if (far < swipeFrom && cat.since >= catWarning) turn('swipe')
    } else if (cat.since >= (cat.mood === 'swipe' ? swipeSeconds : washSeconds)) turn(cat.mood === 'swipe' ? 'wash' : 'play')
  }
  return { cat, step }
}
