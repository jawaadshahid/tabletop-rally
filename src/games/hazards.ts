// What gets in the way in the Games Room. art/games/build-games.mjs places it all. Most of it runs off one clock that repeats every
// `gamesCycle` seconds; only the dominoes and the loose bridge blocks wait for a car. All of that is in `clock`, a few plain
// numbers, so that a room's server decides it for everyone (games-motion.ts).
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { knockOff } from '../garage/gym.ts'
import type { GarageCar, GarageWorld } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number; z: number }
type Pad = Spot & { halfX: number; halfY: number }
export type GamesHazards = {
  /** Each ball's spots after the break, one `every` seconds; `sunk` ones end in a pocket. `aim` is the way the cue points, `back` where the ball return puts a car. `triangle` is the first ball in the wooden rack, `r` half the way from one to the next. */
  pool: { z: number; radius: number; every: number; balls: { sunk: boolean; path: [number, number][] }[]; aim: number; bed: Pad; back: Spot; triangle: { x: number; y: number; r: number } }
  jail: Spot & { half: number; high: number }
  /** Two side by side. */
  cards: Pad[]
  knight: { z: number; radius: number; high: number; square: number; squares: [number, number][] }
  buttons: (Spot & { radius: number; set: number })[]
  /** `heading` is the way each one falls. */
  dominoes: { trigger: Pad; half: number; high: number; thick: number; row: { x: number; y: number; heading: number }[] }
  puck: Spot & { radius: number; swing: number }
  /** Rows of blocks along x from x0. `loose` are the pairs of rows of which one half block is loose. */
  bridge: { x0: number; y0: number; y1: number; z: number; cell: number; loose: [number, number][] }
}
/** `toppled` is how long ago the dominoes were set off, `shaken` how long ago each loose block was first driven on; `seed` picks the blocks. */
export type GamesClock = { time: number; toppled: number; shaken: number[]; seed: number }

export const gamesCycle = 24
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }

