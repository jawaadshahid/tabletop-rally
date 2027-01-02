// The Games Room's boss. The car is stuck on the pool table, and whoever holds the cue is after it: the cue ball is always aimed at the
// car. A line shows where the shot would go, and what it would pot. Lead it there, and get out of the way once the line turns red.
// It starts with a break off the rack. Pot them all to win, the black last: the black down before the others loses the game, and
// whatever goes down on a shot that the cue ball follows in comes back on to the table. No drawing, so that a test can drive it: `shot` says what the cue is doing and `foresee` where a shot would go.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { games } from '../games/games-course.ts'
import { count, down, random, thrown } from './rules.ts'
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
  balls: 6, lives: 3, clock: 240,
  /** The break off: s the cue is drawn back for, and units/s the cue ball starts at. */
  breaks: { draws: 1.3, shot: 1650 },
  /** s the black's way into a pocket shows as a warning before the cue can be drawn back on it. */
  warns: .7,
  /** s a car that was struck lies on its roof before it is set down where it was. */
  flipped: 1.3,
  /** s it takes aim for, at first and for the last ball, and s from the line turning red to the shot. */
  aims: [3.4, 2.8], locks: [.85, .65],
  /** units/s the cue ball starts at, and how it slows: units/s², and a share each second. */
  shot: 860, slows: 120, drags: .22,
  /** How far off its line to a pocket, in radians, a ball is still steered in. */
  help: .24,
  /** How far to the side of the car's middle it will aim, in units, for the sake of a shot that goes in. */
  leans: 10,
}
type Ball = { x: number; y: number; vx: number; vy: number; gone: boolean; /** The pocket that the line promised it. */ bound?: number; /** The number on it: 0 the cue ball, 8 the black. */ n: number; /** Which of the table's sixteen it is drawn as (hazard-shapes.ts). */ slot: number }
/** The balls of this game, by the number on each: five colours and the black. Each with which of the table's sixteen it is, and its place in the rack: the black in the middle of the back row. */
const racked: [n: number, slot: number, place: number][] = [[1, 1, 1], [2, 3, 2], [3, 6, 3], [4, 10, 4], [8, 5, 5], [5, 11, 6]]
/** The colours they are painted (pool-things.ts), for the rail on the page that shows what has gone down. */
export const ballPaint: Record<number, string> = { 1: '#f0bb14', 2: '#1c3f9c', 3: '#cc2a1c', 4: '#56277f', 5: '#e8691a', 8: '#15161a' }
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
  // The cue ball at one end and the rack at the other, as the table has them for its race; the car to one side of the two.
  const [headX, headY] = pool.balls[0].path[0], inside = (x: number, y: number) => x > x0 + 60 && x < x1 - 60 && y > y0 + 60 && y < y1 - 60
  balls.push({ ...(inside(headX, headY) ? { x: headX, y: headY } : { x: x1 - 210, y: middle.y }), vx: 0, vy: 0, gone: false, n: 0, slot: 0 })
  for (const [n, slot, place] of racked) { const [x, y] = pool.balls[place].path[0]; balls.push({ x, y, vx: 0, vy: 0, gone: false, n, slot }) }
  Object.assign(car, { x: middle.x, y: middle.y + (car.y > middle.y ? 1 : -1) * (y1 - y0) * .3, heading: Math.atan2(0, balls[1].x - balls[0].x), vx: 0, vy: 0 })
  const shot = { heading: Math.atan2(balls[1].y - balls[0].y, balls[1].x - balls[0].x) + (next() - .5) * .016, stage: 'break' as 'break' | 'aim' | 'lock' | 'roll', since: -1.2 }
  let plan: Foreseen = { way: [] }, hits = 0, potted = 0, left = poolRules.clock, struck = false, guided = false, ended = -1, asked: Controls | undefined, breaking = false, early = false, warned = 0
  /** What has gone down, in order, by the number on each; which went down on this shot; and where a car that was struck is to be set down again. */
  const order: number[] = [], thisShot: Ball[] = []
  let knocked: { x: number; y: number; heading: number; for: number } | undefined
  const black = () => balls.find(ball => ball.n === 8)!, colours = () => balls.filter(ball => ball.n && ball.n !== 8 && !ball.gone).length
  /** Would this shot put the black down while there are colours on the table? */
  const tooSoon = (seen: Foreseen) => seen.pocket !== undefined && balls[seen.ball!].n === 8 && colours() > 0
  /** The cue ball has come this near without touching, and that has been counted. */
  let near = false, counted = false
  const cue = () => balls[0], over = () => hits >= most, part = () => potted / Math.max(1, poolRules.balls - 1), timed = ([first, last]: number[]) => (first + (last - first) * Math.min(1, part())) * (table.ease ? 1.25 : 1)
  let turns = 0, seenWays: { at: number; ways: number[] } | undefined
  const turn = (to: typeof shot.stage) => { shot.stage = to; shot.since = 0; turns++ }

  /** Still at the car, but at whichever part of it makes for a shot that goes in. */
  function lean(at: number) {
    const far = Math.max(60, Math.hypot(car.x - cue().x, car.y - cue().y))
    for (let i = 0; i <= 8; i++) for (const way of i ? [1, -1] : [1]) { const heading = at + way * i / 8 * poolRules.leans / far, seen = foresee(balls, heading); if (seen.pocket !== undefined && !tooSoon(seen)) return heading }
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
      const hole = pockets.find(hole => Math.hypot(hole.x - ball.x, hole.y - ball.y) < hole.radius + 5)
      // The black only goes down off a shot that was lined up on it: knocked there by another ball, it rattles in the jaws and stays up.
      if (hole && ball.n === 8 && ball.bound === undefined && !breaking && colours()) {
        const dx = ball.x - hole.x, dy = ball.y - hole.y, far = Math.hypot(dx, dy) || 1, out = hole.radius + 6
        Object.assign(ball, { x: hole.x + dx / far * out, y: hole.y + dy / far * out, vx: dx / far * fast * .35, vy: dy / far * fast * .35 })
      } else if (hole) {
        ball.gone = true
        ball.bound = undefined
        ball.vx = ball.vy = 0
        if (i) { potted++; thisShot.push(ball); order.push(ball.n); table.moment('take') }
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
      car.vx = vx * .22
      car.vy = vy * .22
      // Over it goes, and it is set down again where it was.
      knocked = { x: car.x, y: car.y, heading: car.heading, for: 0 }
      thrown(car, Math.atan2(vy, vx))
      table.moment('grab')
    } else if (!struck && !counted && !ball.gone && fast > 140 && down(car)) {
      // Past the car within a whisker, and on its way.
      if (gap < r + nearMiss.within) near = true
      else if (near) { counted = true; closeCall(car, table.moment) }
    }
    return moving
  }

  /** The car goes round balls that are lying still, and no pocket or cushion lets it off the table. */
  function hold() {
    if (knocked) {
      knocked.for += fixedStep
      car.x = between(car.x, x0 + 20, x1 - 20)
      car.y = between(car.y, y0 + 20, y1 - 20)
      if (knocked.for < poolRules.flipped) return
      const spot = [0, 1, 2, 3, 4, 5, 6].flatMap(ring => Array.from({ length: ring ? 8 : 1 }, (_, k) => ({ x: knocked!.x + ring * 45 * Math.cos(k * Math.PI / 4), y: knocked!.y + ring * 45 * Math.sin(k * Math.PI / 4) }))).find(({ x, y }) => inside(x, y) && free(x, y, 50)) ?? middle
      clearDrift(car)
      Object.assign(car, { ...spot, z, heading: knocked.heading, vx: 0, vy: 0, vz: 0, lift: 0, pitch: 0, roll: 0, phase: 'surface', wreck: undefined })
      knocked = undefined
      return
    }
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

  /** Back on the table, wherever there is room. */
  function respot(ball: Ball, clear = 60) {
    const spot = Array.from({ length: 40 }, () => ({ x: x0 + 120 + next() * (x1 - x0 - 240), y: y0 + 110 + next() * (y1 - y0 - 220) })).find(({ x, y }) => free(x, y, clear, balls.indexOf(ball)) && Math.hypot(car.x - x, car.y - y) > (ball.n ? 110 : 240)) ?? middle
    Object.assign(ball, spot, { vx: 0, vy: 0, gone: false, bound: undefined })
    if (ball.n) { potted--; order.splice(order.lastIndexOf(ball.n), 1) }
  }
  /** Everything has stopped. The cue ball comes back if it went down itself, and so does whatever went down with it; the black
   *  comes back off the break; and the black down while there are colours left is the end of it. */
  function again() {
    const foul = cue().gone
    if (foul) { for (const ball of thisShot) respot(ball); respot(cue()); if (thisShot.length) table.moment('dud') }
    else if (breaking && black().gone) respot(black())
    else if (black().gone && colours()) { early = true; ended = 0 }
    breaking = false
    thisShot.length = 0
    if (!early && potted >= poolRules.balls) { ended = 0; table.moment('good') }
    turn('aim')
  }

  function show() {
    const drawn = shot.stage === 'roll' ? Math.max(0, 1 - shot.since / .5) : 1, pull = shot.stage === 'lock' ? Math.min(1, shot.since / (timed(poolRules.locks) * .8)) : shot.stage === 'break' ? Math.max(.25, Math.min(1, shot.since / (poolRules.breaks.draws * .85))) : shot.stage === 'roll' ? 0 : .25
    air.pool = { cue: { x: shot.stage === 'roll' ? from.x : cue().x, y: shot.stage === 'roll' ? from.y : cue().y, heading: shot.heading, pull, shown: drawn > 0 && ended < 0 && shot.since > -.6 }, balls: Array.from({ length: pool.balls.length }, (_, slot) => { const ball = balls.find(each => each.slot === slot); return ball && !ball.gone ? { ...ball } : undefined }) }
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
      if (shot.stage === 'break') {
        // The break off: straight at the front of the rack, and nothing of it counts against the car.
        if (shot.since >= poolRules.breaks.draws) {
          from = { x: cue().x, y: cue().y }
          Object.assign(cue(), { vx: Math.cos(shot.heading) * poolRules.breaks.shot, vy: Math.sin(shot.heading) * poolRules.breaks.shot })
          struck = guided = counted = breaking = true
          turn('roll')
          table.moment('bang')
        }
      } else if (shot.stage === 'aim' || shot.stage === 'lock') {
        if (shot.stage === 'aim') {
          // It follows the car round, quickly at first and then as fast as the car moves.
          const off = lean(Math.atan2(car.y - cue().y, car.x - cue().x)) - shot.heading
          shot.heading += Math.atan2(Math.sin(off), Math.cos(off)) * (shot.since < 0 ? 1 : Math.min(1, 14 * fixedStep))
          plan = foresee(balls, shot.heading)
          // A line that would put the black down too soon has to have been showing for a while before the cue is drawn back on it.
          warned = tooSoon(plan) ? warned + fixedStep : 0
          if (shot.since >= timed(poolRules.aims) && down(car) && (!warned || warned >= poolRules.warns)) { turn('lock'); table.moment('warn') }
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
      if (over() && ended < 0) ended = 0
    },
    outcome: () => early && ended > 1.4 ? { stars: 0, line: `The black went down with ${count(colours(), 'ball')} still on the table.` } : over() && ended > 1.4 ? { stars: 0, line: `Snookered, with ${count(poolRules.balls - potted, 'ball')} still to pot.` }
      : !early && potted >= poolRules.balls && ended > 1.4 ? { stars: 3 - Math.min(2, hits), line: hits ? `Table cleared. Hit ${hits === 1 ? 'once' : hits === 2 ? 'twice' : hits + ' times'}.` : 'Table cleared, and not a scratch on you!' }
      : left ? undefined : { stars: 0, line: `Time. ${count(poolRules.balls - potted, 'ball')} still on the table.` },
    done: () => Math.min(1, potted / poolRules.balls),
    hud: () => `${colours() ? 'Black last' : 'Now the black'} · ${most - hits === 1 ? '1 life' : most - hits + ' lives'}`,
    /** What has gone down, in order, and what is still up, the black last: for the rail on the page. */
    rail: () => ({ down: [...order], up: balls.filter(ball => ball.n && !ball.gone).map(ball => ball.n).sort((a, b) => Number(a === 8) - Number(b === 8) || a - b) }),
    last: () => ({ x: black().x, y: black().y, z, heading: 0 }),
    settle() {
      for (const ball of balls) if (ball.n) { if (!ball.gone) order.push(ball.n); ball.gone = true }
      Object.assign(black(), { x: pockets[5].x, y: pockets[5].y })
      potted = poolRules.balls
      ended = 2
      show()
    },
    clock: () => left,
    camera: () => view,
    goal: () => ({ x: cue().x, y: cue().y, z }),
    things() {
      if (shot.stage === 'roll' || shot.stage === 'break' || ended >= 0 || shot.since < 0) return []
      const kind = shot.stage === 'lock' ? 'shotLine' : 'aimLine'
      // The black's way into a pocket is drawn as a warning while it would lose the game.
      return [...plan.way.map(way => strip(kind, way, shot.stage === 'lock' ? 4.5 : 2.2)), ...plan.on ? [strip(plan.pocket === undefined ? 'missLine' : tooSoon(plan) ? 'shotLine' : 'potLine', plan.on, plan.pocket === undefined ? 2 : 3.5)] : []]
    },
    marks() {
      if (shot.stage === 'roll' || shot.stage === 'break' || ended >= 0 || shot.since < 0) return []
      const at = ({ x, y }: { x: number; y: number }): Spot => ({ x, y, z }), found: Mark[] = []
      if (plan.ghost) found.push({ ...at(plan.ghost), radius: r + 2, tone: 'ghost' })
      if (plan.pocket !== undefined) found.push({ ...at(pockets[plan.pocket]), radius: 44, tone: tooSoon(plan) ? 'warn' : 'pot' })
      return found
    },
    advice: { drive() {
      const found = (seenWays ??= { at: -1, ways: [] as number[] })
      const ball = cue(), still: Controls = { left: false, right: false, gas: false, brake: false }
      const go = (x: number, y: number, near: number, quick: number): Controls => {
        const dx = x - car.x, dy = y - car.y, far = Math.hypot(dx, dy), off = Math.atan2(Math.sin(Math.atan2(dy, dx) - car.heading), Math.cos(Math.atan2(dy, dx) - car.heading)), back = Math.abs(off) > 1.7, speed = Math.hypot(car.vx, car.vy)
        if (far < near) return { ...still, brake: speed > 30 }
        const bend = back ? Math.atan2(Math.sin(off + Math.PI), Math.cos(off + Math.PI)) : off, ok = speed < Math.min(quick, far * 2.2 + 30)
        return { ...still, gas: ok && !back, brake: ok && back, steering: between(bend * 2.4, -1, 1) * (back ? -1 : 1) }
      }
      if (shot.stage === 'break' || breaking || knocked) return still
      if (shot.stage !== 'aim') {
        // Off the line, whichever way the car is already pointing.
        const side = -Math.sin(shot.heading) * Math.cos(car.heading) + Math.cos(shot.heading) * Math.sin(car.heading), off = (car.y - ball.y) * Math.cos(shot.heading) - (car.x - ball.x) * Math.sin(shot.heading)
        if (shot.stage === 'roll' && (struck || shot.since > .8)) return still
        const way = Math.abs(off) > 14 ? Math.sign(off) : Math.sign(side) || 1
        return { ...still, gas: side * way >= 0, brake: side * way < 0, steering: Math.abs(side) > .8 ? 0 : Math.sign(way) * (Math.cos(car.heading - shot.heading) > 0 ? 1 : -1) }
      }
      // A place from where the shot goes in, the nearest of all there are.
      let best: { x: number; y: number } | undefined, least = Infinity
      // Nothing moves while the cue is aimed, so the ways in are found once a shot: the middle of each spread of them.
      if (found.at !== turns) {
        const good = Array.from({ length: 720 }, (_, i) => { const seen = foresee(balls, i * Math.PI / 360, 0); return seen.pocket !== undefined && !tooSoon(seen) })
        found.at = turns
        found.ways = good.flatMap((ok, i) => { if (!ok || good[(i + 719) % 720]) return []; let long = 1; while (long < 720 && good[(i + long) % 720]) long++; return [(i + (long - 1) / 2) * Math.PI / 360] })
      }
      for (const heading of found.ways) {
        for (const far of [110, 160, 220, 290]) {
          const x = ball.x + Math.cos(heading) * far, y = ball.y + Math.sin(heading) * far, cost = Math.hypot(x - car.x, y - car.y)
          if (cost < least && x > x0 + 45 && x < x1 - 45 && y > y0 + 45 && y < y1 - 45 && free(x, y, 52)) { least = cost; best = { x, y } }
        }
      }
      // Off a line that would put the black down too soon, at once: round the cue ball, whichever way is shorter to a place that is safe.
      if (tooSoon(plan)) {
        const side = best ? Math.sign((best.y - ball.y) * Math.cos(shot.heading) - (best.x - ball.x) * Math.sin(shot.heading)) || 1 : 1
        return go(car.x - Math.sin(shot.heading) * side * 120, car.y + Math.cos(shot.heading) * side * 120, 5, 420)
      }
      // With the cue about to be drawn back, a line that is safe is not left for one that might not be.
      if (timed(poolRules.aims) - shot.since < .9 && (plan.pocket !== undefined || least > 90)) return { ...still, brake: Math.hypot(car.vx, car.vy) > 20 }
      return best ? go(best.x, best.y, 10, 260) : go(middle.x, middle.y, 60, 200)
    } },
  } as Rule & { shot(): unknown }
}
