// The Garage's task: a workout, once round the home gym that the road runs through. First the treadmill, which changes its pace and has
// weights coming down it; then a weave past the dumbbells, under the kettlebell between two swings, and a jump clean over the plates.
// Whatever goes right is a rep. gym-view.ts draws the weights.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { track as shed } from '../garage/garage-course.ts'
import { beltSpeed, kettlebellAt } from '../garage/gym.ts'
import { clamp, down, hop, random, signed } from './rules.ts'
import type { Mark, Rule, Spot, Table } from './rules.ts'

/** `turn` is how far it has rolled, in radians. `heading` is the way it is carried. */
export type Weight = Spot & { id: number; kind: 'dumbbell' | 'plate'; look: number; heading: number; turn: number; tip: number }
export const workout = {
  /** The treadmill's programme: from when, in s, how much faster than usual its belt runs, and what it says. */
  programme: [[0, 0, 'Warm up. Dodge the weights!'], [5, 135, 'Sprint! Use your boost!'], [9, -40, 'Steady. Ease off!'], [13.5, 165, 'Sprint again!'], [17.5, 20, 'Nearly there!']] as [number, number, string][],
  belt: 21, clock: 48,
  /** s from one weight to the next, at first and in the end, and s each is seen coming before it is on the belt. */
  every: [2.5, 1.55], warns: .8,
  /** Where the pads are: along the road, by sample, and how far to the side. */
  pads: [[811, 48], [823, 16], [836, -32], [846, 36], [858, 48], [869, -44], [881, 44]] as [number, number][], padReach: 39,
  bell: { from: 888, to: 905, reps: 3 }, jump: { from: 940, to: 984, reps: 3 },
  stars: [12, 17, 21],
}
const lanes = [-39, 39], half = { dumbbell: { along: 21, across: 54 }, plate: { along: 38, across: 9 } }