// ---------------------------------------------------------------- where everything is at a moment
const breakEvery = 12, cueBack = 1.2, struck = 3, clearing = 10.6, racked = 11.2
/** The balls (nothing where one has gone down a pocket), how big they are drawn, and how far the cue is drawn back, 0 to 1. */
export function poolAt({ balls, every }: GamesHazards['pool'], time: number) {
  const t = time % breakEvery, fresh = t >= racked, since = fresh ? 0 : Math.max(0, t - struck)
  // They go out like lights at the end, and a new rack takes their place.
  const size = fresh ? smooth((t - racked) / .5) : 1 - smooth((t - clearing) / .5)
  const pull = t < struck - .1 ? smooth((t - cueBack) / (struck - cueBack - .4)) : 1 - clamp((t - struck + .1) / .1)
  return { size, pull, warning: t > cueBack && t < struck, rolling: t >= struck && t < clearing,
    balls: balls.map(({ path, sunk }) => {
      const at = since / every, i = Math.floor(at), last = path.length - 1
      if (i >= last) return sunk ? undefined : { x: path[last][0], y: path[last][1], vx: 0, vy: 0 }
      const [ax, ay] = path[i], [bx, by] = path[i + 1], moving = since > 0 ? 1 / every : 0
      return { x: ax + (bx - ax) * (at - i), y: ay + (by - ay) * (at - i), vx: (bx - ax) * moving, vy: (by - ay) * moving }
    }) }
}
const jailEvery = 8, jailWarn = 1.6, jailDrop = .16, jailStay = 1.2, jailRise = .5
/** How dark the shadow is on the corner, and how far up the cage is: 1 out of reach, 0 on the board. */
export function jailAt(time: number) {
  const t = time % jailEvery - 4
  return { shadow: t < 0 ? 0 : clamp(t / jailWarn) * (1 - clamp((t - jailWarn - jailDrop - jailStay) / jailRise)),
    up: t < jailWarn ? 1 : t < jailWarn + jailDrop ? 1 - (t - jailWarn) / jailDrop : smooth((t - jailWarn - jailDrop - jailStay) / jailRise) }
}
const cardsEvery = 4, flipping = .7
/** Which card is the good one, and how far they are through turning over (0 to 1; undefined while they lie still, and only then do they count). */
export function cardsAt(time: number) {
  const t = time % cardsEvery
  return { good: Math.floor(time / cardsEvery) % 2, turn: t > cardsEvery - flipping ? (t - cardsEvery + flipping) / flipping : undefined }
}
const knightEvery = 3, knightWarn = 1.1, knightJump = .45
/** The knight's spot, how high it is, and the square it goes to next once that has lit up. */
export function knightAt({ squares }: GamesHazards['knight'], time: number) {
  const n = Math.floor(time / knightEvery) % squares.length, t = time % knightEvery, from = squares[n], to = squares[(n + 1) % squares.length]
  const part = clamp((t - knightEvery + knightJump) / knightJump), s = smooth(part)
  return { x: from[0] + (to[0] - from[0]) * s, y: from[1] + (to[1] - from[1]) * s, up: 4 * part * (1 - part), next: t > knightEvery - knightJump - knightWarn ? to : undefined }
}
const buttonsEvery = 1.5, buttonsLit = .8, buttonsUp = .3
/** One set of buttons and then the other: whether it is lit, and how far up it stands. */
export function buttonAt(set: number, time: number) {
  const mine = Math.floor(time / buttonsEvery) % 2 === set, t = time % buttonsEvery
  return { lit: mine && t > .2, up: mine ? smooth((t - .2 - buttonsLit) / .06) * (1 - smooth((t - .2 - buttonsLit - buttonsUp) / .12)) : 0 }
}
const puckEvery = 2.4
export function puckAt({ x, y, swing }: GamesHazards['puck'], time: number) {
  const t = time % puckEvery / puckEvery, out = t < .5 ? 4 * t - 1 : 3 - 4 * t
  return { x, y: y + swing * out, vx: 0, vy: (t < .5 ? 4 : -4) * swing / puckEvery }
}
const toppleWait = .5, toppleNext = .085, toppleTime = .28, toppleLie = 2.6, toppleRise = .6
export const toppleAgain = 6.5
/** How far over domino `i` is: 0 standing, 1 flat; and whether it is on its way down. */
export function dominoAt(i: number, toppled: number) {
  const t = toppled - toppleWait - i * toppleNext, down = clamp(t / toppleTime)
  return { over: down * down * (1 - smooth((t - toppleTime - toppleLie) / toppleRise)), falling: t > 0 && t < toppleTime }
}
const blockShakes = .4, blockGone = 5, blockBack = .5
/** A loose block: shaking under a car, how far it has dropped (0 to 1), and whether it can be driven on. */
export function blockAt(shaken: number) {
  return { shaking: shaken < blockShakes, down: clamp((shaken - blockShakes) / .35) * (1 - smooth((shaken - blockGone) / blockBack)), holds: shaken < blockShakes || shaken >= blockGone + blockBack }
}
/** The loose block of each pair of rows, for this race: its row, and which half. */
export function looseBlocks({ loose }: GamesHazards['bridge'], seed: number) {
  let r = seed >>> 0
  const random = () => { r = Math.imul(r ^ r >>> 15, 2246822519) + 0x9e3779b9 >>> 0; r = Math.imul(r ^ r >>> 13, 3266489917) >>> 0; return r >>> 8 }
  let before: { row: number; half: number } | undefined
  return loose.map(pair => {
    const row = pair[random() % 2], half = random() % 2
    // Close behind the last one it is on the same side: nobody could swerve between two holes that near each other at speed.
    before = { row, half: before && Math.abs(before.row - row) < 4 ? before.half : half }
    return before
  })
}

// ---------------------------------------------------------------- what they do to cars
const ballKnock = 260, knightKnock = 170, puckKnock = 170      // units/s: the most each throws a car at
const puckOn = 190, puckTurn = .35               // units/s it leaves a car going on along the table, and how far it slews it round
const cardPush = 130, cardTop = 520, cardSlow = .6, cardHop = 130
const buttonHop = 185, buttonShove = 70
const fallShove = 170, fallHop = 90, lieDrag = 2.6, lieCrawl = 170
const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const on = (car: GarageCar, p: Pad) => Math.abs(car.x - p.x) < p.halfX && Math.abs(car.y - p.y) < p.halfY && Math.abs(car.z - p.z) < 8

/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again: nobody should be hit before they have moved. */
export function hazardFree(spec: GamesHazards, { x, y, z }: Spot) {
  const { pool, jail, cards, knight, buttons, dominoes, puck, bridge } = spec, body = 24
  const level = (at: { z: number }) => Math.abs(z - at.z) < 40, near = (px: number, py: number, reach: number) => Math.hypot(x - px, y - py) < reach + body
  const inside = (p: Pad) => level(p) && Math.abs(x - p.x) < p.halfX + body && Math.abs(y - p.y) < p.halfY + body
  if (level(pool) && pool.balls.some(({ path }) => path.some(([px, py]) => near(px, py, pool.radius)))) return false
  if (inside({ ...jail, halfX: jail.half, halfY: jail.half }) || cards.some(inside) || inside({ ...puck, halfX: puck.radius, halfY: puck.swing + puck.radius })) return false
  if (level(knight) && knight.squares.some(([px, py]) => near(px, py, knight.radius)) || buttons.some(b => level(b) && near(b.x, b.y, b.radius + 8))) return false
  if (level(bridge) && y > bridge.y0 - body && y < bridge.y1 + body && bridge.loose.flat().some(row => Math.abs(x - bridge.x0 - (row + .5) * bridge.cell) < bridge.cell / 2 + body)) return false
  return z > 40 || !dominoes.row.some(d => {
    const cos = Math.cos(d.heading), sin = Math.sin(d.heading), dx = x - d.x, dy = y - d.y, out = dx * cos + dy * sin
    return out > -body && out < dominoes.high + body && Math.abs(dy * cos - dx * sin) < dominoes.half + body
  })
}

