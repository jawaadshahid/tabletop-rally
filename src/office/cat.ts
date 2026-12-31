// The cat: where it plays, and what mood it is in. It plays with its yarn, looks up when a car comes near, gets ready, swipes
// once and then washes. A car it catches tumbles, as in any other crash, whether it is the paw that meets it, the leg behind it or
// the cat itself; the paw only comes as far as the middle of the road. How it moves is in cat-moves.ts, and its model comes from art/office/build_office_cat.py.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { knockOff } from '../garage/gym.ts'
import { planTumble, restingLift } from '../garage/tumble.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld } from '../garage/garage-physics.ts'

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
/** Where a cat is and which way it faces. In the race that is one of its spots; in the campaign it goes where it likes. */
export type CatPlace = { x: number; y: number; heading: number }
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
const shoulder = { ahead: .12, left: .045 }, legWide = .03 * m
const rump = -.17, chest = .13, girth = .085 * m, beside = .05 * m      // the cat itself: how far back and forward its middle runs, and how near counts as up against it
const swatSide = 250, swatAway = 70, swatForce = 950, swatHop = 200       // units/s along the road and off it, how hard it counts as a crash, and how fast it throws the car up

/** Where the paw is so far into a swipe, in metres ahead and to the left, or nothing while it is out of the way. */
export function pawAt(since: number) {
  const i = pawPath.findIndex(([at]) => at >= since)
  if (i < 1) return
  const [from, x, y] = pawPath[i - 1], [to, nextX, nextY] = pawPath[i], part = (since - from) / (to - from)
  return { ahead: x + (nextX - x) * part, left: y + (nextY - y) * part }
}

/** How far this car is from a spot so far ahead of the cat and to its left, in units. */
function gapTo(car: GarageCar, { x, y, heading }: CatPlace, forward: number, left: number) {
  const cos = Math.cos(heading), sin = Math.sin(heading), ahead = Math.cos(car.heading), aside = Math.sin(car.heading)
  const u = forward * m, v = -left * m, dx = x + u * cos - v * sin - car.x, dy = y + u * sin + v * cos - car.y
  return Math.hypot(Math.max(0, Math.abs(dx * ahead + dy * aside) - carHalfLength), Math.max(0, Math.abs(dy * ahead - dx * aside) - carHalfWidth))
}
/** The part of the cat's own middle that is nearest to this car, and how far off the car is from its fur. */
function besideIt(car: GarageCar, spot: CatPlace) {
  const along = ((car.x - spot.x) * Math.cos(spot.heading) + (car.y - spot.y) * Math.sin(spot.heading)) / m
  let gap = Infinity, at = 0
  for (const part of [Math.max(rump, Math.min(chest, along)), rump, (rump + chest) / 2, chest]) {
    const away = gapTo(car, spot, part, 0) - girth
    if (away < gap) [gap, at] = [away, part]
  }
  return { gap, at }
}
/** Does the paw, the leg all the way back to the shoulder, or the cat behind it touch this car? */
export function catches(car: GarageCar, spot: CatPlace, paw: { ahead: number; left: number }) {
  const backX = paw.ahead - .36, backY = paw.left - .02, long = Math.hypot(backX, backY)
  for (let back = 0; back <= foreleg; back += foreleg / 7) {
    if (gapTo(car, spot, paw.ahead - backX / long * back, paw.left - backY / long * back) < pawWide) return true
  }
  const elbow = { ahead: paw.ahead - backX / long * foreleg, left: paw.left - backY / long * foreleg }
  for (let k = 0; k <= 8; k++) {
    if (gapTo(car, spot, elbow.ahead + (shoulder.ahead - elbow.ahead) * k / 8, elbow.left + (shoulder.left - elbow.left) * k / 8) < legWide) return true
  }
  return besideIt(car, spot).gap < beside
}

/** Knocks a car over the way the paw goes: to the cat's right, and a little away from it. It then plays out, and comes back, like any crash. */
export function swat(car: GarageCar, heading: number) {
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

/** How far this car is from the cat's fur, in units: less than nothing once it is in it. */
export const furGap = (car: GarageCar, place: CatPlace) => besideIt(car, place).gap
/** Nobody drives through it. Gives back how hard the car ran into it, if it did. */
export function shoveOff(car: GarageCar, place: CatPlace) {
  const { gap, at } = besideIt(car, place)
  if (gap >= 0) return
  const struck = knockOff(car, { x: place.x + at * m * Math.cos(place.heading), y: place.y + at * m * Math.sin(place.heading), vx: 0, vy: 0, radius: girth })
  if (!struck) return
  car.x += struck.nx * Math.min(6, struck.depth)
  car.y += struck.ny * Math.min(6, struck.depth)
  return struck.knock
}

/** Is this far enough from every spot the cat may have to stand still there? */
export const catFree = ({ x, y, z }: { x: number; y: number; z: number }) => z > 60 || catSpots.every(spot => Math.hypot(x - spot.x, y - spot.y) > lastChance)

/** `bearing` is how far to its left the car it has seen is, in radians; `since` how long it has been in this mood. `only` keeps it in one spot. */
export function officeCat(only?: number, world: Pick<GarageWorld, 'hits'> = { hits: [] }) {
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
    let far = Infinity, aim = false, wary = false, close = false
    for (const car of cars) {
      const away = Math.hypot(car.x - x, car.y - y)
      if (away > forgetAt) spared.delete(car)
      if (car.z > 60 || car.phase === 'crashed' || car.phase === 'fall') continue
      const { gap } = besideIt(car, catSpots[cat.spot]), knock = shoveOff(car, catSpots[cat.spot])
      if (knock !== undefined) noteHit(world, 'Cat', knock, car)
      if (away >= far) continue
      far = away
      wary = spared.has(car)
      close = gap < beside
      const cos = Math.cos(heading), sin = Math.sin(heading), dx = car.x + car.vx * swipeLead - x, dy = car.y + car.vy * swipeLead - y
      const ahead = dx * cos + dy * sin, aside = dy * cos - dx * sin, leaving = aside * (car.vy * cos - car.vx * sin) > 0
      aim = close || ahead > 0 && (ahead < inReach && Math.abs(aside) < reachWide || leaving && ahead < lastChance && Math.abs(aside) > reachWide && Math.abs(aside) < lastWide)
      const turned = heading - Math.atan2(car.y - y, car.x - x)
      cat.bearing = Math.atan2(Math.sin(turned), Math.cos(turned))
    }
    const ahead = (Math.abs(cat.bearing) < readyWide || close) && !wary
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
      noteHit(world, 'Paw', 330, car)
      swat(car, heading)
    }
  }
  return { cat, step }
}
