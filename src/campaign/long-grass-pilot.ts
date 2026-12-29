// Drivers for the long grass who look at the next row and do the sensible thing: steer for the nearest way through, take a jet if
// there is room for one, go round a drop if a lane is left and boost across it if not, jumping only when the meter is empty. The tests
// use them to show what each way of driving earns, and long-grass.html?demo= to show the run without anyone driving.
//
// `pilot` is careful: it gives everything a wide berth and boosts only to cross a drop. With `boost` it also boosts whenever the meter
// is healthy and the way ahead is lined up. With `shave` it passes things as closely as it dares, which is what fills the meter.
import { lawn, running } from './long-grass.ts'
import type { longGrass, RunInput } from './long-grass.ts'

const idle: RunInput = { steer: 0, boost: false, jump: false }
type Game = Pick<ReturnType<typeof longGrass>, 'run' | 'things'>

export function pilot({ run, things }: Game, { boost = false, shave = false } = {}): RunInput {
  if (run.phase === 'ready') return { ...idle, steer: .01 }
  const across = (thing: (typeof things)[number]) => thing.kind === 'drop' && thing.from <= -lawn.half && thing.to >= lawn.half
  // A drop with a way round it is still in the way until the car is past its far edge. One right across the stripe is flown, and in
  // the air the driver is already looking at what comes after it.
  const ahead = things.filter(thing => !thing.done && thing.leg === run.leg && thing.s + (thing.kind === 'drop' && !across(thing) ? running.dropLength : 0) > run.s - 30)
  if (run.turn !== undefined) return idle
  // Nothing left on the stripe: the run to the turn is free speed.
  if (!ahead.length) return { ...idle, boost }
  const row = ahead.filter(thing => thing.s === ahead[0].s), far = row[0].s - run.s
  const blocked = (side: number) => row.some(thing => thing.kind !== 'jet' && side > thing.from - 8 && side < thing.to + 8)
  // The ways through the row, each from one edge to the other, and whether a thing or the long grass is at each edge.
  const ways: { from: number; to: number }[] = []
  for (let side = -lawn.half; side <= lawn.half; side += 2) {
    if (blocked(side)) continue
    const open = ways[ways.length - 1]
    if (open && side - open.to <= 2) open.to = side
    else ways.push({ from: side, to: side })
  }
  const berth = shave ? 8 : 34
  const aims = ways.flatMap(way => {
    const mid = (way.from + way.to) / 2, lo = Math.min(mid, way.from + berth), hi = Math.max(mid, way.to - berth)
    if (!shave) return [Math.max(lo, Math.min(hi, run.side))]
    // Close to a thing, never to the long grass: there is nothing to shave there.
    const edges = [...(way.from > -lawn.half ? [lo] : []), ...(way.to < lawn.half ? [hi] : [])]
    return edges.length ? edges : [Math.max(lo, Math.min(hi, run.side))]
  })
  const jet = row.find(thing => thing.kind === 'jet')
  const aim = jet && run.jets < running.jetsMost ? (jet.from + jet.to) / 2
    : aims.length ? aims.reduce((best, side) => Math.abs(side - run.side) < Math.abs(best - run.side) ? side : best) : run.side
  const drop = !ways.length && row[0].kind === 'drop'
  // Boost carries the car over a drop if there is enough in the meter to still be boosting at its lip.
  const flies = run.boosting ? run.charge > .02 : run.charge > .3
  // Boost for speed only when the car will be lined up well before the row arrives at boost speed.
  const lined = Math.abs(aim - run.side) / running.sideSpeed < (far - 60) / (running.cruise[run.leg] * running.boost) * .6
  // With a drop right across the stripe coming and no jet to jump it, enough of the meter is kept back to fly it.
  const dropSoon = !run.jets && ahead.some(thing => across(thing) && thing.s - run.s < 1100)
  const forSpeed = boost && !drop && lined && run.charge > (dropSoon ? .6 : run.boosting ? .05 : .6)
  return {
    steer: Math.max(-1, Math.min(1, (aim - run.side) / 12)),
    boost: drop ? far < 90 && flies : forSpeed,
    jump: drop && !flies && far < 70 && far > 20,
  }
}

/** Uses every bit of boost the meter fills with by itself, but keeps well clear of everything. */
export const steady = (game: Game) => pilot(game, { boost: true })
/** Shaves everything it passes and spends the boost that earns. */
export const bold = (game: Game) => pilot(game, { boost: true, shave: true })
