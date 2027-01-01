// Domino invaders, one of the games on the Games Room's television. Rows of dominoes come down the screen and the car at the bottom fires its
// headlights at them by itself. A tile that is hit falls against the next one, and so on to the end of its row: hit the end one and they all
// go. No drawing (paint.ts), so that a test can play it. Everything is in the picture's own points, from its top left corner.
import { fixedStep } from '../../driving.ts'
import { random } from '../rules.ts'
import { field, middle } from './screen.ts'
import type { ArcadeGame } from './screen.ts'

export const invaderRules = {
  lives: 3,
  /** The car: points/s, points/s², half its width and where it is. */
  car: { speed: 330, quick: 2600, half: 15, y: 440 },
  /** Its headlights: points/s, s between shots, and the same for a while after a long row has gone: how many tiles and how many s. */
  light: { speed: 640, every: .36, quick: .16, row: 5, lasts: 3.5 },
  /** A tile, how far apart they stand, and s before the next one goes. */
  tile: { wide: 18, high: 34, apart: 27, row: 46, passes: .07 },
  /** How they march: points/s with all of them there and with the last one, and how far down each time. They must not come below `line`. */
  march: { slow: 30, fast: 115, down: 13, line: 402, back: 100 },
  /** What they drop: points/s, and s between, wave by wave. */
  drops: { speed: 175, every: [1.9, 1.4, 1.6] },
  /** Domino, behind the last wave: hits to go, points/s, s between throws and how fast they come down. */
  domino: { hits: 4, speed: 95, every: 1.9, throws: 205, y: 44, half: 22 },
  /** So few tiles that the lights fire quickly for good. */
  few: 3,
  /** s that a hit car cannot be hit again, and between waves. */
  safe: 1.6, rests: 1.1,
}
/** `#` falls against its neighbours. `o` is a double: it stops a row, and takes two hits. */
export const waves = [
  ['..######..', '####..####', '##########'],
  ['###o##o###', '####..####', '.###oo###.'],
  ['###o..o###', '####..####', '#o##..##o#'],
]
export type Tile = { row: number; col: number; double: boolean; hits: number; /** s until it goes over, and since it did, and which way. */ waits?: number; gone?: number; way: number; chain: number }
export type Drop = { x: number; y: number; vy: number; thrown: boolean; spin: number }

