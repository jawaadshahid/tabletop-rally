// The long grass: the mower chase as a run, seen from behind the car. The lawn is mown in stripes, up one and back down the next, and
// the car runs the same stripes ahead of the mower. The driver only steers from side to side, boosts and jumps: the car drives itself
// forwards, and takes the turn at the end of each stripe by itself too. This file is the rules, with no drawing in it, so that a test
// can drive them.
//
// The mower never stops gaining. How the car is driven decides how far behind it is: boost pulls away from it, a close shave past
// something in the way fills the boost meter and puts it back, and hitting something lets it lunge closer. It has the car when it
// reaches it. Lengths are game units, at the Garden's 545 to a metre; `s` is distance along the whole run and `side` is how far to
// the right of the middle of the stripe the car is.
import { fixedStep } from '../driving.ts'

export const unitsPerMetre = 545

export const lawn = {
  /** units: one stripe, end to end. The Garden's lawn straight is this long today. */
  legLength: 3600,
  /** units between the middles of two stripes. The mower is 272 wide, so it shaves the long grass on both sides as it comes. */
  stripe: 330,
  /** units: as far from the middle of the stripe as the car's own middle can go. */
  half: 118,
  /** Roughly where things stand: three columns. Nothing holds the car to them. It steers freely from one edge of the stripe to the
   *  other, and a thing that has a row to itself stands up to `stray` units off its column, so the stripe does not read as three tracks. */
  lanes: [-80, 0, 80], stray: 30,
  /** units at each end of a stripe with nothing in the way: room to settle after a turn, and before one. */
  clear: 520,
  /** units/s round the turn at the end of a stripe. */
  turnSpeed: 260,
}
export const turnRadius = lawn.stripe / 2, turnLength = Math.PI * turnRadius

/**
 * What stands on each stripe, row by row from its start, the three lanes left to right:
 * `p` a plant pot (go round it), `m` a mole hill (round or over), `r` a rake lying across (round or over), `d` a drop (boost or jump
 * across, or round if a lane is left), `j` a jet pack to pick up, `.` nothing.
 */
export const stripes = [
  ['.m.', 'p..', '..m', '.p.', 'm..', '..p', '.m.'],
  ['p.p', '.m.', 'rr.', 'jjj', 'ddd', '.rr', 'p..', 'm.m'],
  ['pp.', '.mp', 'dd.', 'rr.', '.j.', 'ddd', '.pp', 'm.p', 'p.p'],
  ['p.p', '.rr', 'j..', 'ddd', 'm..', '.dd', '..j', 'ddd', 'p.p'],
]

export const running = {
  /** units/s the car runs at on each stripe, before `pace`. */
  cruise: [300, 322, 344, 366],
  /** units/s from side to side at full lock, and units/s² to get there. */
  sideSpeed: 300, sideSurge: 2400,
  /** How much of that steering is left in the air. */
  airSteer: .85,
  /** Boost: so much faster, for so many seconds from a full meter. By itself the meter only creeps back to `refillTo`, at a rate that
   *  would fill it in `refill` seconds: enough to fly a drop, and no more. Close shaves fill the rest. Each try at a stripe starts full. */
  boost: 1.45, boostFor: 1.6, refill: 9, refillTo: .35,
  /** A jet pack's jump: seconds in the air and units at the top. The driver carries `jetsMost` at most. */
  jumpTime: .95, jumpHeight: 75, jetsMost: 2,
  /** A car on boost flies a drop by itself: this high, and a little further than the drop is long. */
  hopHeight: 26,
  /** units: a drop, lip to far edge, and how deep. */
  dropLength: 120, pitDepth: 80,
  /** Hitting something: this much of its speed for this long. */
  stumble: .55, stumbleFor: .55,
  /** units the mower's front edge is behind the car: at the start of a try, the furthest it can be left behind, where it begins to
   *  show in the picture, where it fills the bottom of it, and where it has the car. */
  far: 560, most: 760, warn: 430, near: 150, bite: 40,
  /** units/s the mower gains on a car going at its usual speed, stripe by stripe. Boost is the only way to go faster than that. */
  gain: [22, 28, 34, 40],
  /** A hit: besides the stumble, the mower lunges this much closer, at `closing` units/s. */
  lunge: 190, closing: 520,
  /** A close shave: passing something on the ground within `shave` units of touching it. It gives this much of the boost meter and
   *  puts the mower this many units back. */
  shave: 24, shaveCharge: .25, shaveGap: 40,
  /** s for the whole run, at the usual pace, for a gold and a silver medal. Any escape is bronze. */
  gold: 44, silver: 48,
  /** After this many catches every further try is slower, down to `mercyFloor` of the pace. */
  mercyAfter: 3, mercyStep: .06, mercyFloor: .76,
}

