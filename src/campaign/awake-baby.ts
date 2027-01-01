// The Nursery's boss: a baby that is wide awake and after one driver. The baby of an ordinary race lives by a seed (nursery/baby.ts).
// This one goes to whichever side of the crib the car will pass next, sits there, and puts its hand out over the road in time for it.
// Nothing here is luck. The hand is seen coming two seconds before it can take anything, it is only ever in the middle of the crib's
// side, the far edge of the road is out of its reach, and a driver quick enough is past before it has crawled round.
import { crawlRests, crossing, eachGo, getUp, lieDown, lying } from '../nursery/baby.ts'
import type { BabyAct, BabyLife, BabyPlace, BabySpec, BabySpot } from '../nursery/baby.ts'

/** s before the car gets there that it starts to lie down. Its hand is after cars from 2.1 s to 3.95 s into that. */
export const readyAt = 3
/** s a lullaby keeps it asleep, from its start: long enough to pass the first side of the crib and not the second. */
export const lightSleep = 13

export type Coming = { side: string; eta: number }
export function awakeBaby({ pen, spots }: BabySpec, coming: () => Coming) {
  const acts: BabyAct[] = []
  const bed: BabyPlace = { x: (pen.x0 + pen.x1) / 2, y: (pen.y0 + pen.y1) / 2, heading: Math.PI / 2 }
  /** The middle spot of each side is the one it reaches over. */
  const middle = new Map<string, BabySpot>()
  for (const side of new Set(spots.map(spot => spot.side))) {
    const here = spots.filter(spot => spot.side === side)
    middle.set(side, here[Math.floor(here.length / 2)])
  }
  let at = bed, by = '', asleepUntil = -1, heard = 0
  const end = () => acts.length ? acts.at(-1)!.from + acts.at(-1)!.long : 0
  const add = (kind: BabyAct['kind'], long: number, to = at, more: Partial<BabyAct> = {}) => {
    acts.push({ kind, from: end(), long, a: at, b: to, spots: [], arm: 1, ...more })
    at = to
  }
  const crawl = (to: BabyPlace) => add('crawl', crawlRests + crossing(at, to).all, to)
  function next() {
    if (end() < asleepUntil) {
      if (at !== bed) crawl(bed)
      by = ''
      return add('nap', Math.max(1, asleepUntil - end()))
    }
    const { side, eta } = coming(), spot = middle.get(side)!
    if (by !== side) {
      // By way of the middle, or its feet would go through the bars.
      if (at !== bed) crawl(bed)
      by = side
      return crawl(lying(pen, spot, at.heading).place)
    }
    const { place, arm } = lying(pen, spot, at.heading)
    if (eta < readyAt) return add('reach', lieDown + eachGo + getUp, place, { spots: [{ spot, place }], arm })
    const last = acts.at(-1)
    if (last?.kind === 'sit') last.long += .1
    else add('sit', .1)
  }
  add('sit', .1)
  const life: BabyLife = {
    actAt(time) {
      while (end() <= time) next()
      let i = acts.length - 1
      while (i > 0 && acts[i].from > time) i--
      return { act: acts[i], before: acts[i - 1], t: time - acts[i].from }
    },
  }
  /** Give it the lullabies played so far. It finishes what it is doing, then goes to bed. */
  return (lulls: readonly number[]) => {
    const last = lulls.at(-1) ?? 0
    if (last > heard) asleepUntil = (heard = last) + lightSleep
    return life
  }
}
