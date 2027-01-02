// The Garage's task: a workout, once round a circuit of its own (`gymCircuit` in layouts/garage.ts). It warms up on the treadmill, which has
// weights coming down it, and goes off its foot round the whole shed: a leap over two rows of dumbbells, bumper plates that roll to and fro
// across the road, and along the front more of them to weave through and racks whose loaded bar is dropped on the road, and kettlebells that swing across the
// boards home. Those come down on the front of the same treadmill, for a sprint. Whatever goes right is a rep. props-view.ts draws the weights.
//
// What is in the way is solid, and what it does to a car is seen on the car. Hardly anything is said: each of them shows what it does.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { bodyHeight } from '../garage/tumble.ts'
import { track as shed } from '../garage/garage-course.ts'
import { beltSpeed, knockOff } from '../garage/gym.ts'
import { circuit } from './layouts/garage.ts'
import { clamp, down, hop, random, signed, thrown } from './rules.ts'
import type { Rule, Spot, Table } from './rules.ts'

/** `turn` is how far it has rolled, in radians. `heading` is the way it is carried, or for a rack the way the road goes. `tip` is how far
 *  it leans: a kettlebell on its rope, or a weight that has been knocked away. `lift` is how high a rack's bar is off the road. */
export type Weight = Spot & { id: number; kind: 'dumbbell' | 'plate' | 'rack' | 'bell' | 'mat'; look: number; heading: number; turn: number; tip: number; lift?: number }
export const workout = {
  /** The treadmill's programme for the warm-up and for the sprint: from when, in s, and how much faster than usual its belt runs. */
  warmUp: [[0, 0], [5.5, 120], [9.5, -30]] as [number, number][], sprint: [[0, 0], [1.5, 120], [6, 170]] as [number, number][],
  /** s on the belt at the start and at the end, and s for all of it. */
  warm: 12, final: 10.5, clock: 100,
  /** s from one weight to the next on the belt, at first and in the end. */
  every: { warm: [2.5, 1.9], sprint: [1.75, 1.3] },
  /** How near a car's middle has to come to a mat's, units, and how near the road something has to be passed to count. */
  matReach: 37, beside: 24,
  /** A bumper plate, half its thickness, and half of what it takes up along the way it rolls as low down as a car is. */
  plate: { radius: 40, thick: 8, low: 30 },
  /** A bar in its rack: half of it along the road, and the share of its time that it is held up, falling and down. It is heaved up in the rest. */
  rack: { half: 38, up: .48, falls: .05, down: .17 },
  bell: { radius: 30, clear: 3 },
  /** Reps for getting past each. A mat is one and so is a weight on the belt. */
  worth: { plate: 1, rack: 2, jump: 3, bell: 1 },
  /** s that nothing counts against a car that has just been knocked over, once it is back on its wheels. */
  spare: 1.2,
  stars: [18, 24, 29],
  /** Reps for one star after three losses in a row. */
  eased: 13,
}
const lanes = [-39, 39], half = { dumbbell: { along: 21, across: 54 }, plate: { along: 38, across: 9 } }
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k) }

/** Where a plate that rolls across the road is at this time: how far to one side, and how fast. Each keeps its own time. */
export function rolls(i: number, time: number) {
  const { far, every } = circuit.plates, turn = 2 * Math.PI * time / every + i * 2.1
  return { off: far * Math.sin(turn), speed: far * 2 * Math.PI / every * Math.cos(turn) }
}
/** How high a rack's bar is off the road, and whether it is on its way down. */
export function heaves(i: number, time: number) {
  const { up, falls, down } = workout.rack, part = (time / circuit.racks.every + i * .37) % 1
  return { lift: circuit.racks.high * (part < up ? 1 : part < up + falls ? 1 - ((part - up) / falls) ** 2 : part < up + falls + down ? 0 : smooth((part - up - falls - down) / (1 - up - falls - down))), falling: part >= up && part < up + falls, landed: part >= up + falls && part < up + falls + down }
}
/** How far to the side a kettlebell has swung, and how fast. */
export function swings(i: number, time: number) {
  const { far, every } = circuit.beam, turn = 2 * Math.PI * time / every + i * 1.9
  return { off: far * Math.sin(turn), speed: far * 2 * Math.PI / every * Math.cos(turn) }
}
/** Its rope is this long, for the lean of it. */
const rope = 520

