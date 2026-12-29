// What the Supermarket's hazards sound like, off the same clock that draws them, so that each warning is heard as well as seen.
import type { hazardSounds, hazardVoices } from '../audio.ts'
import { beltAt, lidAt, lidPlace, mistAt, orangesAt, trolleyAt } from './hazards.ts'
import type { SupermarketClock, SupermarketHazards } from './hazards.ts'

type Sound = ReturnType<typeof hazardSounds>
type Point = { x: number; y: number }
type Driven = Point & { z: number; phase: string }

/** Call every frame, with each car in its own place. */
export function supermarketSounds(spec: SupermarketHazards, sound: Sound, { knock, hold }: ReturnType<typeof hazardVoices>) {
  const { trolley, oranges, lids, belt, scanner, mist, cold } = spec
  const door = { x: (cold.x0 + cold.x1) / 2, y: cold.y }, way = { x: trolley.x, y: trolley.y1 }
  return ({ time, lids: [which] }: SupermarketClock, view: Point, cars: (Driven | undefined)[]) => {
    /** On and off again this often, for what clicks, rattles or whirs. */
    const every = (seconds: number) => time % seconds < seconds / 2

    // The trolley rattles the faster it rolls, its bad wheel squeaks once a turn, and it clanks into the kerb at the front.
    const cart = trolleyAt(trolley, time), speed = Math.hypot(cart.vx, cart.vy)
    hold('trolley', Math.min(.3, speed / 900), view, cart, 2300)
    sound('trolley squeak', cart.wheel > .3 && speed > 60, view, cart, 2900, 3500, .07)
    knock('trolley kerb', cart.y > trolley.y1 - 6, view, cart, 'tin', .8)

    // The pile of oranges shifts, and each one thumps down off the rack.
    const volley = orangesAt(oranges, time)
    sound('oranges shift', volley.warn > .1 && every(.24), view, { x: oranges.x0, y: oranges.lanes[1] }, 420, 300, .06, true)
    volley.rolling.forEach((orange, i) => knock('orange ' + i, !!orange && orange.z <= oranges.z + 1, view, orange ?? way, 'wood', .7, 1.4))

    // A lid rattles in its runners, and rumbles open; the cold hisses out.
    const turn = lidAt(time), lid = lidPlace(lids, Math.max(0, which))
    sound('lid rattle', which >= 0 && turn.warn > .1 && turn.warn < 1 && every(.14), view, lid, 760, 520, .05)
    sound('lid slide', which >= 0 && turn.open > .05 && turn.open < .95, view, lid, 900, 420, .3, true)
    knock('lid stop', which >= 0 && turn.open >= .99, view, lid, 'glass', .6)
    hold('freezers', .05, view, door, 420, 'buzz')

    // The belt hums, and the scanner beeps: for the shopping, and for any car that goes over its glass.
    const run = beltAt(belt, time)
    hold('belt', .1, view, belt, 480, 'buzz')
    const scanned = run.items.some(item => item.beeps) || cars.some(car => !!car && car.phase !== 'crashed' && Math.abs(car.z - scanner.z) < 12 && Math.abs(car.x - scanner.x) < scanner.halfX && Math.abs(car.y - scanner.y) < scanner.halfY)
    sound('scanner beep', scanned, view, scanner, 1980, 1980, .11)

    // The sprays tick before they come on, and hiss while they do.
    const sprays = mistAt(time)
    sound('spray tick', sprays.warn > 0 && every(.2), view, mist, 3100, 3100, .03)
    hold('spray', .2 * sprays.on, view, mist, 6400)

    // Now and then, the chime before an announcement that nobody makes.
    const chime = time % 24
    sound('chime high', chime >= 11 && chime < 11.5, view, view, 659.3, 659.3, .6)
    sound('chime low', chime >= 11.55 && chime < 12, view, view, 523.3, 523.3, .8)
  }
}
