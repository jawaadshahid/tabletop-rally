// The Kitchen's task: special delivery. One egg rides on the roof from the egg box to the frying pan (layouts/kitchen.ts lays the road). It
// is seen there the whole way: it rolls and rocks as the car brakes and turns, more so the nearer it is to coming off, hops and cracks at a
// hard knock, and at the third it goes on without the car and breaks on the floor. At the pan it is thrown in. The rules say where it is;
// egg-view.ts draws it. No drawing here.
import { fixedStep } from '../driving.ts'
import type { GarageBox } from '../garage/garage-physics.ts'
import { kitchen } from '../kitchen/kitchen-course.ts'
import { eggSize } from './egg-shape.ts'
import { hobSide, hobWaits, hobWatch, kitchenRoads } from './layouts/kitchen.ts'
import { clamp, count, down } from './rules.ts'
import type { Rule, Spot, Table } from './rules.ts'

/** The knocks that crack it: running into something at `knock` units/s, landing at `land`, or coming off a hump with a bump of `bump`, which
 *  is what flat out does and a car that has lifted off does not. Fruit is soft, and steel rings louder than it hurts: up to `toast`, for the
 *  edges of the steel that the road goes over ring at 390 under a good driver. A crash of any kind is a knock, the burners' too. `rest` is s
 *  before the next can count. Delivered within the first of `brisk`, in s, it is hot and may have three stars, and within the second two.
 *  After `clock` it has gone cold, and that is that. `eases` is what a driver who knows the humps does over them, units/s. */
export const eggs = { knock: 200, land: 510, toast: 400, bump: 130, rest: 1, brisk: [50, 58], clock: 72, eases: 320, /** After three losses in a row: how much harder a knock has to be, and s more to get there. */ eased: { shell: 1.4, clock: 15 },
  /** units from the end of the road that it is delivered, s it is in the air to the pan, and s the pan is looked at before the result. */
  reach: 80, flies: .75, served: 1.5,
  /** How it rides: units it may slide along the roof and across it, and how hard it is pushed by what the car does. */
  slides: [6, 4], springs: 150, damps: 11, pushed: 1.6,
  /** How far it rolls to and fro, in radians: whole, and how much more for each crack and for a knock that all but cracked it. */
  rocks: .05, cracked: .13, close: .3,
  /** Off the roof: units/s it is thrown up at, how fast it falls, and s its pieces are looked at before the result. */
  up: 170, falls: 900, looked: 1.9 }

/** The egg as it is now. On the roof it is `along` and `across` units from its place there (egg-shape.ts) and `hop` above it, rolled over
 *  by `roll` and tipped by `rock`, radians. `path` is where its underside goes once it is off, 120 places a second, to where it breaks. */
export type EggNow = { state: 'riding' | 'broken' | 'served'; /** s since it came off, or was thrown in. */ after: number; cracks: number; along: number; across: number; roll: number; rock: number; hop: number; path: readonly Spot[]; pan: Spot }

/** What is under a place on the egg's road, and whether something stands there. Only asked while the egg falls. */
function kitchenAt({ surfaces, colliders }: ReturnType<typeof kitchenRoads.eggRun>['track']) {
  return {
    ground(x: number, y: number, z: number) {
      let best = 0
      for (const { tris } of surfaces) for (let i = 0; i + 8 < tris.length; i += 9) {
        const ax = tris[i], ay = tris[i + 1], bx = tris[i + 3], by = tris[i + 4], cx = tris[i + 6], cy = tris[i + 7], d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if (Math.abs(d) < 1e-9) continue
        const a = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, b = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
        if (a < 0 || b < 0 || a + b > 1) continue
        const h = a * tris[i + 2] + b * tris[i + 5] + (1 - a - b) * tris[i + 8]
        if (h <= z + 6 && h > best) best = h
      }
      return best
    },
    stands: (x: number, y: number, z: number) => colliders.some((c: GarageBox) => {
      if (z > c.z1 || z + eggSize.wide < c.z0) return false
      const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = x - c.x, dy = y - c.y
      return Math.abs(dx * cos + dy * sin) < c.halfX + 7 && Math.abs(dy * cos - dx * sin) < c.halfY + 7
    }),
  }
}

