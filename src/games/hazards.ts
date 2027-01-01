// What gets in the way in the Games Room. art/games/build-games.mjs places it all. Most of it runs off one clock that repeats every
// `gamesCycle` seconds; only the dominoes and the loose bridge blocks wait for a car. All of that is in `clock`, a few plain
// numbers, so that a room's server decides it for everyone (games-motion.ts).
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { knockOff } from '../garage/gym.ts'
import { boxOverlap, carBody, noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld, LooseProp } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number; z: number }
type Pad = Spot & { halfX: number; halfY: number }
export type GamesHazards = {
  /** Each ball's spots after the break, one `every` seconds; `sunk` ones end in a pocket. `aim` is the way the cue points, `back` where the ball return puts a car. */
  pool: { z: number; radius: number; every: number; balls: { sunk: boolean; path: [number, number][] }[]; aim: number; bed: Pad; back: Spot }
  /** Somebody keeps throwing two dice across the corner of the property game: each lands at `from` and rolls to `to`. One throw after another, round and round. `half` is half a die's side. */
  dice: { z: number; half: number; throws: { from: [number, number]; to: [number, number] }[][] }
  /** A spinning top on the first chessboard. It wanders in loops `loop` wide round a ring `sweep` from the middle. */
  top: Spot & { radius: number; high: number; sweep: number; loop: number }
  /** In the order they are played; `set` is the side, and the player, each belongs to. */
  buttons: (Spot & { radius: number; set: number })[]
  /** `heading` is the way each one falls. */
  dominoes: { trigger: Pad; half: number; high: number; thick: number; row: { x: number; y: number; heading: number }[] }
  /** The air hockey table, `halfX` by `halfY`, and how far its puck gets from the middle. */
  puck: Spot & { radius: number; swingX: number; swingY: number; halfX: number; halfY: number }
  /** Rows of blocks along x from x0. `loose` are the pairs of rows of which one half block is loose. */
  bridge: { x0: number; y0: number; y1: number; z: number; cell: number; loose: [number, number][] }
}
/** `toppled` is how long ago the dominoes were set off, `shaken` how long ago each loose block was first driven on; `seed` picks the blocks. */
export type GamesClock = { time: number; toppled: number; shaken: number[]; seed: number
  /** In the campaign's match the puck is wherever the players have knocked it, and leaves cars to them. */
  puck?: { x: number; y: number }
  /** And so are the pool balls, in the order of the break, with the cue behind whichever way it points. */
  pool?: PoolNow }
export type PoolNow = { cue: { x: number; y: number; heading: number; pull: number; shown: boolean }; balls: ({ x: number; y: number; vx: number; vy: number } | undefined)[] }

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
/** The same for the campaign's game, when there is one. */
export const poolNow = (spec: GamesHazards['pool'], { time, pool }: GamesClock): ReturnType<typeof poolAt> =>
  pool ? { size: 1, pull: pool.cue.pull, warning: false, rolling: true, balls: pool.balls } : poolAt(spec, time)
const diceEvery = 8, diceShake = .6, diceThrow = 2.4, diceFall = .26, diceRoll = 1.15, diceLift = 5.4, diceGone = 5.8
export type Die = { x: number; y: number; vx: number; vy: number; /** 0 on the board, 1 up in the cup. */ up: number; /** Still in the cup, out of sight. */ held: boolean; /** How far it has tumbled, in quarter turns, and the way it rolls. */ turns: number; way: number; solid: boolean }
/** The two dice: shaken in their cup over the board (`shaking`), thrown, lying where they stopped for a moment, and picked up again. None while the hand is away.
 *  The cup comes down into sight, tips (`tip`, 0 to 1) towards `way`, and goes again. */
