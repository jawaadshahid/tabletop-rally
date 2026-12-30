// The Games Room's boss. The car is stuck on the pool table, and whoever holds the cue is after it: the cue ball is always aimed at the
// car. A line shows where the shot would go, and what it would pot. Lead it there, and get out of the way once the line turns red.
// Pot them all to win. No drawing, so that a test can drive it: `shot` says what the cue is doing and `foresee` where a shot would go.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { games } from '../games/games-course.ts'
import { count, down, hop, random } from './rules.ts'
import type { Mark, Rule, Spot, Table, Thing } from './rules.ts'
import { closeCall, nearMiss } from './near-miss.ts'

const { pool } = games.hazards, inner = games.track.colliders.filter(({ name }) => name === 'Cushion')
/** The cloth between the cushions, and the six pockets. */
export const cloth = {
  x0: Math.min(...inner.map(c => c.x + c.halfX)), x1: Math.max(...inner.map(c => c.x - c.halfX)), y0: Math.min(...inner.map(c => c.y + c.halfY)), y1: Math.max(...inner.map(c => c.y - c.halfY)),
  z: pool.z, r: pool.radius, pockets: games.holes.filter(hole => Math.abs(hole.z - pool.z) < 1),
}
export const poolRules = {
  /** Balls to pot, and hits by the cue ball that end it. */
  balls: 6, lives: 3, clock: 180,
  /** s it takes aim for, at first and for the last ball, and s from the line turning red to the shot. */
  aims: [4, 3], locks: [.85, .65],
  /** units/s the cue ball starts at, and how it slows: units/s², and a share each second. */
  shot: 860, slows: 120, drags: .22,
  /** How far off its line to a pocket, in radians, a ball is still steered in. */
  help: .3,
  /** How far to the side of the car's middle it will aim, in units, for the sake of a shot that goes in. */
  leans: 17,
}
type Ball = { x: number; y: number; vx: number; vy: number; gone: boolean; /** The pocket that the line promised it. */ bound?: number }
type Way = { from: { x: number; y: number }; to: { x: number; y: number } }
/** Where a shot goes: the cue ball's way, the ball it meets and that one's way, and the pocket if it goes in. */
export type Foreseen = { way: Way[]; ball?: number; ghost?: { x: number; y: number }; on?: Way; pocket?: number }

const between = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))
/** How far along a way from (x, y) something of radius `reach` round (cx, cy) is met. */
function meets(x: number, y: number, ux: number, uy: number, cx: number, cy: number, reach: number) {
  const dx = cx - x, dy = cy - y, along = dx * ux + dy * uy, off = Math.abs(dy * ux - dx * uy)
  return along > 0 && off < reach ? along - Math.sqrt(reach * reach - off * off) : Infinity
}

export function foresee(balls: Ball[], heading: number, cushions = 1): Foreseen {
  const { x0, x1, y0, y1, r, pockets } = cloth, way: Way[] = []
  let [{ x, y }] = balls, ux = Math.cos(heading), uy = Math.sin(heading)
  for (let bounce = 0; bounce <= cushions; bounce++) {
    const wallX = ux ? ((ux > 0 ? x1 - r : x0 + r) - x) / ux : Infinity, wallY = uy ? ((uy > 0 ? y1 - r : y0 + r) - y) / uy : Infinity, wall = Math.max(0, Math.min(wallX, wallY))
    let first = Infinity, ball = -1
    balls.forEach((other, i) => { if (!i || other.gone) return; const at = meets(x, y, ux, uy, other.x, other.y, 2 * r); if (at < first) [first, ball] = [at, i] })
    if (first < wall) {
      const ghost = { x: x + ux * first, y: y + uy * first }, hit = balls[ball], nx = (hit.x - ghost.x) / (2 * r), ny = (hit.y - ghost.y) / (2 * r), out = Math.atan2(ny, nx)
      way.push({ from: { x, y }, to: ghost })
      // Whichever pocket it is nearest to going into, if nothing is in the way.
      let best = poolRules.help, pocket: number | undefined
      pockets.forEach((hole, i) => {
        const dx = hole.x - hit.x, dy = hole.y - hit.y, far = Math.hypot(dx, dy), turn = Math.atan2(dy, dx) - out, off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
        // A middle pocket cannot be reached along its own cushion.
        if (off >= best || Math.abs(hole.x - (x0 + x1) / 2) < 30 && Math.abs(dy) < Math.abs(dx) * .45) return
        if (balls.some((other, k) => k !== ball && k && !other.gone && meets(hit.x, hit.y, dx / far, dy / far, other.x, other.y, 2 * r - 1) < far)) return
        best = off
        pocket = i
      })
      const end = pocket === undefined ? { x: hit.x + nx * 170, y: hit.y + ny * 170 } : pockets[pocket]
      return { way, ball, ghost, on: { from: { x: hit.x, y: hit.y }, to: { x: end.x, y: end.y } }, pocket }
    }
    const to = { x: x + ux * wall, y: y + uy * wall }
    way.push({ from: { x, y }, to })
    ;({ x, y } = to)
    if (wallX < wallY) ux = -ux; else uy = -uy
  }
  return { way }
}