export function eggDelivery(table: Table): Rule {
  const { race } = table, me = race.driver(0), { car } = me, { ends, track, humps } = kitchenRoads.eggRun(), [ex, ey, ez] = track.points[ends], pan = kitchen.hazards.burners[2]
  const watch = hobWatch(race.course), waits = () => ended ? 'go' : watch(me.sample, Math.hypot(car.vx, car.vy), time)
  let cracks = 0, since = 9, time = 0, wasCrashed = false, hop = 0
  /** Where it has got to on the roof, and how fast it is sliding: along and across. */
  const slid = [0, 0], sliding = [0, 0]
  let before = { vx: car.vx, vy: car.vy }
  /** How far it rolls to and fro, how far on it is in that, and how fast the car was going just now, before whatever it has run into. */
  let rocks = 0, swing = 0
  const going = [0, 0]
  /** How it ended, and s since: on the floor, or in the pan. */
  let ended: 'broken' | 'served' | undefined, after = 0
  const path: Spot[] = []
  /** What a knock has to be to crack it. */
  const limit = (material: string) => material === 'food' ? Infinity : tougher * (material === 'bump' ? eggs.bump : material === 'landing' ? eggs.land : material === 'steel' ? eggs.toast : eggs.knock)
  const tougher = table.ease ? eggs.eased.shell : 1, clock = eggs.clock + (table.ease ? eggs.eased.clock : 0)
  function knock() {
    since = 0
    cracks++
    hop = .45
    sliding[0] += 50
    table.moment('grab')
    if (cracks === 3) fall()
  }
  /** Off the roof the way the car was going, and off to the side that it was leaning to; back off whatever stands in its way. */
  function fall() {
    ended = 'broken'
    const { ground, stands } = kitchenAt(track), fast = Math.hypot(...going), way = fast > 60 ? Math.atan2(going[1], going[0]) : car.heading, speed = clamp(fast * .5, 110, 200), side = slid[1] < 0 ? -45 : 45
    let x = car.x, y = car.y, z = car.z + (car.lift ?? 0) + 12, vx = Math.cos(way) * speed - Math.sin(way) * side, vy = Math.sin(way) * speed + Math.cos(way) * side, vz = eggs.up
    path.push({ x, y, z })
    for (let k = 0; k < 360; k++) {
      const inside = stands(x, y, z)
      if (!inside && stands(x + vx * fixedStep, y, z)) vx *= -.4
      if (!inside && stands(x, y + vy * fixedStep, z)) vy *= -.4
      x += vx * fixedStep
      y += vy * fixedStep
      vz -= eggs.falls * fixedStep
      const under = ground(x, y, z), next = z + vz * fixedStep
      z = Math.max(under, next)
      path.push({ x, y, z })
      if (next <= under) break
    }
  }
  const lands = () => (path.length - 1) * fixedStep
  return {
    // Once it is in the pan the car has nowhere to be, nor once it is on the floor: the car stops, so that both are seen.
    before: controls => ended ? { ...controls, gas: false, boost: false, brake: Math.hypot(car.vx, car.vy) > 20 } : controls,
    step(hits) {
      if (ended) {
        if (ended === 'broken' && after < lands() && after + fixedStep >= lands()) table.moment('smash')
        after += fixedStep
        return
      }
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
      // How near to cracking was the hardest of them? A close one sets it rocking, and each crack leaves it looser.
      const crashed = car.phase === 'crashed', near = Math.max(0, ...hits.map(([slot, material, speed]) => slot === 0 ? speed / limit(material) : 0))
      if (near > .5) rocks = Math.max(rocks, eggs.close * Math.min(1, near) ** 2)
      rocks *= Math.exp(-1.3 * fixedStep)
      swing += (7 + 2 * cracks) * fixedStep
      if ((near > 1 || crashed && !wasCrashed) && since >= eggs.rest) knock()
      wasCrashed = crashed
      for (const [k, v] of [car.vx, car.vy].entries()) going[k] += (v - going[k]) * .15
      if (!ended && down(car) && Math.abs(car.z - ez) < 30 && Math.hypot(car.x - ex, car.y - ey) < eggs.reach) { ended = 'served'; table.moment('good') }
    },
    outcome() {
      if (ended === 'broken') return after > lands() + eggs.looked ? { stars: 0, line: 'Scrambled.' } : undefined
      if (ended === 'served') {
        if (after < eggs.served) return
        const late = eggs.brisk.filter(each => time > each).length, stars = Math.max(1, 3 - cracks - late)
        return { stars, line: cracks ? `Delivered, with ${count(cracks, 'crack')}.` : late ? 'Delivered whole, and lukewarm.' : 'Not a crack in it!' }
      }
      return time < clock ? undefined : { stars: 0, line: 'The egg has gone cold.' }
    },
    done: () => ended === 'served' ? 1 : clamp(me.sample < ends + 20 ? me.sample / ends : 0, 0, 1),
    hud: () => 'Egg: ' + ['whole', 'one crack', 'two cracks', 'scrambled'][Math.min(3, cracks)],
    clock: () => Math.max(0, clock - time),
    egg() {
      // It rocks with the road, and lies still on a car that stands.
      const far = (eggs.rocks + eggs.cracked * cracks + rocks) * Math.min(1, Math.hypot(car.vx, car.vy) / 180), half = eggSize.wide / 2, across = slid[1] + half * far * Math.sin(swing)
      return { state: ended ?? 'riding', after, cracks, along: slid[0], across, roll: across / half, rock: -slid[0] * .05 + .5 * far * Math.sin(swing * .73 + 1), hop: 9 * Math.abs(Math.sin(hop * 14)) * hop, path, pan: { x: pan.x, y: pan.y, z: pan.z } }
    },
    // The pan is where it is going, and that is all there is to say.
    marks: () => ended ? [] : [{ x: ex, y: ey, z: ez, radius: 62, tone: 'park' }],
    goal: () => ended ? undefined : { x: pan.x, y: pan.y, z: pan.z },
    // The picture leans over to where it breaks.
    threat: () => ended === 'broken' ? path.at(-1) : undefined,
    // The hazards' clock starts with the round, as this one does.
    advice: { off: sample => hobSide(race.course.pose(sample)), most: () => waits() !== 'go' ? 110 : humps.some(top => top - me.sample > -4 && top - me.sample < 16) ? eggs.eases : Infinity, drive: () => waits() === 'stop' ? hobWaits(Math.hypot(car.vx, car.vy)) : undefined },
  }
}
