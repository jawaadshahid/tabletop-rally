// What gets in the way in the bathroom, and where the floor is slippery. Everything that moves by itself runs off one clock
// that repeats every `cycle` seconds, so that everyone in a room could later see the same thing. The scales
// and the bath toys in the bath answer to cars. art/bathroom/build-bathroom.mjs places them all.
import { clearDrift, fixedStep } from '../driving.ts'
import { gymCycle } from '../garage/gym.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld, LooseProp } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number; z: number }
type Patch = Spot & { halfX: number; halfY: number }
export type Pad = Spot & { radius: number }
export type BathroomHazards = {
  /** The toilet: the middle of the bowl, and how far out the current is felt. */
  flush: Spot & { reachX: number; reachY: number }
  /** The toothpaste: a solid tube, `half` as long as it is, as wide as `back` and `front` either side; its cap; and the paste, which holds cars back. */
  paste: { tube: Spot & Record<'heading' | 'half' | 'back' | 'front' | 'neck' | 'high', number>; cap: Pad & { high: number }; gel: Patch }
  /** The basin; z is its bottom. Water from the tap pushes this far round where it lands; `rim` is the top of the basin. */
  sink: Spot & { rx: number; ry: number; plug: number; stream: number; rim: number }
  /** The electric toothbrush lies on its side: its middle at rest, half its length, and how far it creeps towards the front. */
  brush: Spot & { heading: number; half: number; radius: number; creep: number; slope: number }
  /** The shaver goes from x0 to x1 and back along y. */
  shaver: { x0: number; x1: number; y: number; z: number; radius: number }
  /** The bath toys in the bath, in order, and where the last one throws a car. */
  pads: Pad[]
  ashore: Spot
  /** The bathroom scales; past `spring` they throw a car on. */
  scales: Patch & { spring: number }
  /** The shower tray. In front of `dry` stands a raised strip that stays dry. */
  shower: Patch & { dry: number }
}

export const cycle = gymCycle                    // 19.2 s, and a whole number of everything below
const flushEvery = 9.6, flushWarn = 1.3, flushPull = 2.8
const flushForce = 1050, flushSwirl = 450        // units/s² towards the bowl and round it, next to the water
const tapEvery = 6.4, tapDrips = 1.6, tapRuns = 2.4, tapDrains = 1.4       // s: it drips, runs, and the basin drains
const tapForce = 1500, basinGrip = .5            // units/s² away from where it lands, and the grip left in the wet basin
const brushEvery = 4.8, brushWarn = .7, brushBuzz = 2.6, brushWaggle = 26, brushForce = 5000, brushBeat = 4.5   // radians/s and units/s², waggles a second
const whip = 270, whipTurn = 9                   // units/s its spinning heads sling a car round it at, and radians/s they turn it
const showerEvery = 9.6, showerAt = 4, showerWarn = 1.6, showerSpray = 2.6, showerDry = 2.6
const waves = 3, surf = 480, surfPush = 1500, waveHalf = 45      // to a shower; the speed they carry a car up to, how hard, and how deep they are
const pasteDrag = 2.6, pasteCrawl = 105           // 1/s of speed lost in the toothpaste, down to this many units/s
/** A bath toy throws a car that goes at least this fast (units/s) on to the next. It bears a slower one for only this long (s):
 *  less than it takes to cross one. */
export const padSpeed = 190, padHolds = .45
const padAt = .1, padShort = .55, padUp = 310, padGuide = .13   // where on a pad it throws a car, how far short of the next one's middle that comes down (parts of its radius), units/s at most, and radians it helps with the aim
const gravity = 1250                             // units/s², as in garage-physics.ts
const springUp = 230, springNeeds = 250          // units/s it throws a car up at, and the speed that takes
const budReach = 21, budGrip = .55, budKick = .75   // ear buds: how near a car's middle they get under its wheels, the grip left on them, and how fast they roll off
const wetGrip = .3, wetDrag = .5
const through = 20                               // units
const jolt = 30                                  // units/s in one step: a knock, which wet tyres do not soften

