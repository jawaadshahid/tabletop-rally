// The Study's boss. A ball of yarn turns up on the road and the cat is lying in wait beside it, further on, somewhere new each time. The
// car pushes the yarn along with its bumper. Once it is nearly there its ring turns red and the cat gathers itself: that is when to brake.
// The cat leaps on the yarn, and on any car that is still inside the ring. A car that has gone past the yarn is what it goes for instead. No drawing, so that a test can drive it: `cat` says what there is to see.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { fixedStep } from '../driving.ts'
import { office } from '../office/office-course.ts'
import type { CatNow } from '../office/office-motion.ts'
import { count, down, hop, lives, random, signed } from './rules.ts'
import type { Rule, Table } from './rules.ts'
import { closeCall, justMissed } from './near-miss.ts'

/** Where it can lie, as points along the road and units to the left of it, on the desks and off them: nothing else stands there. `from` is
 *  how far back the road to it is all in one piece, for something that rolls. */
export const dens = ([[94, 58, 260], [180, 148, 300], [242, 200, -260], [466, 380, -150], [512, 440, -150], [580, 520, 150], [628, 560, 150], [708, 640, 150], [760, 680, 150], [866, 852, 260], [896, 854, 260]] as const)
  .map(([sample, from, off]) => ({ sample, from, off })).filter(({ sample, from }) => sample - from > 20)
export const yarnRadius = 30
/** How near to the yarn a car is still caught, from middle to middle. The ring is drawn this big. */
export const pounceReach = 92
const leapFor = .36, tangleFor = 1.5, fleesFor = .7, crouch = 106
/** How far off each ball starts, and s from its ring turning red to the leap: the cat gets quicker. */
const balls = [{ run: 520, warning: 1.25 }, { run: 700, warning: 1.05 }, { run: 860, warning: .85 }]