export function invaders(seed: number) {
  const next = random(seed + 23), { car: ours, light, tile: size, march, domino: foe } = invaderRules, left = middle - field, right = middle + field
  const game = {
    kind: 'invaders' as const, time: 0, wave: 0, lives: invaderRules.lives, x: middle, vx: 0, safe: 0, quick: 0, rest: 0, tiles: [] as Tile[], at: { x: 0, y: 0 }, way: 1,
    shots: [] as { x: number; y: number }[], drops: [] as Drop[], domino: { x: middle, way: 1, hits: 0, hurt: 0 }, /** The last row to go: how many, and s since. */ chain: { count: 0, age: 9, x: 0, y: 0 },
    over: undefined as ArcadeGame['over'], events: [] as string[],
    get clean() { return game.lives === invaderRules.lives },
    step, pilot, tileAt,
    done: () => Math.min(1, (game.wave + (game.wave < waves.length ? 1 - standing().length / Math.max(1, game.tiles.length) : 0)) / waves.length),
    hud: () => '♥'.repeat(Math.max(0, game.lives)) + '♡'.repeat(invaderRules.lives - Math.max(0, game.lives)),
  }
  let fires = .4, falls = 1.6, throws = 1.5
  const standing = () => game.tiles.filter(tile => tile.gone === undefined)
  function tileAt({ row, col }: Tile) { return { x: game.at.x + (col + .5) * size.apart, y: game.at.y + row * size.row } }
  function deal() {
    game.tiles = waves[game.wave].flatMap((line, row) => [...line].flatMap((mark, col) => mark === '.' ? [] : [{ row, col, double: mark === 'o', hits: 0, way: 0, chain: 0 }]))
    game.at = { x: middle - 5 * size.apart, y: game.wave === waves.length - 1 ? 104 : 74 }
    game.way = 1
    game.domino = { x: middle, way: 1, hits: 0, hurt: 0 }
  }
  deal()
  const beside = (tile: Tile, way: number) => game.tiles.find(other => other.row === tile.row && other.col === tile.col + way && other.gone === undefined && other.waits === undefined)

  function hit(tile: Tile, x: number) {
    if (tile.double && !tile.hits++) { game.events.push('dud'); return }
    const before = beside(tile, -1), after = beside(tile, 1)
    // The end of a row always falls in on it. One in the middle falls away from the side it was hit on.
    tile.way = !before && after ? 1 : before && !after ? -1 : x < tileAt(tile).x ? 1 : -1
    tile.chain = 1
    tile.waits = 0
  }
  function hurt() {
    if (game.safe > 0) return
    game.lives--
    game.safe = invaderRules.safe
    game.events.push('smash')
    if (game.lives <= 0) game.over = 'lost'
  }

  function step(steer: number) {
    if (game.over) return
    game.time += fixedStep
    for (const key of ['safe', 'quick', 'rest'] as const) game[key] = Math.max(0, game[key] - fixedStep)
    game.chain.age += fixedStep
    game.domino.hurt = Math.max(0, game.domino.hurt - fixedStep)
    // The car.
    const wish = steer * ours.speed, gain = ours.quick * fixedStep
    game.vx += Math.max(-gain, Math.min(gain, wish - game.vx))
    game.x = Math.max(left + ours.half, Math.min(right - ours.half, game.x + game.vx * fixedStep))
    // It fires faster for a while after a long row, and once there are only a few left to hit.
    const few = standing().length <= invaderRules.few
    if ((fires -= fixedStep) <= 0) { game.shots.push({ x: game.x, y: ours.y - 16 }); fires = game.quick || few ? light.quick : light.every; game.events.push('shot') }
    // The rows, from side to side and down.
    const up = standing()
    if (up.length && !game.rest) {
      const edges = up.map(tile => tileAt(tile).x), low = Math.max(...up.map(tile => tileAt(tile).y)) + size.high / 2
      const pace = march.slow + (march.fast - march.slow) * (1 - up.length / game.tiles.length) ** 1.6
      game.at.x += game.way * pace * fixedStep
      if (game.way > 0 ? Math.max(...edges) + size.wide / 2 > right - 4 : Math.min(...edges) - size.wide / 2 < left + 4) { game.way *= -1; game.at.y += march.down }
      if (low > march.line) { game.at.y -= march.back; game.safe = 0; hurt() }
      if ((falls -= fixedStep) <= 0) {
        falls = invaderRules.drops.every[game.wave] * (.7 + .6 * next())
        // From the lowest in its column.
        const from = up[Math.floor(next() * up.length)], lowest = up.filter(({ col }) => col === from.col).reduce((a, b) => b.row > a.row ? b : a), { x, y } = tileAt(lowest)
        game.drops.push({ x, y: y + size.high / 2, vy: invaderRules.drops.speed, thrown: false, spin: 0 })
      }
    }
    // One goes over, and then whatever stands next to it.
    for (const tile of game.tiles) {
      if (tile.gone !== undefined) { tile.gone += fixedStep; continue }
      if (tile.waits === undefined || (tile.waits -= fixedStep) > 0) continue
      tile.gone = 0
      game.events.push('chain' + Math.min(9, tile.chain))
      game.chain = { count: tile.chain, age: 0, ...tileAt(tile) }
      if (tile.chain === light.row) { game.quick = light.lasts; game.events.push('take') }
      const other = beside(tile, tile.way)
      if (other && !other.double) Object.assign(other, { waits: size.passes, way: tile.way, chain: tile.chain + 1 })
    }
    // The last wave has Domino behind it.
    const last = game.wave === waves.length - 1, him = game.domino
    if (last && !game.rest && him.hits < foe.hits) {
      him.x += him.way * foe.speed * (1 + .12 * him.hits) * fixedStep
      if (Math.abs(him.x - middle) > field - foe.half - 6) him.way = -Math.sign(him.x - middle)
      if ((throws -= fixedStep) <= 0) { throws = foe.every * (1 - .08 * him.hits); game.drops.push({ x: him.x, y: foe.y + 20, vy: foe.throws, thrown: true, spin: 0 }) }
    }
    game.shots = game.shots.filter(shot => {
      shot.y -= light.speed * fixedStep
      const struck = up.filter(tile => tile.waits === undefined).find(tile => { const { x, y } = tileAt(tile); return Math.abs(shot.x - x) < size.wide / 2 + 3 && Math.abs(shot.y - y) < size.high / 2 })
      if (struck) { hit(struck, shot.x); return false }
      if (last && him.hits < foe.hits && Math.abs(shot.x - him.x) < foe.half + 3 && Math.abs(shot.y - foe.y) < 16) { him.hits++; him.hurt = .35; game.events.push(him.hits < foe.hits ? 'bang' : 'smash'); return false }
      return shot.y > 0
    })
    game.drops = game.drops.filter(drop => {
      drop.y += drop.vy * fixedStep
      drop.spin += fixedStep
      const reach = drop.thrown ? 13 : 5
      if (Math.abs(drop.x - game.x) < ours.half + reach && Math.abs(drop.y - ours.y) < 12 + reach) { if (!game.safe) { hurt(); return false } }
      return drop.y < 480
    })
    if (game.over || up.length || last && him.hits < foe.hits || game.tiles.some(tile => (tile.gone ?? 0) < .5)) return
    game.events.push('good')
    if (last) { game.wave++; game.over = 'won'; return }
    game.wave++
    game.rest = invaderRules.rests
    deal()
  }

  /** Under whichever end would take the most with it, and out from under whatever is coming down. */
  let aim = middle, looks = 0, to = middle, thinks = 0
  /** `slow` is how many s it takes to change its mind. */
  function pilot(slow = .1) {
    if ((looks -= fixedStep) <= 0) {
      looks = .25
      const up = standing(), reach = (tile: Tile) => (440 - tileAt(tile).y) / light.speed, edges = up.length ? game.way * 40 : 0
      const seen = up.filter(tile => !up.some(other => other.col === tile.col && other.row > tile.row))
      const worth = (tile: Tile) => { if (tile.double) return .8; const [before, after] = [beside(tile, -1), beside(tile, 1)]; if (before && after) return 1.5; let n = 1, at: Tile | undefined = tile; const way = before ? -1 : 1; while ((at = beside(at, way)) && !at.double) n++; return n }
      const best = seen.map(tile => { const x = tileAt(tile).x + edges * reach(tile); return { x, worth: worth(tile) - Math.abs(x - game.x) / 90 } }).reduce((a, b) => b.worth > a.worth ? b : a, { x: game.domino.x + game.domino.way * foe.speed * .6, worth: -99 })
      aim = best.x
    }
    if ((thinks -= fixedStep) > 0) return { steer: Math.max(-1, Math.min(1, (to - game.x) / 14)) }
    thinks = slow
    // The nearest place to that with nothing about to land on it, and nothing in between.
    const low = game.drops.filter(({ y }) => y > 290 && y < ours.y + 25), room = (drop: Drop) => ours.half + (drop.thrown ? 13 : 5) + 9
    let most = -Infinity
    for (let x = left + ours.half; x <= right - ours.half; x += 8) {
      const under = low.some(drop => Math.abs(drop.x - x) < room(drop)), across = low.some(drop => drop.y > 385 && (drop.x - x) * (drop.x - game.x) < 0)
      const score = -Math.abs(x - aim) - (under ? 900 : 0) - (across ? 600 : 0) - .2 * Math.abs(x - game.x)
      if (score > most) { most = score; to = x }
    }
    return { steer: Math.max(-1, Math.min(1, (to - game.x) / 14)) }
  }
  return game
}
export type Invaders = ReturnType<typeof invaders>
