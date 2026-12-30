// The Garden's task: a swarm that is quicker than any car, and jars of honey along the road. Knock one over and the bees stop at what
// runs out of it; miss it and they are on you before the next. props-view.ts draws the jars.
import { fixedStep } from '../driving.ts'
import { clamp, count, down, lives, random, signed, sweep } from './rules.ts'
import type { Mark, Rule, Spot, Table, Thing } from './rules.ts'

/** `since` is s since it went over, less than nothing while it stands, and `way` which way it fell, in radians. `eaten` is how much of the honey is gone. */
export type Jar = Spot & { id: number; since: number; way: number; hard: number; eaten: number }
export const honey = {
  jars: 9, first: 1250, off: 46, reach: 42, soaks: 2,
  /** units behind the car they start, s before they move, and units/s they gain on it, however fast it goes. */
  headStart: 900, wake: 1, gains: 84,
  /** Their speed: this much of it is the car's own, and the rest what a quick driver averages here. */
  shares: .74, quick: 382,
  /** They eat until the car is this far away, units, or for this long. */
  feast: 900, most: 4.5,
  bite: 34, falls: 640, mercy: 1.2, waits: 260,
}
export function beeLine(table: Table): Rule & { jars(): readonly Jar[]; swarm(): { front: number; gap: number; eating: boolean } } {
  const { race, per } = table, me = race.driver(0), { car } = me, { course } = race, life = lives(table.ease, honey.soaks), rng = random(table.seed)
  const apart = (course.length - honey.first - 700) / (honey.jars - 1), begins = me.sample
  const jars = Array.from({ length: honey.jars }, (_, id) => {
    // As near as can be to its turn, where the road is level and does not bend much.
    const wish = honey.first + id * apart, side = (id + Math.floor(rng() * 2)) % 2 ? 1 : -1
    const units = [0, 90, -90, 180, -180, 270, -270, 360, -360, 450, -450, 540, -540].map(more => wish + more).find(units => {
      const a = table.place(units - 130), b = table.place(units), c = table.place(units + 130), bend = c.heading - a.heading
      return Math.abs(a.z - b.z) + Math.abs(b.z - c.z) < 5 && Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))) < .5
    }) ?? wish
    const { x, y, z, heading } = table.place(units), off = side * honey.off
    return { id, units, off, sample: begins + units / per, x: x - Math.sin(heading) * off, y: y + Math.cos(heading) * off, z, since: -1, way: 0, hard: 0, eaten: 0, missed: false }
  })
  let front = -honey.headStart, speed: number = honey.quick, eating: (typeof jars)[number] | undefined, eats = 0, time = 0, since: number = honey.mercy, spilt = 0, ended = -1, warned = false
  const next = () => jars.find(jar => jar.since < 0 && !jar.missed)
  return {
    step() {
      const at = table.along()
      time += fixedStep
      for (const jar of jars) if (jar.since >= 0) jar.since += fixedStep
      if (ended >= 0) { ended += fixedStep; return }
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
          table.say(['Honey! That’ll hold them.', 'Sticky!', 'They love it!'][spilt % 3], 1.5)
        } else if (at > jar.units + 90) { jar.missed = true; table.moment('dud'); table.say('Missed the honey. Go, go, go!', 1.8) }
      }
      // ---- The swarm.
      since = car.phase === 'crashed' ? 0 : since + fixedStep
      if (eating) {
        eats += fixedStep
        eating.eaten = Math.min(1, eating.eaten + fixedStep / 5)
        if (at - front > honey.feast || eats > honey.most) { eating = undefined; speed = honey.quick * .6 }
      } else if (time > honey.wake) {
        const own = Math.hypot(car.vx, car.vy), wanted = honey.shares * own + (1 - honey.shares) * honey.quick * (table.ease ? .9 : 1) + honey.gains
        speed += clamp(wanted - speed, -420 * fixedStep, 420 * fixedStep)
        const to = front + speed * fixedStep, found = jars.find(jar => jar.since >= 0 && !jar.eaten && front <= jar.units && to >= jar.units)
        // They leave a car that is being put back alone.
        front = found ? found.units : since < honey.mercy ? Math.max(front, Math.min(to, at - honey.waits)) : to
        if (found) { eating = found; eats = 0; found.eaten = .001 }
      }
      const gap = at - front
      if (gap < 300 && !eating && !warned) { warned = true; table.moment('warn') }
      if (gap > 420) warned = false
      if (gap > honey.bite || since < honey.mercy || eating) return
      front = at - honey.falls
      speed = honey.quick * .5
      since = 0
      life.lost++
      table.moment('grab')
      table.say(life.over() ? '' : life.left() ? 'Stung! One more and it’s over.' : 'Last chance. Get the honey!', 2.3)
      sweep(table, 330)
    },
    outcome: () => life.over() ? { stars: 0, line: 'Stung once too often. Spill the honey!' } : ended > 1.1 ? { stars: life.stars(), line: life.lost ? `The bees have gone home. ${count(life.lost, 'sting')}.` : 'Not one sting!' } : undefined,
    done: () => clamp(table.along() / course.length, 0, 1),
    hud: () => `Honey ${spilt} of ${jars.length} · ${Math.max(0, Math.round((course.length - table.along()) / 545))} m · ` + count(life.left(), 'life').replace('lifes', 'lives'),
    things: () => Array.from({ length: 22 }, (_, i): Thing => {
      const a = i * 2.39996, s = Math.sin, buzz = time * (3 + i % 5 * .5)
      if (eating) {
        // Round and round over the honey, and now and then down on it.
        const far = 14 + 34 * Math.abs(s(buzz * .5 + a)), w = a + time * (i % 2 ? 1.6 : -1.9), mouth = 46
        return { kind: 'bee', x: eating.x + Math.cos(eating.way) * mouth + Math.cos(w) * far, y: eating.y + Math.sin(eating.way) * mouth + s(w) * far, z: eating.z + 9 + 26 * Math.max(0, s(buzz + a)), heading: w + (i % 2 ? 1.6 : -1.6) }
      }
      const { x, y, z, heading } = table.place(front - 20 - 62 * (1 + s(time * 2.3 + a))), off = 60 * s(time * 3.7 + a * 1.7)
      return { kind: 'bee', x: x - s(heading) * off, y: y + Math.cos(heading) * off, z: z + 34 + 22 * s(buzz + a), heading: heading + .6 * Math.cos(time * 3.7 + a * 1.7) }
    }),
    jars: () => jars,
    swarm: () => ({ front, gap: table.along() - front, eating: !!eating }),
    marks: () => { const jar = next(); return jar ? [{ x: jar.x, y: jar.y, z: jar.z + 1, radius: 44, tone: 'pot' } as Mark] : [] },
    goal: next,
    threat: () => table.place(front),
    advice: { off: sample => { const jar = next(); return jar && signed(jar.sample - sample, course.n) > -3 && signed(jar.sample - sample, course.n) < 13 ? jar.off : 0 } },
  }
}