export function diceAt({ throws, half }: GamesHazards['dice'], time: number): { shaking: boolean; landed: boolean; dice: Die[]; cup?: { x: number; y: number; up: number; tip: number; way: number } } {
  const n = Math.floor(time / diceEvery) % throws.length, t = time % diceEvery
  const since = t - diceThrow, rolled = clamp((since - diceFall) / diceRoll), hand = (k: 0 | 1) => throws[n].reduce((sum, { from, to }) => sum + from[k] - (to[k] - from[k]) * .35, 0) / throws[n].length
  // The cup reaches in over the edge of the table from where the thrower sits, and goes back the same way.
  const [first] = throws[n], way = Math.atan2(first.to[1] - first.from[1], first.to[0] - first.from[0]), away = 560 * (1 - smooth(t / diceShake) + smooth((since - .45) / .6))
  const cup = since > 1.1 ? undefined : { x: hand(0) - Math.cos(way) * away, y: hand(1) - Math.sin(way) * away, up: 1 + .25 * smooth((since - .45) / .6), tip: smooth((since + .12) / .2), way }
  if (t < diceShake || t >= diceGone) return { shaking: false, landed: false, dice: [], cup }
  return { shaking: since < 0, landed: since >= diceFall && since < diceFall + .12, cup, dice: throws[n].map(({ from, to }, i) => {
    const dx = to[0] - from[0], dy = to[1] - from[1], all = Math.max(2, Math.round(Math.hypot(dx, dy) / (half * Math.PI / 2))), way = Math.atan2(dy, dx)
    // In the hand it hangs back from where it will land, and comes down along the throw.
    if (since < diceFall) {
      const fall = clamp(since / diceFall), back = .35 * (1 - fall)
      return { x: from[0] - dx * back, y: from[1] - dy * back, vx: 0, vy: 0, up: 1 - fall * fall, held: since < 0, turns: -3 * (1 - fall), way, solid: false }
    }
    // Rolling it slows evenly to a stop, with two little bounces on the way. It always ends flat on a face: a whole number of quarter turns.
    if (rolled < 1) {
      const gone = 1 - (1 - rolled) * (1 - rolled), speed = 2 * (1 - rolled) / diceRoll
      return { x: from[0] + dx * gone, y: from[1] + dy * gone, vx: dx * speed, vy: dy * speed, up: Math.abs(Math.sin(rolled * Math.PI * 2.5)) * (1 - rolled) * (1 - rolled) * .1, held: false, turns: all * gone, way, solid: true }
    }
    const up = smooth((t - diceLift) / (diceGone - diceLift))
    return { x: to[0], y: to[1], vx: 0, vy: 0, up, held: false, turns: all, way, solid: up < .04 }
  }) }
}
const topRound = 12, topLoops = 5
/** The top: where it is, how fast it drifts, and the way it leans (as a turn round the room). */
export function topAt({ x, y, sweep, loop }: GamesHazards['top'], time: number) {
  const rate = 2 * Math.PI / topRound, a = time * rate, b = -a * topLoops
  return { x: x + sweep * Math.cos(a) + loop * Math.cos(b), y: y + sweep * Math.sin(a) + loop * Math.sin(b),
    vx: -sweep * Math.sin(a) * rate + loop * Math.sin(b) * rate * topLoops, vy: sweep * Math.cos(a) * rate - loop * Math.cos(b) * rate * topLoops, lean: b }
}
const buttonsEvery = 1.5, buttonLit = .2, handOver = .45, handPress = .72, handLets = 1, buttonUp = .3
/** Two people play the arcade controller, one at each side: its buttons light up in turn, one side and then the other, and whoever's it is reaches in and slaps it down.
 *  Let go, it springs back up, and a car on it is thrown. `up` is how far it stands: -1 pressed in, 0 at rest, 1 sprung. */
