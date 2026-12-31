// The Study's boss, on a floor of its own that is fenced in with rulers (layouts.ts): the cat, a ball of yarn and the car, and nothing else.
// Whatever the cat goes for gets a ring. Once the ring is red it stays where it is, and the cat lands in it a moment later: on a car
// that is still inside it, or else on the yarn if that is. Five times the yarn has to be under it, in three kinds of round:
//   1. It sits and waits. Push the yarn over to it and back off.
//   2. Twice it comes for the yarn in bounds, but only cares for it once it rolls. Give it a shove when the cat is near, and get away quicker.
//   3. Twice it has had enough of yarn and comes for the car, but it only pounces on one that holds still. Its ring follows the car,
//      yellow, and then turns red: so stop beside the yarn, and go when it does. There is just time enough from a standstill.
// It is a cat all the while: nobody drives through it, and a car that comes right up to it gets a paw, with no pounce. A car it catches
// either way goes over, as in any crash (the race's own cat does the same, office/cat.ts), and that is a life.
// What to do is shown on the floor and hardly ever said: arrows from the yarn to the cat, a ring that closes until it leaps, a green ring
// to stop in, and a red one round the cat as far as its paw reaches. No drawing here, so that a test can drive it.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { catches, furGap, pawAt, shoveOff, swat, swipeSeconds } from '../office/cat.ts'
import type { CatNow } from '../office/office-motion.ts'
import { den } from './layouts.ts'
import { clamp, count, down, lives, random } from './rules.ts'
import type { Mark, Rule, Table, Thing } from './rules.ts'
import { closeCall, justMissed } from './near-miss.ts'

export const yarnRadius = 30
/** How near to the middle of the ring a car is still caught, and the yarn still landed on. The ring is drawn this big. */
export const pounceReach = 92
/** Round by round: what it goes for, whether it comes to it, s from the ring turning red to the leap, and for how many of those the ring
 *  stands still at the end. A ring on the yarn goes where the yarn goes. `says` is the one thing that is said: when the rules change. */
export const rounds = [
  { wants: 'yarn', comes: false, warning: 1.25, locked: 0 },
  { wants: 'yarn', comes: true, warning: 1.05, locked: 0 }, { wants: 'yarn', comes: true, warning: .85, locked: 0 },
  { wants: 'car', comes: true, warning: 1.7, locked: .8, says: 'Now it wants you. Park by the yarn.' }, { wants: 'car', comes: true, warning: 1.45, locked: .7 }] as readonly { wants: 'yarn' | 'car'; comes: boolean; warning: number; locked: number; says?: string }[]
const leapFor = .36, tangleFor = 1.5, boundFor = .42, crouch = 106
/** How near the yarn has to be before it gathers itself, how near it comes to a car before it does, how far one bound takes it and s
 *  it sits between two, and s without getting any yarn before it has had enough of the whole thing. */
const near = 240, stalks = 340, bound = 200, rests = .8, bored = 90
/** Yarn this near a fence rolls back out by itself, so that it never lies where a car cannot get behind it. A car is 38 long. */
const cushion = 90
/** A car going slower than this, in units a second, is holding still, and after this many s of it the cat has noticed. */
const idle = 90, notices = .3
/** A car that comes this near its fur gets a paw. The ring round the cat shows where that is for the middle of a car: so far in front
 *  of its middle and behind, and so far to either side. It is seen from `shows` further off. */
export const pawNear = 30, pawZone = { ahead: 178, aside: 92 }
/** s it lifts its paw for before it swipes, s it leaves a car alone after one that missed, and how far behind its shoulders its middle is. */
const pawWarning = .32, pawRests = 1.1, shows = 130, waist = 11
/** s after it lands from a bound before it puts a paw out. */
const lands = .7
/** The green ring round the yarn, to stop in: with the car's middle inside it, the yarn is inside a ring round the car. While the cat is
 *  after the car it keeps `apart` from the yarn, so that a car stopped in that ring is never in reach of its paw. */
export const stopIn = 76
const apart = 252
/** How much further than its ring it reaches for yarn that was in the ring and has been knocked since. */
const reaches = 80

