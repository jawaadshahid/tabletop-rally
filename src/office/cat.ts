// The cat: where it plays, and what mood it is in. It plays with its yarn, looks up when a car comes near, gets ready, swipes
// once and then washes. A car its paw catches tumbles, as in any other crash; the paw only comes as far as the middle of the
// road. How it moves is in cat-moves.ts, and its model comes from art/office/build_office_cat.py.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { planTumble, restingLift } from '../garage/tumble.ts'
import type { GarageCar } from '../garage/garage-physics.ts'

const m = 545                                   // units in a metre, as in the track's data
/** Where it plays, in metres on the plan, and which way it faces (degrees): beside the road, always looking at it.
 *  What it lies `under` goes see-through for a car on the floor within `catSeenFrom`, so nobody comes upon it unseen. */
export const catSpots = [
  { name: 'open floor', x: -1.35, y: .25, faces: 90 },
  { name: 'under the gaming side desk', x: 2.34, y: -1.18, faces: 180, under: 'game' },
  { name: 'by the work desk', x: -2.66, y: -1.05, faces: 0 },
].map(({ name, x, y, faces, under }) => ({ name, under, x: x * m, y: y * m, heading: faces * Math.PI / 180 }))
export const catSeenFrom = 1.1 * m
/** Which spot it has on each lap, over and over: never the same one twice running. */
const spotOrder = [0, 1, 2, 0, 2, 1]
const moveBeyond = 1.7 * m                      // how far a car has to be from where it is and where it goes

export type CatMood = 'play' | 'watch' | 'ready' | 'swipe' | 'wash'
const watchFrom = 1.45 * m, forgetAt = 1.6 * m
const readyFrom = 1.1 * m, relaxAt = 1.25 * m, readyWide = 75 * Math.PI / 180     // only for a car in front of it
const swipeLead = .18                           // s: it goes for where the car will be by then
const inReach = .595 * m, reachWide = .09 * m   // it waits for a car to come this close in front of it
const lastChance = .72 * m, lastWide = .20 * m  // or makes a last grab at one that is getting away
const tiresOf = 4                               // s after which it swipes anyway at a car that waits nearby, so that it can be tempted
export const catWarning = .6                    // s it is ready for before it ever swipes
export const swipeSeconds = .5
const washSeconds = 4

/** Where the paw is during a swipe, as drawn: seconds into it, and metres ahead of the cat and to its left. */
const pawPath = [[.083, .356, .202], [.100, .415, .198], [.117, .469, .183], [.133, .507, .156], [.150, .535, .119], [.167, .551, .074], [.183, .557, .027],
  [.200, .552, -.019], [.217, .539, -.059], [.233, .523, -.090], [.250, .508, -.110], [.283, .493, -.126], [.317, .475, -.128]] as const
const pawWide = .016 * m, foreleg = .14, pawHigh = .05 * m
const swatSide = 250, swatAway = 70, swatForce = 950, swatHop = 200       // units/s along the road and off it, how hard it counts as a crash, and how fast it throws the car up

/** Where the paw is so far into a swipe, in metres ahead and to the left, or nothing while it is out of the way. */
export function pawAt(since: number) {
  const i = pawPath.findIndex(([at]) => at >= since)
  if (i < 1) return
  const [from, x, y] = pawPath[i - 1], [to, nextX, nextY] = pawPath[i], part = (since - from) / (to - from)
  return { ahead: x + (nextX - x) * part, left: y + (nextY - y) * part }
}

/** What of it touches the floor, for the dark line round its foot: metres ahead and to its right, and half sizes. */
export const catFeet = [
  { x: -.075, y: 0, halfX: .125, halfY: .062, round: .055 },
  { x: -.095, y: -.092, halfX: .062, halfY: .018, round: .017 },
  { x: -.095, y: .092, halfX: .062, halfY: .018, round: .017 },
  { x: .125, y: .048, halfX: .078, halfY: .017, round: .016 },
]