/** `world` is the track's own: loose blocks and fallen dominoes become something to drive on, the cage and the standing dominoes something to hit. */
export function gamesHazards(spec: GamesHazards, world: GarageWorld, seed = 1) {
  const clock: GamesClock = { time: 0, toppled: toppleAgain, shaken: spec.bridge.loose.map(() => 99), seed }
  const blocks = () => looseBlocks(spec.bridge, clock.seed)
  /** Cards, buttons and falling dominoes count once each time: which of them each car has just had. */
  const had = new WeakMap<GarageCar, Map<string, number>>()
  const { bridge, jail, dominoes, knight, pool, puck } = spec
  const ground = world.support, solids = world.solidsNear
  const looseRows = new Set(bridge.loose.flat()), middle = (bridge.y0 + bridge.y1) / 2
  /** Which block of the rows the game lays is at this spot. */
  const blockUnder = (x: number, y: number) => {
    const row = Math.floor((x - bridge.x0) / bridge.cell)
    return looseRows.has(row) && y >= bridge.y0 && y <= bridge.y1 ? { row, half: y < middle ? 0 : 1 } : undefined
  }
  const isLoose = (at: { row: number; half: number }) => blocks().findIndex(b => b.row === at.row && b.half === at.half)
  world.support = (x, y, z, reach = 6) => {
    const under = ground(x, y, z, reach), low = under?.height ?? -Infinity
    const flat = (height: number, kind: string) => ({ height, gx: 0, gy: 0, kind, grip: 1, noRecover: true })
    if (bridge.z <= z + reach && bridge.z > low) {
      const block = blockUnder(x, y), i = block ? isLoose(block) : -1
      if (block && (i < 0 || blockAt(clock.shaken[i]).holds)) return flat(bridge.z, 'bridge')
    }
    if (clock.toppled < toppleAgain && dominoes.thick <= z + reach && low < dominoes.thick) {
      if (lyingAt(x, y)) return flat(dominoes.thick, 'bench')
    }
    return under
  }
  /** Is there a domino lying here? */
  function lyingAt(x: number, y: number) {
    return dominoes.row.some((d, i) => {
      const cos = Math.cos(d.heading), sin = Math.sin(d.heading), dx = x - d.x, dy = y - d.y, out = dx * cos + dy * sin
      return out > 0 && out < dominoes.high && Math.abs(dy * cos - dx * sin) < dominoes.half && dominoAt(i, clock.toppled).over > .97
    })
  }
  type Solid = ReturnType<typeof solids>[number]
  const box = (name: string, x: number, y: number, halfX: number, halfY: number, heading: number, z0: number, z1: number): Solid =>
    ({ name, x, y, halfX, halfY, cos: Math.cos(heading), sin: Math.sin(heading), z0, z1 })
  const cage = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => box('Jail', jail.x + x * jail.half, jail.y + y * jail.half, x ? 3 : jail.half, y ? 3 : jail.half, 0, jail.z, jail.z + jail.high))
  const standing = dominoes.row.map(d => box('Domino', d.x - 4 * Math.cos(d.heading), d.y - 4 * Math.sin(d.heading), 4, dominoes.half, d.heading, 0, dominoes.high))
  const [first, last] = [dominoes.row[0], dominoes.row.at(-1)!]
  world.solidsNear = (x, y) => {
    const near = solids(x, y)
    if (Math.hypot(x - jail.x, y - jail.y) < 160) {
      const lift = jailAt(clock.time).up * 90
      if (lift < 14) return [...near, ...cage.map(wall => ({ ...wall, z0: jail.z + lift, z1: jail.z + lift + jail.high }))]
    }
    if (Math.min(Math.hypot(x - first.x, y - first.y), Math.hypot(x - last.x, y - last.y)) < 420) return [...near, ...standing.filter((_, i) => dominoAt(i, clock.toppled).over < .05)]
    return near
  }

  /** Has this car not had this one within the last second or so? Notes it down if so. */
  function once(car: GarageCar, what: string, again = 1.2) {
    const mine = had.get(car) ?? new Map<string, number>()
    had.set(car, mine)
    if ((mine.get(what) ?? 0) > 0) return false
    mine.set(what, again)
    return true
  }
  /** The puck flicks a car aside and on its way, and then leaves it alone: there is little grip here to get out of its path with. */
  function flick(car: GarageCar, disc: ReturnType<typeof puckAt>) {
    const dx = car.x - disc.x, dy = car.y - disc.y, cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    const near = Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - carHalfLength), Math.max(0, Math.abs(dy * cos - dx * sin) - carHalfWidth))
    if (near >= puck.radius || !once(car, 'puck', 1.4)) return
    clearDrift(car)
    car.vx = Math.max(puckOn, car.vx * .6)
    car.vy = Math.sign(disc.vy) * puckKnock
    car.heading += Math.sign(disc.vy) * puckTurn
  }
  function step(cars: GarageCar[]) {
    clock.time = (clock.time + fixedStep) % gamesCycle
    clock.toppled = Math.min(toppleAgain, clock.toppled + fixedStep)
    clock.shaken.forEach((t, i) => { clock.shaken[i] = Math.min(99, t + fixedStep) })
    const { time } = clock, table = poolAt(pool, time), horse = knightAt(knight, time), disc = puckAt(puck, time), cards = cardsAt(time)
    for (const car of cars) {
      const mine = had.get(car)
      if (mine) for (const [what, left] of mine) mine.set(what, left - fixedStep)
      if (car.phase === 'crashed') continue
      if (Math.abs(car.z - pool.z) < 2 * pool.radius && table.size > .9) for (const ball of table.balls) if (ball) shove(car, { ...ball, radius: pool.radius }, ballKnock)
      if (Math.abs(car.z - knight.z) < 20 && horse.up < .3) shove(car, { ...horse, vx: 0, vy: 0, radius: knight.radius }, knightKnock)
      if (Math.abs(car.z - puck.z) < 20) flick(car, disc)
      if (!onGround(car)) continue
      const speed = Math.hypot(car.vx, car.vy), forward = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
      for (const [i, card] of spec.cards.entries()) {
        if (cards.turn !== undefined || !on(car, card) || !once(car, 'card')) continue
        if (i === cards.good) {
          const faster = Math.max(speed, Math.min(cardTop, speed + cardPush)) / Math.max(1, speed)
          car.vx *= faster
          car.vy *= faster
          car.charge = 1
        } else {
          car.vx *= cardSlow
          car.vy *= cardSlow
          hop(car, cardHop)
        }
      }
      for (const [i, button] of spec.buttons.entries()) {
        if (Math.abs(car.z - button.z) > 6 || Math.hypot(car.x - button.x, car.y - button.y) > button.radius + 8 || buttonAt(button.set, time).up < .3 || !once(car, 'button' + i)) continue
        // Up, and a little towards the other side: never back the way it came.
        car.vx += (button.set ? -1 : 1) * buttonShove
        hop(car, buttonHop)
      }
      if (clock.toppled >= toppleAgain && forward > 60 && on(car, dominoes.trigger)) clock.toppled = 0
      if (clock.toppled < toppleAgain && car.z < 14) {
        for (const [i, d] of dominoes.row.entries()) {
          if (!dominoAt(i, clock.toppled).falling) continue
          const cos = Math.cos(d.heading), sin = Math.sin(d.heading), dx = car.x - d.x, dy = car.y - d.y, out = dx * cos + dy * sin
          if (out < 0 || out > dominoes.high || Math.abs(dy * cos - dx * sin) > dominoes.half + 14 || !once(car, 'domino', 3)) continue
          car.vx += cos * fallShove
          car.vy += sin * fallShove
          hop(car, fallHop)
        }
        if (car.phase !== 'jump' && speed > lieCrawl && lyingAt(car.x, car.y)) {
          const keep = Math.exp(-lieDrag * fixedStep)
          car.vx *= keep
          car.vy *= keep
        }
      }
      const block = blockUnder(car.x, car.y), i = block && Math.abs(car.z - bridge.z) < 4 ? isLoose(block) : -1
      if (i >= 0 && clock.shaken[i] >= blockGone + blockBack) clock.shaken[i] = 0
    }
  }
  return { clock, step, blocks }
}

function hop(car: GarageCar, speed: number) {
  clearDrift(car)
  Object.assign(car, { phase: 'jump', vz: speed, pitchAtTakeoff: car.pitch, airborneFor: 0, peak: car.z, launchKind: 'floor' })
}
/** Something round that will not stop for a car: it knocks the car, no harder than `most`, and moves it out of the way. */
function shove(car: GarageCar, thing: Parameters<typeof knockOff>[1], most: number) {
  const speed = Math.hypot(thing.vx, thing.vy), share = speed > most ? most / speed : 1
  const struck = knockOff(car, { ...thing, vx: thing.vx * share, vy: thing.vy * share })
  if (!struck) return
  const aside = Math.min(6, struck.depth)
  car.x += struck.nx * aside
  car.y += struck.ny * aside
}
