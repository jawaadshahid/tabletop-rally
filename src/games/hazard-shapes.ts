// The Games Room's hazards in plain shapes, and the signs they give before they do anything. The timing is in hazards.ts.
import type { Entity } from 'playcanvas'
import { blockAt, buttonAt, cardsAt, dominoAt, jailAt, knightAt, poolAt, puckAt, toppleAgain } from './hazards.ts'
import type { gamesHazards, GamesHazards } from './hazards.ts'

type Point = readonly [number, number, number]
type Block = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** What the renderer's Sketch can draw. */
type Pen = { face(...p: Point[]): void; box(b: Block): void; can(x: number, y: number, z0: number, z1: number, r: number, sides?: number): void; ball(r: number): void }
type Tools = {
  /** Makes one thing of coloured parts, fading with group `g`. */
  thing: (name: string, g: string | undefined, ...parts: [string, (pen: Pen) => void][]) => Entity
  pool: { ball(n: number, radius: number): { node: Entity; roll(x: number, y: number): void }; cue(): Entity; glow(radius: number): Entity }
  /** The dark line where something round meets what it stands on. */
  shadow: (name: string, radius: number) => Entity
  place: (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void
}
const amber = '#ffb21a'
const block = (halfX: number, halfY: number, z0: number, z1: number, x = 0, y = 0): Block => ({ x, y, z0, z1, halfX, halfY, heading: 0 })
/** A face to be seen from below. */
const under = (s: Pen, halfX: number, halfY: number, y: number, z: number) => s.face([-halfX, y + halfY, z], [halfX, y + halfY, z], [halfX, y - halfY, z], [-halfX, y - halfY, z])

export function hazardShapes(spec: GamesHazards, { clock, blocks }: ReturnType<typeof gamesHazards>, { thing, place, pool: table, shadow: shadowOf }: Tools) {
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

  const h = jail.half, bars = [-1, -.5, 0, .5, 1]
  const cage = thing('Jail', 'estate', ['#4b5563', s => {
    for (const a of bars) for (const [x, y] of [[a * h, -h], [a * h, h], [-h, a * h], [h, a * h]]) s.box(block(2.2, 2.2, 0, jail.high, x, y))
    for (const z of [0, jail.high]) for (const e of [-1, 1]) { s.box(block(h + 3, 3, z, z + 5, 0, e * h)); s.box(block(3, h + 3, z, z + 5, e * h)) }
  }])
  const shadow = thing('Jail shadow', 'estate', ['#23262c', s => s.box(block(h, h, 0, 1))])
  const corner = thing('Jail corner', 'estate', [amber, s => { for (const e of [-1, 1]) { s.box(block(h + 5, 3, 0, .8, 0, e * h)); s.box(block(3, h + 5, 0, .8, e * h)) } }])
  place(corner, jail.x, jail.y, jail.z)

  // One side green with an arrow, the other red with a bar across. Its x runs across the road, the driver's way is towards -y.
  const sides = cards.map(card => thing('Chance card', 'estate',
    ['#36b45f', s => s.box(block(card.halfX, card.halfY, 0, 1))], ['#d63a2c', s => under(s, card.halfX, card.halfY, 0, -1)],
    ['#f6fff4', s => s.face([0, -card.halfY * .75, 1.4], [card.halfX * .7, card.halfY * .1, 1.4], [card.halfX * .25, card.halfY * .1, 1.4], [card.halfX * .25, card.halfY * .7, 1.4], [-card.halfX * .25, card.halfY * .7, 1.4], [-card.halfX * .25, card.halfY * .1, 1.4], [-card.halfX * .7, card.halfY * .1, 1.4])],
    ['#fff4f0', s => { for (const y of [-.4, .4]) under(s, card.halfX * .8, 9, y * card.halfY, -1.5) }]))

  const horse = thing('Knight', 'chess', ['#c4302b', s => {
    s.can(0, 0, 0, 9, knight.radius); s.can(0, 0, 9, 16, knight.radius * .75)
    s.box(block(8, 8, 16, 48)); s.box(block(17, 7, 48, 62, 7)); s.box(block(3, 7, 62, 71, -5))
  }])
  const lit = thing('Knight square', 'chess', [amber, s => s.box(block(knight.square / 2, knight.square / 2, 0, 1.2))])

  const buttonColours: [string, string][] = [['#1d5f8a', '#4fd2ff'], ['#8a2c22', '#ff7a5c']]
  const pads = buttons.map(b => buttonColours[b.set].map(c => thing('Button', undefined, [c, s => s.can(0, 0, -12, 1.5, b.radius)])))

  const row = dominoes.row.map((d, i) => thing('Big domino', undefined, [i % 2 ? '#f5f0e2' : '#23242a', s => s.box(block(4, dominoes.half, 0, dominoes.high, -4))],
    [i % 2 ? '#23242a' : '#f5f0e2', s => { s.box(block(.4, dominoes.half * .8, dominoes.high * .49, dominoes.high * .51, -8.3)); for (const z of [.25, .75]) s.box(block(.5, 3, dominoes.high * z - 3, dominoes.high * z + 3, -8.3)) }]))
  const { trigger } = dominoes, strip = thing('Domino trigger', undefined, ['#f2c21d', s => { for (let k = -3; k <= 3; k++) s.box(block(trigger.halfX * .35, trigger.halfY / 9, 0, .9, 0, k * trigger.halfY / 3.6)) }])
  place(strip, trigger.x, trigger.y, trigger.z)

  const disc = thing('Puck', undefined, ['#ff5a1f', s => { s.can(0, 0, 0, 10, puck.radius); s.can(0, 0, 10, 13, puck.radius * .6) }])
  const groove = thing('Puck line', undefined, ['#ff9d73', s => s.box(block(3, puck.swing + puck.radius, 0, .8))])
  place(groove, puck.x, puck.y, puck.z)

  const halfCell = bridge.cell / 2, middle = (bridge.y0 + bridge.y1) / 2, halfWide = (bridge.y1 - bridge.y0) / 4, loose = blocks()
  const laid = bridge.loose.flat().flatMap(at => [0, 1].map(half => {
    const n = loose.findIndex(b => b.row === at && b.half === half)
    const parts: Parameters<Tools['thing']>[2][] = [[n < 0 ? '#d8b37c' : '#c98d6a', s => s.box(block(halfCell, halfWide, -14, 0))], ['#7a5930', s => s.box(block(1.6, halfWide, 0, .7, -halfCell + 1.6))]]
    // The loose ones are darker and cracked, for anyone who looks ahead.
    if (n >= 0) parts.push(['#4a2c1c', s => { for (const [x, y, turn] of [[-10, -20, .5], [6, 6, -.6], [-4, 28, .8]]) s.box({ ...block(20, 1.3, 0, .9, x, y), heading: turn }) }])
    return { n, x: bridge.x0 + (at + .5) * bridge.cell, y: middle + (half ? 1 : -1) * halfWide, entity: thing('Bridge block', 'bridge', ...parts) }
  }))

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
    show(shadow, drop.shadow > .02)
    shadow.setLocalScale(Math.max(.02, drop.shadow), 1, Math.max(.02, drop.shadow))
    place(shadow, jail.x, jail.y, jail.z + .3)

    const { good, turn } = cardsAt(time)
    cards.forEach((card, i) => {
      const from = i === good ? 0 : Math.PI, angle = from + (turn ?? 0) * Math.PI
      // Turned over end to end it would point the other way; over its long side it does not.
      place(sides[i], card.x, card.y, card.z + 1.8 + Math.abs(Math.sin(angle)) * card.halfX, 0, angle)
    })

    const piece = knightAt(knight, time)
    place(horse, piece.x, piece.y, knight.z + piece.up * 70, Math.PI / 2)
    show(lit, !!piece.next)
    if (piece.next) place(lit, ...piece.next, knight.z)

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

    for (const { n, x, y, entity } of laid) {
      const { shaking, down, holds } = n < 0 ? { shaking: false, down: 0, holds: true } : blockAt(clock.shaken[n])
      show(entity, holds || down < .98)
      if (entity.enabled) place(entity, x, y, bridge.z - down * 200 + (shaking ? Math.sin(time * 90) * 1.2 : 0), 0, 0, down * .8 + (shaking ? Math.sin(time * 70) * .05 : 0))
    }
  }
  return { draw }
}