/** Does the paw, or the foreleg behind it, touch this car? */
function catches(car: GarageCar, { x, y, heading }: typeof catSpots[number], paw: { ahead: number; left: number }) {
  const cos = Math.cos(heading), sin = Math.sin(heading), ahead = Math.cos(car.heading), aside = Math.sin(car.heading)
  const backX = paw.ahead - .36, backY = paw.left - .02, long = Math.hypot(backX, backY)
  for (let back = 0; back <= foreleg; back += foreleg / 7) {
    const u = (paw.ahead - backX / long * back) * m, v = -(paw.left - backY / long * back) * m
    const dx = x + u * cos - v * sin - car.x, dy = y + u * sin + v * cos - car.y
    const along = Math.max(0, Math.abs(dx * ahead + dy * aside) - carHalfLength), across = Math.max(0, Math.abs(dy * ahead - dx * aside) - carHalfWidth)
    if (Math.hypot(along, across) < pawWide) return true
  }
  return false
}

/** Knocks a car over the way the paw goes: to the cat's right, and a little away from it. It then plays out, and comes back, like any crash. */
function swat(car: GarageCar, heading: number) {
  const cos = Math.cos(heading), sin = Math.sin(heading)
  car.vx = .4 * car.vx + swatAway * cos - swatSide * sin
  car.vy = .4 * car.vy + swatAway * sin + swatSide * cos
  const tumble = planTumble(car, swatForce)
  clearDrift(car)
  car.phase = 'crashed'
  car.wreck = { ...tumble, clock: 0, fade: 1, angle: 0, from: { pitch: car.pitch, roll: car.roll, heading: car.heading } }
  car.vz = swatHop
  car.lift = restingLift(car, tumble.towards, 0)
}

/** `bearing` is how far to its left the car it has seen is, in radians; `since` how long it has been in this mood. `only` keeps it in one spot. */
export function officeCat(only?: number) {
  const cat = { spot: only ?? spotOrder[0], mood: 'play' as CatMood, since: 0, bearing: 0 }
  const spared = new Set<GarageCar>()            // it has caught these: they are left alone until they have driven away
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
    let far = Infinity, aim = false, wary = false
    for (const car of cars) {
      const away = Math.hypot(car.x - x, car.y - y)
      if (away > forgetAt) spared.delete(car)
      if (car.z > 60 || car.phase === 'crashed' || car.phase === 'fall' || away >= far) continue
      far = away
      wary = spared.has(car)
      const cos = Math.cos(heading), sin = Math.sin(heading), dx = car.x + car.vx * swipeLead - x, dy = car.y + car.vy * swipeLead - y
      const ahead = dx * cos + dy * sin, aside = dy * cos - dx * sin, leaving = aside * (car.vy * cos - car.vx * sin) > 0
      aim = ahead > 0 && (ahead < inReach && Math.abs(aside) < reachWide || leaving && ahead < lastChance && Math.abs(aside) > reachWide && Math.abs(aside) < lastWide)
      const turned = heading - Math.atan2(car.y - y, car.x - x)
      cat.bearing = Math.atan2(Math.sin(turned), Math.cos(turned))
    }
    const ahead = Math.abs(cat.bearing) < readyWide && !wary
    if (cat.mood === 'play') {
      if (far < watchFrom) turn('watch')
    } else if (cat.mood === 'watch') {
      if (far > forgetAt) turn('play')
      else if (far < readyFrom && ahead && cat.since > .3) turn('ready')
    } else if (cat.mood === 'ready') {
      if (far > relaxAt || !ahead) turn('watch')
      else if (aim && cat.since >= catWarning || cat.since > tiresOf) turn('swipe')
    } else if (cat.since >= (cat.mood === 'swipe' ? swipeSeconds : washSeconds)) turn(cat.mood === 'swipe' ? 'wash' : 'play')
    const paw = cat.mood === 'swipe' && pawAt(cat.since)
    if (!paw) return
    for (const car of cars) {
      if (car.z > pawHigh || car.phase === 'crashed' || spared.has(car) || !catches(car, catSpots[cat.spot], paw)) continue
      spared.add(car)
      swat(car, heading)
    }
  }
  return { cat, step }
}
