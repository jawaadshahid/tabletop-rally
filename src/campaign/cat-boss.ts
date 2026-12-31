// The Study's boss, on a floor of its own that is fenced in with rulers (layouts.ts): the cat, a ball of yarn and the car, and nothing else.
// Whatever the cat goes for gets a ring. Once the ring is red it stays where it is, and the cat lands in it a moment later: on a car
// that is still inside it, or else on the yarn if that is. Five times the yarn has to be under it, in three kinds of round:
//   1. It sits and waits. Push the yarn over to it and back off.
//   2. Twice it comes for the yarn in bounds, but only cares for it once it rolls. Give it a shove when the cat is near, and get away quicker.
//   3. Twice it has had enough of yarn and comes for the car, but it only pounces on one that holds still. Its ring follows the car,
//      yellow, and then turns red: so stop beside the yarn, and go when it does. There is just time enough from a standstill.
// No drawing, so that a test can drive it: `cat` says what there is to see.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { CatNow } from '../office/office-motion.ts'
import { den } from './layouts.ts'
import { clamp, count, down, hop, lives, random } from './rules.ts'
import type { Rule, Table } from './rules.ts'
import { closeCall, justMissed } from './near-miss.ts'

export const yarnRadius = 30
/** How near to the middle of the ring a car is still caught, and the yarn still landed on. The ring is drawn this big. */
export const pounceReach = 92
/** Round by round: what it goes for, whether it comes to it, s from the ring turning red to the leap, and for how many of those the ring
 *  stands still at the end. A ring on the yarn goes where the yarn goes. `says` is what the first of its kind is told. */
export const rounds = [
  { wants: 'yarn', comes: false, warning: 1.25, locked: 0, says: 'Push the yarn over to the cat!' },
  { wants: 'yarn', comes: true, warning: 1.05, locked: 0, says: 'Now it comes for the yarn. Shove it when the cat is near!' }, { wants: 'yarn', comes: true, warning: .85, locked: 0 },
  { wants: 'car', comes: true, warning: 1.7, locked: .8, says: 'Now it wants you! Stop beside the yarn and let it come.' }, { wants: 'car', comes: true, warning: 1.45, locked: .7 }] as readonly { wants: 'yarn' | 'car'; comes: boolean; warning: number; locked: number; says?: string }[]
const leapFor = .36, tangleFor = 1.5, boundFor = .42, crouch = 106
/** How near the yarn has to be before it gathers itself, how near it comes to a car before it does, how far one bound takes it and s
 *  it sits between two, and s without getting any yarn before it has had enough of the whole thing. */
const near = 240, stalks = 300, bound = 200, rests = .8, bored = 90
/** Yarn this near a fence rolls back out by itself, so that it never lies where a car cannot get behind it. A car is 38 long. */
const cushion = 90
/** A car going slower than this, in units a second, is holding still, and after this many s of it the cat has noticed. */
const idle = 90, notices = .3