export function buttonAt(i: number, time: number) {
  const mine = Math.floor(time / buttonsEvery) % 4 === i, t = time % buttonsEvery - handLets
  if (!mine) return { lit: false, up: 0, pressed: false }
  const pressed = t >= handPress + .06 - handLets && t < 0
  return { lit: t > buttonLit - handLets && t < buttonUp, up: t < 0 ? -smooth((t + handLets - handPress) / .08) : 2 * smooth(t / .06) - 1 - smooth((t - buttonUp) / .12), pressed }
}
/** The hand of the player at side `set`: where its fingertips are (`reach` 0 waits beside the controller, 1 is over the button), and how `high` over it, 0 to 1. */
export function playerAt(buttons: GamesHazards['buttons'], set: number, time: number) {
  const round = 4 * buttonsEvery, own = (time - set * buttonsEvery + round) % round, half = round / 2, turn = own < half ? 0 : 1, t = own % half
  const now = buttons[set + 2 * turn], next = buttons[set + 2 * (1 - turn)], over = smooth((t - buttonsEvery) / 1.1)
  return { x: now.x + (next.x - now.x) * over, y: now.y + (next.y - now.y) * over, z: now.z,
    reach: smooth(t / handOver) - smooth((t - handLets - .05) / .4), high: 1 - smooth((t - handPress) / .08) + smooth((t - handLets) / .12) }
}
/** The campaign's match has a smaller puck than the one that runs loose: this much of its size. */
export const matchPuck = .8
const puckLong = 6, puckWide = 24 / 7          // seconds there and back, along the table and across it: together they come round every 24
/** Back and forth at one speed between -1 and 1, and whether it has just turned round. */
function between(time: number, every: number, ahead = 0) {
  const t = (time / every + ahead) % 1
  return { at: t < .5 ? 4 * t - 1 : 3 - 4 * t, way: t < .5 ? 1 : -1, turned: t % .5 * every < .1 }
}
/** The puck, loose on the air: it runs straight until it meets a side or an end, and comes off as a ball does off a cushion. */
export function puckAt({ x, y, swingX, swingY }: GamesHazards['puck'], time: number) {
  const along = between(time, puckLong), across = between(time, puckWide, .17)
  return { x: x + swingX * along.at, y: y + swingY * across.at, vx: along.way * 4 * swingX / puckLong, vy: across.way * 4 * swingY / puckWide, bounced: along.turned || across.turned }
}
/** Is this over the air hockey table's holes? */
export const onAir = ({ x, y, z, halfX, halfY }: GamesHazards['puck'], at: { x: number; y: number; z: number }) =>
  Math.abs(at.x - x) < halfX && Math.abs(at.y - y) < halfY && Math.abs(at.z - z) < 8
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
/** What meeting one costs a car, as a share of its speed, and how fast it skids off, as shares of the car's: ahead and to the side. */
const lightCost: Record<string, number> = { Chalk: .06, House: .1, Hotel: .14 }, lightAhead = 1.15, lightAside = .75
const ballKnock = 260, diceKnock = 210, topKnock = 150, topFlick = 120, puckKnock = 170      // units/s: the most each throws a car at
const puckOn = 190, puckTurn = .35               // units/s it leaves a car going on along the table, and how far it slews it round
const airGlide = 1.2, airSway = 60, airFast = 420   // how much of the drag the air takes away (1/s), how hard its jets push (units/s²), and the speed from which it no longer helps
const buttonHop = 185, buttonShove = 70, handKnock = 90, handWide = 16
const fallShove = 170, fallHop = 90, lieDrag = 2.6, lieCrawl = 170
const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const on = (car: GarageCar, p: Pad) => Math.abs(car.x - p.x) < p.halfX && Math.abs(car.y - p.y) < p.halfY && Math.abs(car.z - p.z) < 8

/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again: nobody should be hit before they have moved. */
export function hazardFree(spec: GamesHazards, { x, y, z }: Spot) {
  const { pool, dice, top, buttons, dominoes, puck, bridge } = spec, body = 24
  const level = (at: { z: number }) => Math.abs(z - at.z) < 40, near = (px: number, py: number, reach: number) => Math.hypot(x - px, y - py) < reach + body
  const inside = (p: Pad) => level(p) && Math.abs(x - p.x) < p.halfX + body && Math.abs(y - p.y) < p.halfY + body
  if (level(pool) && pool.balls.some(({ path }) => path.some(([px, py]) => near(px, py, pool.radius)))) return false
  if (inside(puck)) return false
  // Anywhere along a throw of the dice, and anywhere the top gets to.
  if (level(dice) && dice.throws.flat().some(({ from, to }) => Array.from({ length: 9 }, (_, i) => i / 8).some(part => near(from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part, dice.half * 1.5)))) return false
  if (level(top) && near(top.x, top.y, top.sweep + top.loop + top.radius) || buttons.some(b => level(b) && near(b.x, b.y, b.radius + 8))) return false
  if (level(bridge) && y > bridge.y0 - body && y < bridge.y1 + body && bridge.loose.flat().some(row => Math.abs(x - bridge.x0 - (row + .5) * bridge.cell) < bridge.cell / 2 + body)) return false
  return z > 40 || !dominoes.row.some(d => {
    const cos = Math.cos(d.heading), sin = Math.sin(d.heading), dx = x - d.x, dy = y - d.y, out = dx * cos + dy * sin
    return out > -body && out < dominoes.high + body && Math.abs(dy * cos - dx * sin) < dominoes.half + body
  })
}

