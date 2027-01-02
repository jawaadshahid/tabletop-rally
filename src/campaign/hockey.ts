// The last part of the Games Room's task. After the games on the television (arcade/arcade.ts), which count as goals, the car is dropped on the air hockey table and both ends shut:
// the only way off is to win. Each keeps to their own half and knocks the puck about with the car. No drawing, so that a test can drive it.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { games } from '../games/games-course.ts'
import { matchPuck } from '../games/hazards.ts'
import type { arcade, Score } from './arcade/arcade.ts'
import { random } from './rules.ts'
import type { Rule, Table, Thing } from './rules.ts'
import { squareView } from './square-view.ts'

const table_ = games.hazards.puck, side = games.track.colliders.find(({ name }) => name === 'Air hockey side')!
/** The table, from its middle: `long` to the ends that shut, `wide` to the sides. */
export const rink = { x: table_.x, y: table_.y, z: table_.z, long: 292, wide: Math.abs(side.y - table_.y) - side.halfY, goal: 104, puck: table_.radius * matchPuck }
export const hockeyRules = {
  goals: 5, clock: 90,
  /** The puck: units/s it can go, how much of its speed it keeps off a side, and loses each second. */
  fastest: 1000, bounce: .92, slows: .06,
  /** Domino: units/s, units/s², how far off its aim is, and how long it stands still after a goal. */
  domino: { speed: 168, quick: 900, aim: 50, waits: .8 },
  /** s that the puck may stay in one half. */
  keeps: 3.5,
  /** The car skids a little, as it does on the road, but the air helps it along: units/s forwards and back, what is added to the pull of its
   *  engine and to its reverse, in units/s², and how much it is helped round, in radians/s. */
  car: { speed: 340, back: 270, pull: 350, reverse: 1100, spin: 3.6 },
  /** How fast the puck leaves a car, Domino's as well, against how fast the two met, and how far a hit that goes forwards is bent towards the goal. */
  spring: 1.7, bend: .85,
  /** Stars: one for winning, one for both of the games on the television, and one for letting in no more than this. */
  lets: 2,
  /** Goals that the player is given at the table after three losses in a row. */
  eased: 1,
}
const between = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))
const caughtFor = 2, dropFor = 1.6, home = -190

type Body = { x: number; y: number; vx: number; vy: number; heading: number; /** radians/s */ turning?: number }
/** A car, or Domino, against the puck: it is pushed out of the way and takes the knock. All from the middle of the table. */
function strike(puck: { x: number; y: number; vx: number; vy: number }, by: Body, spring: number) {
  const cos = Math.cos(by.heading), sin = Math.sin(by.heading), dx = puck.x - by.x, dy = puck.y - by.y, u = dx * cos + dy * sin, v = dy * cos - dx * sin
  const offU = u - between(u, -carHalfLength, carHalfLength), offV = v - between(v, -carHalfWidth, carHalfWidth), gap = Math.hypot(offU, offV)
  if (gap >= rink.puck) return 0
  const nx = gap ? (offU * cos - offV * sin) / gap : Math.sign(dx) || 1, ny = gap ? (offU * sin + offV * cos) / gap : 0
  puck.x += nx * (rink.puck - gap)
  puck.y += ny * (rink.puck - gap)
  // A car that is turning flicks it with its nose or its tail.
  const turning = by.turning ?? 0, hitX = dx - nx * gap, hitY = dy - ny * gap
  const knock = (by.vx - turning * hitY - puck.vx) * nx + (by.vy + turning * hitX - puck.vy) * ny
  if (knock <= 0) return 0
  puck.vx += nx * knock * spring
  puck.vy += ny * knock * spring
  return knock
}

