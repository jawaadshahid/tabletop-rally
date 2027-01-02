// The Garden's task: a swarm that is quicker than any car, and jars of honey at the edge of the road. Knock one over and the bees stop at
// what runs out of it; miss it and they are on you before the next, and carry the car back down the road. props-view.ts draws the jars.
import { clearDrift, fixedStep } from '../driving.ts'
import { honeyAt } from './layouts/garden.ts'
import { clamp, count, down, lives, signed } from './rules.ts'
import type { Mark, Rule, Spot, Table, Thing } from './rules.ts'

/** `since` is s since it went over, less than nothing while it stands, and `way` which way it fell, in radians. `eaten` is how much of the honey is gone. */
export type Jar = Spot & { id: number; since: number; way: number; hard: number; eaten: number }
export const honey = {
  reach: 34, soaks: 2,
  /** units behind the car they start, s before they move, and units/s they gain on it, however fast it goes. */
  headStart: 900, wake: 1, gains: 84,
  /** Their speed: this much of it is the car's own, and the rest what a quick driver averages here. */
  shares: .4, quick: 382, /** And this much of that after three losses in a row. */ eased: .72,
  /** They eat until the car is this far away, units, or for this long. */
  feast: 900, most: 4.5,
  bite: 34, mercy: 1.2, waits: 260, putBack: 90,
  /** Honey that is driven past makes them cross: this much quicker, for this long or until they find some. */
  spurt: 120, cross: 4,
  /** Once they have the car they lift it this high, carry it this far back down the road in this long, and let it fall. Then they are this far behind it, and leave it alone for this long. */
  lifts: 62, carries: 430, takes: 1.7, behind: 650, rests: 2.4,
}
type Swarm = { front: number; gap: number; eating: boolean; carrying: boolean }
export function beeLine(table: Table): Rule & { jars(): readonly Jar[]; swarm(): Swarm } {
  const { race, per } = table, me = race.driver(0), { car } = me, { course } = race, life = lives(table.ease, honey.soaks), begins = me.sample
  // The honey stands where the road's layout says (layouts/garden.ts): out at the edge, away from the quick way round.
  const jars = honeyAt().map(({ x, y, z, off }) => {
    const { sample } = course.locate(x, y, z), units = ((sample - begins) % course.n + course.n) % course.n * per, at = course.pose(sample)
    return { units, off, sample, x: at.x - Math.sin(at.heading) * off, y: at.y + Math.cos(at.heading) * off, z: at.z, since: -1, way: 0, hard: 0, eaten: 0, missed: false }
  }).sort((a, b) => a.units - b.units).map((jar, id) => ({ id, ...jar }))
  let front = -honey.headStart, speed: number = honey.quick, eating: (typeof jars)[number] | undefined, eats = 0, time = 0, since: number = honey.mercy, spilt = 0, ended = -1, warned = false, angry = 0
  /** While they have the car: for how long, and from where on the road to where. */
  let held: { for: number; from: number; to: number } | undefined
  const smooth = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t) }
  /** Somewhere to put a car down: the road is not steep there, nor does it end in the air. */
  const level = (units: number) => { const a = table.place(units - 70), b = table.place(units), c = table.place(units + 70); return Math.abs(a.z - b.z) + Math.abs(b.z - c.z) < 34 }
  function carry() {
    const { lifts, takes } = honey, hold = held!, part = hold.for / takes, spot = table.place(hold.from + (hold.to - hold.from) * smooth((hold.for - .25) / (takes - .5)))
    // Up, along, and down to just over the road, where they let go.
    const up = lifts * (smooth(part / .18) - .7 * smooth((part - .8) / .2))
    Object.assign(car, { x: spot.x, y: spot.y, z: spot.z + up, vx: 0, vy: 0, vz: 0, heading: spot.heading + .5 * Math.sin(hold.for * 13) * (1 - part), phase: 'jump', airborneFor: 0, launchKind: 'floor', peak: spot.z + up, pitchAtTakeoff: 0 })
  }
  const next = () => jars.find(jar => jar.since < 0 && !jar.missed)
  return {
    step() {
      const at = table.along()
      time += fixedStep
      for (const jar of jars) if (jar.since >= 0) jar.since += fixedStep
      if (ended >= 0) { ended += fixedStep; return }
      if (held) {
        held.for += fixedStep
        carry()
        if (held.for < honey.takes) return
        held = undefined
        angry = 0
        front = table.along() - honey.behind
        speed = honey.quick * .5
        since = honey.mercy - honey.rests
        table.moment('bang')
        return
      }
      if (at >= course.length) { ended = 0; table.moment('good'); return }
      for (const jar of jars) {
        if (jar.since >= 0 || jar.missed) continue
        if (down(car) && Math.abs(car.z - jar.z) < 40 && Math.hypot(car.x - jar.x, car.y - jar.y) < honey.reach) {
          jar.since = 0
          jar.hard = Math.hypot(car.vx, car.vy)
          jar.way = Math.atan2(car.vy, car.vx) + clamp(((jar.y - car.y) * Math.cos(car.heading) - (jar.x - car.x) * Math.sin(car.heading)) / 40, -.8, .8)
          car.vx *= .93
          car.vy *= .93
          spilt++
          table.moment('smash')
          table.moment('take')
        } else if (at > jar.units + 90) { jar.missed = true; angry = honey.cross; table.moment('dud') }
      }
      // ---- The swarm.
      since = car.phase === 'crashed' ? 0 : since + fixedStep
      // Nor are they on a car as it is put back after a fall (on-boards.ts).
      if (table.putBack() < fixedStep * 1.5) { since = Math.min(since, 0); front = Math.min(front, at - honey.putBack) }
      if (eating) {
        eats += fixedStep
        eating.eaten = Math.min(1, eating.eaten + fixedStep / 5)
        if (at - front > honey.feast || eats > honey.most) { eating = undefined; speed = honey.quick * .6 }
      } else if (time > honey.wake) {
        const own = Math.hypot(car.vx, car.vy), wanted = honey.shares * own + (1 - honey.shares) * honey.quick * (table.ease ? honey.eased : 1) + honey.gains + (angry > 0 ? honey.spurt : 0)
        speed += clamp(wanted - speed, -420 * fixedStep, 420 * fixedStep)
        const to = front + speed * fixedStep, found = jars.find(jar => jar.since >= 0 && !jar.eaten && front <= jar.units && to >= jar.units)
        // They leave a car that is being put back alone.
        front = found ? found.units : since < honey.mercy ? Math.max(front, Math.min(to, at - honey.waits)) : to
        angry -= fixedStep
        if (found) { eating = found; eats = 0; angry = 0; found.eaten = .001 }
      }
      const gap = at - front
      if (gap < 300 && !eating && !warned) { warned = true; table.moment('warn') }
      if (gap > 420) warned = false
      if (gap > honey.bite || since < honey.mercy || eating) return
      life.lost++
      table.moment('grab')
      if (life.over()) return
      // They pick it up and take it back the way it came, to where the road is level enough to be put down on.
      const back = [0, 90, 180, 270, -90, -180].map(more => Math.max(30, at - honey.carries - more)).find(level) ?? at
      held = { for: 0, from: at, to: back }
      // Honey that was driven past and is ahead again can still be had.
      for (const jar of jars) if (jar.missed && jar.units > back) jar.missed = false
      clearDrift(car)
      carry()
    },
    before: controls => held ? { ...controls, gas: false, brake: false, left: false, right: false } : controls,
    outcome: () => life.over() ? { stars: 0, line: 'Stung once too often. Spill the honey!' } : ended > 1.1 ? { stars: life.stars(), line: life.lost ? `The bees have gone home. ${count(life.lost, 'sting')}.` : 'Not one sting!' } : undefined,
    done: () => clamp(table.along() / course.length, 0, 1),
    hud: () => `Honey ${spilt} of ${jars.length} · ${Math.max(0, Math.round((course.length - table.along()) / 545))} m · ` + count(life.left(), 'life').replace('lifes', 'lives'),
    things: () => Array.from({ length: 22 }, (_, i): Thing => {
      const a = i * 2.39996, s = Math.sin, buzz = time * (3 + i % 5 * .5)
      if (held) {
        // All over the car, and round it.
        const far = i < 14 ? 9 + i % 4 * 5 : 30 + 8 * s(buzz + a), w = a + time * (i < 14 ? 2.2 : i % 2 ? 5 : -5.6)
        return { kind: 'bee', x: car.x + Math.cos(w) * far, y: car.y + s(w) * far, z: car.z + (i < 14 ? 13 + 3 * s(buzz * 3 + a) : 8 + 14 * Math.abs(s(buzz + a))), heading: w + (i < 14 ? Math.PI : 1.6) }
      }
      if (eating) {
        // Most of them down on the honey, crawling about in it; the rest round and round over it, and now and then down.
        const mouth = 62, cx = eating.x + Math.cos(eating.way) * mouth, cy = eating.y + s(eating.way) * mouth, sat = Math.min(1, eats / .8)
        if (i < 16) { const far = (8 + 30 * ((i * .618) % 1)) * (1 - .3 * eating.eaten), w = a + .35 * s(time * 1.3 + a * 3); return { kind: 'bee', x: cx + Math.cos(w) * far, y: cy + s(w) * far, z: eating.z + 7 + 30 * (1 - sat) + .6 * s(buzz * 4), heading: w + Math.PI + .5 * s(time * 2 + a) } }
        const far = 24 + 30 * Math.abs(s(buzz * .5 + a)), w = a + time * (i % 2 ? 1.6 : -1.9)
        return { kind: 'bee', x: cx + Math.cos(w) * far, y: cy + s(w) * far, z: eating.z + 14 + 24 * Math.max(0, s(buzz + a)), heading: w + (i % 2 ? 1.6 : -1.6) }
      }
      const { x, y, z, heading } = table.place(front - 20 - 62 * (1 + s(time * 2.3 + a))), off = 60 * s(time * 3.7 + a * 1.7)
      return { kind: 'bee', x: x - s(heading) * off, y: y + Math.cos(heading) * off, z: z + 34 + 22 * s(buzz + a), heading: heading + .6 * Math.cos(time * 3.7 + a * 1.7) }
    }),
    jars: () => jars,
    swarm: () => ({ front, gap: table.along() - front, eating: !!eating, carrying: !!held }),
    marks: () => { const jar = next(); return jar ? [{ x: jar.x, y: jar.y, z: jar.z + 1, radius: 44, tone: 'pot' } as Mark] : [] },
    goal: next,
    threat: () => table.place(front),
    advice: { off: sample => { const jar = next(); return jar && signed(jar.sample - sample, course.n) > -3 && signed(jar.sample - sample, course.n) < 20 ? jar.off : 0 } },
  }
}
