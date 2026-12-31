// The Kitchen's task: special delivery. One egg rides on the roof from the egg box to the frying pan (layouts/kitchen.ts lays the road). It
// is seen there the whole way: it slides and rocks as the car brakes and turns, hops and cracks at a hard knock, and at the third it is on
// the road with its yolk out. At the pan it is thrown in. The rules say where it is; thing-view.ts draws it. No drawing here.
import { fixedStep } from '../driving.ts'
import { kitchen } from '../kitchen/kitchen-course.ts'
import { bodyHeight } from '../garage/tumble.ts'
import { hobSide, hobWaits, hobWatch, kitchenRoads } from './layouts/kitchen.ts'
import { clamp, count, down } from './rules.ts'
import type { Rule, Table, Thing } from './rules.ts'

/** The knocks that crack it: running into something at `knock` units/s, landing at `land`, or coming off a hump with a bump of `bump`, which
 *  is what flat out does and a car that has lifted off does not. Fruit is soft, and steel rings louder than it hurts: up to `toast`. A crash
 *  of any kind is a knock, the burners' too. `rest` is s before the next can count. Delivered within `brisk` s it is still warm; after
 *  `clock` it has gone cold, and that is that. `eases` is what a driver who knows the humps does over them, units/s. */
export const eggs = { knock: 235, land: 600, toast: 400, bump: 150, rest: 1, brisk: 53, clock: 85, eases: 350,
  /** units from the end of the road that it is delivered, s it is in the air to the pan, and s the pan is looked at before the result. */
  reach: 80, flies: .75, served: 1.5,
  /** How it rides: units it may slide along the roof and across it, and how hard it is pushed by what the car does. */
  slides: [7, 4], springs: 150, damps: 11, pushed: 1.6 }
const egged = ['egg', 'eggCracked', 'eggCracked2'] as const

export function eggDelivery(table: Table): Rule {
  const { race } = table, me = race.driver(0), { car } = me, { ends, track, humps } = kitchenRoads.eggRun(), [ex, ey, ez] = track.points[ends], pan = kitchen.hazards.burners[2]
  const watch = hobWatch(race.course), waits = () => ended ? 'go' : watch(me.sample, Math.hypot(car.vx, car.vy), time)
  let cracks = 0, since = 9, time = 0, wasCrashed = false, hop = 0
  /** Where it has got to on the roof, and how fast it is sliding: along and across. */
  const slid = [0, 0], sliding = [0, 0]
  let before = { vx: car.vx, vy: car.vy }
  /** How it ended, and s since: on the road, or in the pan. */
  let ended: 'broken' | 'served' | undefined, after = 0
  const mess: Thing[] = []
  const roof = () => {
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading), [along, across] = slid
    return { x: car.x + cos * (along - 2) - sin * across, y: car.y + sin * (along - 2) + cos * across, z: car.z + (car.lift ?? 0) + bodyHeight - 1.5 + 9 * Math.abs(Math.sin(hop * 14)) * hop }
  }
  function knock() {
    since = 0
    cracks++
    hop = .45
    sliding[0] += 50
    if (cracks < 3) return table.moment('grab')
    // Off the roof and on to whatever the car is on, with its yolk out.
    ended = 'broken'
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    mess.push({ kind: 'yolk', x: car.x + sin * 26 - cos * 8, y: car.y - cos * 26 - sin * 8, z: car.z + .6, heading: car.heading + 1 })
    table.moment('smash')
  }
  return {
    // Once it is in the pan the car has nowhere to be.
    before: controls => ended === 'served' ? { ...controls, gas: false, boost: false, brake: Math.hypot(car.vx, car.vy) > 20 } : controls,
    step(hits) {
      if (ended) { after += fixedStep; return }
      since += fixedStep
      time += fixedStep
      hop = Math.max(0, hop - fixedStep)
      // The egg stays where it was going: what the car does under it is what moves it over the roof.
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading), ax = (car.vx - before.vx) / fixedStep, ay = (car.vy - before.vy) / fixedStep, push = [ax * cos + ay * sin, ay * cos - ax * sin]
      before = { vx: car.vx, vy: car.vy }
      for (const k of [0, 1]) {
        sliding[k] += (-clamp(push[k], -1500, 1500) * eggs.pushed - eggs.springs * slid[k] - eggs.damps * sliding[k]) * fixedStep
        slid[k] = clamp(slid[k] + sliding[k] * fixedStep, -eggs.slides[k], eggs.slides[k])
        if (Math.abs(slid[k]) === eggs.slides[k]) sliding[k] = 0
      }
      const crashed = car.phase === 'crashed', hard = hits.some(([slot, material, speed]) => slot === 0 && material !== 'food' && speed > (material === 'bump' ? eggs.bump : material === 'landing' ? eggs.land : material === 'steel' ? eggs.toast : eggs.knock))
      if ((hard || crashed && !wasCrashed) && since >= eggs.rest) knock()
      wasCrashed = crashed
      if (!ended && down(car) && Math.abs(car.z - ez) < 30 && Math.hypot(car.x - ex, car.y - ey) < eggs.reach) { ended = 'served'; table.moment('good') }
    },
    outcome() {
      if (ended === 'broken') return after > 1.3 ? { stars: 0, line: 'Scrambled.' } : undefined
      if (ended === 'served') {
        if (after < eggs.served) return
        const stars = Math.max(1, 3 - cracks - Number(time > eggs.brisk))
        return { stars, line: cracks ? `Delivered, with ${count(cracks, 'crack')}.` : time > eggs.brisk ? 'Delivered whole, and lukewarm.' : 'Not a crack in it!' }
      }
      return time < eggs.clock ? undefined : { stars: 0, line: 'The egg has gone cold.' }
    },
    done: () => ended === 'served' ? 1 : clamp(me.sample < ends + 20 ? me.sample / ends : 0, 0, 1),
    hud: () => 'Egg: ' + ['whole', 'one crack', 'two cracks', 'scrambled'][Math.min(3, cracks)],
    clock: () => Math.max(0, eggs.clock - time),
    things() {
      if (ended === 'broken') return mess
      if (!ended) { const { x, y, z } = roof(); return [{ kind: egged[cracks], x, y, z, heading: car.heading + slid[1] * .09, tilt: -slid[0] * .05 }] }
      // Over the burner's ring and into the pan, where it is fried.
      const u = Math.min(1, after / eggs.flies), from = roof(), top = pan.z + 22
      return u < 1 ? [{ kind: egged[cracks], x: from.x + (pan.x - from.x) * u, y: from.y + (pan.y - from.y) * u, z: from.z + (top - from.z) * u + 70 * Math.sin(Math.PI * u), heading: car.heading + u * 5, tilt: u * 9 }]
        : [{ kind: 'yolk', x: pan.x, y: pan.y, z: top, heading: 1, size: [.62, .62, .62] }]
    },
    // The pan is where it is going, and that is all there is to say.
    marks: () => ended ? [] : [{ x: ex, y: ey, z: ez, radius: 62, tone: 'park' }],
    goal: () => ended ? undefined : { x: pan.x, y: pan.y, z: pan.z },
    // The hazards' clock starts with the round, as this one does.
    advice: { off: sample => hobSide(race.course.pose(sample)), most: () => waits() !== 'go' ? 110 : humps.some(top => top - me.sample > -4 && top - me.sample < 16) ? eggs.eases : Infinity, drive: () => waits() === 'stop' ? hobWaits(Math.hypot(car.vx, car.vy)) : undefined },
  }
}