type Station = { kind: 'plate' | 'rack' | 'bell' | 'mat' | 'jump'; i: number; x: number; y: number; z: number; heading: number; sample: number; worth: number; state: 'ahead' | 'hit' | 'done'; off: number; /** s since a plate was knocked out of the road, and which way it went. */ fly: number; way: number }
export function gymWorkout(table: Table): Rule & { weights(): readonly Weight[]; belt(): number; tally(): { reps: number; most: number; hits: number } } {
  const { race } = table, { course } = race, me = race.driver(0), { car } = me, { n } = course, belt = shed.gym!.treadmill, cos = Math.cos(belt.heading), sin = Math.sin(belt.heading), rng = random(table.seed)
  const on = () => ({ ahead: (car.x - belt.x) * cos + (car.y - belt.y) * sin, aside: (car.y - belt.y) * cos - (car.x - belt.x) * sin })
  /** Where in their time what moves round the circuit is when it begins: not the same twice running. */
  const beat = rng() * 30
  // It runs downhill, all the way at the same slope.
  const slope = -belt.z / 675, at = (ahead: number, aside: number, up = 0): Spot => ({ x: belt.x + ahead * cos - aside * sin, y: belt.y + ahead * sin + aside * cos, z: belt.z + slope * clamp(ahead, 0, belt.length) + up })
  const mount = () => Object.assign(car, { ...at(belt.length * .42, 0), heading: belt.heading, vx: cos * 300, vy: sin * 300 })

  // ---------------------------------------------------------------- what stands round the circuit
  const { plates, racks, weave, mats, jump, beam } = circuit
  const station = (kind: Station['kind'], i: number, x: number, y: number, z: number, worth: number, off = 0): Station => { const { sample } = course.locate(x, y, z), pose = course.pose(sample); return { kind, i, x: x - Math.sin(pose.heading) * off, y: y + Math.cos(pose.heading) * off, z: pose.z, heading: pose.heading, sample, worth, state: 'ahead', off, fly: 0, way: 1 } }
  const stations: Station[] = [
    ...plates.y.map((y, i) => station('plate', i, plates.x, y, 0, workout.worth.plate)), ...racks.x.map((x, i) => station('rack', i, x, racks.y, 0, workout.worth.rack)),
    // Each mat is on the side that its dumbbell is not: the road goes along the front here, so its left is the way y grows less.
    ...weave.x.map((x, i) => station('mat', i, x, weave.y, 0, 1, (i % 2 ? 1 : -1) * weave.mat)), ...mats.map(([x, y, off], i) => station('mat', 4 + i, x, y, 0, 1, off)),
    station('jump', 0, jump.rows[1] + 60, jump.y, 0, workout.worth.jump), ...beam.bells.map(([x, y], i) => station('bell', i, x, y, beam.high, workout.worth.bell))].sort((a, b) => a.sample - b.sample)
  /** How far along the road from a station the car is, and how far to its side. */
  const from = (s: Station) => { const dx = car.x - s.x, dy = car.y - s.y, c = Math.cos(s.heading), d = Math.sin(s.heading); return { along: dx * c + dy * d, across: dy * c - dx * d } }
  /** How much of the car reaches along this way, and across it. */
  const spans = (heading: number) => { const c = Math.abs(Math.cos(car.heading - heading)), d = Math.abs(Math.sin(car.heading - heading)); return { along: carHalfLength * c + carHalfWidth * d, across: carHalfLength * d + carHalfWidth * c } }

  type Coming = { id: number; kind: 'dumbbell' | 'plate'; look: number; ahead: number; aside: number; turn: number; done: boolean; fly: number; push: number }
  const coming: Coming[] = []
  /** Those that lie on the road: the two rows behind the ramp, and the weave. A car shoves one out of its way, as it does those on the belt,
   *  and is stopped by it. `along` is which way the road goes there, `side` which way it is shoved. */
  const lying = (x: number, y: number, along: number, side: number) => ({ x, y, along, side, fly: 0 })
  const rows = jump.rows.flatMap(x => [-1, 1].map(side => lying(x, jump.y + side * 56, 0, side))), woven = weave.x.map((x, i) => lying(x, weave.y + weave.off * (i % 2 ? 1 : -1), Math.PI, i % 2 ? 1 : -1))
  /** Shoves this one away if the car has run into it. */
  function shoved(each: ReturnType<typeof lying>) {
    const c = Math.abs(Math.cos(each.along)), d = Math.abs(Math.sin(each.along)), dx = Math.abs(car.x - each.x), dy = Math.abs(car.y - each.y)
    if (each.fly || car.phase === 'crashed' || car.z > 38 || dx * c + dy * d > 21 + carHalfLength || dx * d + dy * c > 54 + carHalfWidth * .8) return false
    each.fly = fixedStep
    Object.assign(car, { vx: car.vx * .4, vy: car.vy * .4 })
    hop(car, 1, 110)
    return true
  }
  let part = 'warm' as 'warm' | 'round' | 'sprint', time = 0, since = 0, reps = 0, hits = 0, most = stations.reduce((sum, { worth }) => sum + worth, 0), wait = 1.6, made = 0, extra = 0, spare = 0, over = -1, lane = 0, wasDown = racks.x.map(() => true), flown = false
  const running = () => part !== 'round', wants = table.ease ? [workout.eased, ...workout.stars.slice(1)] : workout.stars
  function rep(many = 1) { reps += many; table.moment(many > 1 ? 'good' : 'take') }
  mount()

  // ---------------------------------------------------------------- the treadmill
  function treadmill() {
    const warm = part === 'warm', programme = warm ? workout.warmUp : workout.sprint, long = warm ? workout.warm : workout.final, every = warm ? workout.every.warm : workout.every.sprint
    const at = (when: number) => programme.filter(([from]) => when >= from).at(-1), now = at(since)!, was = at(since - fixedStep)
    // It can be seen and heard to change its pace.
    if (was && now !== was) table.moment('warn')
    extra += clamp(now[1] - extra, -260 * fixedStep, 260 * fixedStep)
    const { ahead, aside } = on()
    if (car.phase === 'crashed') return
    // Off the back, or somehow off the side: back on, and one rep fewer. The tray in front of it is high enough to drive straight on again.
    if (ahead < 6 && (warm || since > 1.5) || Math.abs(aside) > belt.half + 18) { mount(); reps = Math.max(0, reps - 1); hits++; spare = 1.4; table.moment('grab'); return }
    if (down(car)) {
      car.x -= cos * extra * fixedStep
      car.y -= sin * extra * fixedStep
      // Nobody gets off early: it runs faster towards its foot.
      const early = ahead - belt.length + 120
      if (early > 0) { const back = Math.min(early * 9, 520) * fixedStep; car.x -= cos * back; car.y -= sin * back }
    }
    wait -= fixedStep
    if (wait <= 0 && since < long - 1.9) {
      const kind = made % 3 === 2 ? 'plate' : 'dumbbell', pick = kind === 'plate' ? clamp(aside, -60, 60) : lanes[Math.floor(rng() * 2)]
      coming.push({ id: made++, kind, look: Math.floor(rng() * 4), ahead: belt.length + 10, aside: pick, turn: rng() * 6, done: false, fly: 0, push: 0 })
      most++
      wait = every[0] + (every[1] - every[0]) * since / long
    }
  }
  function carried() {
    const { ahead, aside } = on()
    for (const each of coming) {
      const quick = (beltSpeed + extra) * (each.kind === 'plate' ? 1.3 : 1) * fixedStep
      each.ahead -= quick
      if (each.kind === 'plate') each.turn += quick / 40
      if (each.fly) { each.fly += fixedStep; each.aside += each.push * fixedStep; continue }
      if (each.done) continue
      const { along, across } = half[each.kind]
      if (running() && spare <= 0 && car.z < belt.z + 40 && Math.abs(each.ahead - ahead) < along + carHalfLength * .9 && Math.abs(each.aside - aside) < across + carHalfWidth * .8) {
        each.done = true
        each.fly = fixedStep
        each.push = (each.aside > aside ? 1 : -1) * 190
        hits++
        hop(car, .45, 130)
        table.moment('bang')
      } else if (each.ahead < ahead - 70) { each.done = true; if (spare <= 0 && running()) rep() }
    }
    while (coming[0] && coming[0].ahead < -80) coming.shift()
  }

  // ---------------------------------------------------------------- round the shed
  /** It did not get past this one. Each costs its own reps once, and a car that is pressed against one does not rattle. */
  let told = -1
  function caught(s: Station, sound: 'bang' | 'smash' | 'clunk') { if (s.state === 'ahead') { s.state = 'hit'; hits++ } if (time - told > .3) table.moment(sound); told = time }
  /** Puts the car back out of something across the road that reaches `reach` either side of a station, and turns its speed along the road round. */
  function shut(s: Station, along: number, reach: number) {
    const way = along < 0 ? -1 : 1, c = Math.cos(s.heading), d = Math.sin(s.heading), push = reach - Math.abs(along), v = car.vx * c + car.vy * d
    car.x += c * way * push
    car.y += d * way * push
    if (v * way >= 0) return 0
    car.vx -= 1.35 * v * c
    car.vy -= 1.35 * v * d
    return Math.abs(v)
  }
  function pass(s: Station) {
    if (s.fly) s.fly += fixedStep
    const { along, across } = from(s), solid = car.phase !== 'crashed', gone = signed(me.sample - s.sample, n)
    if (s.state === 'done' || Math.abs(gone) > 20) return
    if (s.kind === 'mat') {
      if (s.state === 'ahead' && down(car) && Math.hypot(along, across) < workout.matReach) { s.state = 'done'; return rep() }
    } else if (s.kind === 'plate' && solid && !s.fly) {
      const { off, speed } = rolls(s.i, beat + time), { low, thick } = workout.plate, span = spans(s.heading)
      if (car.z < 60 && spare <= 0 && Math.abs(along) < thick + span.along && Math.abs(across - off) < low + span.across) { caught(s, 'bang'); s.fly = fixedStep; s.way = across > off ? -1 : 1; thrown(car, s.heading + Math.sign(speed || 1) * 1.1); spare = workout.spare }
    } else if (s.kind === 'rack') {
      const { lift, falling } = heaves(s.i, beat + time), reach = workout.rack.half + spans(s.heading).along
      if (solid && lift < bodyHeight + 4 + car.z && Math.abs(along) < reach) {
        // Under it as it comes down, or into it while it is there.
        if (falling && Math.abs(along) < reach - 9) { caught(s, 'smash'); thrown(car, s.heading + (along > 0 ? 0 : Math.PI)); spare = workout.spare } else if (shut(s, along, reach) > 60) caught(s, 'clunk')
      }
    } else if (s.kind === 'bell' && solid) {
      const { off, speed } = swings(s.i, beat + time), c = Math.cos(s.heading), d = Math.sin(s.heading)
      if (car.z < s.z + workout.bell.radius * 2) {
        const struck = knockOff(car, { x: s.x - d * off, y: s.y + c * off, vx: -d * speed, vy: c * speed, radius: workout.bell.radius })
        if (struck) { car.x += struck.nx * Math.min(6, struck.depth); car.y += struck.ny * Math.min(6, struck.depth); if (struck.knock > 60) { caught(s, 'bang'); hop(car, .7, 110) } }
      }
    } else if (s.kind === 'jump') {
      flown ||= !down(car) && solid && car.z > 20
      for (const each of rows) if (shoved(each)) caught(s, 'bang')
    }
    // Past it, and by the road. What it does to a car that is still beside it, it may still do.
    if (gone < 0 || along < 8 + carHalfLength) return
    const clean = s.state === 'ahead' && s.kind !== 'mat' && Math.abs(across) < circuit.half + workout.beside && solid && (s.kind !== 'jump' || flown)
    if (clean) rep(s.worth)
    else if (s.state === 'ahead') table.moment('dud')
    s.state = 'done'
  }
  function round() {
    extra = Math.max(-200, extra - 400 * fixedStep)
    if (me.surface === 'treadmill' && down(car)) { car.x -= cos * extra * fixedStep; car.y -= sin * extra * fixedStep }
    for (const each of [...rows, ...woven]) if (each.fly) each.fly += fixedStep
    for (const each of woven) if (shoved(each)) { hits++; table.moment('bang') }
    for (const s of stations) pass(s)
    // A dropped bar is heard by whoever is near enough to be worried by it.
    racks.x.forEach((x, i) => { const { landed } = heaves(i, beat + time); if (landed && !wasDown[i] && Math.hypot(car.x - x, car.y - racks.y) < 700) table.moment('slam'); wasDown[i] = landed })
    // Home: down off the tray, on to the belt.
    if (table.along() > course.length * .8 && me.surface === 'treadmill' && down(car) && on().ahead > 20) { part = 'sprint'; since = 0; wait = .7; extra = 0; coming.length = 0; table.moment('good') }
  }
  const next = () => stations.find(s => s.state === 'ahead' && signed(s.sample - me.sample, n) > 0)
  return {
    step() {
      if (over >= 0) { over += fixedStep; return }
      time += fixedStep
      since += fixedStep
      if (car.phase !== 'crashed') spare -= fixedStep
      if (running()) treadmill(); else round()
      carried()
      if (part === 'warm' && since >= workout.warm) { part = 'round'; since = 0; table.moment('good') }
      if (part === 'sprint' && since >= workout.final) { over = 0; table.moment('good') }
    },
    outcome() {
      if (over < .9 && time < workout.clock) return
      const stars = wants.filter(least => reps >= least).length
      return { stars, line: `${reps} reps of ${most}.` + (stars ? stars === 3 ? ' Personal best!' : '' : ` You need ${wants[0]}.`) }
    },
    done: () => Math.min(1, reps / wants[0]),
    hud: () => `Reps ${reps}` + (part === 'sprint' ? ' · Sprint!' : ''),
    clock: () => part === 'warm' ? workout.warm - time : part === 'sprint' ? workout.final - Math.min(since, workout.final) : Math.max(0, workout.clock - time),
    weights: () => [
      ...coming.map(({ id, kind, look, ahead, aside, turn, fly }): Weight => ({ id, kind, look, turn, heading: belt.heading, tip: fly * 5, ...at(ahead, aside, (fly ? Math.max(0, 210 * fly - 420 * fly * fly) : 0) - Math.max(0, -ahead) * 1.3) })),
      ...stations.flatMap(({ kind, i, x, y, z, heading, state, fly, way }): Weight[] => {
        const c = Math.cos(heading), d = Math.sin(heading), base = { id: 1000 + i, look: i, heading, turn: 0, tip: 0 }
        if (kind === 'plate') {
          // Knocked flying, it is off the road for good.
          const { off: rolled } = rolls(i, beat + time - fly), off = rolled + way * 260 * fly, up = Math.max(0, 260 * fly - 420 * fly * fly)
          return fly > 1.2 ? [] : [{ ...base, kind, x: x - d * off + c * 200 * fly, y: y + c * off + d * 200 * fly, z: z + up, heading: heading + Math.PI / 2, turn: -off / workout.plate.radius, tip: fly * 5 }]
        }
        if (kind === 'rack') return [{ ...base, kind, x, y, z, lift: heaves(i, beat + time).lift }]
        if (kind === 'bell') { const { off } = swings(i, beat + time), tip = Math.asin(off / rope); return [{ ...base, kind, x: x - d * off, y: y + c * off, z: z + workout.bell.clear + rope * (1 - Math.cos(tip)), tip }] }
        if (kind === 'mat') return [{ ...base, kind, x, y, z, look: Number(state === 'done') }]
        return []
      }),
      // Those that lie still until a car runs into them.
      ...[...woven, ...rows].map((each, i) => ({ ...each, i })).filter(({ fly }) => fly < 1.4).map(({ x, y, along, side, fly, i }): Weight => ({ id: 1100 + i, kind: 'dumbbell', look: 0, turn: 0, tip: fly * 5, heading: along, x: x + Math.cos(along) * 120 * fly + Math.abs(Math.sin(along)) * side * 190 * fly, y: y + Math.sin(along) * 120 * fly + Math.abs(Math.cos(along)) * side * 190 * fly, z: fly ? Math.max(0, 240 * fly - 420 * fly * fly) : 0 }))],
    belt: () => extra,
    rogue: () => circuit.robot,
    tally: () => ({ reps, most, hits }),
    goal: () => running() ? undefined : next(),
    advice: {
      off(sample) {
        const s = stations.find(s => s.state === 'ahead' && signed(s.sample - sample, n) > -1 && signed(s.sample - sample, n) < 9)
        if (!s) return 0
        if (s.kind === 'mat') return s.off
        // On the side that it will not be on by then.
        const arrives = beat + time + Math.max(0, -from(s).along) / Math.max(180, Math.hypot(car.vx, car.vy))
        if (s.kind === 'plate') return rolls(s.i, arrives).off > 0 ? -44 : 44
        if (s.kind === 'bell') return swings(s.i, arrives).off > 0 ? -42 : 42
        return 0
      },
      /** Slows for a bar that will be down, and holds the middle speed at which it can still stop. */
      most() {
        const s = stations.find(s => s.kind === 'rack' && from(s).along > -330 && from(s).along < -50 && Math.abs(from(s).across) < 90)
        if (!s) return Infinity
        const gap = -from(s).along - 70, speed = Math.max(150, Math.hypot(car.vx, car.vy)), clear = (v: number) => [0, .1, .2, .3, .4, .5].every(k => heaves(s.i, beat + time + Math.max(0, gap) / v + k * 300 / v).lift > 24)
        return clear(speed) ? Infinity : gap < 50 ? 0 : 150
      },
      push: () => part === 'round' && Math.abs(car.y - jump.y) < 130 && car.x > jump.from - 190 && car.x < jump.lip,
      drive(): Controls | undefined {
        if (!running()) return
        const { ahead, aside } = on(), next = coming.filter(each => !each.done && each.ahead > ahead - 50).sort((a, b) => a.ahead - b.ahead)[0]
        // Clear of the next one, on whichever side there is more room.
        lane = !next ? lane * .99 : next.kind === 'plate' ? next.aside > 0 ? next.aside - 48 : next.aside + 48 : next.aside > 0 ? -58 : 58
        const turn = belt.heading - car.heading + clamp((lane - aside) / 110, -.5, .5), speed = Math.hypot(car.vx, car.vy), hold = beltSpeed + extra + (belt.length * .42 - ahead) * 1.4
        return { left: false, right: false, gas: speed < hold, brake: speed > hold + 90, boost: hold > 445, steering: clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.6, -1, 1) }
      },
    },
  }
}
