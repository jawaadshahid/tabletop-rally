// The Nursery's boss, from the first toy to the last snore. On the first lap the baby is in its crib: it throws toys at the road and
// reaches out for the car (awake-baby.ts). Then Ace, in there with it, rams the side of the crib until it swings open, and on the last lap the baby is waiting in the ball
// pit, with both ways out blocked. Somewhere under the balls is its dummy. No drawing, so that a test can drive it: `scene`, `shot` and
// `baby` say what there is to see.
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import { smooth, turnBy } from '../nursery/baby.ts'
import type { BabyAct, BabyLife, BabyPlace, BabySpec, Over } from '../nursery/baby.ts'
import { nursery } from '../nursery/nursery-course.ts'
import type { trackRace } from '../../server/garage-race.ts'
import { markBeat } from './rules.ts'
import type { Mark, Outcome, Rule, Spot, Thing } from './rules.ts'
import { closeCall, justMissed } from './near-miss.ts'

const { pit, baby: crib } = nursery.hazards, metre = 545, floor = 0

export const babyRules = {
  /** Toys thrown from the crib: s between them, s a ring shows before one lands, how near its middle is a hit, and how far off it starts. */
  toys: { every: 1.5, eased: 2.2, falls: 1.2, radius: 46, from: 1350, stops: 9 },
  /** s after being hit or grabbed that no toy counts. */
  mercy: 2.5,
  /** Points of the road where Ace opens the crib, where the pit's scene starts, and the two ways out of the pit. */
  freed: 945, seen: 199, entry: 193, exit: 240,
  /** The baby on the loose: units/s, rad/s, how far ahead of its chest its hands are and how near them it gets hold of a car. */
  chase: { speed: 172, eased: 138, drowsy: .8, turn: 1.5, hands: 62, grabs: 56, body: 44, room: 415, waits: 2.8, /** It starts at this much of its speed, and gains this much a second up to `most`. */ from: .5, gains: .026, most: 1.2 },
  /** s a toy that is not the dummy keeps it busy. */
  plays: 2.6,
  /** Where things are buried, and how big the ring round each is: any of the car over any of it has up what is there, at once. */
  buried: [[[1905, 330], [1290, 520], [1760, 95], [1610, 800], [1960, 640]], [[1990, 460], [1350, 730], [1620, 480], [1800, 800], [1340, 290]]] as [number, number][][], digs: 54,
  /** The second lot of rings comes once the first has all been driven over: s until the first of them is down, s between them, and s each is in the air. */
  more: { after: .55, every: .14, falls: .35 },
  /** How near the baby the dummy can be thrown from, how nearly the car has to face it, and s it flies. */
  toss: { near: 255, wide: 1, flies: .45 },
  /** The baby's way out of its crib, feet first as babies go: s into the scene that it turns round at the edge, s in that it starts to back over, s that takes, and how far its feet tip down, rad. */
  climb: { turns: 6, backs: 7.7, takes: 2.95, tips: .6 },
  /** Ace at the side of the crib, s into the scene: backs up for a run at it, charges, hits it; it swings open, in `takes` s; and he is out through the gap. */
  gate: { backs: 2, charges: 2.6, hit: 3.4, drops: 3.75, takes: .35, leaves: 4.3 },
  scenes: { freeing: 13.6, trapped: 6.4, caught: 1.6 },
}
type Race = ReturnType<typeof trackRace>
/** What is under the rings, in turn. */
const hidden = ['rattle', 'duck', 'boat', 'teddy', 'stacker'] as const
/** Is any of the car over any of the ring here, as wide as that is ever drawn? */
export function overRing(car: BabyPlace, { x, y }: { x: number; y: number }) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading), dx = x - car.x, dy = y - car.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - carHalfLength), Math.max(0, Math.abs(dy * cos - dx * sin) - carHalfWidth)) < babyRules.digs * (1 + markBeat)
}
export type Shot = { from: [number, number, number]; at: [number, number, number]; fov: number }
/** The baby out of its crib, for the picture: `lift` is how far off the floor it is, `dummy` whether that is in its mouth. */
export type LooseBaby = { spec: BabySpec; life: BabyLife; time: number; lift: number; dummy: boolean; place: BabyPlace; /** In a scene it is never drawn thin to show a car behind it. */ solid?: boolean }
type Stage = 'crib' | 'freeing' | 'loose' | 'trapped' | 'pit' | 'caught' | 'asleep' | 'out'