export function catBoss(table: Table, { tangles, laps, soaks }: { tangles: number; laps: number; soaks: number }): Rule {
  const { race, per } = table, { course } = race, { n } = course, me = race.driver(0), life = lives(table.ease, soaks), next = random(table.seed)
  const ahead = (sample: number, from = me.sample) => signed(sample - from, n) * per
  const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, sample: 0 }
  const at = { x: 0, y: 0, z: 0, heading: 0, lift: 0 }, cat: CatNow = { spot: 0, mood: 'watch', since: 0, bearing: 0, at, ball }
  let tangled = 0, den = dens[0], last = -1, state: 'waiting' | 'rolling' | 'ready' | 'leap' | 'tangled' | 'flees' = 'waiting', since = 0, from = { ...at }, told = false, hunts = false
  const mood = (to: CatNow['mood']) => { if (cat.mood !== to) { cat.mood = to; cat.since = 0 } }
  const turn = (to: typeof state) => { state = to; since = 0 }
  const facing = (x: number, y: number, quick: number) => { const wish = Math.atan2(y - at.y, x - at.x) - at.heading; at.heading += Math.atan2(Math.sin(wish), Math.cos(wish)) * Math.min(1, quick * fixedStep) }
  const livesLeft = () => life.left() === 1 ? '1 life left.' : life.left() + ' lives left.'
  const speed = () => Math.hypot(ball.vx, ball.vy)

  /** Has the car got ahead of the yarn, right in front of the cat? */
  const inFront = () => down(me.car) && ahead(me.sample, ball.sample) > 40 && Math.abs(ahead(den.sample)) < 330 && Math.abs(me.car.z - at.z) < 60
  /** A new ball, out of sight ahead, with the cat further on: any of the nearer places but the last one. */
  function lay() {
    const { run } = balls[Math.min(tangled, balls.length - 1)]
    const places = dens.map((place, i) => ({ place, i, start: Math.max(place.from, Math.round(place.sample - run / per)) })).map(one => ({ ...one, far: (ahead(one.start) + course.length) % course.length }))
      .filter(({ i, far }) => i !== last && far > 480).sort((a, b) => a.far - b.far).slice(0, 2)
    const { place, i, start } = places[Math.floor(next() * places.length)], pose = course.pose(start), off = (next() - .5) * 70, beside = course.pose(place.sample)
    last = i
    den = place
    Object.assign(ball, { x: pose.x - Math.sin(pose.heading) * off, y: pose.y + Math.cos(pose.heading) * off, z: pose.z, vx: 0, vy: 0, sample: start })
    Object.assign(at, { x: beside.x - Math.sin(beside.heading) * den.off, y: beside.y + Math.cos(beside.heading) * den.off, z: beside.z, heading: beside.heading - Math.sign(den.off) * Math.PI / 2, lift: 0 })
    told = hunts = false
    mood('watch')
    turn('waiting')
  }

  /** The bumper pushes it, the road takes it round its bends, and it slows down by itself. */
  function roll() {
    const { car } = me, cos = Math.cos(car.heading), sin = Math.sin(car.heading), dx = ball.x - car.x, dy = ball.y - car.y
    const u = dx * cos + dy * sin, v = dy * cos - dx * sin, nearU = Math.max(-carHalfLength, Math.min(carHalfLength, u)), nearV = Math.max(-carHalfWidth, Math.min(carHalfWidth, v))
    const gap = Math.hypot(u - nearU, v - nearV)
    if (down(car) && Math.abs(car.z - ball.z) < 50 && gap < yarnRadius) {
      const nx = gap ? ((u - nearU) * cos - (v - nearV) * sin) / gap : cos, ny = gap ? ((u - nearU) * sin + (v - nearV) * cos) / gap : sin
      ball.x += nx * (yarnRadius - gap)
      ball.y += ny * (yarnRadius - gap)
      const push = (car.vx - ball.vx) * nx + (car.vy - ball.vy) * ny
      if (push > 0) { ball.vx += nx * push * 1.04; ball.vy += ny * push * 1.04 }
    }
    ball.sample = course.locate(ball.x, ball.y, ball.z).sample
    const pose = course.pose(ball.sample), px = -Math.sin(pose.heading), py = Math.cos(pose.heading), aside = (ball.x - pose.x) * px + (ball.y - pose.y) * py
    const quick = speed(), edge = (office.edges as number[])[Math.round(ball.sample) % n] - yarnRadius
    if (quick > 1) {
      const forward = Math.sign(ball.vx * Math.cos(pose.heading) + ball.vy * Math.sin(pose.heading)) || 1, wish = pose.heading + (forward < 0 ? Math.PI : 0) - forward * Math.max(-.5, Math.min(.5, aside / 170))
      const now = Math.atan2(ball.vy, ball.vx), off = Math.atan2(Math.sin(wish - now), Math.cos(wish - now)), way = now + off * Math.min(1, 5 * fixedStep), left = Math.max(0, quick - (70 + .22 * quick) * fixedStep)
      ball.vx = Math.cos(way) * left
      ball.vy = Math.sin(way) * left
    }
    ball.x += ball.vx * fixedStep
    ball.y += ball.vy * fixedStep
    ball.z = pose.z
    if (Math.abs(aside) > edge) {
      const over = aside - Math.sign(aside) * edge, out = ball.vx * px + ball.vy * py
      ball.x -= px * over
      ball.y -= py * over
      if (out * aside > 0) { ball.vx -= px * out * 1.4; ball.vy -= py * out * 1.4 }
    }
  }

  const spot = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x, y, z })
  lay()
  return {
    cat,
    step() {
      cat.since += fixedStep
      since += fixedStep
      const { car } = me, to = ahead(den.sample, ball.sample), { warning } = balls[Math.min(tangled, balls.length - 1)], look = at.heading - Math.atan2(ball.y - at.y, ball.x - at.x)
      cat.bearing = Math.atan2(Math.sin(look), Math.cos(look))
      if (state !== 'flees') roll()
      if (state === 'waiting' || state === 'rolling') {
        if (state === 'waiting' && speed() > 40) { turn('rolling'); if (!tangled) table.say('Push it to the cat!', 1.6) }
        if (!told && state === 'waiting' && ahead(ball.sample) < 420 && ahead(ball.sample) > 0) { told = true; table.say('Yarn! Push it along.', 1.6) }
        facing(ball.x, ball.y, 3)
        if (Math.abs(to) < 200 || to > 0 && speed() > 60 && to / speed() < warning) { turn('ready'); mood('ready'); table.moment('warn'); table.say('Back off!', 1) }
        else if (ahead(ball.sample) < -420) { table.say('You left the yarn behind.', 1.8); lay() }
      } else if (state === 'ready') {
        if (since > .5 && inFront()) { hunts = true; turn('leap'); mood('swipe'); from = { ...at }; return }
        facing(ball.x, ball.y, 6)
        const near = Math.hypot(ball.x - at.x, ball.y - at.y)
        // It waits for a ball that has stopped short, and forgets one that has been left there.
        if (since >= warning && near < 430) { hunts = false; turn('leap'); mood('swipe'); from = { ...at } }
        else if (since > 3.5) { turn('rolling'); mood('watch') }
      } else if (state === 'leap') {
        const prey = hunts ? car : ball, part = Math.min(1, since / leapFor), way = Math.atan2(prey.y - from.y, prey.x - from.x), ease = part * part * (3 - 2 * part)
        facing(prey.x, prey.y, 14)
        at.x = from.x + (prey.x - Math.cos(way) * crouch - from.x) * ease
        at.y = from.y + (prey.y - Math.sin(way) * crouch - from.y) * ease
        at.z = from.z + (prey.z - from.z) * ease
        at.lift = 4 * 78 * part * (1 - part)
        if (part === 1) {
          at.lift = 0
          turn('tangled')
          if (hunts || Math.hypot(car.x - ball.x, car.y - ball.y) < pounceReach) {
            // A car that has just crashed by itself has had enough.
            if (car.phase === 'crashed') return
            life.lost++
            hop(car, .25, 200)
            table.moment('grab')
            table.say(life.over() ? '' : (hunts ? 'Stay behind the yarn! ' : 'Got you! ') + (life.left() ? livesLeft() : 'Last chance.'), 2.2)
          } else {
            tangled++
            table.moment('good')
            table.say(tangled < tangles ? `It got the yarn! ${tangles - tangled} to go.` : 'It’s all tangled up!', 2)
            // Right at the edge of its ring.
            if (justMissed(car, ball, pounceReach, 60)) closeCall(car, table.moment)
          }
        }
      } else if (state === 'tangled') {
        // It rolls on with the ball in its paws, and then plays with it.
        const slow = Math.exp(-7 * fixedStep)
        ball.vx *= slow
        ball.vy *= slow
        if (!hunts) { at.x = ball.x - Math.cos(at.heading) * crouch; at.y = ball.y - Math.sin(at.heading) * crouch; at.z = ball.z }
        if (since > .3) mood('play')
        if (since > tangleFor && tangled < tangles && !life.over()) { turn('flees'); mood('swipe'); from = { ...at } }
      } else {
        // Off it goes with the yarn, in one bound to the side.
        const part = since / fleesFor, away = course.pose(ball.sample).heading + Math.sign(den.off) * Math.PI / 2
        at.heading = away
        at.x = from.x + Math.cos(away) * 640 * part
        at.y = from.y + Math.sin(away) * 640 * part
        at.lift = 330 * Math.sin(Math.min(1, part) * Math.PI / 2)
        if (!hunts) Object.assign(ball, { x: at.x + Math.cos(away) * crouch, y: at.y + Math.sin(away) * crouch, z: from.z + at.lift })
        if (part >= 1) lay()
      }
    },
    outcome: () => life.over() ? { stars: 0, line: 'The cat has a new toy.' } : tangled >= tangles && since > 1.4 ? { stars: life.stars(), line: life.lost ? `One tangled cat. ${count(life.lost, 'swipe')}.` : 'It never laid a paw on you!' } : tangled < tangles && table.lap() >= laps ? { stars: 0, line: 'The cat got bored and went to find Ace.' } : undefined,
    done: () => Math.min(1, tangled / tangles),
    hud: () => `Yarn ${tangled} of ${tangles} · ${livesLeft().slice(0, -1)}`,
    marks: () => state === 'tangled' || state === 'flees' ? [] : state === 'ready' || state === 'leap' ? [{ ...spot(hunts && state === 'leap' ? me.car : ball), radius: pounceReach, tone: 'pounce' }] : [{ ...spot(ball), radius: 46, tone: 'warn' }],
    // The picture leans towards the cat once the yarn is on its way to it.
    threat: () => state === 'waiting' ? undefined : at,
    goal: () => state === 'waiting' ? ball : at,
    advice: {
      off: () => { const far = ahead(ball.sample); if (far < 0 || far > 320) return 0; const pose = course.pose(ball.sample); return (ball.y - pose.y) * Math.cos(pose.heading) - (ball.x - pose.x) * Math.sin(pose.heading) },
      most: () => state === 'ready' || state === 'leap' ? 60 : state === 'tangled' ? 120 : Infinity,
    },
  }
}