const grounded = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: GarageCar, p: Patch) => Math.abs(car.x - p.x) <= p.halfX && Math.abs(car.y - p.y) <= p.halfY && Math.abs(car.z - p.z) < 12
const share = (v: number) => Math.max(0, Math.min(1, v))
/** Up over `rise` seconds from 0, down again before `end`. */
const swell = (t: number, end: number, rise = .3) => t < 0 || t > end ? 0 : Math.min(1, t / rise, (end - t) / rise)

/** How far the handle is down (0 to 1), and how hard the water pulls. */
export function flushAt(time: number) {
  const t = time % flushEvery
  // How the water stands, to look at only: it rises as the flush comes in (1), is drawn down (-1) and slowly fills up again (0).
  const run = t - flushWarn, ease = (from: number, to: number) => { const k = Math.min(1, Math.max(0, (run - from) / (to - from))); return k * k * (3 - 2 * k) }
  return { warning: t < flushWarn, handle: swell(t, flushWarn + .5, .25), pull: swell(run, flushPull, .45), level: ease(0, .7) - 2 * ease(1.2, flushPull) + ease(flushPull + .2, flushPull + 3) }
}
/** The tap: the drip falling now (0 to 1), how hard the water runs, and how wet the basin is. */
export function tapAt(time: number) {
  const t = time % tapEvery, on = t - tapDrips
  return { drip: t < tapDrips ? t / .4 % 1 : 0, warning: t < tapDrips, run: swell(on, tapRuns, .25), wet: on < 0 ? 0 : Math.min(1, on / .4, share((tapRuns + tapDrains - on) / tapDrains)) }
}
export function brushAt(time: number) {
  const t = time % brushEvery, on = t - brushWarn
  // Buzzing walks it out over the counter, and back.
  return { warning: t < brushWarn, buzz: swell(on, brushBuzz, .15), shake: Math.sin(2 * Math.PI * brushBeat * t), out: on < 0 || on > brushBuzz ? 0 : Math.sin(Math.PI * on / brushBuzz) ** 2 }
}
/** The shaver: to and fro at a steady creep, turning gently at each end. */
export function shaverAt({ x0, x1, y }: BathroomHazards['shaver'], time: number) {
  const turn = 2 * Math.PI * time / cycle, half = (x1 - x0) / 2
  // Close to a steady speed, and never a sudden stop.
  const wave = (Math.sin(turn) + Math.sin(3 * turn) * -.11) / 1.11, rate = (Math.cos(turn) - Math.cos(3 * turn) * .33) / 1.11 * 2 * Math.PI / cycle
  return { x: x0 + half + half * wave, y, vx: half * rate, vy: 0 }
}
export function showerAtTime(time: number) {
  const t = (time + cycle - showerAt) % showerEvery, on = t - showerWarn
  return { warning: t < showerWarn, spray: swell(on, showerSpray, .3), wet: on < 0 ? 0 : Math.min(1, on / .3, share((showerSpray + showerDry - on) / showerDry)) }
}
/** The wave now rolling along the tray: how far it has come (0 to 1) and how strong it is. */
export function waveAt(time: number) {
  const t = (time + cycle - showerAt) % showerEvery - showerWarn, each = showerSpray / waves
  return t < 0 || t >= showerSpray ? { along: 0, strength: 0 } : { along: t / each % 1, strength: Math.min(1, t % each / .12) }
}
/** Is this spot in the toothpaste? */
export const inPaste = ({ paste: { gel } }: BathroomHazards, x: number, y: number, z: number) => Math.abs(z - gel.z) < 8 && ((x - gel.x) / gel.halfX) ** 2 + ((y - gel.y) / gel.halfY) ** 2 < 1

export type BathroomClock = { time: number; sprung: number; pressed: number; dips: number[]; under: number[] }
/** Water thrown up where a car went in. */
export type Splash = Spot & { age: number }