export function poolBoss(table: Table): Rule {
  const { x0, x1, y0, y1, z, r, pockets } = cloth, me = table.race.driver(0), { car } = me, next = random(table.seed + 11), air = table.air!, most = poolRules.lives + Number(table.ease)
  const balls: Ball[] = [], middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, view = { ...middle, z, boundary: { width: 700, height: 700 } }
  const free = (x: number, y: number, room: number, but = -1) => balls.every((ball, i) => i === but || ball.gone || Math.hypot(ball.x - x, ball.y - y) > room)
  // The cue ball on one side, and the rest wherever there is room, clear of the pockets and the cushions.
  balls.push({ x: x0 + 210, y: middle.y + (next() - .5) * 180, vx: 0, vy: 0, gone: false })
  while (balls.length <= poolRules.balls) {
    const x = x0 + 90 + next() * (x1 - x0 - 180), y = y0 + 80 + next() * (y1 - y0 - 160)
    if (free(x, y, 120) && pockets.every(hole => Math.hypot(hole.x - x, hole.y - y) > 110) && Math.hypot(car.x - x, car.y - y) > 90) balls.push({ x, y, vx: 0, vy: 0, gone: false })
  }
  const shot = { heading: 0, stage: 'aim' as 'aim' | 'lock' | 'roll', since: -1.2 }
  let plan: Foreseen = { way: [] }, hits = 0, potted = 0, left = poolRules.clock, struck = false, guided = false, ended = -1, asked: Controls | undefined, thisShot = 0
  /** The cue ball has come this near without touching, and that has been counted. */
  let near = false, counted = false
  const cue = () => balls[0], over = () => hits >= most, part = () => potted / Math.max(1, poolRules.balls - 1), timed = ([first, last]: number[]) => (first + (last - first) * Math.min(1, part())) * (table.ease ? 1.25 : 1)
  const turn = (to: typeof shot.stage) => { shot.stage = to; shot.since = 0 }

  /** Still at the car, but at whichever part of it makes for a shot that goes in. */
  function lean(at: number) {
    const far = Math.max(60, Math.hypot(car.x - cue().x, car.y - cue().y))
    for (let i = 0; i <= 8; i++) for (const way of i ? [1, -1] : [1]) { const heading = at + way * i / 8 * poolRules.leans / far; if (foresee(balls, heading).pocket !== undefined) return heading }
    return at
  }
  /** How far a point is from the car's body. */
  const fromCar = (x: number, y: number) => {
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading), dx = x - car.x, dy = y - car.y, u = dx * cos + dy * sin, v = dy * cos - dx * sin
    const offU = u - between(u, -carHalfLength, carHalfLength), offV = v - between(v, -carHalfWidth, carHalfWidth), gap = Math.hypot(offU, offV)
    return { gap, nx: gap ? (offU * cos - offV * sin) / gap : 1, ny: gap ? (offU * sin + offV * cos) / gap : 0 }
  }

  function roll() {
    let moving = false
    balls.forEach((ball, i) => {
      if (ball.gone) return
      const fast = Math.hypot(ball.vx, ball.vy)
      if (fast < 1) { ball.vx = ball.vy = 0; return }
      moving = true
      if (ball.bound !== undefined) {
        // On its way in: straight there, past anything.
        const hole = pockets[ball.bound], way = Math.atan2(hole.y - ball.y, hole.x - ball.x)
        ball.vx = Math.cos(way) * fast
        ball.vy = Math.sin(way) * fast
      }
      // Nobody waits for the last inch.
      const keep = ball.bound !== undefined ? 1 : Math.max(0, fast - (poolRules.slows + poolRules.drags * fast + (shot.since > 2.4 ? 500 : 0)) * fixedStep) / fast
      ball.vx *= keep
      ball.vy *= keep
      ball.x += ball.vx * fixedStep
      ball.y += ball.vy * fixedStep
      if (pockets.some(hole => Math.hypot(hole.x - ball.x, hole.y - ball.y) < hole.radius + 5)) {
        ball.gone = true
        ball.bound = undefined
        ball.vx = ball.vy = 0
        if (i) { potted++; thisShot++; table.moment('take'); const more = poolRules.balls - potted; table.say(more ? `${thisShot > 1 ? 'Two in one!' : 'Potted!'} ${more} to go.` : 'That’s the lot!', 1.8) }
        return
      }
      if (ball.bound !== undefined) return
      if (ball.x < x0 + r && ball.vx < 0 || ball.x > x1 - r && ball.vx > 0) { ball.vx *= -.85; ball.vy *= .85; ball.x = between(ball.x, x0 + r, x1 - r) }
      if (ball.y < y0 + r && ball.vy < 0 || ball.y > y1 - r && ball.vy > 0) { ball.vy *= -.85; ball.vx *= .85; ball.y = between(ball.y, y0 + r, y1 - r) }
    })
    for (let i = 0; i < balls.length; i++) for (let k = i + 1; k < balls.length; k++) {
      const a = balls[i], b = balls[k], dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1
      if (a.gone || b.gone || a.bound !== undefined || b.bound !== undefined || far >= 2 * r) continue
      const nx = dx / far, ny = dy / far, push = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny, apart = (2 * r - far) / 2
      a.x -= nx * apart; a.y -= ny * apart; b.x += nx * apart; b.y += ny * apart
      if (push <= 0) continue
      a.vx -= nx * push * .96; a.vy -= ny * push * .96; b.vx += nx * push * .96; b.vy += ny * push * .96
      // The line said that it would go in, so it does.
      if (!i && !guided && plan.ball === k && plan.pocket !== undefined) {
        const fast = Math.max(Math.hypot(b.vx, b.vy), 440), hole = pockets[plan.pocket], far = Math.hypot(hole.x - b.x, hole.y - b.y) || 1
        Object.assign(b, { bound: plan.pocket, vx: (hole.x - b.x) / far * fast, vy: (hole.y - b.y) / far * fast })
      }
      if (!i) guided = true
    }
    const ball = cue(), { gap, nx, ny } = fromCar(ball.x, ball.y), fast = Math.hypot(ball.vx, ball.vy)
    if (!struck && !ball.gone && fast > 140 && gap < r && down(car)) {
      struck = guided = true
      hits++
      const [vx, vy] = [ball.vx, ball.vy], into = Math.min(0, vx * nx + vy * ny)
      ball.vx = (vx - 1.7 * into * nx) * .5
      ball.vy = (vy - 1.7 * into * ny) * .5
      hop(car, 0, 190)
      car.vx = vx * .22
      car.vy = vy * .22
      table.moment('grab')
      table.say(over() ? '' : most - hits > 1 ? `Hit! ${most - hits} lives left.` : 'Hit! Last life.', 2)
    } else if (!struck && !counted && !ball.gone && fast > 140 && down(car)) {
      // Past the car within a whisker, and on its way.
      if (gap < r + nearMiss.within) near = true
      else if (near) { counted = true; closeCall(car, table.moment) }
    }
    return moving
  }

  /** The car goes round balls that are lying still, and no pocket or cushion lets it off the table. */
  function hold() {
    if (car.phase === 'crashed' || car.phase === 'fall' || Math.abs(car.z - z) > 90 || Math.abs(car.x - middle.x) > 700 || Math.abs(car.y - middle.y) > 420) {
      clearDrift(car)
      const spot = [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ x: middle.x + (i - 3.5) * 110, y: middle.y })).find(({ x, y }) => free(x, y, 60)) ?? middle
      Object.assign(car, { ...spot, z, vx: 0, vy: 0, vz: 0, lift: 0, pitch: 0, roll: 0, phase: 'surface', wreck: undefined })
      return
    }
    const cos = Math.abs(Math.cos(car.heading)), sin = Math.abs(Math.sin(car.heading)), longX = cos * carHalfLength + sin * carHalfWidth, longY = sin * carHalfLength + cos * carHalfWidth
    const back = (nx: number, ny: number, by: number) => { car.x += nx * by; car.y += ny * by; const into = car.vx * nx + car.vy * ny; if (into < 0) { car.vx -= nx * into * 1.2; car.vy -= ny * into * 1.2 } }
    if (car.x < x0 + longX) back(1, 0, x0 + longX - car.x)
    if (car.x > x1 - longX) back(-1, 0, car.x - x1 + longX)
    if (car.y < y0 + longY) back(0, 1, y0 + longY - car.y)
    if (car.y > y1 - longY) back(0, -1, car.y - y1 + longY)
    for (const hole of pockets) { const dx = car.x - hole.x, dy = car.y - hole.y, far = Math.hypot(dx, dy), least = hole.radius + 22; if (far < least) back(dx / far, dy / far, least - far) }
    if (!down(car)) return
    balls.forEach((ball, i) => {
      if (ball.gone || !i && shot.stage === 'roll') return
      const { gap, nx, ny } = fromCar(ball.x, ball.y)
      if (gap < r) back(-nx, -ny, r - gap)
    })
  }

  /** The cue ball comes back, if it went down itself, and everything has stopped. */
  function again() {
    const ball = cue()
    if (ball.gone) {
      const spot = Array.from({ length: 40 }, () => ({ x: x0 + 120 + next() * (x1 - x0 - 240), y: y0 + 110 + next() * (y1 - y0 - 220) })).find(({ x, y }) => free(x, y, 60, 0) && Math.hypot(car.x - x, car.y - y) > 240) ?? middle
      Object.assign(ball, spot, { vx: 0, vy: 0, gone: false })
    }
    thisShot = 0
    turn('aim')
  }

  function show() {
    const drawn = shot.stage === 'roll' ? Math.max(0, 1 - shot.since / .5) : 1, pull = shot.stage === 'lock' ? Math.min(1, shot.since / (timed(poolRules.locks) * .8)) : shot.stage === 'roll' ? 0 : .25
    air.pool = { cue: { x: shot.stage === 'roll' ? from.x : cue().x, y: shot.stage === 'roll' ? from.y : cue().y, heading: shot.heading, pull, shown: drawn > 0 && ended < 0 && shot.since > -.6 }, balls: Array.from({ length: pool.balls.length }, (_, i) => balls[i] && !balls[i].gone ? { ...balls[i] } : undefined) }
  }
  let from = { x: cue().x, y: cue().y }
  show()

  const strip = (kind: Thing['kind'], { from: a, to: b }: Way, wide: number): Thing => ({ kind, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: z + 1.6, heading: Math.atan2(b.y - a.y, b.x - a.x), size: [Math.hypot(b.x - a.x, b.y - a.y), wide, 1] })
  return {
    shot: () => ({ ...shot, plan, balls }),
    before(controls) { return asked = controls },
    step() {
      shot.since += fixedStep
      left = Math.max(0, left - fixedStep)
      if (ended >= 0) { ended += fixedStep; roll(); hold(); show(); return }
      if (shot.stage === 'aim' || shot.stage === 'lock') {
        if (shot.stage === 'aim') {
          // It follows the car round, quickly at first and then as fast as the car moves.
          const off = lean(Math.atan2(car.y - cue().y, car.x - cue().x)) - shot.heading
          shot.heading += Math.atan2(Math.sin(off), Math.cos(off)) * (shot.since < 0 ? 1 : Math.min(1, 14 * fixedStep))
          plan = foresee(balls, shot.heading)
          if (shot.since >= timed(poolRules.aims) && down(car)) { turn('lock'); table.moment('warn'); table.say(plan.pocket !== undefined ? 'Dodge! That’ll go in!' : 'Dodge!', .9) }
        } else if (shot.since >= timed(poolRules.locks)) {
          from = { x: cue().x, y: cue().y }
          Object.assign(cue(), { vx: Math.cos(shot.heading) * poolRules.shot, vy: Math.sin(shot.heading) * poolRules.shot })
          struck = guided = near = counted = false
          turn('roll')
          table.moment('bang')
        }
      } else if (!roll() && shot.since > .5) again()
      hold()
      const ball = cue().gone ? middle : cue(), quick = 1 - Math.exp(-3 * fixedStep)
      view.x += (car.x * .6 + ball.x * .25 + middle.x * .15 - view.x) * quick
      view.y += (car.y * .6 + ball.y * .25 + middle.y * .15 - view.y) * quick
      show()
      if (over() || potted >= poolRules.balls) { ended = 0; if (!over()) table.moment('good') }
    },
    outcome: () => over() && ended > 1.4 ? { stars: 0, line: `Snookered, with ${count(poolRules.balls - potted, 'ball')} still to pot.` }
      : potted >= poolRules.balls && ended > 1.4 ? { stars: 3 - Math.min(2, hits), line: hits ? `Table cleared. Hit ${hits === 1 ? 'once' : hits === 2 ? 'twice' : hits + ' times'}.` : 'Table cleared, and not a scratch on you!' }
      : left ? undefined : { stars: 0, line: `Time. ${count(poolRules.balls - potted, 'ball')} still on the table.` },
    done: () => Math.min(1, potted / poolRules.balls),
    hud: () => `Potted ${potted} of ${poolRules.balls} · ${most - hits === 1 ? '1 life' : most - hits + ' lives'}`,
    clock: () => left,
    camera: () => view,
    goal: () => ({ x: cue().x, y: cue().y, z }),
    things() {
      if (shot.stage === 'roll' || ended >= 0 || shot.since < 0) return []
      const kind = shot.stage === 'lock' ? 'shotLine' : 'aimLine'
      return [...plan.way.map(way => strip(kind, way, shot.stage === 'lock' ? 7 : 4)), ...plan.on ? [strip(plan.pocket === undefined ? 'missLine' : 'potLine', plan.on, plan.pocket === undefined ? 4 : 7)] : []]
    },
    marks() {
      if (shot.stage === 'roll' || ended >= 0 || shot.since < 0) return []
      const at = ({ x, y }: { x: number; y: number }): Spot => ({ x, y, z }), found: Mark[] = []
      if (plan.ghost) found.push({ ...at(plan.ghost), radius: r + 2, tone: 'ghost' })
      if (plan.pocket !== undefined) found.push({ ...at(pockets[plan.pocket]), radius: 44, tone: 'pot' })
      return found
    },
    advice: { drive() {
      const ball = cue(), still: Controls = { left: false, right: false, gas: false, brake: false }
      const go = (x: number, y: number, near: number, quick: number): Controls => {
        const dx = x - car.x, dy = y - car.y, far = Math.hypot(dx, dy), off = Math.atan2(Math.sin(Math.atan2(dy, dx) - car.heading), Math.cos(Math.atan2(dy, dx) - car.heading)), back = Math.abs(off) > 1.7, speed = Math.hypot(car.vx, car.vy)
        if (far < near) return { ...still, brake: speed > 30 }
        const bend = back ? Math.atan2(Math.sin(off + Math.PI), Math.cos(off + Math.PI)) : off, ok = speed < Math.min(quick, far * 2.2 + 30)
        return { ...still, gas: ok && !back, brake: ok && back, steering: between(bend * 2.4, -1, 1) * (back ? -1 : 1) }
      }
      if (shot.stage !== 'aim') {
        // Off the line, whichever way the car is already pointing.
        const side = -Math.sin(shot.heading) * Math.cos(car.heading) + Math.cos(shot.heading) * Math.sin(car.heading), off = (car.y - ball.y) * Math.cos(shot.heading) - (car.x - ball.x) * Math.sin(shot.heading)
        if (shot.stage === 'roll' && (struck || shot.since > .8)) return still
        const way = Math.abs(off) > 14 ? Math.sign(off) : Math.sign(side) || 1
        return { ...still, gas: side * way >= 0, brake: side * way < 0, steering: Math.abs(side) > .8 ? 0 : Math.sign(way) * (Math.cos(car.heading - shot.heading) > 0 ? 1 : -1) }
      }
      // A place from where the shot goes in, the nearest of all there are.
      let best: { x: number; y: number } | undefined, least = Infinity
      for (let i = 0; i < 72; i++) {
        const heading = i * Math.PI / 36, seen = foresee(balls, heading, 0)
        if (seen.pocket === undefined) continue
        for (const far of [110, 160, 220, 290]) {
          const x = ball.x + Math.cos(heading) * far, y = ball.y + Math.sin(heading) * far, cost = Math.hypot(x - car.x, y - car.y)
          if (cost < least && x > x0 + 45 && x < x1 - 45 && y > y0 + 45 && y < y1 - 45 && free(x, y, 52)) { least = cost; best = { x, y } }
        }
      }
      return best ? go(best.x, best.y, 10, 260) : go(middle.x, middle.y, 60, 200)
    } },
  } as Rule & { shot(): unknown }
}
