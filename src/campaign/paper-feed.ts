// The Study's paper round. The paper runs off the ream on the cabinet, out over the room and into the shredder, and the pieces of the
// photo ride on it: one that reaches the slot is shredded. A car on the paper is carried along with them. The road joins the paper on
// the cabinet and turns off it before the shredder (layouts.ts), so each lap is one go at whatever is on the paper. No drawing here.
import { fixedStep } from '../driving.ts'
import type { GarageCar, GarageCourse } from '../garage/garage-physics.ts'
import type { Pickup } from './events.ts'
import { feed } from './layouts.ts'
import { down, random } from './rules.ts'
import type { Thing } from './rules.ts'

export const paper = {
  /** s from one coming off the ream to the next. A piece is beside the road from 4 s old to 28, and a lap is about 16 s: so each can be
   *  had on one lap at least, by somebody who keeps going round, and on two if it was met early. The first is already out on the paper. */
  every: 5, ahead: 700,
  /** How far from the middle of the paper they lie, in units. Its edge is at 96. */
  offs: [-56, 58, -60, 54, -58, 60],
  /** Printed lines across the paper, this far apart, to show that it is moving. */
  lines: 148,
}

const dx = feed.slot.x - feed.ream.x, dy = feed.slot.y - feed.ream.y, long = Math.hypot(dx, dy), ux = dx / long, uy = dy / long
const along = ({ x, y }: { x: number; y: number }) => (x - feed.ream.x) * ux + (y - feed.ream.y) * uy
const edge = along(feed.edge), turn = along(feed.turn)
/** How high the paper is, this far along it. */
const dips = turn + (long - turn) * feed.level
const high = (s: number) => s < edge ? feed.ream.z : s < turn ? feed.ream.z + (feed.turn.z - feed.ream.z) * (s - edge) / (turn - edge) : s < dips ? feed.turn.z : feed.turn.z + (feed.slot.z - feed.turn.z) * (s - dips) / (long - dips)
const wide = (s: number) => s < turn ? feed.half : feed.half + (feed.narrow - feed.half) * (s - turn) / (long - turn)
/** A place on the paper: `s` along it from the ream, `off` to the left of the way it runs. */
export const onPaper = (s: number, off = 0) => ({ x: feed.ream.x + ux * s - uy * off, y: feed.ream.y + uy * s + ux * off, z: high(s) })
export const paperLength = long, paperTurn = turn

export function paperFeed({ course, car, count, seed, lost, close, shredded }: { course: GarageCourse; car: GarageCar; count: number; seed: number
  /** One went into the shredder. */ lost(): void; /** One was taken after the road had turned off. */ close(): void; /** The car went into the shredder. */ shredded(): void }) {
  const next = random(seed), per = course.length / course.n, first = Math.floor(next() * paper.offs.length), flip = next() < .5 ? 1 : -1
  // Where the road is beside the paper: it joins a little way along, and after the turn the paper goes on without it.
  const joined = along({ x: -1165, y: 114 }), from = course.locate(...Object.values(onPaper(joined)) as [number, number, number]).sample
  const sample = (s: number) => from + (Math.min(s, turn) - joined) / per
  const pickups: Pickup[] = Array.from({ length: count }, (_, i) => ({ sample: sample(0), off: paper.offs[(first + i) % paper.offs.length] * flip, ...onPaper(0), taken: false, shown: false }))
  /** When each comes off the ream, and how far along it has come. */
  const due = pickups.map((_, i) => i ? i * paper.every + (next() - .5) * 2.4 : 0), rode: (number | undefined)[] = pickups.map(() => undefined)
  let time = 0, ran = 0, held = 0, eaten = false
  const place = (pickup: Pickup, s: number) => Object.assign(pickup, onPaper(s, pickup.off * wide(s) / feed.half), { sample: sample(s) })

  function step() {
    time += fixedStep
    ran += feed.speed * fixedStep
    pickups.forEach((pickup, i) => {
      if (pickup.taken) {
        // Taken off the paper by the car, in the last stretch of it.
        if (pickup.shown && rode[i] !== undefined) { if (rode[i]! > turn) close(); rode[i] = undefined }
        return
      }
      if (rode[i] === undefined) { if (time < due[i]) return; rode[i] = due[i] ? 0 : paper.ahead; pickup.shown = true }
      rode[i]! += feed.speed * fixedStep
      place(pickup, rode[i]!)
      if (rode[i]! < long - feed.eats * .4) return
      pickup.taken = true
      pickup.shown = false
      rode[i] = undefined
      lost()
    })
    // The paper takes the car with it.
    const s = along(car), off = (car.y - feed.ream.y) * ux - (car.x - feed.ream.x) * uy
    if (down(car) && s > 0 && s < long && Math.abs(off) < wide(s) + 4 && Math.abs(car.z - high(s)) < 14) { car.x += ux * feed.speed * fixedStep; car.y += uy * feed.speed * fixedStep; held += fixedStep } else held = 0
    // In the slot the car is wrecked by the room itself (layouts.ts): all there is to do here is to say so.
    const inSlot = car.phase === 'crashed' && s > long - feed.eats - 30 && Math.abs(off) < feed.narrow + 30 && car.z > feed.slot.z - 60
    if (inSlot && !eaten) shredded()
    eaten = car.phase === 'crashed' && (eaten || inSlot)
  }
  /** The lines printed across the paper, wherever they have got to. */
  function things(): Thing[] {
    const heading = Math.atan2(uy, ux), lines: Thing[] = []
    for (let s = ran % paper.lines; s < long - 8; s += paper.lines) lines.push({ kind: 'print', ...onPaper(s), z: high(s) + .4, heading, tilt: -Math.atan2(high(s + 1) - high(s), 1), size: [5, wide(s) * 2 - 14, .8] })
    return lines
  }
  return { pickups, step, things,
    /** How far along the paper each piece is, 0 to 1: nothing for one that is not on it. */
    riding: () => rode.map(s => s === undefined ? undefined : s / long),
    /** s until the next comes off the ream, if any is still to come. */
    coming: () => { const waits = due.filter((_, i) => !pickups[i].taken && rode[i] === undefined).map(at => at - time); return waits.length ? Math.max(0, Math.min(...waits)) : undefined },
    /** Is the car on the paper past where the road leaves it. */
    past: () => held > 0 && along(car) > turn + 60 }
}
export type PaperFeed = ReturnType<typeof paperFeed>