/** `first` is what comes before it, and its score is carried on to the table. A try that starts `from` a score has only the table to play. */
export function hockeyAfter(table: Table, first: ReturnType<typeof arcade>): Rule {
  const me = table.race.driver(0), next = random(table.seed + 5), air = table.air!, { domino } = hockeyRules
  let stage: 'first' | 'caught' | 'drop' | 'play' | 'over' = 'first', since = 0, left = hockeyRules.clock, brought: Score = { mine: 0, theirs: 0 }, mine = 0, theirs = 0, waits = 0, aim = 0, still = 0, kept = 0, keeper = 0, asked: Controls | undefined
  let turning = 0, faced = 0
  const puck = { x: 0, y: 0, vx: 0, vy: 0 }, foe: Body = { x: 200, y: 0, vx: 0, vy: 0, heading: Math.PI }
  const turn = (to: typeof stage) => { stage = to; since = 0 }
  const show = () => { air.puck = { x: rink.x + puck.x, y: rink.y + puck.y } }
  /** Whoever let the last one in has it next. */
  function serve(to: 1 | -1) { Object.assign(puck, { x: to * 78, y: (next() - .5) * 90, vx: 0, vy: 0 }); waits = domino.waits; still = 0; aim = (next() - .5) * 2 * domino.aim }
  const player = (): Body => ({ x: me.car.x - rink.x, y: me.car.y - rink.y, vx: me.car.vx, vy: me.car.vy, heading: me.car.heading, turning })
  function put(z: number) {
    clearDrift(me.car)
    Object.assign(me.car, { x: rink.x + home, y: rink.y, z, vx: 0, vy: 0, heading: 0, pitch: 0, roll: 0 })
    turning = faced = 0
  }

  function playDomino() {
    const { x, y } = puck, coming = x > 6 && waits <= 0, behind = foe.x > x + 26
    // Back in front of its own goal, or round behind the puck and at it.
    let to = { x: 218, y: between(y * .45, -46, 46) }
    if (coming && (puck.vx < 210 || x > 190)) to = behind ? { x: x - 14, y: y - aim * .25 } : { x: Math.min(rink.long - 24, x + 62), y: Math.abs(y - foe.y) < 44 ? y + (y > 0 ? -52 : 52) : foe.y }
    const dx = to.x - foe.x, dy = to.y - foe.y, far = Math.hypot(dx, dy), pace = waits > 0 ? 0 : Math.min(domino.speed * (left ? 1 : .55), far * 5)
    const ax = (far ? dx / far * pace : 0) - foe.vx, ay = (far ? dy / far * pace : 0) - foe.vy, off = Math.hypot(ax, ay), gain = Math.min(off, domino.quick * fixedStep)
    if (off) { foe.vx += ax / off * gain; foe.vy += ay / off * gain }
    foe.x = between(foe.x + foe.vx * fixedStep, carHalfLength + 4, rink.long - carHalfLength)
    foe.y = between(foe.y + foe.vy * fixedStep, -rink.wide + 14, rink.wide - 14)
    const look = Math.atan2(y - foe.y, x - foe.x) - foe.heading
    foe.heading += Math.atan2(Math.sin(look), Math.cos(look)) * Math.min(1, 7 * fixedStep)
  }

  function slide() {
    const { long, wide, goal, puck: r } = rink, keep = Math.exp(-hockeyRules.slows * fixedStep)
    puck.vx *= keep
    puck.vy *= keep
    // The air never lets it lie against an edge, where no car could get behind it.
    if (Math.abs(puck.x) > long - 74 && Math.abs(puck.vx) < 60) puck.vx -= Math.sign(puck.x) * 90 * fixedStep
    if (Math.abs(puck.y) > wide - 56 && Math.abs(puck.vy) < 45) puck.vy -= Math.sign(puck.y) * 80 * fixedStep
    const fast = Math.hypot(puck.vx, puck.vy)
    if (fast > hockeyRules.fastest) { puck.vx *= hockeyRules.fastest / fast; puck.vy *= hockeyRules.fastest / fast }
    // Lying on the line, where neither can reach it.
    still = Math.abs(puck.x) < 40 && fast < 30 ? still + fixedStep : 0
    if (still > .8) { puck.vx += (next() < .5 ? -1 : 1) * 95; puck.vy += (next() - .5) * 80; still = 0 }
    // And nobody can sit on it: after a while the air carries it over to the other half.
    const half = Math.sign(puck.x)
    kept = half === keeper ? kept + fixedStep : 0
    keeper = half
    if (kept > hockeyRules.keeps && fast < 190) puck.vx -= half * 160 * fixedStep
    puck.x += puck.vx * fixedStep
    puck.y += puck.vy * fixedStep
    // Heard off a side or an end, unless it is only leaning on it.
    const rail = (speed: number) => { if (Math.abs(speed) > 45) table.moment('puckRail') }
    if (Math.abs(puck.y) > wide - r) { puck.y = Math.sign(puck.y) * (wide - r); if (puck.vy * puck.y > 0) { rail(puck.vy); puck.vy *= -hockeyRules.bounce } }
    const open = Math.abs(puck.y) < goal - r * .35
    if (!open && Math.abs(puck.x) > long - r) { puck.x = Math.sign(puck.x) * (long - r); if (puck.vx * puck.x > 0) { rail(puck.vx); puck.vx *= -hockeyRules.bounce } }
    if (Math.abs(puck.x) < long + 6) return
    const ours = puck.x > 0
    if (ours) mine++; else theirs++
    table.moment(ours ? 'goalOurs' : 'goalTheirs')
    const over = mine >= hockeyRules.goals || theirs >= hockeyRules.goals || !left
    table.say(over ? '' : ours ? `Goal! ${mine}–${theirs}` : `Domino scores. ${mine}–${theirs}`, 1.8)
    if (over) turn('over'); else serve(ours ? 1 : -1)
  }

  /** A car is a clumsy thing to aim with: a hit that goes forwards bends towards the goal. How fast it goes is the driver's own doing. */
  function help() {
    if (puck.vx < 30) return
    const way = Math.atan2(puck.vy, puck.vx), goal = Math.atan2(-puck.y, rink.long - puck.x), to = way + (goal - way) * hockeyRules.bend, fast = Math.hypot(puck.vx, puck.vy)
    puck.vx = Math.cos(to) * fast
    puck.vy = Math.sin(to) * fast
  }

  const forward = () => me.car.vx * Math.cos(me.car.heading) + me.car.vy * Math.sin(me.car.heading)
  /** What the air adds to a step of the car's own. Its reverse is for getting out of a corner, and far too slow for a goalkeeper. */
  function push({ gas, brake, left, right, steering }: Controls) {
    const { car } = me, { speed, back, pull, reverse, spin } = hockeyRules.car, now = forward(), cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    const more = gas ? between(speed - now, 0, (now < 0 ? reverse : pull) * fixedStep) : brake ? -between(now + back, 0, reverse * fixedStep) : 0
    car.vx += cos * more
    car.vy += sin * more
    // Backwards the wheel works the other way round (drive-stick.ts).
    car.heading += (steering ?? Number(right) - Number(left)) * spin * fixedStep * (now < -12 ? -1 : 1)
  }

  /** The car stays on its own half, whatever the ends and the line are made of. */
  function hold() {
    const { car } = me, dx = car.x - rink.x, dy = car.y - rink.y, front = Math.abs(Math.cos(car.heading)) * carHalfLength + Math.abs(Math.sin(car.heading)) * carHalfWidth
    const across = Math.abs(Math.sin(car.heading)) * carHalfLength + Math.abs(Math.cos(car.heading)) * carHalfWidth
    if (car.phase === 'crashed' || car.phase === 'fall' || Math.abs(dx) > rink.long + 60 || Math.abs(dy) > rink.wide + 20 || Math.abs(car.z - rink.z) > 230) { car.phase = 'surface'; car.wreck = undefined; put(rink.z); return }
    const x = between(dx, -rink.long + front, -front - 2), y = between(dy, -rink.wide + across, rink.wide - across)
    if (x !== dx) { car.x = rink.x + x; if ((dx - x) * car.vx > 0) car.vx *= -.2 }
    if (y !== dy) { car.y = rink.y + y; if ((dy - y) * car.vy > 0) car.vy *= -.2 }
  }

  function bring(score: Score) { brought = { ...score }; ({ mine, theirs } = score); if (table.ease) mine += hockeyRules.eased }
  if (table.from) { bring(table.from); turn('drop'); serve(-1); put(rink.z); show() }

  const nothing: Controls = { left: false, right: false, gas: false, brake: true }
  return {
    opens: !table.from,
    intro: () => stage === 'first' && !!first.intro?.(),
    skipIntro: () => first.skipIntro?.(),
    before(controls) {
      asked = controls
      if (stage === 'first') return first.before!(controls)
      if (stage !== 'play') return nothing
      // The road's reverse would hold it back: once it has stopped, `push` does all of it.
      return { ...controls, boost: false, gas: controls.gas && forward() < hockeyRules.car.speed, brake: controls.brake && (controls.gas || forward() > 0) }
    },
    step(hits) {
      since += fixedStep
      if (stage === 'first') {
        first.step(hits)
        if (!first.over()) return
        bring(first.score())
        turn('caught')
        table.moment('warn')
        table.say(mine > theirs ? 'Sore loser!' : mine < theirs ? 'Domino wants more!' : 'One each. Settle it!', 1.6)
      } else if (stage === 'caught') {
        const { car } = me
        Object.assign(car, { vx: 0, vy: 0, vz: 0, phase: 'surface', wreck: undefined })
        // The picture draws back from the television, and up the car goes.
        first.leave(Math.min(1, since / (caughtFor * .6)))
        car.lift = 330 * Math.max(0, since / caughtFor - .35) ** 2 * 2.4
        if (since < caughtFor) return
        turn('drop')
        serve(-1)
        put(rink.z)
        table.say('No way off, unless you win!', 2)
      } else if (stage === 'drop') {
        put(rink.z)
        me.car.phase = 'surface'
        me.car.lift = 210 * Math.max(0, 1 - since / .7) ** 2
        if (since < dropFor) return
        me.car.lift = 0
        turn('play')
        table.moment('bang')
        table.say(`First to ${hockeyRules.goals}, or ahead when time is up. Go!`, 2.6)
      } else if (stage === 'play') {
        const had = left
        left = Math.max(0, left - fixedStep)
        // Level at the whistle: it goes on until somebody scores.
        if (had && !left && mine === theirs) { table.moment('warn'); table.say('Time! Next goal wins.', 2.6) }
        waits -= fixedStep
        push(asked ?? nothing)
        hold()
        turning = (me.car.heading - faced) / fixedStep
        faced = me.car.heading
        playDomino()
        const knock = strike(puck, player(), hockeyRules.spring)
        if (knock > 25) { table.moment(knock > 130 ? 'puckHard' : 'puck'); help() }
        if (strike(puck, foe, hockeyRules.spring) > 25) { table.moment('puck'); aim = (next() - .5) * 2 * domino.aim }
        slide()
        if (!left && mine !== theirs && (stage as string) === 'play') turn('over')
      } else hold()
      show()
    },
    outcome() {
      if (stage !== 'over' || since < 1.1) return
      const won = mine > theirs
      return won ? { stars: 1 + Number(brought.mine === 2) + Number(theirs - brought.theirs <= hockeyRules.lets), line: brought.mine < brought.theirs ? `You came from behind to beat Domino ${mine}–${theirs}!` : `You beat Domino ${mine}–${theirs}.` } : { stars: 0, line: `Domino won ${theirs}–${mine}. Back on the table at ${brought.mine}–${brought.theirs}.`, from: brought }
    },
    done: () => stage === 'first' ? .5 * first.done!() : .5 + .5 * Math.min(1, mine / hockeyRules.goals),
    speed: () => stage === 'first' ? first.speed!() : Math.hypot(me.car.vx, me.car.vy),
    hud: () => stage === 'first' ? first.hud() : `You ${mine} · Domino ${theirs}`,
    clock: () => stage === 'first' ? first.clock!() : left,
    goal: () => stage === 'first' ? first.goal?.() : { x: rink.x + puck.x, y: rink.y + puck.y, z: rink.z },
    marks: () => stage === 'first' ? first.marks!() : [],
    camera: upright => stage === 'first' || stage === 'caught' ? first.camera?.(upright) : squareView(rink, upright),
    extras: () => stage === 'first' || stage === 'caught' ? first.extras!() : [undefined, { x: rink.x + foe.x, y: rink.y + foe.y, z: rink.z, heading: foe.heading }],
    things() {
      if (stage === 'first' || stage === 'caught') return first.things!()
      // Two boards at each end with the goal between them. They come down as the car does.
      const fall = stage === 'drop' ? 190 * Math.max(0, 1 - since / 1.1) ** 2 : 0, { long, wide, goal } = rink, half = (wide - goal) / 2
      const boards = [-1, 1].flatMap(end => [-1, 1].map((way): Thing => ({ kind: 'board', x: rink.x + end * (long + 8), y: rink.y + way * (goal + half), z: rink.z + fall, heading: 0, size: [16, half * 2, 26] })))
      const pads = [-1, 1].map((end): Thing => ({ kind: end < 0 ? 'ourGoal' : 'theirGoal', x: rink.x + end * (long - 9), y: rink.y, z: rink.z + 1.2, heading: 0, size: [34, goal * 2, 1] }))
      return [...boards, ...pads, { kind: 'line', x: rink.x, y: rink.y, z: rink.z + 1.1, heading: 0, size: [5, wide * 2, 1] }]
    },
    advice: { drive() {
      if (stage === 'first') return first.advice?.drive?.()
      // Round behind the puck, on the line from the other goal, and then through it. While it is away: in front of its own goal, facing out.
      const car = player(), ahead = { x: puck.x + puck.vx * .25, y: between(puck.y + puck.vy * .25, -rink.wide + 30, rink.wide - 30) }, ours = ahead.x < 14
      const line = Math.atan2(-ahead.y, rink.long - ahead.x), dx = ahead.x - car.x, dy = ahead.y - car.y, behind = dx * Math.cos(line) + dy * Math.sin(line), aside = dy * Math.cos(line) - dx * Math.sin(line)
      const to = !ours ? { x: -225, y: between(puck.y * .45, -45, 45) } : behind > 28 && Math.abs(aside) < behind * .7 ? { x: ahead.x + 40, y: ahead.y + Math.sin(line) * 40 }
        : { x: Math.max(-rink.long + 24, ahead.x - 90), y: behind < 20 && Math.abs(dy) < 50 ? ahead.y + (ahead.y > 0 ? -62 : 62) : between(ahead.y - Math.sin(line) * 90, -120, 120) }
      const far = Math.hypot(to.x - car.x, to.y - car.y), wish = !ours && far < 36 ? 0 : Math.atan2(to.y - car.y, to.x - car.x), off = Math.atan2(Math.sin(wish - car.heading), Math.cos(wish - car.heading))
      if (!ours && far < 36) return { left: false, right: false, gas: false, brake: false, steering: between(off * 2, -1, 1) }
      return { left: false, right: false, gas: Math.abs(off) < .9, brake: false, steering: between(off * 2.4, -1, 1) }
    } },
  }
}