/** Away on its hands and knees after something that moves: the way it went, for its hands and knees to stay where they were put. */
function wander(from: BabyPlace, over?: () => Over) {
  const trail = [{ gone: 0, ...from }]
  let going = 0, ahead = 0
  const now = () => trail.at(-1)!
  return {
    now,
    /** One step towards a spot. `speed` 0 stops it. */
    step(to: { x: number; y: number }, speed: number, turn: number, room = Infinity) {
      const { x, y, heading, gone } = now(), off = turnBy(heading, Math.atan2(to.y - y, to.x - x)), spin = speed ? Math.max(-turn, Math.min(turn, off * 4)) * fixedStep : 0
      // It turns before it goes, so a car that doubles back gets a moment.
      const pace = speed * Math.max(.12, Math.cos(Math.min(Math.PI / 2, Math.abs(off)))) * fixedStep, next = { x: x + Math.cos(heading + spin) * pace, y: y + Math.sin(heading + spin) * pace }
      const out = Math.hypot(next.x - pit.x, next.y - pit.y)
      if (out > room) { next.x = pit.x + (next.x - pit.x) / out * room; next.y = pit.y + (next.y - pit.y) / out * room }
      going += Math.max(-3 * fixedStep, Math.min(3 * fixedStep, Number(speed > 0) - going))
      ahead += (Math.max(-.9, Math.min(.9, off)) - ahead) * 5 * fixedStep
      const went = Math.hypot(next.x - x, next.y - y) / metre + Math.abs(spin) * .14
      if (went > 1e-6) trail.push({ gone: gone + went, ...next, heading: heading + spin })
      if (trail.length > 700) trail.splice(0, 300)
    },
    /** One step backwards, the way it is not facing. */
    back(speed: number) {
      const { x, y, heading, gone } = now(), pace = speed * fixedStep
      going += Math.max(-3 * fixedStep, Math.min(3 * fixedStep, 1 - going))
      trail.push({ gone: gone + pace / metre, x: x - Math.cos(heading) * pace, y: y - Math.sin(heading) * pace, heading })
    },
    path: {
      at: () => { const { gone, ...place } = now(); return { place, gone, going, ahead, settled: 1 - going } },
      where(gone: number): BabyPlace {
        const last = now()
        if (gone >= last.gone) { const on = (gone - last.gone) * metre; return { x: last.x + Math.cos(last.heading) * on, y: last.y + Math.sin(last.heading) * on, heading: last.heading } }
        let lo = 0, hi = trail.length - 1
        while (hi - lo > 1) { const middle = lo + hi >> 1; if (trail[middle].gone > gone) hi = middle; else lo = middle }
        return trail[lo]
      },
      over,
    },
  }
}

/** What it does, one thing after another, as the rig wants it told. */
function doings() {
  const acts: BabyAct[] = []
  const life: BabyLife = { actAt(time) { let i = acts.length - 1; while (i > 0 && acts[i].from > time) i--; return { act: acts[i], before: acts[i - 1], t: time - acts[i].from } } }
  const start = (kind: BabyAct['kind'], time: number, a: BabyPlace, b = a, more: Partial<BabyAct> = {}) => {
    const last = acts.at(-1)
    if (last) last.long = Math.max(1e-3, time - last.from)
    acts.push({ kind, from: time, long: 1e4, a, b, spots: [], arm: 1, ...more })
  }
  return { life, start }
}

/** Asleep in the crib for good, as far as its hand is concerned: for when it is not in there at all. */
export const goneFromCrib: BabyLife = { actAt: time => ({ act: { kind: 'nap', from: 0, long: 1e6, a: { x: 0, y: 0, heading: 0 }, b: { x: 0, y: 0, heading: 0 }, spots: [], arm: 1 }, before: undefined, t: time }) }