export function gymWorkout(table: Table): Rule & { weights(): readonly Weight[]; belt(): number; tally(): { reps: number; most: number } } {
  const { race } = table, me = race.driver(0), { car } = me, { n } = race.course, belt = shed.gym!.treadmill, bell = shed.gym!.kettlebell, cos = Math.cos(belt.heading), sin = Math.sin(belt.heading), rng = random(table.seed)
  const on = () => ({ ahead: (car.x - belt.x) * cos + (car.y - belt.y) * sin, aside: (car.y - belt.y) * cos - (car.x - belt.x) * sin })
  // It runs downhill, all the way at the same slope.
  const high = (ahead: number) => race.course.pose(race.course.locate(belt.x + ahead * cos, belt.y + ahead * sin, belt.z * (1 - ahead / belt.length)).sample).z, slope = (high(belt.length * .8) - high(belt.length * .2)) / (belt.length * .6)
  const at = (ahead: number, aside: number, up = 0): Spot => ({ x: belt.x + ahead * cos - aside * sin, y: belt.y + ahead * sin + aside * cos, z: belt.z + slope * clamp(ahead, 0, belt.length) + up })
  const mount = () => Object.assign(car, { ...at(belt.length * .42, 0), heading: belt.heading, vx: cos * 300, vy: sin * 300 })
  type Coming = { id: number; kind: Weight['kind']; look: number; ahead: number; aside: number; wait: number; turn: number; done: boolean; fly: number; push: number }
  const coming: Coming[] = [], pads = workout.pads.map(([sample, off]) => { const { x, y, z, heading } = race.course.pose(sample); return { sample, off, x: x - Math.sin(heading) * off, y: y + Math.cos(heading) * off, z, state: 'ahead' as 'ahead' | 'taken' | 'missed' } })
  let time = 0, reps = 0, most = pads.length + workout.bell.reps + workout.jump.reps, wait = 1.8, made = 0, told = 0, extra = 0, spare = 0, knocked = false, swung = false, flown = false, clipped = false, over = -1, lane = 0
  const running = () => time < workout.belt
  function rep(many = 1) { reps += many; table.moment(many > 1 ? 'good' : 'take') }
  mount()

  function treadmill() {
    const { programme, belt: long, every, warns } = workout
    if (told < programme.length && time >= programme[told][0]) { table.say(programme[told][2], 2); if (told) table.moment('warn'); told++ }
    extra += clamp(programme[told - 1][1] - extra, -260 * fixedStep, 260 * fixedStep)
    spare -= fixedStep
    const { ahead, aside } = on()
    // Off the back, or somehow off the side: back on, and one rep fewer.
    if (ahead < 6 || Math.abs(aside) > belt.half + 18 || car.phase === 'crashed') {
      if (car.phase !== 'crashed') { mount(); reps = Math.max(0, reps - 1); spare = 1.4; table.moment('grab'); table.say('Off the back! Try to keep up.', 1.8) }
      return
    }
    if (down(car)) {
      car.x -= cos * extra * fixedStep
      car.y -= sin * extra * fixedStep
      // Nobody gets off early: it runs faster towards its front.
      const early = ahead - belt.length + 120
      if (early > 0) { const back = Math.min(early * 9, 520) * fixedStep; car.x -= cos * back; car.y -= sin * back }
    }
    wait -= fixedStep
    if (wait <= 0 && time < long - 2.2) {
      const kind = made % 3 === 2 ? 'plate' : 'dumbbell', pick = kind === 'plate' ? clamp(aside, -60, 60) : lanes[Math.floor(rng() * 2)]
      coming.push({ id: made++, kind, look: Math.floor(rng() * 4), ahead: belt.length + 10, aside: pick, wait: warns, turn: rng() * 6, done: false, fly: 0, push: 0 })
      most++
      wait = every[0] + (every[1] - every[0]) * time / long
    }
  }
  function carried() {
    const { ahead, aside } = on()
    for (const each of coming) {
      if (each.wait > 0) { each.wait -= fixedStep; continue }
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
        hop(car, .45, 130)
        table.moment('bang')
      } else if (each.ahead < ahead - 70) { each.done = true; if (spare <= 0) rep() }
    }
    while (coming[0] && coming[0].ahead < -80) coming.shift()
  }
  function floor() {
    const { sample } = me, past = (there: number) => signed(sample - there, n)
    if (told === workout.programme.length) { told++; table.moment('good'); table.say('Off you get! Hit the pads.', 2.4) }
    extra = Math.max(-200, extra - 400 * fixedStep)
    if (me.surface === 'treadmill' && down(car)) { car.x -= cos * extra * fixedStep; car.y -= sin * extra * fixedStep }
    for (const pad of pads) {
      if (pad.state !== 'ahead') continue
      if (down(car) && Math.hypot(car.x - pad.x, car.y - pad.y) < workout.padReach && Math.abs(car.z - pad.z) < 30) { pad.state = 'taken'; rep() }
      else if (past(pad.sample) > 5 && past(pad.sample) < 200) { pad.state = 'missed'; table.moment('dud') }
    }
    const { bell: swing, jump } = workout
    if (!swung) {
      if (told === workout.programme.length + 1 && past(swing.from - 22) > 0 && past(swing.from) < 60) { told++; table.say('Mind the kettlebell!', 1.8) }
      if (past(swing.to) > 0 && past(swing.to) < 100) { swung = true; if (!knocked) { rep(swing.reps); table.say('Clean!', 1.2) } }
    } else if (told === workout.programme.length + 2 && past(jump.from - 34) > 0) { told++; table.say('Boost! Clear the plates!', 2) }
    if (past(jump.from) > 0 && past(jump.from) < 60) { flown ||= !down(car) && car.phase !== 'crashed'; clipped ||= me.surface === 'plates' && down(car) }
    if (past(jump.to) > 0 && past(jump.to) < 60 && over < 0) { over = 0; if (flown && !clipped) { rep(jump.reps); table.say('What a leap!', 1.5) } }
  }
  /** Did it just run into the kettlebell? */
  function struck(hit: boolean) {
    if (!hit || Math.hypot(car.x - bell.x, car.y - bell.y) > bell.reach + 150) return
    const { x, y } = kettlebellAt(bell, race.garageState().gym)
    if (Math.hypot(car.x - x, car.y - y) < bell.radius + 50 && !knocked) { knocked = true; table.say('Oof!', 1.2) }
  }
  return {
    before: controls => controls,
    step(hits) {
      if (over >= 0) { over += fixedStep; return }
      time += fixedStep
      if (running()) treadmill(); else floor()
      carried()
      struck(hits.some(([slot, , speed]) => slot === 0 && speed > 60))
    },
    outcome() {
      if (over < .9 && time < workout.clock) return
      const stars = workout.stars.filter(least => reps >= least).length
      return { stars, line: `${reps} reps of ${most}.` + (stars ? stars === 3 ? ' Personal best!' : '' : ` You need ${workout.stars[0]}.`) }
    },
    done: () => Math.min(1, reps / workout.stars[0]),
    hud: () => `Reps ${reps} · ` + (running() ? 'Dodge the weights' : !swung && pads.some(pad => pad.state === 'ahead') ? 'Hit the pads' : !swung ? 'Mind the kettlebell' : 'Clear the plates'),
    clock: () => running() ? workout.belt - time : Math.max(0, workout.clock - time),
    weights: () => coming.filter(({ wait }) => wait <= 0).map(({ id, kind, look, ahead, aside, turn, fly }) => ({ id, kind, look, turn, heading: belt.heading, tip: fly * 5, ...at(ahead, aside, (fly ? Math.max(0, 210 * fly - 420 * fly * fly) : 0) - Math.max(0, -ahead) * 1.3) })),
    belt: () => extra,
    tally: () => ({ reps, most }),
    marks: () => [...coming.filter(({ wait }) => wait > 0).map(({ aside }): Mark => ({ ...at(belt.length - 60, aside), radius: 30, tone: 'hot' })),
      ...running() && time < workout.belt - 3 ? [] : pads.filter(pad => pad.state === 'ahead').slice(0, 3).map(({ x, y, z }, i): Mark => ({ x, y, z: z + 1, radius: 36, tone: i ? 'ghost' : 'pot' }))],
    goal: () => running() ? undefined : pads.find(pad => pad.state === 'ahead'),
    advice: {
      off: sample => { const next = pads.find(pad => pad.state === 'ahead' && signed(pad.sample - sample, n) > -2 && signed(pad.sample - sample, n) < 9); return next?.off ?? 0 },
      push: () => !running() && signed(me.sample - 940, n) > 0 && signed(me.sample - 954, n) < 0,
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