export type ThingKind = 'pot' | 'mound' | 'rake' | 'drop' | 'jet'
/** `s` is where the car meets it: for a drop, its lip. `from` to `to` is the width it takes up. `done` once hit, taken or passed, and
 *  `hit` if the car ran into it. */
export type Thing = { kind: ThingKind; leg: number; s: number; from: number; to: number; done: boolean; hit: boolean }
/** units of a thing either side of its `s`, and how high a car has to be to clear it. Nothing clears a pot. */
const shape = { pot: { depth: 20, height: Infinity }, mound: { depth: 24, height: 26 }, rake: { depth: 8, height: 16 }, jet: { depth: 20, height: 40 }, drop: { depth: 0, height: 0 } }
const letters: Record<string, ThingKind | undefined> = { p: 'pot', m: 'mound', r: 'rake', d: 'drop', j: 'jet' }

const last = stripes.length - 1
const legStart = (leg: number) => leg * (lawn.legLength + turnLength)
/** units from the start of the first stripe to the end of the last. */
export const runLength = legStart(last) + lawn.legLength

/** Which stripe a point of the run is on, how far along it, and how far round the turn after it (0 to 1) if it is past the end. */
export function where(s: number) {
  const leg = Math.max(0, Math.min(last, Math.floor(s / (lawn.legLength + turnLength)))), along = s - legStart(leg)
  return { leg, along, turn: leg < last && along > lawn.legLength ? (along - lawn.legLength) / turnLength : undefined }
}

/** Where a point of the run is on the lawn. Even stripes run towards +x and odd ones back; each is one `stripe` further towards +y,
 *  which is the driver's right on the first. The turns are half circles, by turns right and left. */
export function place(s: number, side = 0) {
  const { leg, along, turn } = where(s), forwards = leg % 2 === 0, y = leg * lawn.stripe
  if (turn === undefined) {
    const heading = forwards ? 0 : Math.PI
    return { x: (forwards ? along : lawn.legLength - along) - Math.sin(heading) * side, y: y + Math.cos(heading) * side, heading }
  }
  const angle = turn * Math.PI, heading = forwards ? angle : Math.PI - angle, out = turnRadius - side
  return {
    x: (forwards ? lawn.legLength + Math.sin(angle) * out : -Math.sin(angle) * out),
    y: y + turnRadius - Math.cos(angle) * out,
    heading,
  }
}

/** The clear lawn the run needs, in metres: the stripes side by side, and room for the mower to swing round at both ends. */
export const lawnNeeded = () => ({
  length: (lawn.legLength + 2 * (turnRadius + lawn.stripe / 2)) / unitsPerMetre,
  width: (stripes.length * lawn.stripe) / unitsPerMetre,
})

/** Everything on the run, in the order the car meets it. */
export function layOut(): Thing[] {
  const { lanes, half, clear, legLength } = lawn, edges = [-half, (lanes[0] + lanes[1]) / 2, (lanes[1] + lanes[2]) / 2, half], things: Thing[] = []
  stripes.forEach((rows, leg) => rows.forEach((row, i) => {
    const s = legStart(leg) + clear + i * (legLength - 2 * clear) / (rows.length - 1)
    // The same every time, so that a stripe can be learnt.
    const chance = Math.sin((leg + 1) * 127.1 + i * 311.7) * 43758.5453, alone = row.replace(/\./g, '').length === 1
    const off = alone ? Math.round(((chance - Math.floor(chance)) * 2 - 1) * lawn.stray) : 0
    for (let lane = 0; lane < 3; lane++) {
      const kind = letters[row[lane]]
      if (!kind) continue
      // A rake or a drop is one thing across every lane it is written in.
      let end = lane
      if (kind === 'rake' || kind === 'drop') while (row[end + 1] === row[lane]) end++
      things.push(kind === 'drop' ? { kind, leg, s, from: edges[lane], to: edges[end + 1], done: false, hit: false }
        : { kind, leg, s, from: Math.max(-half - 16, lanes[lane] - 34 + off), to: Math.min(half + 16, lanes[end] + 34 + off), done: false, hit: false })
      lane = end
    }
  }))
  return things
}

export type RunPhase = 'ready' | 'running' | 'fallen' | 'caught' | 'safe'
/** `steer` is -1 hard left to 1 hard right. `jump` is true for the one step in which the button goes down. */
export type RunInput = { steer: number; boost: boolean; jump: boolean }

