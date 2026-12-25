// Draws the Games Room's hazards, and the signs they give before they do anything. Their models come from
// art/games/build_games_things.py, the pool table's from pool-things.ts; the timing is in hazards.ts.
import type { Entity } from 'playcanvas'
import { blockAt, buttonAt, cardsAt, dominoAt, jailAt, knightAt, poolAt, puckAt, toppleAgain } from './hazards.ts'
import type { gamesHazards, GamesHazards } from './hazards.ts'

type Tools = {
  /** One of the models, fading with group `g`. */
  model: (name: string, g?: string) => Entity
  pool: { ball(n: number, radius: number): { node: Entity; roll(x: number, y: number): void }; cue(): Entity; glow(radius: number, square?: boolean): Entity }
  /** The dark line where something round meets what it stands on. */
  shadow: (name: string, radius: number) => Entity
  place: (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void
}

export function hazardShapes(spec: GamesHazards, { clock, blocks }: ReturnType<typeof gamesHazards>, { model, place, pool: table, shadow: shadowOf }: Tools) {
  const { pool, jail, cards, knight, buttons, dominoes, puck, bridge } = spec
  const show = (entity: Entity, on: boolean) => { if (entity.enabled !== on) entity.enabled = on }

  const rolling = pool.balls.map((_, n) => ({ ...table.ball(n, pool.radius), foot: shadowOf('Ball', pool.radius * .5) })), cue = table.cue()
  { // The other nine wait in the wooden triangle, in rows of one to four with the last place empty.
    const { x, y, r } = pool.triangle
    ;[11, 14, 7, 9, 8, 12, 15, 10, 13].forEach((n, i) => {
      const row = i < 1 ? 0 : i < 3 ? 1 : i < 6 ? 2 : 3, along = i - row * (row + 1) / 2
      const { node } = table.ball(n, pool.radius), at: [number, number] = [x + (along - row / 2) * 2 * r, y + row * 1.732 * r]
      place(node, ...at, pool.z + pool.radius)
      place(shadowOf('Ball', pool.radius * .5), ...at, pool.z + .4)
    })
  }
  const [[cueX, cueY]] = pool.balls[0].path
  // A mark round the balls lights up while the cue is drawn back.
  const ready = table.glow(70)
  const rackX = pool.balls.slice(1).reduce((sum, b) => sum + b.path[0][0], 0) / (pool.balls.length - 1), rackY = pool.balls.slice(1).reduce((sum, b) => sum + b.path[0][1], 0) / (pool.balls.length - 1)

  const cage = model('cage', 'estate'), shadow = shadowOf('Jail', jail.half * 1.1), corner = table.glow(jail.half * 1.35, true)
  const sides = cards.map(() => model('card', 'estate'))
  const horse = model('knight', 'chess'), lit = table.glow(knight.square * .62, true)
  const pads = buttons.map(b => ['dark', 'lit'].map(how => model(`button.${b.set}.${how}`)))
  const row = dominoes.row.map((_, i) => model(`domino.${i % 5}.${i % 2 ? 'pale' : 'dark'}`))
  const { trigger } = dominoes, strip = model('trigger')
  place(strip, trigger.x, trigger.y, trigger.z)
  const disc = model('puck')

  // Two rows at a time have one half that drops, a different one each race: bare, cracked wood among painted blocks.
  const middle = (bridge.y0 + bridge.y1) / 2, halfWide = (bridge.y1 - bridge.y0) / 4
  const painted = bridge.loose.flat().flatMap(row => [0, 1].map(half => ({ row, half, entity: model(`block.${row}.${half}`, 'bridge') }))), dropping = bridge.loose.map(() => model('block.loose', 'bridge'))
  const lay = (entity: Entity, { row, half }: { row: number; half: number }, down = 0, lean = 0) =>
    place(entity, bridge.x0 + (row + .5) * bridge.cell, middle + (half ? 1 : -1) * halfWide, bridge.z - down, 0, 0, lean)
  for (const block of painted) lay(block.entity, block)

  function draw(faded: (g: string) => boolean) {
    const { time } = clock, now = poolAt(pool, time)
    rolling.forEach(({ node, roll, foot }, i) => {
      const ball = now.balls[i], solid = !!ball && now.size > .02
      show(node, solid)
      show(foot, solid && !faded('pool'))
      if (!ball || !solid) return
      node.setLocalScale(now.size, now.size, now.size)
      place(node, ball.x, ball.y, pool.z + pool.radius * now.size)
      roll(ball.x, ball.y)
      foot.setLocalScale(now.size, 1, now.size)
      place(foot, ball.x, ball.y, pool.z + .4)
    })
    const back = pool.radius + 4 + now.pull * 75
    place(cue, cueX - Math.cos(pool.aim) * back, cueY - Math.sin(pool.aim) * back, pool.z + pool.radius + now.pull * 9, pool.aim, -.12)
    show(ready, now.warning && !faded('pool') && Math.sin(time * 18) > -.4)
    if (ready.enabled) place(ready, rackX, rackY, pool.z + .8)

    const drop = jailAt(time)
    show(cage, drop.up < 1 && !faded('estate'))
    if (cage.enabled) place(cage, jail.x, jail.y, jail.z + drop.up * 330)
    show(shadow, drop.shadow > .02 && !faded('estate'))
    // The square's edge lights up while the cage is on its way.
    show(corner, drop.shadow > .02 && !faded('estate') && Math.sin(time * 16) > -.4)
    if (corner.enabled) place(corner, jail.x, jail.y, jail.z + .8)
    shadow.setLocalScale(Math.max(.02, drop.shadow), 1, Math.max(.02, drop.shadow))
    place(shadow, jail.x, jail.y, jail.z + .5)

    const { good, turn } = cardsAt(time)
    cards.forEach((card, i) => {
      const from = i === good ? 0 : Math.PI, angle = from + (turn ?? 0) * Math.PI
      // Turned over end to end it would point the other way; over its long side it does not.
      place(sides[i], card.x, card.y, card.z + 1.8 + Math.abs(Math.sin(angle)) * card.halfX, 0, angle)
    })

    const piece = knightAt(knight, time)
    place(horse, piece.x, piece.y, knight.z + piece.up * 70, Math.PI / 2)
    show(lit, !!piece.next && !faded('chess'))
    if (piece.next) place(lit, ...piece.next, knight.z + .8)

    buttons.forEach((b, i) => {
      const { lit: bright, up } = buttonAt(b.set, time)
      pads[i].forEach((entity, k) => {
        show(entity, bright === (k === 1))
        if (entity.enabled) place(entity, b.x, b.y, b.z + up * 11)
      })
    })

    dominoes.row.forEach((d, i) => {
      const { over } = dominoAt(i, clock.toppled), wait = clock.toppled < .5
      place(row[i], d.x, d.y, over * 5, d.heading, -over * Math.PI / 2 + (wait ? Math.sin(clock.toppled * 60 + i) * .05 : 0))
    })
    show(strip, clock.toppled >= toppleAgain)
    const slid = puckAt(puck, time)
    place(disc, slid.x, slid.y, puck.z)

    const loose = blocks()
    for (const { row, half, entity } of painted) show(entity, !loose.some(b => b.row === row && b.half === half))
    loose.forEach((block, i) => {
      const { shaking, down, holds } = blockAt(clock.shaken[i]), entity = dropping[i]
      show(entity, holds || down < .98)
      if (entity.enabled) lay(entity, block, down * 200 - (shaking ? Math.sin(time * 90) * 1.2 : 0), down * .8 + (shaking ? Math.sin(time * 70) * .05 : 0))
    })
  }
  return { draw }
}
