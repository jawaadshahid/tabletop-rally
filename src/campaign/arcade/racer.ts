// The racing game that has always been playing itself on the Games Room's television, and now can be played: one long road against Domino, seen
// from behind the car. Bends push the car out, the back of another car is a tow, and Domino leaves rows of dominoes across the road. No
// drawing (paint.ts), so that a test can play it. Along the road is in metres, and across it in half roads: 1 is its edge.
import { fixedStep } from '../../driving.ts'
import { random } from '../rules.ts'
import type { ArcadeGame } from './screen.ts'

export const racerRules = {
  length: 2200,
  /** m/s flat out, m/s² with the gas, without it and on the brakes, and the most on the grass. */
  car: { fastest: 66, gas: 25, coasts: 9, brakes: 52, grass: 24, long: 4.6, wide: .36 },
  /** Half roads/s at the wheel, and how hard the sharpest bend pushes out, flat out. */
  steer: 1.75, push: .74,
  /** Behind another car: how near, how much in line, and how much faster. */
  tow: { near: 45, line: .28, gain: .15 },
  /** Domino: how far ahead at the start and means to stay until so much of the road is done, and by its end; how fast against the car, how much
   *  it waits or hurries by the metre, and the most of that. */
  domino: { ahead: 75, until: .5, end: -60, pace: .97, waits: .0022, most: .085, across: .9 },
  /** Its rows: m between, tiles across, and how many are missing. */
  rows: { every: 260, first: 300, tiles: 11, gap: 5, /** m the car must be behind, to have time to see it. */ behind: 48 },
  traffic: { every: 145, pace: [.42, .56] },
  /** s that a car that has hit something is let alone. */
  safe: 1.1,
}
/** The road, `[metres, bend, climb]` at a time: bends are -3 to 3. */
const road: readonly (readonly [number, number, number])[] = [[220, 0, 0], [200, 1.3, 6], [160, 0, 0], [240, -1.9, -4], [140, 0, 10], [260, 2.3, 0], [120, -1.2, -10], [180, 0, 0], [260, -2.5, 6], [160, 0, 8], [220, 1.6, -8], [200, -1.6, 0], [180, 0, 10], [280, 2.7, -6], [120, 0, 0], [220, -2.2, 6], [140, 0, 0]]
export const patch = 5
const eased = (k: number) => .5 - .5 * Math.cos(Math.min(1, k) * Math.PI)
/** Every `patch` metres: how much it bends and how high it is. */
export const patches = (() => {
  const all: { bend: number; high: number }[] = []
  let high = 0
  for (const [long, bend, climb] of road) {
    for (let at = 0; at < long; at += patch) all.push({ bend: bend * Math.min(eased(at / 60), eased((long - at) / 60)), high: high + climb * eased(at / long) })
    high += climb
  }
  while (all.length < racerRules.length / patch + 100) all.push({ bend: 0, high })
  return all
})()
export const roadAt = (z: number) => patches[Math.max(0, Math.min(patches.length - 1, Math.floor(z / patch)))]
export type Row = { z: number; gap: number; /** s since it was hit, and which tile was. */ hit?: number; from: number }
export type Other = { z: number; x: number; v: number; colour: number }