/** Knocks are noted in `world`, for their sound. */
export function bathroomHazards(spec: BathroomHazards, world: Pick<GarageWorld, 'hits'> = { hits: [] }) {
  const clock: BathroomClock = { time: 0, sprung: 9, pressed: 0, dips: spec.pads.map(() => 0), under: spec.pads.map(() => 0) }
  const splashes: Splash[] = [], last = new WeakMap<GarageCar, { vx: number; vy: number; crashed: boolean }>()
  const onBuds = new Set<GarageCar>()

  /** The grip at this spot: 1 is dry. Puddles that never dry are part of the track (`grip` in the layout), not counted here. */
  function gripAt(x: number, y: number, z: number) {
    const near = (p: Patch) => Math.abs(z - p.z) < 8 && ((x - p.x) / p.halfX) ** 4 + ((y - p.y) / p.halfY) ** 4 < 1
    const { sink: bowl } = spec
    if (z > bowl.z - 4 && z < bowl.rim - 2 && Math.hypot((x - bowl.x) / bowl.rx, (y - bowl.y) / bowl.ry) < .8) return 1 - (1 - basinGrip) * tapAt(clock.time).wet
    if (near(spec.shower) && y < spec.shower.dry) return 1 - (1 - wetGrip) * showerAtTime(clock.time).wet
    return 1
  }
  /** Toothpaste is thick: it takes the speed off a car, and leaves it its steering. */
  function clog(car: GarageCar) {
    const speed = Math.hypot(car.vx, car.vy)
    if (speed <= pasteCrawl || !inPaste(spec, car.x, car.y, car.z)) return
    const left = Math.max(pasteCrawl, speed * Math.exp(-pasteDrag * fixedStep)) / speed
    car.vx *= left
    car.vy *= left
  }
  /** On a wet patch the tyres find only part of the grip they just used: the same rule as the Garage Shed's soaked floor. */
  function slip(car: GarageCar) {
    const was = last.get(car)
    if (!was || !grounded(car) || Math.hypot(car.vx - was.vx, car.vy - was.vy) > jolt) return
    const grip = Math.min(gripAt(car.x, car.y, car.z), onBuds.has(car) ? budGrip : 1)
    if (grip >= 1) return
    const drag = Math.exp(-wetDrag * (1 - grip) * fixedStep), vx = (was.vx + (car.vx - was.vx) * grip) * drag, vy = (was.vy + (car.vy - was.vy) * grip) * drag
    car.x += (vx - car.vx) * fixedStep
    car.y += (vy - car.vy) * fixedStep
    car.vx = vx
    car.vy = vy
  }

  /** Ear buds are too light to hold a car up. They skid about under its wheels, and roll off to either side. */
  function scatter(cars: GarageCar[], props: LooseProp[]) {
    onBuds.clear()
    for (const car of cars) {
      const speed = Math.hypot(car.vx, car.vy)
      if (!grounded(car) || speed < 25) continue
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      for (const [i, bud] of props.entries()) {
        const dx = bud.x - car.x, dy = bud.y - car.y
        if (bud.fallen || Math.abs(bud.z0 - car.z) > 6 || Math.abs(dx) > 60 || Math.abs(dy) > 60) continue
        const ahead = dx * cos + dy * sin, aside = dy * cos - dx * sin
        if (Math.abs(ahead) > budReach + 6 || Math.abs(aside) > budReach) continue
        onBuds.add(car)
        const way = Math.sign(aside) || (i % 2 ? 1 : -1), kick = speed * budKick, out = kick * (.35 + .1 * (i % 4))
        if (Math.hypot(bud.vx, bud.vy) > kick * .8) continue
        bud.vx = car.vx * budKick - sin * way * out
        bud.vy = car.vy * budKick + cos * way * out
        bud.spin = way * (5 + i % 5)
      }
    }
  }

  /** Lets a car down into the water under it, where the Garage Shed's crash and recovery take over: far enough that the sloping side of a basin or pad does not catch it. */
  function sink(car: GarageCar) {
    clearDrift(car)
    car.phase = 'fall'
    car.z -= through
    car.peak = car.z
    car.vx = car.vy = car.vz = 0
    car.pitchAtTakeoff = car.airborneFor = 0
    car.launchKind = 'floor'
  }

  function current(car: GarageCar, time: number) {
    const { flush } = spec, { pull } = flushAt(time)
    if (!pull || Math.abs(car.z - flush.z) > 6) return
    const dx = flush.x - car.x, dy = flush.y - car.y, far = Math.hypot(dx / flush.reachX, dy / flush.reachY)
    if (far >= 1) return
    const near = Math.min(1, (1 - far) * 1.7) * pull * fixedStep / Math.max(1, Math.hypot(dx, dy))
    push(car, (dx * flushForce - dy * flushSwirl) * near, (dy * flushForce + dx * flushSwirl) * near)
  }
  /** Running water splashes out from where it lands, and pushes cars with it. */
  function gush(car: GarageCar, time: number) {
    const { sink: bowl } = spec, { run } = tapAt(time), dx = car.x - bowl.x, dy = car.y - bowl.y, far = Math.hypot(dx, dy)
    if (!run || far >= bowl.stream || Math.abs(car.z - bowl.z) > 25) return
    const hard = tapForce * run * (1 - far / bowl.stream) * fixedStep / Math.max(8, far)
    push(car, dx * hard, dy * hard)
  }
  /** The toothbrush shoves whoever it meets towards the front of the counter, and makes the steering tremble while it buzzes. */
  function nudge(car: GarageCar, { buzz, shake, out }: ReturnType<typeof brushAt>) {
    const b = spec.brush
    if (Math.abs(car.z - b.z) > 45) return
    const cos = Math.cos(b.heading), sin = Math.sin(b.heading), dx = car.x - b.x, dy = car.y - b.y - b.creep * out
    const along = Math.max(-b.half, Math.min(b.half, dx * cos + dy * sin)), ox = dx - along * cos, oy = dy - along * sin, far = Math.hypot(ox, oy) || 1, reach = b.radius + 16
    if (far > reach) return
    // Always the same way, so that it never pins a car against the wall behind it.
    const ny = Math.max(.6, oy / far), nx = Math.sign(ox) * Math.sqrt(1 - ny * ny), into = Math.min(0, car.vx * nx + car.vy * ny)
    car.x += nx * Math.min(2, reach - far)
    car.y += ny * Math.min(2, reach - far)
    noteHit(world, 'Toothbrush', -into, car)
    car.vx -= nx * into
    car.vy -= ny * into
    car.heading += brushWaggle * shake * buzz * fixedStep
    shakeAside(car, brushForce * shake * buzz * fixedStep)
  }
  /** The shaver's heads turn like a turnstile: they sling a car round the open side and on past, and never towards the wall. */
  function sling(car: GarageCar, shaver: ReturnType<typeof shaverAt>) {
    const dx = car.x - shaver.x, dy = car.y - shaver.y, far = Math.hypot(dx, dy) || 1, reach = spec.shaver.radius + 21
    if (Math.abs(car.z - spec.shaver.z) > 25 || far > reach) return
    const nx = dx / far, ny = dy / far, past = nx < -.1 && ny > -.8 || nx < -.5
    noteHit(world, 'Shaver', -((car.vx - shaver.vx) * nx + car.vy * ny), car)
    const wayX = past ? -1 : -ny * .95 + nx * .25, wayY = past ? 0 : nx * .95 + ny * .25
    // Behind it, against the wall, the only way is out along the shelf.
    const ease = 1 - Math.exp(-fixedStep / .05)
    car.vx += (wayX * whip + shaver.vx - car.vx) * ease
    car.vy += (wayY * whip - car.vy) * ease
    car.x += nx * Math.min(3, reach - far)
    car.y += Math.max(0, ny) * Math.min(3, reach - far)
    const off = Math.atan2(car.vy, car.vx) - car.heading
    car.heading += Math.max(-whipTurn, Math.min(whipTurn, Math.atan2(Math.sin(off), Math.cos(off)) * 12)) * fixedStep
  }
  /** A bath toy gives under a car and throws it on to the next, a little straighter than the driver aimed. The slower the car the
   *  higher, up to a point: too slow and it falls short, or the pad sinks under it. */
  function hop(cars: GarageCar[]) {
    spec.pads.forEach((pad, i) => {
      const on = cars.filter(car => grounded(car) && Math.hypot(car.x - pad.x, car.y - pad.y) < pad.radius && Math.abs(car.z - pad.z) < 4)
      const slow = on.filter(car => Math.hypot(car.vx, car.vy) < padSpeed)
      clock.dips[i] = slow.length ? clock.dips[i] + fixedStep : Math.max(0, clock.dips[i] - 2 * fixedStep)
      clock.under[i] += (Math.min(1, on.length) - clock.under[i]) * (1 - Math.exp(-fixedStep / (on.length ? .05 : .2)))
      const next = spec.pads[i + 1], { x, y } = next ?? spec.ashore, long = Math.hypot(x - pad.x, y - pad.y), cos = (x - pad.x) / long, sin = (y - pad.y) / long
      for (const car of on) {
        const along = (car.x - pad.x) * cos + (car.y - pad.y) * sin, across = (car.y - pad.y) * cos - (car.x - pad.x) * sin, speed = Math.hypot(car.vx, car.vy)
        if (speed < padSpeed || along < pad.radius * padAt || car.vx * cos + car.vy * sin < speed * .6) continue
        // Cars side by side stay side by side.
        const dx = x - sin * across * .5 - car.x, dy = y + cos * across * .5 - car.y, off = Math.atan2(dy, dx) - Math.atan2(car.vy, car.vx)
        const turn = Math.max(-padGuide, Math.min(padGuide, Math.atan2(Math.sin(off), Math.cos(off)))), c = Math.cos(turn), s = Math.sin(turn)
        clearDrift(car)
        Object.assign(car, { vx: car.vx * c - car.vy * s, vy: car.vx * s + car.vy * c, heading: car.heading + turn })
        const far = Math.hypot(dx, dy) - (next ? next.radius * padShort : 0)
        Object.assign(car, { phase: 'jump', vz: Math.min(padUp, gravity * far / (2 * speed)), pitchAtTakeoff: car.pitch, airborneFor: 0, launchKind: 'floor', peak: car.z })
      }
      if (clock.dips[i] < padHolds) return
      slow.forEach(sink)
      clock.dips[i] = padHolds * .8
    })
  }

  /** A car that has crashed: call it every step. The first time, it throws up water if that is where it went. */
  function gone(car: GarageCar) {
    const was = last.get(car)
    if (was && !was.crashed && inWater(car)) splashes.push({ x: car.x, y: car.y, z: car.z, age: 0 })
    last.set(car, { vx: 0, vy: 0, crashed: true })
  }

  function step(cars: GarageCar[], props: LooseProp[] = []) {
    clock.time = (clock.time + fixedStep) % cycle
    clock.sprung = Math.min(9, clock.sprung + fixedStep)
    for (const splash of splashes) splash.age += fixedStep
    while (splashes[0]?.age > 1.2) splashes.shift()
    scatter(cars, props)
    const { time } = clock, brush = brushAt(time), shaver = shaverAt(spec.shaver, time), wave = waveAt(time)
    const weighed = cars.some(car => grounded(car) && within(car, spec.scales))
    clock.pressed += (Number(weighed) - clock.pressed) * (1 - Math.exp(-fixedStep / .05))

    for (const car of cars) {
      if (car.phase === 'crashed') {
        gone(car)
        continue
      }
      slip(car)
      if (grounded(car)) {
        clog(car)
        current(car, time)
        sling(car, shaver)
        gush(car, time)
        nudge(car, brush)
        const { shower } = spec
        if (wave.strength && within(car, shower) && car.y < shower.dry) {
          // On the front of a wave a car surfs; the wave leaves a faster one behind and washes a slow one along.
          const deep = 1 - Math.abs(car.x - (shower.x + shower.halfX * (1 - 2 * wave.along))) / waveHalf
          if (deep > 0 && car.vx > -surf) car.vx -= surfPush * Math.min(1, deep * 2) * wave.strength * fixedStep
        }
        const { scales } = spec, ahead = car.vx
        if (within(car, scales) && ahead > 120 && car.x >= scales.spring && car.x - ahead * fixedStep < scales.spring) {
          clearDrift(car)
          Object.assign(car, { phase: 'jump', vz: springUp * Math.min(1, ahead / springNeeds), pitchAtTakeoff: car.pitch, airborneFor: 0, launchKind: 'floor', peak: car.z })
          clock.sprung = 0
        }
      }
      last.set(car, { vx: car.vx, vy: car.vy, crashed: false })
    }
    hop(cars.filter(car => car.phase !== 'crashed'))
  }
  const inWater = (car: GarageCar) => spec.pads.some(f => Math.abs(car.x - f.x) < 420 && Math.abs(car.y - f.y) < 260 && car.z > f.z - 60 && car.z < f.z - 20) ||
    Math.hypot(car.x - spec.flush.x, car.y - spec.flush.y) < 100 && Math.abs(car.z - spec.flush.z + 27) < 15

  /** How far the bath toy under this car has gone down, 0 to 1. */
  function dipAt(car: Pick<GarageCar, 'x' | 'y' | 'z'>) {
    return Math.max(0, ...spec.pads.map((f, i) => Math.hypot(car.x - f.x, car.y - f.y) < f.radius && Math.abs(car.z - f.z) < 8 ? sunk(i) : 0))
  }
  const sunk = (i: number) => Math.min(1, clock.under[i] * .3 + clock.dips[i] / padHolds * .7)
  /** As a new round finds it: every pad up. */
  const settle = () => Object.assign(clock, { dips: spec.pads.map(() => 0), under: spec.pads.map(() => 0) })
  /** What a room's server says it is, or a moment between two steps, for drawing. */
  function show(now: { clock: BathroomClock; splashes: Splash[] }) {
    Object.assign(clock, now.clock)
    splashes.splice(0, Infinity, ...now.splashes)
  }
  return { clock, step, gone, gripAt, splashes, sunk, dipAt, settle, show }
}

