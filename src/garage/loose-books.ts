// Thin books that lie on the road, on any track: a car shoves them along and hardly slows. The rule a driver can go by is their
// thickness: a book lower than a car's roof (`thinBook`) is loose, and one that is part of the track stands clearly higher.
import type { GarageCar, GarageTrack, GarageWorld } from './garage-physics.ts'

/** The thickest a loose book may be, and the thinnest one that stays where it is, in the game's units (545 to the metre). */
export const thinBook = 14.5, thickBook = 21

/** The loose books of a track: `Book.0`, `Book.1` and so on in its layout. */
export const isLooseBook = (name: string) => /^Books?\.\d/.test(name)

/** How much of what it lost a car gets back on shoving one. */
const gives = .97

/** Books are light: a car that shoves one keeps most of its speed. Call the result once a step, after the cars have moved. */
export function lightBooks(track: Pick<GarageTrack, 'loose'>, world?: Partial<Pick<GarageWorld, 'hits'>>) {
  const books = new Set(track.loose.map(item => item.name).filter(isLooseBook)), pace = new WeakMap<GarageCar, [number, number]>()
  /** How many knocks had been told by the last step. */
  let told = 0
  return (cars: readonly GarageCar[]) => {
    const hits = world?.hits ?? [], fresh = hits.slice(hits.length < told ? 0 : told).some(({ name }) => books.has(name))
    for (const car of cars) {
      const before = pace.get(car)
      if (fresh && before && (car.phase === 'surface' || car.phase === 'landed') && Math.hypot(car.vx, car.vy) < Math.hypot(...before) - 3) {
        car.vx += (before[0] - car.vx) * gives
        car.vy += (before[1] - car.vy) * gives
      }
      pace.set(car, [car.vx, car.vy])
    }
    told = hits.length
  }
}