export function racer(seed: number) {
  const next = random(seed + 41), { car, tow, domino: him, rows: laid, traffic } = racerRules
  const game = {
    kind: 'racer' as const, time: 0, z: 0, x: .35, v: 0, turn: 0, safe: 0, towed: 0, grass: false, crashes: 0, over: undefined as ArcadeGame['over'], events: [] as string[],
    domino: { z: him.ahead, x: -.35, v: 0, wish: -.35 }, others: [] as Other[], rows: [] as Row[],
    get clean() { return game.crashes <= 1 },
    step, pilot,
    /** 1 is in front. */
    place: () => game.z >= game.domino.z ? 1 : 2,
    done: () => Math.min(1, game.z / racerRules.length),
    hud: () => game.place() === 1 ? '1st' : '2nd · ' + Math.max(1, Math.round(game.domino.z - game.z)) + ' m',
  }
  for (let z = 190; z < racerRules.length - 120; z += traffic.every * (.75 + .5 * next())) game.others.push({ z, x: [-.62, 0, .62][Math.floor(next() * 3)], v: car.fastest * (traffic.pace[0] + (traffic.pace[1] - traffic.pace[0]) * next()), colour: Math.floor(next() * 4) })
  let lays = laid.first, bumps = 0

  function crash(v: number, big: boolean) {
    game.v = Math.min(game.v, v)
    game.safe = racerRules.safe
    game.crashes++
    game.events.push(big ? 'smash' : 'bang')
  }
  function step(steer: number, gas: boolean, brake: boolean) {
    if (game.over) return
    game.time += fixedStep
    game.safe = Math.max(0, game.safe - fixedStep)
    // Its own pace, and round the bends.
    const { bend } = roadAt(game.z), share = game.v / car.fastest
    const ahead = [...game.others, game.domino].some(({ z, x }) => z - game.z > car.long && z - game.z < tow.near && Math.abs(x - game.x) < tow.line), before = game.towed
    game.towed = Math.max(0, Math.min(1, game.towed + (ahead && share > .6 ? 2.2 : -.8) * fixedStep))
    if (before < .5 && game.towed >= .5) game.events.push('take')
    const most = car.fastest * (1 + tow.gain * game.towed)
    game.v += (brake ? -car.brakes : gas ? game.v < most ? car.gas * Math.max(.12, 1 - (game.v / most) ** 2) : -car.coasts : -car.coasts) * fixedStep
    game.grass = Math.abs(game.x) > 1.04
    if (game.grass && game.v > car.grass) game.v -= 62 * fixedStep
    if (game.grass && share > .15 && (bumps -= fixedStep) <= 0) { bumps = .13; game.events.push('puckRail') }
    game.v = Math.max(0, game.v)
    game.turn += (steer - game.turn) * Math.min(1, 14 * fixedStep)
    game.x = Math.max(-1.7, Math.min(1.7, game.x + (steer * racerRules.steer * Math.min(1, share * 2.2) - bend * racerRules.push * share * share) * fixedStep))
    game.z += game.v * fixedStep
    // Everybody else.
    for (const other of game.others) other.z += other.v * fixedStep
    const foe = game.domino, gap = foe.z - game.z, tires = Math.max(0, foe.z / racerRules.length - him.until) / (1 - him.until), hurry = Math.max(-him.most, Math.min(him.most, (him.ahead + (him.end - him.ahead) * tires - gap) * him.waits)), slows = 1 - Math.abs(roadAt(foe.z).bend) * .022
    foe.v += Math.max(-40 * fixedStep, Math.min(car.gas * fixedStep * (1 - Math.min(.9, (foe.v / 75) ** 2)), car.fastest * (him.pace + hurry) * slows - foe.v))
    const slow = game.others.filter(({ z }) => z > foe.z && z < foe.z + 70).reduce<Other | undefined>((a, b) => !a || b.z < a.z ? b : a, undefined)
    if (slow && Math.abs(slow.x - foe.wish) < .5) foe.wish = slow.x > .1 ? -.35 : slow.x < -.1 ? .35 : foe.x < 0 ? -.68 : .68
    foe.x += Math.max(-him.across * fixedStep, Math.min(him.across * fixedStep, foe.wish - foe.x))
    foe.z += foe.v * fixedStep
    // It lays them only for somebody who is behind to run into them.
    if (foe.z > lays && foe.z < racerRules.length - 150) {
      lays += laid.every * (.85 + .3 * next())
      if (gap > laid.behind) { game.rows.push({ z: foe.z - 6, gap: Math.floor(next() * (laid.tiles - laid.gap + 1)), from: 0 }); game.events.push('warn') }
    }
    for (const row of game.rows) {
      if (row.hit !== undefined) { row.hit += fixedStep; continue }
      if (Math.abs(row.z - game.z) > 2 || game.safe) continue
      const at = Math.round((game.x + 1) / 2 * (laid.tiles - 1)), slack = .4
      if (at < 0 || at >= laid.tiles || at > row.gap - slack && at < row.gap + laid.gap - 1 + slack) continue
      row.hit = 0
      row.from = at
      for (let k = 0; k < 4; k++) game.events.push('chain' + (k + 1))
      crash(car.fastest * .45, false)
    }
    for (const other of [...game.others, foe]) {
      const dz = other.z - game.z, dx = game.x - other.x
      if (Math.abs(dz) > car.long || Math.abs(dx) > car.wide || game.safe) continue
      // Alongside it is a nudge, and into the back of it is a crash.
      if (dz > 1.5 && game.v > other.v) crash(other.v * .75, true)
      else game.x += Math.sign(dx || 1) * 1.6 * fixedStep
    }
    if (game.z >= racerRules.length) game.over = 'won'
    else if (foe.z >= racerRules.length) game.over = 'lost'
    if (game.over === 'won') game.events.push('good')
  }

  function pilot() {
    // The way through whatever comes next, a tow where there is one, and off the gas where the road pushes harder than the wheel.
    const row = game.rows.find(({ z, hit }) => hit === undefined && z > game.z && z < game.z + 130), { bend } = roadAt(game.z + game.v * .5), share = game.v / car.fastest
    const near = [...game.others, game.domino].filter(({ z, v }) => z > game.z - 3 && z < game.z + 12 + Math.max(0, game.v - v) * 1.3)
    let best = game.x, most = -Infinity
    for (let x = -.8; x <= .81; x += .1) {
      let score = -Math.abs(x - game.x) * .5 - Math.abs(x) * .15
      for (const other of near) if (Math.abs(other.x - x) < car.wide + .12) score -= 3
      if (row) { const at = (x + 1) / 2 * (laid.tiles - 1), inside = Math.min(at - row.gap, row.gap + laid.gap - 1 - at); score += inside < 0 ? -4 : inside > .5 ? .4 : 0 }
      if (score > most) { most = score; best = x }
    }
    const push = bend * racerRules.push * share * share
    return { steer: Math.max(-1, Math.min(1, (best - game.x) * 4 + push / racerRules.steer)), gas: Math.abs(push) < racerRules.steer * .93, brake: Math.abs(push) > racerRules.steer * 1.12 }
  }
  return game
}
export type Racer = ReturnType<typeof racer>