const roomy: BabySpec = { ...crib, floor, pen: { x0: -4000, x1: 4000, y0: -4000, y1: 4000 } }
/** Where the side of the crib comes down, and where Ace stops to do it. */
const gap = { x: 40, y: crib.pen.y1 }, latch = { x: 318, y: -548, z: 82, heading: Math.PI }
/** What lies on the floor by the crib and could be crawled over: the toys along the road and its low walls. */
const lying = nursery.shapes.filter(shape => /^(Edge block|Low wall)$/.test(shape.n) && shape.k === 'box' && Math.hypot(shape.x - 100, shape.y + 520) < 420) as { x: number; y: number; z1: number; halfX: number; halfY: number; heading: number }[]
/** How high the ground is for a hand or a knee here, up the road's bricks too: it is up on a thing a little before it gets to it, so that it goes over and not through. */
function ground(x: number, y: number) {
  let high = Math.abs(y + 523) < 112 ? 81.75 * Math.max(0, Math.min(1, (x - 174.5) / 163.5)) : 0
  for (const { x: cx, y: cy, z1, halfX, halfY, heading } of lying) {
    const cos = Math.cos(heading), sin = Math.sin(heading), u = Math.abs((x - cx) * cos + (y - cy) * sin) - halfX, v = Math.abs((y - cy) * cos - (x - cx) * sin) - halfY
    high = Math.max(high, z1 * smooth((50 - Math.hypot(Math.max(0, u), Math.max(0, v))) / 32))
  }
  return high
}
/** How it lies as it lets itself down from the edge of the mattress, and then on the floor, for where the middle of its chest is. */
function climbing({ x, y, heading }: BabyPlace): Over {
  const { tips } = babyRules.climb, past = y - gap.y, under = (x: number, y: number) => Math.max(ground(x, y) - crib.floor, -crib.floor * smooth((y - gap.y) / 70))
  // Its tummy slides over the edge, its feet go down, and when its chest is clear of it so does the rest.
  const tip = -tips * smooth((past + 75) / 70) * (1 - smooth((past - 60) / 80)), onEdge = crib.floor - 40 - 20 / Math.cos(tip) + past * Math.tan(tip), sliding = mix(crib.floor, onEdge, smooth((past + 75) / 65)), rise = mix(sliding, 0, smooth((past - 60) / 80))
  // On the floor it goes up and down with what its hands and its knees are on.
  const cos = Math.cos(heading), sin = Math.sin(heading), down = smooth((past - 60) / 80), level = (ahead: number) => [-46, 46].reduce((sum, side) => sum + ground(x + cos * ahead - sin * side, y + sin * ahead + cos * side) / 2, 0), hands = level(43) * down, knees = level(-82) * down
  // Up a slope it tips back; where only its knees are up on something it reaches down with its hands.
  const up = hands - knees
  return { tip: tip - Math.atan2(up > 0 ? up : up * .3, 125), rise: rise - crib.floor + knees + up * .66, under, holds: { much: smooth((past + 10) / 30) * (1 - smooth((past - 74) / 56)), y: gap.y - 22 } }
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const between = (a: Shot, b: Shot, k: number): Shot => ({ from: a.from.map((v, i) => mix(v, b.from[i], k)) as Shot['from'], at: a.at.map((v, i) => mix(v, b.at[i], k)) as Shot['at'], fov: mix(a.fov, b.fov, k) })

/** Ace, through the scene where he lets the baby out. He is in the crib, where the race's road goes, and too low outside it to reach the
 *  side: a run at it from beside the baby, his nose into the bars, back off them, and out over the edge once it is down, on to the bricks
 *  and away down their ramp. */
const ram = { /** In line with one of the bars: between two of them he would fit through. */ x: 273.4, waits: -850, runsFrom: -890, /** His nose is against the bars. */ hits: gap.y - 12 - carHalfLength, edge: -664 }
function aceAt(t: number) {
  const { backs, charges, hit, leaves } = babyRules.gate, { x, waits, runsFrom, hits, edge } = ram, bed = crib.floor, heading = Math.PI / 2, flat = { x, z: bed, heading }
  if (t < charges) return { ...flat, y: mix(waits, runsFrom, smooth((t - backs) / (charges - backs - .1))) }
  if (t < hit) return { ...flat, y: mix(runsFrom, hits, ((t - charges) / (hit - charges)) ** 2) }
  const bounced = hits - 34
  if (t < leaves) return { ...flat, y: mix(hits, bounced, 1 - (1 - Math.min(1, (t - hit) / .4)) ** 3) }
  // Off the edge at this speed, down on to the ramp, round to the left in the air and as he lands, and down it.
  const off = .32, quick = 2 * (edge - bounced) / off, air = t - leaves - off
  if (air < 0) return { ...flat, y: mix(bounced, edge, ((t - leaves) / off) ** 2) }
  const fall = .4, lane = -540, turned = smooth(air / (fall + .25)), left = 130 * Math.max(0, air - .1) ** 2 + 170 * air, at = x - left, ramp = Math.max(0, Math.min(82, (at - 141) * .413))
  const y = edge + (lane - edge) * (1 - Math.max(0, 1 - air * quick / 2 / (lane - edge)) ** 2), z = bed - 700 * air * air
  return z > ramp ? { x: at, y, z, heading: heading + turned * Math.PI / 2, phase: 'jump' as const } : { x: at, y, z: ramp, heading: heading + turned * Math.PI / 2, pitch: ramp > 0 ? -.39 : 0 }
}

export type BossTable = {
  race: Race; seed: number; ease: boolean
  /** The baby in the crib is asleep; and when the last lullaby began, by the race's clock. */
  napping(): boolean; lull(): number | undefined
  sides: { side: string; sample: number }[]
  strikes(): number; allowed: number; strike(): void
  moment(name: 'take' | 'grab' | 'good' | 'warn' | 'bang' | 'giggle' | 'puck' | 'knock' | 'clunk' | 'yawn' | 'lap' | 'close'): void
  say(text: string, seconds?: number): void
}
export function babyBoss({ race, seed, ease, napping, lull, sides, strikes, allowed, strike, moment, say }: BossTable) {
  const { course } = race, { n } = course, per = course.length / n, me = race.driver(0), wrap = (v: number) => ((v % n) + n) % n
  const { toys, chase, scenes, toss } = babyRules
  let stage: Stage = 'crib', t = 0, clock = 0, spare = 0, wait = 1, thrown = 0, drowsy = false, over: Outcome | undefined
  const flying: (Spot & { lands: number; off: number; sample: number; kind: Thing['kind']; from: Spot; hit?: boolean })[] = []
  const to = (next: Stage) => { stage = next; t = 0 }
  /** How far through it all the car has been: a lap under the crib, a lap to the pit, the pacifier, and out. */
  const began = me.sample
  let reached = 0
  const through = () => ({ crib: .3 * Math.min(1, wrap(me.sample - began) / n), freeing: .3, loose: .35, trapped: .45, pit: .5 + .1 * Math.min(1, found / lucky) + (has ? .15 : 0), caught: reached, asleep: .85, out: 1 })[stage]

  // ---------------------------------------------------------------- the pit
  const gates = [babyRules.entry, babyRules.exit].map(at => course.pose(at))
  const [entry, exit] = gates
  // Far enough in from the blocks across the way out for its legs to be clear of them when it is on its hands and knees.
  const guard: BabyPlace = { x: exit.x + (pit.x - exit.x) * .5, y: exit.y + (pit.y - exit.y) * .5, heading: Math.atan2(entry.y - exit.y, entry.x - exit.x) }
  // There are only toys in the first lot. The dummy is the last or the last but one of the second, wherever a driver looks first.
  const holds = babyRules.buried.flatMap((lot, later) => lot.map(([x, y]) => ({ x, y, /** When it is down on the balls. */ lands: later ? Infinity : 0, /** Where what was in it lies. */ toy: { x, y }, dug: -1, what: undefined as typeof hidden[number] | 'dummy' | undefined })))
  const lucky = holds.length - seed % 2, firstLot = babyRules.buried[0].length
  /** s that what is found is up in the air, and how near a car's middle it can lie after that. */
  const pops = .6, shoved = 40
  const open = ({ dug, lands }: typeof holds[number]) => dug < 0 && clock >= lands
  let found = 0, has = false, flew = -1, crawl: ReturnType<typeof wander> | undefined, busy: { toy: { x: number; y: number }; until: number } | undefined, holdOff = 0, smashed = -1, bumped = 0, recovered = me.recovery, warned = 0
  let baby: ReturnType<typeof doings> | undefined, lift = 0, sucking = false
  const where = (): BabyPlace => crawl?.now() ?? guard

  function shut(car: GarageCar) {
    const block = (gate: typeof entry, way: 1 | -1) => {
      const cos = Math.cos(gate.heading), sin = Math.sin(gate.heading), dx = car.x - gate.x, dy = car.y - gate.y, u = (dx * cos + dy * sin) * way, v = dy * cos - dx * sin
      if (Math.abs(v) > 125 || u > 46 || u < -90) return false
      const into = (car.vx * cos + car.vy * sin) * way
      car.x += (46 - u) * cos * way
      car.y += (46 - u) * sin * way
      if (into < 0) { car.vx -= 1.35 * into * cos * way; car.vy -= 1.35 * into * sin * way }
      return into < -90
    }
    return [block(entry, 1), smashed < 0 && block(exit, -1)]
  }
  /** Nobody drives through a baby. */
  function round(car: GarageCar, place: BabyPlace) {
    for (const back of [0, 60, 115]) {
      const x = place.x - Math.cos(place.heading) * back, y = place.y - Math.sin(place.heading) * back, dx = car.x - x, dy = car.y - y, d = Math.hypot(dx, dy) || 1, least = chase.body + 14
      if (d >= least || car.z > 60) continue
      car.x = x + dx / d * least
      car.y = y + dy / d * least
      const into = (car.vx * dx + car.vy * dy) / d
      if (into < 0) { car.vx -= 1.2 * into * dx / d; car.vy -= 1.2 * into * dy / d }
    }
  }
  function putBack(car: GarageCar) {
    const { x, y, z, heading } = course.pose(babyRules.seen + 1)
    Object.assign(car, { x, y, z, heading, vx: 0, vy: 0, vz: 0, turn: 0, pitch: 0, roll: 0, phase: 'surface' })
  }

  function inPit(car: GarageCar) {
    const place = where()
    if (me.recovery !== recovered) { recovered = me.recovery; holdOff = Math.max(holdOff, clock + 1.5) }
    if (car.phase === 'crashed') return
    if (stage === 'pit' && Math.hypot(car.x - pit.x, car.y - pit.y) > pit.radius + 60) { putBack(car); holdOff = clock + 1.5; return }
    const [, bump] = shut(car)
    if (bump && stage === 'pit' && clock - bumped > 1.5) { bumped = clock; moment('bang'); say(has ? 'Still blocked. Throw the baby its pacifier!' : 'Blocked! Find the pacifier under the balls.', 2) }
    if (stage === 'asleep') {
      if (smashed < 0 && Math.hypot(car.x - exit.x, car.y - exit.y) < 95) { smashed = clock; moment('bang') }
      crawl!.step(place, 0, 0)
      if (t > 1.2 || smashed >= 0) round(car, place)
      return
    }
    // The dummy is on its way.
    if (flew >= 0) {
      crawl!.step(place, 0, 0)
      if (clock - flew < toss.flies) return
      sucking = true
      baby!.life.sucks = clock
      has = false
      moment('good'); moment('yawn')
      baby!.start('sit', clock, { ...place })
      say('Got its pacifier… and out like a light. Smash through the blocks!', 5)
      to('asleep')
      return
    }
    const hole = has ? undefined : holds.find(hole => open(hole) && overRing(car, hole))
    if (hole) {
      hole.dug = clock
      hole.what = ++found === lucky ? 'dummy' : hidden[(found - 1) % hidden.length]
      moment('take')
      if (hole.what === 'dummy') { has = true; moment('good'); say('The pacifier! Take it to the baby.', 4) }
      else { busy = { toy: hole.toy, until: Infinity }; if (found === 1) say('Only a rattle. It’ll keep the baby busy for a bit!', 2.6) }
      if (found === firstLot) holds.filter(({ lands }) => lands === Infinity).forEach((next, i) => { next.lands = clock + babyRules.more.after + i * babyRules.more.every })
    }
    holds.forEach(({ lands }, i) => { if (clock >= lands && clock - fixedStep < lands) moment(i === firstLot ? 'good' : 'puck') })
    // What has come down again is light, and a car shoves it along.
    for (const { toy, dug, what } of holds) {
      const dx = toy.x - car.x, dy = toy.y - car.y, d = Math.hypot(dx, dy) || 1
      if (dug < 0 || what === 'dummy' || clock - dug < pops || d >= shoved) continue
      const x = car.x + dx / d * shoved, y = car.y + dy / d * shoved
      if (Math.hypot(x - pit.x, y - pit.y) < chase.room) Object.assign(toy, { x, y })
    }
    // None of them stays in a ring that is still to be driven over: it rolls out, and along the wall if that is in the way.
    for (const { toy, dug } of holds) for (const ring of dug < 0 ? [] : holds) {
      const d = Math.hypot(toy.x - ring.x, toy.y - ring.y)
      if (!open(ring) || d > babyRules.digs + 30) continue
      const way = Math.atan2(toy.y - ring.y, toy.x - ring.x) + .6, x = toy.x + Math.cos(way) * 260 * fixedStep, y = toy.y + Math.sin(way) * 260 * fixedStep, out = Math.max(1, Math.hypot(x - pit.x, y - pit.y) / chase.room)
      Object.assign(toy, { x: pit.x + (x - pit.x) / out, y: pit.y + (y - pit.y) / out })
    }
    const away = Math.hypot(car.x - place.x, car.y - place.y), facing = Math.abs(turnBy(car.heading, Math.atan2(place.y - car.y, place.x - car.x)))
    if (has && away < toss.near && facing < toss.wide) { flew = clock; moment('good'); return }
    // After the car, unless there is something better to play with.
    if (busy && busy.until === Infinity && Math.hypot(place.x + Math.cos(place.heading) * chase.hands - busy.toy.x, place.y + Math.sin(place.heading) * chase.hands - busy.toy.y) < 60) { busy.until = clock + babyRules.plays; moment('giggle') }
    if (busy && clock > busy.until) busy = undefined
    const playing = busy && busy.until !== Infinity, after = busy?.toy ?? car
    const speed = clock < holdOff || playing ? 0 : (ease ? chase.eased : chase.speed) * (drowsy ? chase.drowsy : 1) * Math.min(chase.most, chase.from + t * chase.gains)
    crawl!.step(after, speed, chase.turn, chase.room)
    const now = where(), hands = { x: now.x + Math.cos(now.heading) * chase.hands, y: now.y + Math.sin(now.heading) * chase.hands }
    if (away < 210 && !playing && clock - warned > 1.6) { warned = clock; moment('warn') }
    // A baby that reaches a car with its pacifier on the roof takes the pacifier, whichever way the car is facing.
    if (has && Math.hypot(car.x - hands.x, car.y - hands.y) < chase.grabs + 25) { flew = clock; moment('good'); return }
    if (!busy && clock > holdOff && Math.hypot(car.x - hands.x, car.y - hands.y) < chase.grabs) {
      moment('grab'); moment('giggle')
      baby!.start('sit', clock, { ...now })
      to('caught')
      return
    }
    round(car, now)
  }

  // ---------------------------------------------------------------- the crib's toys
  const kinds: Thing['kind'][] = ['block', 'duck', 'rattle']
  function throwing(car: GarageCar) {
    const next = sides.map(side => ({ ...side, ahead: wrap(side.sample - me.sample) })).reduce((a, b) => a.ahead < b.ahead ? a : b), speed = Math.hypot(car.vx, car.vy)
    wait -= fixedStep
    if (wait < 0 && !napping() && car.phase !== 'crashed' && speed > 120 && next.ahead * per < toys.from) {
      const on = speed * toys.falls / per
      if (on < next.ahead - toys.stops) {
        const own = course.pose(me.sample), off = Math.max(-60, Math.min(60, (car.y - own.y) * Math.cos(own.heading) - (car.x - own.x) * Math.sin(own.heading))), sample = wrap(me.sample + on), there = course.pose(sample)
        flying.push({ x: there.x - Math.sin(there.heading) * off, y: there.y + Math.cos(there.heading) * off, z: there.z, off, sample, lands: clock + toys.falls, kind: kinds[thrown++ % 3], from: { x: Math.max(crib.pen.x0 + 90, Math.min(crib.pen.x1 - 90, there.x)), y: Math.max(crib.pen.y0 + 70, Math.min(crib.pen.y1 - 70, there.y)), z: crib.floor + 190 } })
        moment('warn')
        wait = ease ? toys.eased : toys.every
      }
    }
    for (const toy of flying) {
      if (toy.hit !== undefined || clock < toy.lands) continue
      toy.hit = car.phase !== 'crashed' && clock > spare && Math.abs(car.z - toy.z) < 40 && Math.hypot(car.x - toy.x, car.y - toy.y) < toys.radius
      moment('bang')
      if (!toy.hit && clock > spare && justMissed(car, toy, toys.radius)) closeCall(car, moment)
      if (!toy.hit) continue
      spare = clock + babyRules.mercy
      car.vx *= .35
      car.vy *= .35
      strike()
      const left = allowed - strikes()
    }
    while (flying.length && clock > flying[0].lands + 1.2) flying.shift()
  }

  // ---------------------------------------------------------------- the two scenes
  const lines: Partial<Record<Stage, [number, string][]>> = {
    freeing: [[0, 'Meanwhile, back at the crib…'], [1, 'Ace: “Somebody wants to come out and play.”'], [4.4, 'Ace: “Off you go, big fella.”'], [11.2, 'Uh-oh.']],
    trapped: [[0, 'What’s that in the ball pit?'], [2, 'Oh no.'], [4.3, 'Both ways out are blocked. Find its pacifier!']],
  }
  let spoken = -1
  function film() {
    const said = lines[stage]!, line = said.filter(([from]) => t >= from).length - 1
    if (line > spoken) { spoken = line; say(said[line][1], 4) }
    const at = (moment: number) => t >= moment && t - fixedStep < moment
    if (stage === 'freeing') {
      if (at(0)) { baby = doings(); baby.start('sit', clock, { x: gap.x, y: -900, heading: Math.PI / 2 }, undefined, { jolt: babyRules.gate.hit }); lift = crib.floor }
      if (at(babyRules.gate.hit)) moment('knock')
      if (at(babyRules.gate.hit + .7)) moment('giggle')
      if (at(babyRules.gate.drops + babyRules.gate.takes)) moment('clunk')
      if (at(4.7)) { crawl = wander({ x: gap.x, y: -900, heading: Math.PI / 2 }, () => climbing(where())); baby!.start('crawl', clock, crawl.now(), crawl.now(), { path: crawl.path }) }
      if (at(5.4)) moment('giggle')
      // To the edge; round, to go feet first as babies do; backwards over it on its tummy, feet to the floor and the rest after
      // them; then round again and away along the road past the crib, between its walls and up its bricks. It is
      // one crawl; what is in its way it goes over (`climbing`).
      const { turns, backs, takes } = babyRules.climb, over = (t - backs) / takes
      if (at(backs + takes + .6)) moment('giggle')
      if (t > 4.7 && t < turns) crawl!.step({ x: gap.x, y: 400 }, 105, 1)
      else if (t >= turns && t < backs) crawl!.step({ x: gap.x + 2, y: -4000 }, 10, 2.4)
      else if (t >= backs && over < 1) crawl!.back(87)
      else if (t >= backs) crawl!.step({ x: 420, y: -505 }, where().x < 300 ? 95 : 0, 2)
      if (t > scenes.freeing) finishScene()
    } else {
      if (at(0)) { baby = doings(); lift = 0; crawl = undefined; baby.start('sit', clock, guard) }
      if (at(2)) moment('giggle')
      if (at(3.9)) moment('clunk')
      if (t > scenes.trapped) finishScene()
    }
  }
  function finishScene() {
    spoken = -1
    if (stage === 'freeing') { baby = undefined; crawl = undefined; to('loose'); say('Last lap, and the crib is empty…', 3.5); moment('lap') }
    else {
      crawl = wander(guard)
      baby!.start('crawl', clock, crawl.now(), crawl.now(), { path: crawl.path })
      holdOff = clock + chase.waits
      recovered = me.recovery
      const heard = lull()
      drowsy = heard !== undefined && heard < 30
      say(drowsy ? 'It heard that lullaby: it’s drowsy. Drive over the rings!' : 'Drive over the rings. Don’t let it touch you!', 4)
      to('pit')
    }
  }

  const facingUs = (place: BabyPlace, far: number, high: number, side = 0) => [place.x + Math.cos(place.heading + side) * far, place.y + Math.sin(place.heading + side) * far, high] as [number, number, number]
  function shot(): Shot | undefined {
    if (stage === 'freeing') {
      // Ace, in there with it, runs at the side and brings it down; the baby comes out over the edge; and off it goes along the floor.
      const close = babyRules.gate.backs - .1, free = babyRules.gate.hit + .3             // and then the baby, which jumps at the bang, with the side going down in front of it
      if (t < close) return between({ from: [60, -90, 240], at: [150, -760, 205], fov: 54 }, { from: [100, -190, 235], at: [160, -760, 205], fov: 52 }, smooth(t / close))
      // Close to the bars on the side away from the baby, for he is small: the run, the hit, and the side going down in front of him.
      if (t < free) return between({ from: [405, -485, 232], at: [275, -735, 185], fov: 26 }, { from: [385, -500, 222], at: [280, -705, 182], fov: 24 }, smooth((t - close) / (babyRules.gate.hit - close)))
      const { turns: from, backs, takes: down } = babyRules.climb, takes = backs + down - from, { x, y } = where()
      if (t < from) return between({ from: [-40, -215, 270], at: [80, -740, 205], fov: 44 }, { from: [30, -190, 235], at: [75, -720, 215], fov: 38 }, smooth((t - free) / (from - free)))
      // From the side as it comes over, and then from the floor ahead of it and to one side, so that it goes by.
      if (t < from + takes + 1) return between({ from: [500, -150, 250], at: [70, -650, 150], fov: 48 }, { from: [470, -170, 190], at: [25, -560, 105], fov: 46 }, smooth((t - from) / takes))
      // From on top of the bricks down the road, which it stops short of.
      return { from: [600, -450, 118], at: [x + 30, y, 115], fov: 44 }
    }
    if (stage !== 'trapped') return
    // Over the car's roof to what is waiting; then its face; then the blocks.
    const { x, y, z, heading } = me.car, eye = guard
    if (t < 2) return between({ from: [x - Math.cos(heading) * 150 + 40, y - Math.sin(heading) * 150, z + 92], at: [eye.x, eye.y, 95], fov: 46 }, { from: [x - Math.cos(heading) * 95 + 36, y - Math.sin(heading) * 95, z + 78], at: [eye.x, eye.y, 110], fov: 38 }, smooth(t / 2))
    if (t < 3.7) return between({ from: facingUs(eye, 420, 150, .25), at: [eye.x, eye.y, 150], fov: 40 }, { from: facingUs(eye, 385, 170, .1), at: [eye.x, eye.y, 172], fov: 38 }, smooth((t - 2) / 1.7))
    return between({ from: [pit.x + 420, pit.y + 330, 420], at: [exit.x + 110, exit.y + 130, 40], fov: 46 }, { from: [pit.x + 330, pit.y + 260, 360], at: [exit.x + 60, exit.y + 80, 40], fov: 42 }, smooth((t - 3.7) / 2.7))
  }

  // ---------------------------------------------------------------- what there is to see on the road
  const wall = (gate: typeof entry, drop: number, broken = -1): Thing[] => [-1, 0, 1].flatMap(i => [0, 1].filter(row => !row || i).map(row => {
    const cos = Math.cos(gate.heading), sin = Math.sin(gate.heading), across = i * 64, s = broken < 0 ? 0 : clock - broken, out = s * (330 + 60 * i * i), up = s ? Math.max(-row * 62, s * (210 + 70 * row) - 520 * s * s) : 0
    return { kind: 'block' as const, x: gate.x - sin * (across + i * s * 190) + cos * out, y: gate.y + cos * (across + i * s * 190) + sin * out, z: Math.max(0, row * 62 + up) + drop, heading: gate.heading + (i + row * 2) * .07 + s * i * 3, tilt: s * (4 + i), size: [2, 2, 2] as [number, number, number] }
  }))
  function things(): Thing[] {
    const list: Thing[] = flying.filter(toy => clock < toy.lands + .5 || !toy.hit).map(toy => {
      const left = toy.lands - clock, k = Math.min(1, 1 - left / toys.falls), rolled = Math.max(0, -left)
      return { kind: toy.kind, x: mix(toy.from.x, toy.x, k), y: mix(toy.from.y, toy.y, k), z: k < 1 ? mix(toy.from.z, toy.z, k * k) + 150 * Math.sin(Math.PI * k) : toy.z + 26 * Math.abs(Math.sin(rolled * 7)) * Math.exp(-rolled * 3), heading: clock * 5 * Number(k < 1) + thrown, tilt: k < 1 ? k * 9 : 0 }
    })
    if (stage === 'trapped' || stage === 'pit' || stage === 'caught' || stage === 'asleep' || stage === 'out') {
      const falls = (from: number) => stage !== 'trapped' ? 0 : 700 * (1 - Math.min(1, Math.max(0, t - from) / .35) ** 2)
      if (stage !== 'trapped' || t > 3.6) list.push(...wall(entry, falls(3.6)), ...wall(exit, falls(3.75), smashed))
      for (const { x, y, toy, dug, what, lands } of holds) {
        // The balls over it fly, all ways, and are gone among the others as they come down: as what is there comes up, and fewer as a ring lands.
        const s = clock - (dug < 0 ? lands : dug)
        if (s >= 0 && s < .8 && (dug >= 0 || lands)) for (let i = 0; i < (dug < 0 ? 6 : 10); i++) {
          const a = i * 2.4, out = (dug < 0 ? 40 : 24) + s * (110 + 34 * (i % 4)), bx = x + Math.cos(a) * out, by = y + Math.sin(a) * out, high = 17 + s * (230 + 47 * (i % 3)) - 480 * s * s
          // None between the car and the camera.
          if (high > -17 && Math.hypot(bx - me.car.x, by - me.car.y) > 42) list.push({ kind: `ball${i % 4 as 0 | 1 | 2 | 3}`, x: bx, y: by, z: high, heading: a })
        }
        if (dug < 0 || !what) continue
        // Up out of them; the dummy then rides on the roof, and the others are left for the baby. They stay, to show where a car has been.
        if (what !== 'dummy') { list.push({ kind: what, ...toy, z: 12 + 90 * Math.sin(Math.PI * Math.min(1, s / pops)), heading: Math.min(s, pops) * 9 }) }
        else if (has) {
          const { x: cx, y: cy, z: cz, heading } = me.car, roof = cz + 34, k = smooth(s / .5), place = where(), f = flew < 0 ? 0 : Math.min(1, (clock - flew) / toss.flies), from = { x: mix(x, cx, k), y: mix(y, cy, k), z: mix(10, roof, k) + 60 * Math.sin(Math.PI * k) }
          const face = { x: place.x + Math.cos(place.heading) * 85, y: place.y + Math.sin(place.heading) * 85, z: 150 }
          list.push({ kind: 'dummy', x: mix(from.x, face.x, f), y: mix(from.y, face.y, f), z: mix(from.z, face.z, f) + 60 * Math.sin(Math.PI * f), heading: heading + clock * (f ? 9 : 1.2) })
        }
      }
    }
    return list
  }
  function marks(): Mark[] {
    const rings: Mark[] = flying.filter(toy => clock < toy.lands).map(({ x, y, z, lands }) => ({ x, y, z, radius: toys.radius, tone: lands - clock < .4 ? 'hot' as const : 'warn' as const }))
    // On top of the balls, but seen round where a car has to be. One that has been driven over flies apart: green for the dummy, white for the rest.
    if (stage === 'pit') for (const { x, y, dug, what, lands } of holds) {
      const s = clock - dug, ring = { x, y, z: 8, over: 31 }
      if (dug < 0) {
        const up = Math.max(0, lands - clock) / babyRules.more.falls
        if (!has && up <= 1) rings.push({ ...ring, z: 8 + 420 * (1 - (1 - up) ** 2), radius: babyRules.digs, tone: 'dig' })
      }
      else if (s < .4) rings.push({ ...ring, radius: babyRules.digs * (1 + smooth(s / .4)), tone: what === 'dummy' ? 'park' : 'ghost' })
    }
    return rings
  }

  // ---------------------------------------------------------------- how a driver who knows the rules goes about it
  const crossings = crib.spots.map(({ grab }) => { const { sample } = course.locate(grab.x, grab.y, grab.z), { x, y, heading } = course.pose(sample); return { sample, away: -Math.sign((grab.y - y) * Math.cos(heading) - (grab.x - x) * Math.sin(heading)) } })
  function advise(): Controls | undefined {
    if (stage !== 'pit' && stage !== 'asleep') return
    const { car } = me, place = where()
    let aim: { x: number; y: number } = exit
    if (stage === 'pit') {
      const left = holds.filter(open), away = (spot: { x: number; y: number }) => Math.hypot(spot.x - car.x, spot.y - car.y) - .9 * Math.hypot(spot.x - place.x, spot.y - place.y)
      aim = has ? Math.hypot(car.x - place.x, car.y - place.y) > 170 ? place : { x: pit.x, y: pit.y } : !left.length ? pit : left.reduce((a, b) => away(a) < away(b) ? a : b)
      // Round the baby, not through its arms.
      const dx = car.x - place.x, dy = car.y - place.y, d = Math.hypot(dx, dy)
      if (!has && d < 260 && !busy) { const push = (260 - d) * 1.6; aim = { x: aim.x + dx / d * push, y: aim.y + dy / d * push } }
    }
    const off = turnBy(car.heading, Math.atan2(aim.y - car.y, aim.x - car.x)), quick = Math.hypot(car.vx, car.vy)
    return { left: off < -.12, right: off > .12, gas: Math.abs(off) < 1.2 || quick < 150, brake: false, boost: stage === 'pit' && Math.abs(off) < .4 }
  }

  const rule: Rule = {
    step() {
      clock += fixedStep
      t += fixedStep
      reached = Math.max(reached, through())
      const { car } = me
      if (stage === 'crib') {
        throwing(car)
        if (strikes() > allowed) over = { stars: 0, line: 'The baby has decided to keep you.' }
        else if (me.laps > 0 || wrap(me.sample - babyRules.freed) < 120) { flying.length = 0; to('freeing'); film() }
      } else if (stage === 'loose') { if (me.laps > 0 && wrap(me.sample - babyRules.seen) < 20) { to('trapped'); film() } }
      else if (stage === 'caught') {
        // Up into its lap to be looked at.
        const place = where(), k = smooth(t / .5), x = place.x + Math.cos(place.heading) * 66, y = place.y + Math.sin(place.heading) * 66
        Object.assign(car, { x: mix(car.x, x, k), y: mix(car.y, y, k), z: 118 * k, vx: 0, vy: 0, vz: 0, turn: 0, phase: 'jump', heading: place.heading + Math.PI / 2 + .2 * Math.sin(t * 14), roll: .25 * Math.sin(t * 11) })
        if (t > scenes.caught) over = { stars: 0, line: 'Caught in the ball pit. The baby is never letting go.' }
      } else {
        if (stage === 'asleep' && baby && t > 1.3 && baby.life.actAt(clock).act.kind === 'sit') baby.start('nap', clock, { ...where() })
        inPit(car)
        if (stage === 'asleep' && smashed >= 0 && Math.hypot(car.x - pit.x, car.y - pit.y) > pit.radius + 70) {
          to('out')
          const hits = strikes()
          over = { stars: hits ? hits > 1 ? 1 : 2 : 3, line: hits ? `Fast asleep in the ball pit. The baby got you ${hits === 1 ? 'once' : hits === 2 ? 'twice' : hits + ' times'}.` : 'Fast asleep, and it never laid a finger on you!' }
        }
      }
    },
    outcome: () => over,
    done: () => reached,
    hud: () => stage === 'crib' ? `Lap 1 of 2 · ${Math.max(0, allowed - strikes())} hits left` : stage === 'pit' ? has ? 'Give the baby its pacifier' : `Find the pacifier · ${found} dug up` : stage === 'asleep' ? 'Get out of the pit' : 'Last lap',
    things, marks,
    threat: () => stage === 'pit' ? { ...where(), z: 0 } : undefined,
    goal: () => stage === 'asleep' ? exit : stage !== 'pit' ? undefined : has ? { ...where(), z: 0 } : holds.filter(open).map(({ x, y }) => ({ x, y, z: 0 })).sort((a, b) => Math.hypot(a.x - me.car.x, a.y - me.car.y) - Math.hypot(b.x - me.car.x, b.y - me.car.y))[0],
    extras() {
      if (stage !== 'freeing') return []
      return [undefined, undefined, t < babyRules.climb.turns ? aceAt(t) : undefined]
    },
    advice: {
      off(sample) {
        if (stage !== 'crib') return 0
        const toy = flying.find(({ sample: at, lands }) => clock < lands && wrap(at - sample + 6) < 34)
        return toy ? toy.off > 0 ? -58 : 58 : (crossings.find(spot => wrap(spot.sample - sample + 8) < 26)?.away ?? 0) * 62
      },
      drive: advise,
    },
  }
  return {
    ...rule,
    get stage() { return stage },
    /** While one of the scenes is on the race stands still, and this is stepped in place of it. */
    get scene() { return stage === 'freeing' || stage === 'trapped' },
    film() { clock += fixedStep; t += fixedStep; film() },
    /** On to the driving. */
    skip() { if (stage !== 'freeing' && stage !== 'trapped' || t < .6) return; if (stage === 'trapped' && !baby) return; finishScene() },
    shot,
    /** How far the side of the crib has swung open, 0 to 1: let go, it falls faster and faster. */
    side: () => stage === 'crib' ? 0 : stage === 'freeing' ? Math.max(0, Math.min(1, (t - babyRules.gate.drops) / babyRules.gate.takes)) ** 2 : 1,
    /** How much further open it is than that, rad: nothing until Ace hits it. Then it shakes and gives way, and once it is down it bounces back up a little, twice. */
    knock() {
      const { hit, drops, takes } = babyRules.gate, s = t - hit, down = t - drops - takes
      if (stage !== 'freeing' || s < 0) return 0
      if (down >= 0) return down > .5 ? 0 : -.35 * Math.abs(Math.sin(down * Math.PI / .25)) * (1 - down / .5) ** 2
      return (.16 * Math.exp(-s * 5) * Math.cos(s * 32 - .9) + .3 * Math.min(1, s / (drops - hit)) ** 2) * (1 - this.side())
    },
    get escaped() { return stage !== 'crib' && !(stage === 'freeing' && !baby) },
    baby: (): LooseBaby | undefined => baby && { spec: roomy, life: baby.life, time: clock, lift, dummy: sucking, place: where(), solid: stage === 'freeing' || stage === 'trapped' },
  }
}
export type BabyBoss = ReturnType<typeof babyBoss>
