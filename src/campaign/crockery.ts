// The Kitchen's boss: dinner rush. Plates, bowls and mugs come down on the road where the car is about to be, more of them as the courses
// go on, and smash there. The rules know where each one is and when it lands; crockery-view.ts draws them, and has the pieces fly.
import { fixedStep } from '../driving.ts'
import { count, down, lives, thrown, random, signed } from './rules.ts'
import type { Mark, Rule, Spot, Table } from './rules.ts'
import { dinnerLap, hobSide } from './layouts/kitchen.ts'
import { closeCall, justMissed } from './near-miss.ts'

export type DishKind = 'plate' | 'bowl' | 'mug'
/** `spin` and `lean` are how it is turned as it lands, in radians, and `turns` and `tips` how fast it does on the way. `edge` is where its rim comes down first. */
export type Dish = Spot & { id: number; kind: DishKind; look: number; scale: number; pattern: number; age: number; due: number; spin: number; lean: number; turns: number; tips: number; heading: number; climb: number }
export type Crockery = { dishes: readonly Dish[]; car: Spot & { vx: number; vy: number } }
export const rush = {
  /** How much of the road it lasts: from the hob the other way round the room, as far as the sink. */
  laps: dinnerLap, soaks: 3, courses: ['Starter', 'Main course', 'Dessert'],
  served: [['bowl', 'mug', 'bowl'], ['plate', 'plate', 'bowl'], ['plate', 'mug', 'bowl', 'mug']] as DishKind[][],
  /** units of road between them in each course (a car that dawdles is taken to be doing `least` units/s), s a second one comes after the
   *  first, and s each is seen coming. The Kitchen the other way round as far as the sink is 22,400 units: 33 of them or so. */
  every: [1500, 1250, 1050], least: 140, again: .6, warns: 1.5,
  /** units it comes from, and how much of the way it would have gone at the speed it starts with. */
  from: 900, thrown: .35,
  /** units from its middle that it catches a car, and s the pieces lie there. */
  reach: { plate: 42, bowl: 36, mug: 30 } as Record<DishKind, number>, lies: 7,
}
/** units from the middle to the rim. */
export const dishRadius: Record<DishKind, number> = { plate: 50, bowl: 37, mug: 20 }
/** How far up it still is, and how it is turned, before it lands. */
export function dishPose({ age, due, spin, lean, turns, tips, kind, scale }: Dish) {
  const u = Math.min(1, age / due), left = Math.max(0, due - age), tip = lean + tips * left
  return { up: rush.from * (1 - rush.thrown * u - (1 - rush.thrown) * u * u) + dishRadius[kind] * scale * Math.abs(Math.sin(tip)) + (Math.cos(tip) < 0 ? -30 * Math.cos(tip) : 0), spin: spin + turns * left, tip }
}
/** units a second it is coming down at as it lands. */
export const landing = ({ due }: Dish) => rush.from * (2 - rush.thrown) / due

export function dinnerRush(table: Table): Rule & { crockery(): Crockery } {
  const { race } = table, me = race.driver(0), { car } = me, life = lives(table.ease, rush.soaks), total = rush.laps * race.course.length, rng = random(table.seed), looks = random(table.seed + 41)
  const course = () => Math.floor(Math.max(0, Math.min(.999, table.along() / total)) * rush.courses.length)
  const dishes: (Dish & { sample: number; off: number })[] = [], most = 52
  let served = 0, wait = 600, second = -1, made = 0
  const across = () => { const { x, y, heading } = race.course.pose(me.sample); return Math.max(-most, Math.min(most, (car.y - y) * Math.cos(heading) - (car.x - x) * Math.sin(heading))) }
  function add(off: number) {
    const ahead = Math.max(150, Math.hypot(car.vx, car.vy) * rush.warns), units = table.along() + ahead, at = table.place(units), menu = rush.served[course()], kind = menu[made % menu.length], between = (a: number, b: number) => a + (b - a) * looks()
    dishes.push({ id: made++, kind, look: Math.floor(looks() * 3), scale: kind === 'plate' && course() === 2 ? .78 : between(.94, 1.04), pattern: Math.floor(looks() * 2), age: 0, due: rush.warns, x: at.x - Math.sin(at.heading) * off, y: at.y + Math.cos(at.heading) * off, z: at.z,
      heading: at.heading, climb: Math.atan2(table.place(units + 36).z - table.place(units - 36).z, 72), spin: looks() * 6.283, lean: kind === 'mug' ? between(.5, 1.1) : between(.16, .42), turns: between(-3, 3), tips: kind === 'mug' ? between(1.5, 3.4) : between(.25, .8), sample: me.sample + ahead / table.per, off })
  }
  return {
    step() {
      if (course() > served) { served = course(); table.moment('warn') }
      wait -= Math.max(rush.least, Math.hypot(car.vx, car.vy)) * fixedStep
      if (second > 0 && (second -= fixedStep) <= 0) add(across())
      if (wait <= 0 && down(car)) {
        add(across())
        // Another straight after it, for whoever has only just moved over.
        if (course()) second = rush.again
        wait = rush.every[course()] * (.85 + .3 * rng())
      }
      for (const dish of dishes) {
        const before = dish.age
        dish.age += fixedStep
        if (before >= dish.due || dish.age < dish.due) continue
        table.moment('smash')
        if (justMissed(car, dish, rush.reach[dish.kind] * dish.scale)) closeCall(car, table.moment)
        if (car.phase === 'crashed' || Math.abs(car.z - dish.z) > 40 || Math.hypot(car.x - dish.x, car.y - dish.y) > rush.reach[dish.kind] * dish.scale) continue
        thrown(car)
        life.lost++
        table.moment('grab')
      }
      while (dishes[0]?.age > dishes[0]?.due + rush.lies) dishes.shift()
    },
    outcome: () => life.over() ? { stars: 0, line: 'You’ve been served.' } : table.along() >= total ? { stars: life.stars(), line: life.lost ? `Service is over. ${count(life.lost, 'hit')}.` : 'Three courses and not a scratch!' } : undefined,
    done: () => Math.max(0, Math.min(1, table.along() / total)),
    hud: () => rush.courses[course()] + ' · ' + count(life.left(), 'life').replace('lifes', 'lives') + ' left',
    marks: (): Mark[] => dishes.filter(({ age, due }) => age < due).map(({ x, y, z, age, due, kind, scale, heading, climb }) => ({ x, y, z, heading, climb, radius: rush.reach[kind] * scale + 26 * (1 - age / due), tone: age > due * .55 ? 'pounce' : 'ghost' })),
    crockery: () => ({ dishes, car }),
    advice: {
      /** Away from the nearest one still to land. */
      off(sample) {
        const near = dishes.find(dish => dish.age < dish.due && Math.abs(signed(dish.sample - sample, race.course.n)) < 14)
        return near ? near.off > 0 ? Math.max(-62, near.off - 78) : Math.min(62, near.off + 78) : hobSide(race.course.pose(sample))
      },
    },
  }
}