/** `pace` scales every speed, for trying it harder or softer. Call `step` once for every 120th of a second. */
export function longGrass({ pace = 1 } = {}) {
  const things = layOut(), tune = running
  const run = {
    phase: 'ready' as RunPhase, s: 0, side: 0, drift: 0, up: 0, speed: 0, leg: 0, time: 0,
    /** 0 to 1, how far round the turn at the end of the stripe, while the car is taking it by itself. */
    turn: undefined as number | undefined,
    charge: 1, boosting: false, jets: 0,
    hits: 0, catches: 0, eased: 0, stumble: 0,
    /** Close shaves this run, and how many in a row since the last hit. */
    shaves: 0, streak: 0,
    /** units the mower's front edge is behind the car, and how many of them it is about to take in a lunge. */
    gap: tune.far, lunge: 0,
    /** What ended the last try: the mower reached the car after a hit, or just by gaining on it, or the car fell down a drop. */
    how: undefined as 'hit' | 'slow' | 'fell' | undefined,
    best: undefined as number | undefined,
  }
  /** In the air since `air` seconds, for `airTime`, to `airHeight`. -1 on the ground. */
  let air = -1, airTime = 0, airHeight = 0, spent = false, slower = 1
  /** Where the next try starts from, and with how many jets: the start of the stripe the car is on. */
  const saved = { leg: 0, jets: 0 }

  function again() {
    run.eased = Math.max(0, run.catches - tune.mercyAfter + 1)
    slower = Math.max(tune.mercyFloor, 1 - tune.mercyStep * run.eased)
    for (const thing of things) if (thing.leg >= saved.leg) thing.done = thing.hit = false
    Object.assign(run, { phase: run.catches ? 'running' : 'ready', s: legStart(saved.leg), leg: saved.leg, side: 0, drift: 0, up: 0, speed: 0, turn: undefined,
      charge: 1, boosting: false, jets: saved.jets, stumble: 0, streak: 0, gap: tune.far, lunge: 0 })
    air = -1
    spent = false
  }

  function hit() {
    run.hits++
    run.stumble = tune.stumbleFor
    run.drift *= .3
    run.streak = 0
    run.lunge += tune.lunge
  }

  /** How far the car's middle passed from touching a thing, or -1 if it went over it or into it. */
  const beside = (thing: Thing) => run.side <= thing.from - 6 ? thing.from - 6 - run.side : run.side >= thing.to + 6 ? run.side - thing.to - 6 : -1

  /** A thing has just been passed: a close shave if it was passed closely, with the wheels on the grass. */
  function passed(thing: Thing) {
    const by = beside(thing)
    if (by < 0 || by >= tune.shave || air >= 0) return
    run.shaves++
    run.streak++
    run.charge = Math.min(1, run.charge + tune.shaveCharge)
    run.gap = Math.min(tune.most, run.gap + tune.shaveGap)
  }

  function fly(time: number, height: number) {
    air = 0
    airTime = time
    airHeight = height
  }

  function step(input: RunInput) {
    if (run.phase === 'ready' && (input.steer || input.boost || input.jump)) run.phase = 'running'
    if (run.phase === 'fallen') {
      // Down the drop: the mower is on the car before it can climb out.
      run.up = Math.max(-tune.pitDepth, run.up - 420 * fixedStep)
      run.gap -= 1000 * fixedStep
      if (run.gap <= 30) {
        run.phase = 'caught'
        run.how = 'fell'
        run.catches++
      }
    }
    if (run.phase !== 'running') return run.phase
    run.time += fixedStep
    const rate = pace * slower, before = run.s
    run.turn = where(run.s).turn

    if (run.turn !== undefined) {
      // The turn at the end of a stripe is taken for the driver: the car comes to the middle and goes round.
      run.boosting = false
      run.drift = 0
      run.side -= run.side * Math.min(1, 7 * fixedStep)
      run.speed += Math.max(-900 * fixedStep, Math.min(900 * fixedStep, lawn.turnSpeed * rate - run.speed))
    } else {
      if (run.charge <= 0) spent = true
      else if (run.charge > .25) spent = false
      run.boosting = input.boost && !spent && run.stumble <= 0
      if (run.boosting) run.charge = Math.max(0, run.charge - fixedStep / tune.boostFor)
      else if (run.charge < tune.refillTo) run.charge = Math.min(tune.refillTo, run.charge + fixedStep / tune.refill)
      const wanted = tune.cruise[run.leg] * rate * (run.boosting ? tune.boost : 1) * (run.stumble > 0 ? tune.stumble : 1)
      run.speed += Math.max(-900 * fixedStep, Math.min(900 * fixedStep, wanted - run.speed))
      const across = Math.max(-1, Math.min(1, input.steer)) * tune.sideSpeed * (air < 0 ? 1 : tune.airSteer)
      run.drift += Math.max(-tune.sideSurge * fixedStep, Math.min(tune.sideSurge * fixedStep, across - run.drift))
      run.side += run.drift * fixedStep
      if (Math.abs(run.side) > lawn.half) {
        run.side = Math.sign(run.side) * lawn.half
        run.drift = 0
      }
      if (input.jump && run.jets > 0 && air < 0) {
        run.jets--
        fly(tune.jumpTime, tune.jumpHeight)
      }
    }
    run.s += run.speed * fixedStep
    run.stumble -= fixedStep
    if (air >= 0) {
      air += fixedStep
      const u = air / airTime
      run.up = u < 1 ? 4 * airHeight * u * (1 - u) : 0
      if (u >= 1) air = -1
    }

    for (const thing of things) {
      if (thing.done || thing.leg !== run.leg || run.turn !== undefined) continue
      const over = run.side > thing.from && run.side < thing.to
      if (thing.kind === 'drop') {
        const { dropLength } = tune
        // On boost the car leaves the lip flying, a little further than the drop is long.
        if (over && run.boosting && air < 0 && before < thing.s && run.s >= thing.s - 8) fly((dropLength + 40) / run.speed, tune.hopHeight)
        else if (run.s > thing.s + 4 && run.s < thing.s + dropLength - 4 && run.side > thing.from + 8 && run.side < thing.to - 8 && air < 0) {
          run.phase = 'fallen'
          run.boosting = false
          return run.phase
        }
        if (run.s > thing.s + dropLength) thing.done = true
        continue
      }
      const { depth, height } = shape[thing.kind]
      if (run.s > thing.s + depth + 14 && thing.kind !== 'jet') {
        thing.done = true
        passed(thing)
        continue
      }
      if (Math.abs(run.s - thing.s) >= depth + 14) continue
      if (thing.kind === 'jet') {
        if (run.side > thing.from - 10 && run.side < thing.to + 10 && run.up < height && run.jets < tune.jetsMost) {
          run.jets++
          thing.done = true
        }
      } else if (run.side > thing.from - 6 && run.side < thing.to + 6 && run.up <= height) {
        thing.done = thing.hit = true
        hit()
        if (run.phase !== 'running') return run.phase
      }
    }

    // The mower. Round a turn it holds its distance; on a stripe it gains steadily, loses what boost takes from it and gains what a
    // stumble gives it, and takes its lunge after a hit.
    if (run.turn === undefined) {
      const usual = tune.cruise[run.leg] * rate, faster = run.speed - usual
      run.gap += (faster > 0 || run.stumble > 0 ? faster : 0) * fixedStep - tune.gain[run.leg] * rate * fixedStep
    }
    const pull = Math.min(run.lunge, tune.closing * fixedStep)
    run.lunge -= pull
    run.gap = Math.min(tune.most, run.gap - pull)
    if (run.gap <= tune.bite) {
      run.phase = 'caught'
      run.how = run.lunge > 0 || run.stumble > 0 ? 'hit' : 'slow'
      run.catches++
      return run.phase
    }

    const { leg } = where(run.s)
    if (leg !== run.leg) {
      // A new stripe: the next try starts here, with what the car is carrying now, and the meter is full again.
      run.leg = saved.leg = leg
      saved.jets = run.jets
      run.charge = 1
      spent = false
    }
    if (run.s >= runLength) {
      run.phase = 'safe'
      run.best = Math.min(run.best ?? Infinity, run.time)
    }
    return run.phase
  }

  /** From the very start, as if the page had just opened: full pace again, waiting for the driver. Only the best time is kept. */
  function restart() {
    saved.leg = saved.jets = run.catches = 0
    again()
    Object.assign(run, { time: 0, hits: 0, shaves: 0, how: undefined })
  }

  /** 0 with the mower out of the picture, 1 with it right behind. */
  const danger = () => Math.max(0, Math.min(1, 1 - (run.gap - tune.near) / (tune.warn - tune.near)))
  /** What an escape in `seconds` earns. The times stretch with a slower `pace`, but not with the easing after three catches. */
  const medal = (seconds = run.time) => seconds * pace <= tune.gold ? 'gold' : seconds * pace <= tune.silver ? 'silver' : 'bronze'
  return { run, things, step, again, restart, danger, medal, mower: () => run.s - run.gap, inAir: () => air >= 0 }
}
