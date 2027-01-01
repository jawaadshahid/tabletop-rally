// The Games Room in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { lightBooks } from '../src/garage/loose-books.ts'
import { ballReturn, games } from '../src/games/games-course.ts'
import { gamesHazards, hazardFree, toppleAgain } from '../src/games/hazards.ts'
import { packGames, packPool } from '../src/games/games-motion.ts'
import type { GamesClock } from '../src/games/hazards.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { trackRace } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4
/** Units of road before the bridge's first loose block. */
const seesAhead = 500

/** The campaign's games of air hockey and pool: where the puck and the balls are, in place of the ones that run by themselves. */
export type HockeyMatch = Pick<GamesClock, 'puck' | 'pool'>
/** On the air a car hardly steers, which is no way to play a match. */
const matchTrack = { ...games.track, surfaces: games.track.surfaces.map(surface => surface.kind === 'oil' ? { ...surface, grip: .95 } : surface) }

/** `seed` picks which of the bridge's blocks are loose: others each race, the same for everyone in it. */
export const gamesRace = (seed = Math.floor(Math.random() * 1e9), match?: HockeyMatch) => trackRace(match ? matchTrack : games.track, ({ world, props, course }) => {
  const hazards = gamesHazards(games.hazards, world, seed, props)
  const shove = lightBooks(games.track, world)
  // No round starts on the bridge's loose stretch or so close to it that nobody could see which blocks are bare.
  const { bridge } = games.hazards, rows = bridge.loose.flat(), across = (bridge.y0 + bridge.y1) / 2
  const [on, off] = [Math.max(...rows) + 1, Math.min(...rows)].map(row => course.locate(bridge.x0 + row * bridge.cell, across, bridge.z).sample), [one, two] = course.points, before = seesAhead / Math.hypot(two.x - one.x, two.y - one.y)
  let left = 0
  // The chalk is put away before a game of pool: from the outset, if the game is known of by then.
  const putAway = () => { for (const prop of props) if (prop.name.startsWith('Chalk')) prop.fallen = true }
  if (match?.pool) putAway()
  return {
    step(cars, busy) {
      shove(cars)
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (match) {
        Object.assign(hazards.clock, { puck: match.puck, pool: match.pool })
        if (match.pool) putAway()
      }
      if (left) hazards.step(cars)
    },
    driver(session) {
      // Everyone joins again for each round, and finds the bridge whole and the dominoes up.
      hazards.clock.shaken.fill(99)
      hazards.clock.toppled = toppleAgain
      const unstick = officeUnstick(session), sink = ballReturn(session)
      return {
        step(controls) {
          sink()
          unstick.step(controls)
        },
      }
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      if (spot.sample > on - before && spot.sample < off) return false
      return spot.score < games.edges[Math.floor(spot.sample)] - 12 && hazardFree(games.hazards, car)
    },
    get moving() { return left > 0 },
    state: () => ({ games: packGames(hazards.clock), ...match?.puck && { puck: [match.puck.x, match.puck.y] }, ...match?.pool && { pool: packPool(match.pool) } }),
  }
}, sample => games.edges[sample])