type State = 'sits' | 'bounds' | 'ready' | 'leap' | 'tangled' | 'missed' | 'flees'
export function catBoss(table: Table, { soaks }: { soaks: number }): Rule & { /** For a test: which round, and what it is doing. */ now(): { round: number; state: State; ring: { x: number; y: number } } } {
  const { race } = table, me = race.driver(0), { car } = me, life = lives(table.ease, soaks), next = random(table.seed), tangles = rounds.length
  const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0 }, ring = { x: 0, y: 0, z: 0 }
  const at = { x: 0, y: 0, z: 0, heading: 0, lift: 0 }, cat: CatNow = { spot: 0, mood: 'watch', since: 0, bearing: 0, at, ball }
  let tangled = 0, state: State = 'sits', since = 0, clock = 0, from = { ...at }, to = { x: 0, y: 0 }, told = -1, waited = 0, caught = false, yawned = false, held = 0, red = false
  /** Where the game's own driver waits beside the yarn (`park`). */
  let bay: { x: number; y: number; heading: number; yarn: { x: number; y: number } } | undefined, lined = false
  /** Has the ring stopped where it is? One on the yarn has from the start. */
  const set = () => state === 'leap' || state === 'ready' && (round().wants === 'yarn' || since >= round().warning - round().locked)
  const round = () => rounds[Math.min(tangled, rounds.length - 1)]
  const mood = (now: CatNow['mood']) => { if (cat.mood !== now) { cat.mood = now; cat.since = 0 } }
  const turn = (now: State) => { state = now; since = 0 }
  const facing = (x: number, y: number, quick: number) => { const wish = Math.atan2(y - at.y, x - at.x) - at.heading; at.heading += Math.atan2(Math.sin(wish), Math.cos(wish)) * Math.min(1, quick * fixedStep) }
  const livesLeft = () => life.left() === 1 ? '1 life left.' : life.left() + ' lives left.'
  const speed = () => Math.hypot(ball.vx, ball.vy), far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
  /** Somewhere on the floor that it can sit, or the yarn can lie. */
  const inside = (x: number, y: number, edge: number) => ({ x: clamp(x, den.x0 + edge, den.x1 - edge), y: clamp(y, den.y0 + edge, den.y1 - edge) })
  const seats = [[.14, .16], [.5, .12], [.86, .16], [.88, .5], [.86, .84], [.5, .88], [.14, .84], [.12, .5]].map(([x, y]) => ({ x: den.x0 + (den.x1 - den.x0) * x, y: den.y0 + (den.y1 - den.y0) * y }))

  /** The start of a round: the cat somewhere well away from the car, and the yarn out on the floor. */
  function lay(first = false) {
    const seat = first ? seats[1] : seats.map(seat => ({ seat, away: far(seat, car) })).sort((a, b) => b.away - a.away).slice(0, 3)[Math.floor(next() * 3)].seat
    Object.assign(at, seat, { z: 0, lift: 0, heading: Math.atan2((den.y0 + den.y1) / 2 - seat.y, (den.x0 + den.x1) / 2 - seat.x) })
    // At first it lies between the two, then near the car, and once the cat wants the car, out in the middle of the floor with room all round it.
    const wants = round().wants === 'car' ? { x: 2 * (den.x0 + den.x1) / 2 - car.x, y: 2 * (den.y0 + den.y1) / 2 - car.y } : round().comes ? { x: car.x + (car.x - at.x) * .1, y: car.y + (car.y - at.y) * .1 } : { x: (car.x + at.x) / 2, y: (car.y + at.y) / 2 }
    const edge = round().wants === 'car' ? 190 : 110
    let spot = inside(wants.x + (next() - .5) * 120, wants.y + (next() - .5) * 120, edge)
    // Never under the car, and never so near a cat that wants it that there is nothing to do.
    if (far(spot, car) < 130) spot = inside(spot.x + (spot.x < (den.x0 + den.x1) / 2 ? 170 : -170), spot.y, edge)
    if (round().wants === 'yarn' && far(spot, at) < near + 90) { const away = Math.atan2(spot.y - at.y, spot.x - at.x); spot = inside(at.x + Math.cos(away) * (near + 110), at.y + Math.sin(away) * (near + 110), edge) }
    Object.assign(ball, spot, { z: 0, vx: 0, vy: 0 })
    waited = held = 0
    caught = false
    mood('watch')
    turn('sits')
    if (told < tangled) { told = tangled; const { says } = round(); if (says) table.say(says, 2.4) }
  }

  /** The bumper pushes it, the fences send it back, the floor beside them rolls it back out, and it slows down by itself. */
  function roll() {
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading), dx = ball.x - car.x, dy = ball.y - car.y
    const u = dx * cos + dy * sin, v = dy * cos - dx * sin, nearU = clamp(u, -carHalfLength, carHalfLength), nearV = clamp(v, -carHalfWidth, carHalfWidth), gap = Math.hypot(u - nearU, v - nearV)
    if (down(car) && car.z < 50 && gap < yarnRadius) {
      const nx = gap ? ((u - nearU) * cos - (v - nearV) * sin) / gap : cos, ny = gap ? ((u - nearU) * sin + (v - nearV) * cos) / gap : sin
      ball.x += nx * (yarnRadius - gap)
      ball.y += ny * (yarnRadius - gap)
      const push = (car.vx - ball.vx) * nx + (car.vy - ball.vy) * ny
      if (push > 0) { ball.vx += nx * push * 1.04; ball.vy += ny * push * 1.04 }
    }
    const quick = speed(), left = Math.max(0, quick - (90 + .5 * quick) * fixedStep)
    if (quick > 0) { ball.vx *= left / quick; ball.vy *= left / quick }
    for (const [axis, v, least, most] of [['x', 'vx', den.x0, den.x1], ['y', 'vy', den.y0, den.y1]] as const) {
      const back = (deep: number) => (140 + 260 * deep / cushion) * fixedStep
      if (ball[axis] - least < cushion) ball[v] += back(cushion - (ball[axis] - least))
      if (most - ball[axis] < cushion) ball[v] -= back(cushion - (most - ball[axis]))
    }
    ball.x += ball.vx * fixedStep
    ball.y += ball.vy * fixedStep
    for (const [axis, v, least, most] of [['x', 'vx', den.x0, den.x1], ['y', 'vy', den.y0, den.y1]] as const) {
      if (ball[axis] < least + yarnRadius) { ball[axis] = least + yarnRadius; ball[v] = Math.abs(ball[v]) * .55 }
      if (ball[axis] > most - yarnRadius) { ball[axis] = most - yarnRadius; ball[v] = -Math.abs(ball[v]) * .55 }
    }
  }
  /** One bound, to here. */
  function spring(x: number, y: number) { from = { ...at }; to = inside(x, y, 80); mood('swipe'); turn('bounds') }
  const fly = (part: number, high: number) => { const ease = part * part * (3 - 2 * part); at.x = from.x + (to.x - from.x) * ease; at.y = from.y + (to.y - from.y) * ease; at.lift = 4 * high * part * (1 - part) }

  lay(true)
  return {
    cat,
    now: () => ({ round: Math.min(tangled, rounds.length - 1), state, ring }),
    step() {
      cat.since += fixedStep
      since += fixedStep
      if (state !== 'tangled' && state !== 'flees') clock += fixedStep
      if (!yawned && clock > bored - 25 && state === 'sits') { yawned = true; table.say('The cat is getting bored…', 2) }
      const { wants, comes, warning, locked } = round(), prey = wants === 'car' ? car : ball, look = Math.atan2(prey.y - at.y, prey.x - at.x) - at.heading
      cat.bearing = Math.atan2(Math.sin(look), Math.cos(look))
      held = down(car) && Math.hypot(car.vx, car.vy) < idle ? held + fixedStep : 0
      if (state !== 'tangled' && state !== 'flees') roll()
      if (state === 'sits') {
        facing(prey.x, prey.y, 4)
        const gap = far(prey, at), closing = wants === 'yarn' && speed() > 60 && (ball.vx * (at.x - ball.x) + ball.vy * (at.y - ball.y)) / gap > speed() * .6 && gap / speed() < warning
        // It gathers itself for yarn that is rolling near it or has come right up to it, and for a car near enough that is holding still.
        if (wants === 'car' ? since > rests && gap < stalks && held > notices : (gap < near && (!comes || speed() > 50 || far(ball, car) < 60)) || closing) { Object.assign(ring, { x: prey.x, y: prey.y }); red = false; mood('ready'); turn('ready'); if (wants === 'yarn') { table.moment('warn'); table.say('Back off!', 1) } else table.say('Wait for red…', .9) }
        else if (comes && since > rests && gap > (wants === 'car' ? stalks : near) - 30) { const way = Math.atan2(prey.y - at.y, prey.x - at.x), reach = Math.min(bound, gap - (wants === 'car' ? stalks - 60 : near - 50)); spring(at.x + Math.cos(way) * reach, at.y + Math.sin(way) * reach) }
        else if (comes && (waited += fixedStep) > 5) { waited = 0; table.say(wants === 'yarn' ? 'It only wants yarn that rolls. Give it a shove!' : 'It only pounces on a car that holds still. Stop by the yarn!', 2.2) }
      } else if (state === 'bounds') {
        const part = Math.min(1, since / boundFor)
        facing(to.x, to.y, 14)
        fly(part, 46)
        if (part === 1) { at.lift = 0; mood('watch'); turn('sits') }
      } else if (state === 'ready') {
        facing(prey.x, prey.y, 7)
        // A ring on the yarn goes where the yarn goes. One on the car stops where the car was, a moment before the leap.
        if (since < warning - locked) Object.assign(ring, { x: prey.x, y: prey.y })
        else if (wants === 'car' && !red) { red = true; table.moment('warn'); table.say('Go!', .9) }
        if (wants === 'yarn' && far(ball, at) > 470) { mood('watch'); turn('sits') }
        else if (since >= warning) { from = { ...at }; const way = Math.atan2(ring.y - at.y, ring.x - at.x); to = { x: ring.x - Math.cos(way) * crouch, y: ring.y - Math.sin(way) * crouch }; mood('swipe'); turn('leap') }
      } else if (state === 'leap') {
        const part = Math.min(1, since / leapFor)
        facing(ring.x, ring.y, 14)
        fly(part, 78)
        if (part < 1) return
        at.lift = 0
        // A car that has just crashed by itself has had enough.
        if (far(car, ring) < pounceReach && car.z < 60 && car.phase !== 'crashed') {
          caught = true
          life.lost++
          hop(car, .25, 200)
          table.moment('grab')
          table.say(life.over() ? '' : 'Got you! ' + (life.left() ? livesLeft() : 'Last chance.'), 2.2)
          turn('tangled')
        } else if (far(ball, ring) < pounceReach) {
          tangled++
          clock = 0
          yawned = false
          ball.vx = ball.vy = 0
          table.moment('good')
          table.say(tangled < tangles ? `It got the yarn! ${tangles - tangled} to go.` : 'It’s all tangled up!', 2)
          // Right at the edge of its ring.
          if (justMissed(car, ring, pounceReach, 60)) closeCall(car, table.moment)
          turn('tangled')
        } else {
          table.say(wants === 'car' ? 'Missed! Stop nearer the yarn next time.' : 'Missed!', 1.8)
          if (justMissed(car, ring, pounceReach, 60)) closeCall(car, table.moment)
          mood('wash')
          turn('missed')
        }
      } else if (state === 'missed') {
        if (since > 1.3) { mood('watch'); turn('sits') }
      } else if (state === 'tangled') {
        // It has what it landed on in its paws, and plays with it.
        if (!caught) { ball.x += (at.x + Math.cos(at.heading) * crouch - ball.x) * Math.min(1, 9 * fixedStep); ball.y += (at.y + Math.sin(at.heading) * crouch - ball.y) * Math.min(1, 9 * fixedStep) }
        if (since > .3) mood('play')
        if (since > tangleFor && tangled < tangles && !life.over()) { const seat = seats.map(seat => ({ seat, away: far(seat, car) + far(seat, at) * .3 })).sort((a, b) => b.away - a.away)[0].seat; from = { ...at }; to = seat; mood('swipe'); turn('flees') }
      } else {
        // Off it goes with the yarn, in one bound, to start again somewhere else.
        const part = Math.min(1, since / .7)
        facing(to.x, to.y, 14)
        fly(part, 130)
        if (!caught) Object.assign(ball, inside(at.x + Math.cos(at.heading) * crouch, at.y + Math.sin(at.heading) * crouch, yarnRadius), { z: at.lift })
        if (part === 1) lay()
      }
    },
    outcome: () => life.over() ? { stars: 0, line: 'The cat has a new toy.' } : tangled >= tangles && since > 1.4 ? { stars: life.stars(), line: life.lost ? `One tangled cat. ${count(life.lost, 'swipe')}.` : 'It never laid a paw on you!' } : tangled < tangles && clock > bored ? { stars: 0, line: 'The cat got bored and went to find Ace.' } : undefined,
    done: () => Math.min(1, tangled / tangles),
    hud: () => `Yarn ${Math.min(tangled, tangles)} of ${tangles} · ${livesLeft().slice(0, -1)}`,
    // A ring that is still following the car is yellow, like the yarn's own.
    marks: () => state === 'tangled' || state === 'flees' ? [] : state === 'ready' || state === 'leap' ? [{ ...ring, radius: pounceReach, tone: set() ? 'pounce' : 'warn' }, ...round().wants === 'car' ? [{ x: ball.x, y: ball.y, z: 0, radius: 46, tone: 'warn' as const }] : []] : [{ x: ball.x, y: ball.y, z: 0, radius: 46, tone: 'warn' }],
    // The picture leans towards the cat, so that it is seen coming.
    threat: () => state === 'tangled' || state === 'flees' ? undefined : at,
    goal: () => round().wants === 'yarn' && state === 'sits' && speed() < 30 && far(ball, car) > 90 ? ball : at,
    advice: { drive: () => pilot() },
  }

  /** The game's own driver for it, for the tests and ?demo=. It goes where it means to by the shortest turn, and no faster than it says. */
  function seek(x: number, y: number, most: number, boost = false): Controls {
    const wish = Math.atan2(y - car.y, x - car.x) - car.heading, turnTo = Math.atan2(Math.sin(wish), Math.cos(wish)), quick = Math.hypot(car.vx, car.vy)
    // Too sharp a turn for the room there is: it slows right down to make it.
    const most2 = Math.abs(turnTo) > 1.2 ? Math.min(most, 110) : most
    return { left: false, right: false, steering: clamp(turnTo * 2.2, -1, 1), gas: quick < most2, brake: quick > most2 + 60, boost }
  }
  function pilot(): Controls {
    const { wants } = round(), still: Controls = { left: false, right: false, gas: false, brake: Math.hypot(car.vx, car.vy) > 20 }
    if (state === 'tangled' || state === 'flees') return still
    if (wants === 'yarn') {
      // Out of the ring, by the way that is already open, and no further than it need go.
      if (state === 'ready' || state === 'leap') { const away = Math.atan2(car.y - ball.y, car.x - ball.x), gap = far(car, ball); return gap > pounceReach + 16 ? still : seek(car.x + Math.cos(away) * 200, car.y + Math.sin(away) * 200, clamp(60 + 5 * (pounceReach + 16 - gap), 60, 300)) }
      // Round behind the yarn, on the far side of it from the cat, and then through it. In the second round it waits there until the cat has come.
      const way = Math.atan2(at.y - ball.y, at.x - ball.x), behind = inside(ball.x - Math.cos(way) * 95, ball.y - Math.sin(way) * 95, 24), lined = Math.abs(Math.atan2(Math.sin(Math.atan2(ball.y - car.y, ball.x - car.x) - way), Math.cos(Math.atan2(ball.y - car.y, ball.x - car.x) - way))) < .4
      if (lined && far(car, ball) < 190) return round().comes && far(ball, at) > near - 10 && state !== 'missed' ? still : seek(ball.x + Math.cos(way) * 40, ball.y + Math.sin(way) * 40, far(ball, at) > near + 120 ? 250 : 170)
      // Not across the yarn to get there.
      const side = Math.sign(Math.sin(Math.atan2(car.y - ball.y, car.x - ball.x) - way)) || 1, round2 = far(car, behind) > 150 && far(car, ball) < 130 ? { x: ball.x - Math.sin(way) * 120 * side, y: ball.y + Math.cos(way) * 120 * side } : behind
      return seek(round2.x, round2.y, far(car, round2) > 160 ? 260 : 130)
    }
    // It wants the car: straight on out of the ring once that is red.
    if (set()) return seek(car.x + Math.cos(car.heading) * 200, car.y + Math.sin(car.heading) * 200, 460, true)
    // Until then it waits to be come for, anywhere near enough to the yarn that has room in front of it.
    if (far(car, ball) < 82 && roomy({ x: car.x + Math.cos(car.heading) * 210, y: car.y + Math.sin(car.heading) * 210 }, 20)) return still
    if (!bay || far(bay.yarn, ball) > 25) { bay = park(); lined = false }
    const cos = Math.cos(bay.heading), sin = Math.sin(bay.heading), along = (car.x - bay.x) * cos + (car.y - bay.y) * sin, aside = (car.y - bay.y) * cos - (car.x - bay.x) * sin
    const turned = Math.abs(Math.atan2(Math.sin(car.heading - bay.heading), Math.cos(car.heading - bay.heading)))
    // It gets there along a line that passes beside the yarn, which it joins well back.
    if (along > 10) lined = false
    else if (along < -60 && Math.abs(aside) < 110 && turned < 1.3) lined = true
    if (lined) { const on = Math.min(along + 90, 60); return seek(bay.x + cos * on, bay.y + sin * on, 150) }
    // Not through the yarn on the way to where the line starts.
    const run = { x: bay.x - cos * 170, y: bay.y - sin * 170 }, to = Math.atan2(run.y - car.y, run.x - car.x), past = (ball.x - car.x) * Math.cos(to) + (ball.y - car.y) * Math.sin(to), wide = (ball.y - car.y) * Math.cos(to) - (ball.x - car.x) * Math.sin(to)
    if (past > 0 && past < far(car, run) && Math.abs(wide) < 70) return seek(ball.x + Math.sin(to) * 110 * (Math.sign(wide) || 1), ball.y - Math.cos(to) * 110 * (Math.sign(wide) || 1), 200)
    return seek(run.x, run.y, 220)
  }
  function roomy({ x, y }: { x: number; y: number }, edge: number) { return x > den.x0 + edge && x < den.x1 - edge && y > den.y0 + edge && y < den.y1 - edge }
  /** Where to wait beside the yarn: near enough that a ring round the car has the yarn in it, with a run up to it and a way on out of it,
   *  both on the floor. The nearest such to get to. */
  function park() {
    const places = Array.from({ length: 16 }, (_, k) => { const out = (k >> 1) * Math.PI / 4, heading = out + (k & 1 ? 1 : -1) * Math.PI / 2, x = ball.x + Math.cos(out) * 56, y = ball.y + Math.sin(out) * 56; return { x, y, heading, yarn: { x: ball.x, y: ball.y } } })
    const reach = (place: typeof places[number], by: number) => ({ x: place.x + Math.cos(place.heading) * by, y: place.y + Math.sin(place.heading) * by })
    const good = places.filter(place => roomy(place, 30) && roomy(reach(place, -170), 40) && roomy(reach(place, 230), 30))
    return (good.length ? good : places).map(place => ({ place, cost: far(reach(place, -170), car) })).sort((a, b) => a.cost - b.cost)[0].place
  }
}
