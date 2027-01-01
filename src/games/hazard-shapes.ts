// Draws the Games Room's hazards, and the signs they give before they do anything. Their models come from
// art/games/build_games_things.py, the pool table's from pool-things.ts; the timing is in hazards.ts.
import { bridgeHandMesh } from './cue-hand.ts'
import { Quat, Vec3 } from 'playcanvas'
import type { Entity } from 'playcanvas'
import { blockAt, buttonAt, diceAt, dominoAt, matchPuck, playerAt, poolNow, puckAt, topAt, toppleAgain } from './hazards.ts'
import type { gamesHazards, GamesHazards } from './hazards.ts'

type Tools = {
  /** One of the models, fading with group `g`. */
  model: (name: string, g?: string, seen?: number) => Entity
  pool: { ball(n: number, radius: number): { node: Entity; roll(x: number, y: number): void }; cue(): Entity }
  /** The dark line where something round meets what it stands on. */
  shadow: (name: string, radius: number) => Entity
  place: (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void
}

export function hazardShapes(spec: GamesHazards, { clock, blocks }: ReturnType<typeof gamesHazards>, { model, place, pool: table, shadow: shadowOf }: Tools) {
  const { pool, dice, top, buttons, dominoes, puck, bridge } = spec
  const show = (entity: Entity, on: boolean) => { if (entity.enabled !== on) entity.enabled = on }

  // The players are out of the picture: of each a hand, and a sleeve that fades away up the arm.
  const arm = (name: string) => Array.from({ length: 12 }, (_, k) => model(`${name}.${k}`, undefined, Math.min(1, 1.12 - k / 11)))
  // The cue ball, then the rack from its front: one at the point, the eight in the middle, a plain and a striped one at the back corners.
  const numbers = [0, 1, 9, 2, 10, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12]
  const rolling = pool.balls.map((_, n) => ({ ...table.ball(numbers[n], pool.radius), foot: shadowOf('Ball', pool.radius * .5) })), cue = table.cue()
  const [[cueX, cueY]] = pool.balls[0].path
  // One hand holds the butt and goes with the cue; the other lies on the rail behind the cue ball.
  const grip = [model('cue_grip'), ...arm('grip_arm')], rest = [model('cue_bridge'), ...arm('bridge_arm')], railHigh = 19, gripBack = .66, restBack = 84
  for (const part of grip) {
    part.reparent(cue)
    part.setLocalPosition(-gripBack, 0, 0)
    part.setLocalEulerAngles(0, 0, 0)
  }
  let cueRest: Entity | undefined
  const bridgeOf = (flat: Entity) => {
    const made = flat.clone(), [skin] = made.render!.meshInstances
    skin.mesh = bridgeHandMesh(skin.mesh!.device)
    flat.parent!.addChild(made)
    return made
  }
  for (const part of rest) place(part, cueX - Math.cos(pool.aim) * restBack, cueY - Math.sin(pool.aim) * restBack, pool.z + railHigh, pool.aim)

  const thrown = [0, 1].map(n => ({ die: model(`thrown_die.${n}`, 'estate'), under: shadowOf('Die', dice.half * 1.5) }))
  const cup = model('dice_cup', 'estate'), dark = shadowOf('Cup', 2), thrower = arm('dice_arm'), wrist = new Vec3(), turned = new Quat()
  // Their real shadows would fall far away, on the maze beyond the table, with nothing in sight to cast them: `dark` stands in.
  for (const part of [cup, ...thrower]) part.render!.castShadows = false
  const spinner = model('top', 'chess'), spot = shadowOf('Top', top.radius * .7)
  const spin = new Quat(), over = new Quat(), axis = new Vec3(), wristBack = .12
  const pads = buttons.map(b => ['dark', 'lit'].map(how => model(`button.${b.set}.${how}`)))
  // Whoever plays the controller sits on the floor beside it: one by the wall, one by the beanbag, their sleeves the colour of their buttons.
  const players = [Math.atan2(-.42, .9), Math.atan2(-.42, -.9)].map((way, set) => ({ way, hand: [model('press_hand'), ...arm(`player_arm.${set}`)], under: shadowOf('Hand', 2) }))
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
    const { time } = clock, now = poolNow(pool, clock)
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
    const under = faded('pool')
    const { cue: match } = clock.pool ?? {}, { x: tipX, y: tipY, heading: aim } = match ?? { x: cueX, y: cueY, heading: pool.aim }
    show(cue, !match || match.shown)
    for (const part of [...grip, ...rest]) show(part, !under && (!match || match.shown))
    // In the campaign the hand goes round the table with the cue: on the cloth, or up on the rail.
    if (match) {
      const { bed } = pool, handX = tipX - Math.cos(aim) * restBack, handY = tipY - Math.sin(aim) * restBack, inside = Math.abs(handX - bed.x) < bed.halfX - 75 && Math.abs(handY - bed.y) < bed.halfY - 75
      for (const part of rest) place(part, handX, handY, pool.z + (inside ? 1 : railHigh), aim)
      // And it is a bridge that the cue lies in (cue-hand.ts), in place of the hand that lies flat beside it.
      cueRest ??= bridgeOf(rest[0])
      show(rest[0], false)
      show(cueRest, !under && match.shown)
      place(cueRest, handX, handY, pool.z + (inside ? 1 : railHigh), aim)
    }
    const back = pool.radius + 4 + now.pull * 75
    place(cue, tipX - Math.cos(aim) * back, tipY - Math.sin(aim) * back, pool.z + pool.radius + now.pull * 9, aim, -.12)

    // The dice: shaken in their cup over the board, its shadow under it, then thrown, tumbling until they lie flat.
    const roll = diceAt(dice, time), reach = 210, held = roll.cup && !faded('estate') ? roll.cup : undefined
    show(cup, !!held)
    for (const part of thrower) show(part, !!held)
    show(dark, !!held && roll.dice.length > 0 && held.up < 1.05)
    if (held) {
      const shake = roll.shaking ? 7 : 0, x = held.x + Math.sin(time * 37) * shake, y = held.y + Math.cos(time * 29) * shake
      place(cup, x, y, dice.z + dice.half * 3 + held.up * reach)
      axis.set(Math.sin(held.way), 0, -Math.cos(held.way))
      // The hand is behind the cup, where it came from; the arm runs from the wrist back to an elbow that hardly moves.
      cup.setRotation(spin.setFromAxisAngle(axis, -held.tip * 115 + (roll.shaking ? Math.sin(time * 43) * 14 : 0)).mul(turned.setFromAxisAngle(Vec3.UP, -held.way * 180 / Math.PI)))
      spin.transformVector(wrist.set(-wristBack, 0, 0), wrist)
      const wx = x + wrist.x * 545, wy = y + wrist.z * 545, wz = dice.z + dice.half * 3 + held.up * reach + wrist.y * 545
      const ex = held.x - Math.cos(held.way) * 215, ey = held.y - Math.sin(held.way) * 215, ez = dice.z + dice.half * 3 + held.up * reach + 75
      for (const part of thrower) place(part, wx, wy, wz, Math.atan2(ey - wy, ex - wx), Math.atan2(ez - wz, Math.hypot(ex - wx, ey - wy)))
      // The nearer the cup, the smaller and sharper its shadow.
      // Its shadow is soft: the cup is well above the board.
      const spread = dice.half * .42 * (.8 + .3 * Math.min(1.6, held.up))
      dark.setLocalScale(spread, 1, spread)
      place(dark, x, y, dice.z + .5)
    }
    thrown.forEach(({ die, under }, i) => {
      const now = roll.dice[i], seen = !!now && !now.held && !faded('estate')
      show(die, seen)
      show(under, seen)
      if (!now || !seen) return
      const { x, y } = now
      place(die, x, y, dice.z + dice.half + now.up * reach)
      // It rolls over the edge that leads: a turn about the line across its way.
      axis.set(Math.sin(now.way), 0, -Math.cos(now.way))
      spin.setFromAxisAngle(axis, -now.turns * 90)
      die.setRotation(spin.mul(over.setFromAxisAngle(Vec3.UP, i * 40 + 15)))
      const near = 1 - .55 * Math.min(1, now.up)
      under.setLocalScale(near, 1, near)
      place(under, x, y, dice.z + .5)
    })

    // The top: spinning fast, leaning a little as it wanders.
    const whirl = topAt(top, time), hid = faded('chess')
    show(spot, !hid)
    place(spinner, whirl.x, whirl.y, top.z)
    axis.set(Math.cos(whirl.lean), 0, Math.sin(whirl.lean))
    spinner.setRotation(spin.setFromAxisAngle(axis, 7).mul(over.setFromAxisAngle(Vec3.UP, -time * 1500)))
    if (!hid) place(spot, whirl.x, whirl.y, top.z + .5)

    buttons.forEach((b, i) => {
      const { lit: bright, up } = buttonAt(i, time)
      pads[i].forEach((entity, k) => {
        show(entity, bright === (k === 1))
        if (entity.enabled) place(entity, b.x, b.y, b.z + (up < 0 ? up * .6 : up * 11))
      })
    })
    players.forEach(({ way, hand, under }, set) => {
      const { x, y, z, reach: near, high } = playerAt(buttons, set, time), away = (1 - near) * 74
      const hx = x - Math.cos(way) * away, hy = y - Math.sin(way) * away
      for (const part of hand) place(part, hx, hy, z + .4 + high * 34 + (1 - near) * 22, way, -high * .1)
      show(under, near > .55)
      const spread = 6 + high * 3
      under.setLocalScale(spread, 1, spread * .8)
      place(under, hx - Math.cos(way) * 26, hy - Math.sin(way) * 26, z + .5)
    })

    dominoes.row.forEach((d, i) => {
      const { over } = dominoAt(i, clock.toppled), wait = clock.toppled < .5
      place(row[i], d.x, d.y, over * 5, d.heading, -over * Math.PI / 2 + (wait ? Math.sin(clock.toppled * 60 + i) * .05 : 0))
    })
    show(strip, clock.toppled >= toppleAgain)
    const slid = clock.puck ?? puckAt(puck, time)
    place(disc, slid.x, slid.y, puck.z)
    const across = clock.puck ? matchPuck : 1
    disc.setLocalScale(across, 1, across)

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