/** `world` is the track's own: loose blocks and fallen dominoes become something to drive on, the standing dominoes something to hit. */
export function gamesHazards(spec: GamesHazards, world: GarageWorld, seed = 1, loose: LooseProp[] = []) {
  const clock: GamesClock = { time: 0, toppled: toppleAgain, shaken: spec.bridge.loose.map(() => 99), seed }
  const blocks = () => looseBlocks(spec.bridge, clock.seed)
  /** Buttons and falling dominoes count once each time: which of them each car has just had. */
  const had = new WeakMap<GarageCar, Map<string, number>>()
  const { bridge, dice, dominoes, top, pool, puck } = spec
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
  const standing = dominoes.row.map(d => box('Domino', d.x - 4 * Math.cos(d.heading), d.y - 4 * Math.sin(d.heading), 4, dominoes.half, d.heading, 0, dominoes.high))
  const [first, last] = [dominoes.row[0], dominoes.row.at(-1)!]
  world.solidsNear = (x, y) => {
    const near = solids(x, y)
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
  /** Chalk and the little houses weigh next to nothing. The Garage Shed's loose things take most of a car's speed; here, when a car first meets
   *  one, it gets back all but a little of that, and the thing skids off ahead and to the side it was hit on. */
  const light = loose.flatMap(item => { const cost = lightCost[item.name.split('.')[0]]; return cost ? [{ item, cost }] : [] })
  const before = new WeakMap<GarageCar, { x: number; y: number; vx: number; vy: number }>()
  function brushAside(car: GarageCar) {
    const was = before.get(car), speed = was ? Math.hypot(was.vx, was.vy) : 0
    if (!was || speed < 40 || Math.hypot(car.x - was.x, car.y - was.y) > 20 || speed - Math.hypot(car.vx, car.vy) < 9) return
    const body = carBody(car)
    body.halfX += 2
    body.halfY += 2
    const hit = light.find(({ item }) => !item.fallen && Math.abs(item.x - car.x) < 60 && Math.abs(item.y - car.y) < 60 && boxOverlap(body, item))
    if (!hit || !once(car, hit.item.name)) return
    const { item, cost } = hit, side = was.vx * (item.y - car.y) - was.vy * (item.x - car.x) < 0 ? -1 : 1
    car.vx = was.vx * (1 - cost)
    car.vy = was.vy * (1 - cost)
    item.vx = was.vx * lightAhead - was.vy * lightAside * side
    item.vy = was.vy * lightAhead + was.vx * lightAside * side
  }
  /** Held up by the air: hardly anything slows a car, and the jets push it gently one way and then the other. */
  function float(car: GarageCar, time: number) {
    const glide = Math.hypot(car.vx, car.vy) < airFast ? Math.exp(airGlide * fixedStep) : 1
    car.vx = car.vx * glide + airSway * .4 * Math.sin(time * Math.PI / 2 + car.y * .02) * fixedStep
    car.vy = car.vy * glide + airSway * Math.sin(time * Math.PI * 2 / 3 + car.x * .012) * fixedStep
  }
  /** The puck flicks a car aside and on its way, and then leaves it alone: there is little grip here to get out of its path with. */
  function flick(car: GarageCar, disc: ReturnType<typeof puckAt>) {
    const dx = car.x - disc.x, dy = car.y - disc.y, cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    const near = Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - carHalfLength), Math.max(0, Math.abs(dy * cos - dx * sin) - carHalfWidth))
    if (near >= puck.radius || !once(car, 'puck', 1.4)) return
    noteHit(world, 'Puck', 220, car)
    clearDrift(car)
    car.vx = Math.max(puckOn, car.vx * .6)
    // Away from it, or the way it is going if it came from straight ahead.
    const side = Math.sign(Math.abs(dy) > 6 ? dy : disc.vy)
    car.vy = side * puckKnock
    car.heading += side * puckTurn
  }
  function step(cars: GarageCar[]) {
    clock.time = (clock.time + fixedStep) % gamesCycle
    clock.toppled = Math.min(toppleAgain, clock.toppled + fixedStep)
    clock.shaken.forEach((t, i) => { clock.shaken[i] = Math.min(99, t + fixedStep) })
    const { time } = clock, table = poolNow(pool, clock), thrown = diceAt(dice, time), spinning = topAt(top, time), disc = puckAt(puck, time)
    // A ball that meets a cube of chalk sends it off.
    if (table.rolling && !clock.pool) for (const { item } of light) if (!item.fallen && Math.abs(item.z0 - pool.z) < 4) for (const ball of table.balls) {
      if (!ball || !(ball.vx || ball.vy) || Math.hypot(item.x - ball.x, item.y - ball.y) > pool.radius + item.halfX) continue
      const dx = item.x - ball.x, dy = item.y - ball.y, away = Math.hypot(dx, dy) || 1, push = Math.hypot(ball.vx, ball.vy) * 1.1
      item.vx = dx / away * push
      item.vy = dy / away * push
    }
    for (const car of cars) {
      const mine = had.get(car)
      if (mine) for (const [what, left] of mine) mine.set(what, left - fixedStep)
      if (car.phase === 'crashed') { before.delete(car); continue }
      brushAside(car)
      if (!clock.pool && Math.abs(car.z - pool.z) < 2 * pool.radius && table.size > .9) for (const ball of table.balls) if (ball) noteHit(world, 'Ball', shove(car, { ...ball, radius: pool.radius }, ballKnock)?.knock ?? 0, car)
      if (Math.abs(car.z - dice.z) < 20) for (const die of thrown.dice) if (die.solid) noteHit(world, 'Die', shove(car, { ...die, radius: dice.half * 1.2 }, diceKnock)?.knock ?? 0, car)
      // The top throws a car off the way it is spinning, as well as away from itself.
      if (Math.abs(car.z - top.z) < 20) {
        const struck = shove(car, { ...spinning, radius: top.radius }, topKnock)
        noteHit(world, 'Top', struck?.knock ?? 0, car)
        if (struck && once(car, 'top', .6)) { car.vx -= struck.ny * topFlick; car.vy += struck.nx * topFlick }
      }
      if (!clock.puck && Math.abs(car.z - puck.z) < 20) flick(car, disc)
      // A hand holding a button down is in the way of a car, for the moment it is there.
      for (const [i, { x, y, z }] of spec.buttons.entries()) if (Math.abs(car.z - z) < 12 && buttonAt(i, time).pressed) noteHit(world, 'Hand', shove(car, { x, y, vx: 0, vy: 0, radius: handWide }, handKnock)?.knock ?? 0, car)
      if (!onGround(car)) continue
      if (!clock.puck && onAir(puck, car)) float(car, time)
      const speed = Math.hypot(car.vx, car.vy), forward = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
      for (const [i, button] of spec.buttons.entries()) {
        if (Math.abs(car.z - button.z) > 6 || Math.hypot(car.x - button.x, car.y - button.y) > button.radius + 8 || buttonAt(i, time).up < .3 || !once(car, 'button' + i)) continue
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
          noteHit(world, 'Domino', 220, car)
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
    for (const car of cars) if (car.phase !== 'crashed') before.set(car, { x: car.x, y: car.y, vx: car.vx, vy: car.vy })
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
  return struck
}