type State = 'sits' | 'bounds' | 'ready' | 'paws' | 'leap' | 'tangled' | 'missed' | 'flees'
export function catBoss(table: Table, { soaks }: { soaks: number }): Rule & { /** For a test: which round, what it is doing, and how often it has put a paw out. */ now(): { round: number; state: State; ring: { x: number; y: number }; swipes: number } } {
  const { race } = table, me = race.driver(0), { car } = me, life = lives(table.ease, soaks), next = random(table.seed), tangles = rounds.length
  const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0 }, ring = { x: 0, y: 0, z: 0 }
  const at = { x: 0, y: 0, z: 0, heading: 0, lift: 0 }, cat: CatNow = { spot: 0, mood: 'watch', since: 0, bearing: 0, at, ball }
  let tangled = 0, state: State = 'sits', since = 0, clock = 0, from = { ...at }, to = { x: 0, y: 0 }, told = -1, waited = 0, caught = false, yawned = false, held = 0, red = false
  /** Its paw: is it out yet, how long it still leaves the car alone, and how many times it has reached for it. */
  let swiping = false, wary = 0, swipes = 0, hinted = false
  /** Was the yarn in the ring round the car when that stopped? Then the cat still gets it if the car knocks it on its way out. */
  let marked = false
  /** Where the game's own driver waits beside the yarn (`park`). */
  let stand: { x: number; y: number; heading: number; yarn: { x: number; y: number }; cat: { x: number; y: number } } | undefined, lined = false
  /** Has the ring stopped where it is? One on the yarn has from the start. */
  const set = () => state === 'leap' || state === 'ready' && (round().wants === 'yarn' || since >= round().warning - round().locked)
  const round = () => rounds[Math.min(tangled, rounds.length - 1)]
  const mood = (now: CatNow['mood']) => { if (cat.mood !== now) { cat.mood = now; cat.since = 0 } }
  const turn = (now: State) => { state = now; since = 0 }
  const facing = (x: number, y: number, quick: number) => { const wish = Math.atan2(y - at.y, x - at.x) - at.heading; at.heading += Math.atan2(Math.sin(wish), Math.cos(wish)) * Math.min(1, quick * fixedStep) }
  const livesLeft = () => life.left() === 1 ? '1 life left.' : life.left() + ' lives left.'
  /** The middle of it, which the ring round it is drawn about. */
  const middle = () => ({ x: at.x - Math.cos(at.heading) * waist, y: at.y - Math.sin(at.heading) * waist })
  /** Somewhere to sit near here while it is after the car: never so near the yarn that a car stopped beside that is in reach of its paw. */
  function offYarn(x: number, y: number) {
    const wish = inside(x, y, 80), from = Math.atan2(y - ball.y, x - ball.x)
    if (far(wish, ball) >= apart) return wish
    for (const turn of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) { const spot = inside(ball.x + Math.cos(from + turn) * (apart + 8), ball.y + Math.sin(from + turn) * (apart + 8), 80); if (far(spot, ball) >= apart) return spot }
    return wish
  }
  /** Is it on the floor, where a car can run into it? */
  const grounded = () => state === 'sits' || state === 'ready' || state === 'paws' || state === 'missed' || state === 'tangled'
  /** It has the car: over it goes, and that is a life. */
  function strike() {
    caught = true
    life.lost++
    swat(car, at.heading)
    table.moment('grab')
    mood('wash')
    turn('tangled')
  }
  const speed = () => Math.hypot(ball.vx, ball.vy), far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
  /** Somewhere on the floor that it can sit, or the yarn can lie. */
  const inside = (x: number, y: number, edge: number) => ({ x: clamp(x, den.x0 + edge, den.x1 - edge), y: clamp(y, den.y0 + edge, den.y1 - edge) })
  const seats = [[.14, .16], [.5, .12], [.86, .16], [.88, .5], [.86, .84], [.5, .88], [.14, .84], [.12, .5]].map(([x, y]) => ({ x: den.x0 + (den.x1 - den.x0) * x, y: den.y0 + (den.y1 - den.y0) * y }))

  /** Somewhere to sit that is well away from the car: one of the three furthest. */
  const farSeat = () => seats.map(seat => ({ seat, away: far(seat, car) })).sort((a, b) => b.away - a.away).slice(0, 3)[Math.floor(next() * 3)].seat
  /** The start of a round: the cat where it has gone to, well away from the car, and the yarn out on the floor. */
  function lay(first = false) {
    if (first) Object.assign(at, seats[1], { heading: Math.atan2((den.y0 + den.y1) / 2 - seats[1].y, (den.x0 + den.x1) / 2 - seats[1].x) })
    Object.assign(at, { z: 0, lift: 0 })
    // At first it lies between the two, then near the car, and once the cat wants the car, out in the middle of the floor with room all round it.
    const wants = round().wants === 'car' ? { x: 2 * (den.x0 + den.x1) / 2 - car.x, y: 2 * (den.y0 + den.y1) / 2 - car.y } : round().comes ? { x: car.x + (car.x - at.x) * .1, y: car.y + (car.y - at.y) * .1 } : { x: (car.x + at.x) / 2, y: (car.y + at.y) / 2 }
    const edge = round().wants === 'car' ? 190 : 110
    let spot = inside(wants.x + (next() - .5) * 120, wants.y + (next() - .5) * 120, edge)
    // Never under the car, and never so near a cat that wants it that there is nothing to do.
    if (far(spot, car) < 130) spot = inside(spot.x + (spot.x < (den.x0 + den.x1) / 2 ? 170 : -170), spot.y, edge)
    if (round().wants === 'yarn' && far(spot, at) < near + 90) { const away = Math.atan2(spot.y - at.y, spot.x - at.x); spot = inside(at.x + Math.cos(away) * (near + 110), at.y + Math.sin(away) * (near + 110), edge) }
    // And when it is after the car, far enough from where it sits: the corner of the middle of the floor that is furthest from it, if need be.
    if (round().wants === 'car' && far(spot, at) < apart + 16) spot = [[edge, edge], [-edge, edge], [edge, -edge], [-edge, -edge]].map(([x, y]) => inside(x > 0 ? den.x0 : den.x1, y > 0 ? den.y0 : den.y1, edge)).sort((a, b) => far(b, at) - far(a, at))[0]
    Object.assign(ball, spot, { z: 0, vx: 0, vy: 0 })
    waited = held = 0
    caught = hinted = false
    mood('watch')
    turn('sits')
    if (told < tangled) { told = tangled; const { says } = round(); if (says) table.say(says, 2.6) }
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
  function spring(x: number, y: number) { from = { ...at }; to = round().wants === 'car' ? offYarn(x, y) : inside(x, y, 80); mood('swipe'); turn('bounds') }
  const fly = (part: number, high: number) => { const ease = part * part * (3 - 2 * part); at.x = from.x + (to.x - from.x) * ease; at.y = from.y + (to.y - from.y) * ease; at.lift = 4 * high * part * (1 - part) }

  lay(true)
  return {
    cat,
    now: () => ({ round: Math.min(tangled, rounds.length - 1), state, ring, swipes }),
    step() {
      cat.since += fixedStep
      since += fixedStep
      if (state !== 'tangled' && state !== 'flees') clock += fixedStep
      if (!yawned && clock > bored - 25 && state === 'sits') { yawned = true; table.say('The cat is getting bored…', 2) }
      const { wants, comes, warning, locked } = round(), prey = wants === 'car' ? car : ball, look = Math.atan2(prey.y - at.y, prey.x - at.x) - at.heading
      cat.bearing = Math.atan2(Math.sin(look), Math.cos(look))
      held = down(car) && Math.hypot(car.vx, car.vy) < idle ? held + fixedStep : 0
      if (state !== 'tangled' && state !== 'flees') roll()
      wary = Math.max(0, wary - fixedStep)
      const low = down(car) && car.z < 50
      // Nobody drives through it.
      if (grounded() && low && (shoveOff(car, at) ?? 0) > 80) table.moment('bang')
      // A car right beside it gets a paw: it has no need to pounce on that. Not once its ring has stopped: then it is set on the leap.
      if ((state === 'sits' || state === 'ready' && !set()) && !wary && low && furGap(car, at) < pawNear) { swiping = false; swipes++; mood('ready'); turn('paws'); table.moment('warn') }
      if (state === 'paws') {
        if (!swiping) {
          facing(car.x, car.y, 14)
          if (since >= pawWarning) { swiping = true; mood('swipe') }
          return
        }
        const paw = pawAt(cat.since)
        if (paw && car.z < 50 && car.phase !== 'crashed' && catches(car, at, paw)) return strike()
        if (cat.since < swipeSeconds) return
        // Out from under it in time.
        if (furGap(car, at) > pawNear) closeCall(car, table.moment)
        wary = pawRests
        mood('watch')
        turn('sits')
      } else if (state === 'sits') {
        facing(prey.x, prey.y, 4)
        const gap = far(prey, at), closing = wants === 'yarn' && speed() > 60 && (ball.vx * (at.x - ball.x) + ball.vy * (at.y - ball.y)) / gap > speed() * .6 && gap / speed() < warning
        // It gathers itself for yarn that is rolling near it or has come right up to it, and for a car near enough that is holding still.
        if (wants === 'car' ? since > rests && gap < stalks && held > notices : (gap < near && (!comes || speed() > 50 || far(ball, car) < 60)) || closing) { Object.assign(ring, { x: prey.x, y: prey.y }); red = false; mood('ready'); turn('ready'); if (wants === 'yarn') table.moment('warn') }
        // After the car it never sits where a car beside the yarn would be in reach: it moves off first, as after a pounce that missed.
        else if (wants === 'car' && since > rests && far(at, ball) < apart - 4) spring(at.x, at.y)
        else if (comes && since > rests && gap > (wants === 'car' ? stalks : near) - 30) { const way = Math.atan2(prey.y - at.y, prey.x - at.x), reach = Math.min(bound, gap - (wants === 'car' ? stalks - 60 : near - 50)); spring(at.x + Math.cos(way) * reach, at.y + Math.sin(way) * reach) }
        // Somebody who has been at a loss for a while is told, once.
        else if (comes && !hinted && (waited += fixedStep) > 6) { hinted = true; table.say(wants === 'yarn' ? 'It only wants yarn that rolls.' : 'It only pounces if you hold still.', 2.6) }
      } else if (state === 'bounds') {
        const part = Math.min(1, since / boundFor)
        facing(to.x, to.y, 14)
        fly(part, 46)
        // A moment for whoever it has landed beside to get away.
        if (part === 1) { at.lift = 0; wary = Math.max(wary, lands); mood('watch'); turn('sits') }
      } else if (state === 'ready') {
        facing(prey.x, prey.y, 7)
        // A ring on the yarn goes where the yarn goes. One on the car stops where the car was, a moment before the leap.
        if (since < warning - locked) Object.assign(ring, { x: prey.x, y: prey.y })
        else if (wants === 'car' && !red) { red = true; marked = far(ball, ring) < pounceReach; table.moment('warn') }
        if (wants === 'yarn' && far(ball, at) > 470) { mood('watch'); turn('sits') }
        else if (since >= warning) { from = { ...at }; const way = Math.atan2(ring.y - at.y, ring.x - at.x); to = { x: ring.x - Math.cos(way) * crouch, y: ring.y - Math.sin(way) * crouch }; mood('swipe'); turn('leap') }
      } else if (state === 'leap') {
        const part = Math.min(1, since / leapFor)
        facing(ring.x, ring.y, 14)
        fly(part, 78)
        if (part < 1) return
        at.lift = 0
        // A car that has just crashed by itself has had enough.
        if (far(car, ring) < pounceReach && car.z < 60 && car.phase !== 'crashed') strike()
        else if (far(ball, ring) < pounceReach + (wants === 'car' && marked ? reaches : 0)) {
          tangled++
          clock = 0
          yawned = false
          ball.vx = ball.vy = 0
          table.moment('good')
          // Right at the edge of its ring.
          if (justMissed(car, ring, pounceReach, 60)) closeCall(car, table.moment)
          turn('tangled')
        } else {
          // It came for the car and the yarn was not there to land on: the green ring is where to stop.
          if (wants === 'car' && !hinted) { hinted = true; table.say('Stop inside the green ring.', 2.4) }
          if (justMissed(car, ring, pounceReach, 60)) closeCall(car, table.moment)
          wary = pawRests
          mood('wash')
          turn('missed')
        }
      } else if (state === 'missed') {
        if (since > 1.3) { mood('watch'); turn('sits') }
      } else if (state === 'tangled') {
        // It has what it landed on in its paws, and plays with it.
        if (!caught) { ball.x += (at.x + Math.cos(at.heading) * crouch - ball.x) * Math.min(1, 9 * fixedStep); ball.y += (at.y + Math.sin(at.heading) * crouch - ball.y) * Math.min(1, 9 * fixedStep) }
        if (since > .3 && !caught) mood('play')
        // A car that it knocked over is back on its wheels first, so that it goes somewhere away from that.
        if (since > tangleFor && tangled < tangles && !life.over() && !(caught && !down(car))) { from = { ...at }; to = farSeat(); mood('swipe'); turn('flees') }
      } else {
        // Off it goes with the yarn, in one bound, to start again somewhere else.
        const part = Math.min(1, since / .7)
        facing(to.x, to.y, 14)
        fly(part, 130)
        if (!caught) Object.assign(ball, inside(at.x + Math.cos(at.heading) * crouch, at.y + Math.sin(at.heading) * crouch, yarnRadius), { z: at.lift })
        if (part === 1) { at.heading = Math.atan2((den.y0 + den.y1) / 2 - at.y, (den.x0 + den.x1) / 2 - at.x); lay() }
      }
    },
    outcome: () => life.over() ? { stars: 0, line: 'The cat has a new toy.' } : tangled >= tangles && since > 1.4 ? { stars: life.stars(), line: life.lost ? `One tangled cat. ${count(life.lost, 'swipe')}.` : 'It never laid a paw on you!' } : tangled < tangles && clock > bored ? { stars: 0, line: 'The cat got bored and went to find Ace.' } : undefined,
    done: () => Math.min(1, tangled / tangles),
    hud: () => `Yarn ${Math.min(tangled, tangles)} of ${tangles} · ${livesLeft().slice(0, -1)}`,
    marks() {
      if (state === 'tangled' || state === 'flees') return []
      const { wants, warning, locked } = round(), marks: Mark[] = []
      // The yarn: yellow while it is the thing to push, and a green ring to stop in once the cat is after the car.
      if (wants === 'car') marks.push({ x: ball.x, y: ball.y, z: 0, radius: stopIn, tone: 'park' })
      else if (state !== 'ready' && state !== 'leap') marks.push({ x: ball.x, y: ball.y, z: 0, radius: 46, tone: 'warn' })
      if (state === 'ready' || state === 'leap') {
        // A ring that is still following the car is yellow. One that has stopped is red, with another inside it that closes until the cat leaps.
        marks.push({ ...ring, radius: pounceReach, tone: set() ? 'pounce' : 'warn' })
        const left = state === 'leap' ? 0 : wants === 'yarn' ? 1 - since / warning : (warning - since) / locked
        if (set() && left > .04) marks.push({ ...ring, radius: pounceReach * Math.min(1, left), tone: 'count' })
      }
      // As far as its paw reaches, for whoever is getting near: red all over while the paw is up.
      const reach = { ...middle(), z: 0, radius: pawZone.aside, long: pawZone.ahead / pawZone.aside, heading: at.heading }
      if (state === 'paws') marks.push({ ...reach, tone: 'pounce' })
      else if ((state === 'sits' || state === 'ready' || state === 'missed') && furGap(car, at) < pawNear + shows) marks.push({ ...reach, tone: 'reach' })
      return marks
    },
    things() {
      const { wants } = round(), arrows: Thing[] = []
      // Which way to push the yarn: over to the cat, as far as its paw reaches.
      if (wants === 'yarn' && state === 'sits' && speed() < 40) {
        const way = Math.atan2(at.y - ball.y, at.x - ball.x), room = far(ball, middle()) - pawZone.ahead
        for (let out = 62; out < room - 8 && arrows.length < 3; out += 44) arrows.push({ kind: 'pointer', x: ball.x + Math.cos(way) * out, y: ball.y + Math.sin(way) * out, z: 1.5, heading: way })
      }
      return arrows
    },
    // The picture leans towards the cat, so that it is seen coming.
    threat: () => state === 'tangled' || state === 'flees' ? undefined : at,
    goal: () => round().wants === 'yarn' && state === 'sits' && speed() < 30 && far(ball, car) > 90 ? ball : at,
    advice: { drive: () => pilot() },
  }

  /** The game's own driver for it, for the tests and ?demo=. It goes where it means to by the shortest turn, and no faster than it says. */
  function seek(wantX: number, wantY: number, most: number, boost = false): Controls {
    const { x, y } = clearOf(wantX, wantY)
    const wish = Math.atan2(y - car.y, x - car.x) - car.heading, turnTo = Math.atan2(Math.sin(wish), Math.cos(wish)), quick = Math.hypot(car.vx, car.vy)
    // Too sharp a turn for the room there is: it slows right down to make it.
    const most2 = Math.abs(turnTo) > 1.2 ? Math.min(most, 110) : most
    return { left: false, right: false, steering: clamp(turnTo * 2.2, -1, 1), gas: quick < most2, brake: quick > most2 + 60, boost }
  }
  /** Somewhere to make for on the way to here that keeps out of reach of its paw. */
  function clearOf(x: number, y: number) {
    if (!grounded() || state === 'tangled') return { x, y }
    const c = middle(), keep = pawZone.ahead + 30, dx = x - car.x, dy = y - car.y, long = Math.hypot(dx, dy) || 1
    // Already too near: straight out.
    if (far(car, c) < keep - 12) { const out = Math.atan2(car.y - c.y, car.x - c.x); return { x: car.x + Math.cos(out) * 200, y: car.y + Math.sin(out) * 200 } }
    const along = ((c.x - car.x) * dx + (c.y - car.y) * dy) / long, aside = ((c.y - car.y) * dx - (c.x - car.x) * dy) / long
    if (along < 0 || along > long || Math.abs(aside) > keep) return { x, y }
    // Round it on the side that the way there already leans to, if there is floor on that side.
    const side = aside > 0 ? -1 : 1, round = (way: number) => ({ x: c.x - dy / long * way * (keep + 30), y: c.y + dx / long * way * (keep + 30) }), first = round(side)
    return roomy(first, 24) ? first : round(-side)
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
    // It wants the car: straight on out of the ring once that is red, a little to one side if the yarn is in the way.
    if (set()) {
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading), on = (ball.x - car.x) * cos + (ball.y - car.y) * sin, side = (ball.y - car.y) * cos - (ball.x - car.x) * sin
      const lean = on > 0 && Math.abs(side) < 48 ? -(Math.sign(side) || 1) * .6 : 0
      return seek(car.x + Math.cos(car.heading + lean) * 200, car.y + Math.sin(car.heading + lean) * 200, 460, true)
    }
    // Until then it waits to be come for, anywhere near enough to the yarn that has room in front of it.
    if (far(car, ball) < 82 && roomy({ x: car.x + Math.cos(car.heading) * 210, y: car.y + Math.sin(car.heading) * 210 }, 20)) return still
    // Somewhere else if the yarn has rolled, or the cat has come and sat in the way.
    if (!stand || far(stand.yarn, ball) > 25 || !lined && far(stand.cat, middle()) > 40) { stand = park(); lined = false }
    const bay = stand, cos = Math.cos(bay.heading), sin = Math.sin(bay.heading), along = (car.x - bay.x) * cos + (car.y - bay.y) * sin, aside = (car.y - bay.y) * cos - (car.x - bay.x) * sin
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
    const c = middle(), keep = pawZone.ahead + 34
    const places = Array.from({ length: 16 }, (_, k) => { const out = (k >> 1) * Math.PI / 4, heading = out + (k & 1 ? 1 : -1) * Math.PI / 2, x = ball.x + Math.cos(out) * 56, y = ball.y + Math.sin(out) * 56; return { x, y, heading, yarn: { x: ball.x, y: ball.y }, cat: c } })
    const reach = (place: typeof places[number], by: number) => ({ x: place.x + Math.cos(place.heading) * by, y: place.y + Math.sin(place.heading) * by })
    const good = places.filter(place => roomy(place, 30) && roomy(reach(place, -170), 40) && roomy(reach(place, 230), 30))
    // And out of reach of the cat all the way: up to it, in it, and on out of it.
    const safe = good.filter(place => [-170, -85, 0, 115, 230].every(by => far(reach(place, by), c) > keep))
    return (safe.length ? safe : good.length ? good : places).map(place => ({ place, cost: far(reach(place, -170), car) })).sort((a, b) => a.cost - b.cost)[0].place
  }
}
