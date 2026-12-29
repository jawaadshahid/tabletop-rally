// A driver for the long grass who looks at the next row and does the sensible thing: steers for the nearest gap, takes a jet if there
// is room for one, goes round a drop if a lane is left and boosts across it if not, jumping only when the meter is empty. The tests
// use it to show that the run can be finished untouched, and long-grass.html?demo=1 to show the run without anyone driving.
import { lawn, running } from './long-grass.ts'
import type { longGrass, RunInput } from './long-grass.ts'

const idle: RunInput = { steer: 0, boost: false, jump: false }

export function pilot({ run, things }: Pick<ReturnType<typeof longGrass>, 'run' | 'things'>): RunInput {
  if (run.phase === 'ready') return { ...idle, steer: .01 }
  const ahead = things.filter(thing => !thing.done && thing.leg === run.leg && thing.s > run.s - 30)
  if (!ahead.length || run.turn !== undefined) return idle
  const row = ahead.filter(thing => thing.s === ahead[0].s), far = row[0].s - run.s
  const blocked = (side: number) => row.some(thing => thing.kind !== 'jet' && side > thing.from - 14 && side < thing.to + 14)
  const clear: number[] = []
  for (let side = -lawn.half; side <= lawn.half; side += 4) if (!blocked(side)) clear.push(side)
  const jet = row.find(thing => thing.kind === 'jet')
  const aim = jet && run.jets < running.jetsMost ? (jet.from + jet.to) / 2
    : clear.length ? clear.reduce((best, side) => Math.abs(side - run.side) < Math.abs(best - run.side) ? side : best) : run.side
  const drop = !clear.length && row[0].kind === 'drop'
  return { steer: Math.max(-1, Math.min(1, (aim - run.side) / 12)), boost: drop && far < 220 && run.charge > .3, jump: drop && run.charge <= .3 && far < 110 && far > 60 }
}