/** Water pushing a car: sideways it drags the tyres along, lengthwise it helps or holds less, so a slow car can still leave. */
function push(car: GarageCar, x: number, y: number) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading), along = (x * cos + y * sin) * .35, across = y * cos - x * sin
  car.vx += along * cos - across * sin
  car.vy += along * sin + across * cos
}
function shakeAside(car: GarageCar, across: number) {
  car.vx -= across * Math.sin(car.heading)
  car.vy += across * Math.cos(car.heading)
}

/** May a car be put back here? Not where something would have it again before it can drive off. */
export function hazardFree(spec: BathroomHazards, { x, y, z }: Pick<GarageCar, 'x' | 'y' | 'z'>) {
  const { flush, shaver, brush, sink, shower } = spec
  return !(Math.abs(z - flush.z) < 20 && Math.hypot((x - flush.x) / flush.reachX, (y - flush.y) / flush.reachY) < 1.1 ||
    Math.abs(z - shaver.z) < 25 && x > shaver.x0 - 60 && x < shaver.x1 + 60 && y < shaver.y + shaver.radius + 25 ||
    Math.abs(z - brush.z) < 45 && Math.abs(x - brush.x) < brush.half + 40 && y > brush.y - 60 && y < brush.y + brush.creep + 60 ||
    z > sink.z - 4 && z < sink.z + 40 && Math.hypot((x - sink.x) / sink.rx, (y - sink.y) / sink.ry) < 1 ||
    z < 20 && Math.abs(x - shower.x) < shower.halfX + 20 && Math.abs(y - shower.y) < shower.halfY + 20)
}
