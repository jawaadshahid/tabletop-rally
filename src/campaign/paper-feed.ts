// The Study's paper round. The paper runs off the ream on the cabinet, out over the room and into the shredder, faster all the time, and
// everything on it goes the same way: the pieces of the photo, the stapler and the rubbers that somebody left on it, and the car. So the
// car is driven against the paper, to keep out of the slot; across it, to be where the next piece comes; and round what is in the way.
// A piece that reaches the slot is shredded. So is a car: it is put back up the paper, and the last piece it took goes in after it.
// The road still turns off before the slot, down the slide and back up the board (layouts.ts): the long way round, for whoever would
// rather lose the time than be shredded. No drawing here.
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar, GarageCourse } from '../garage/garage-physics.ts'
import { knockOff } from '../garage/gym.ts'
import type { Pickup } from './events.ts'
import { feed } from './layouts.ts'
import { clamp, down, random } from './rules.ts'
import type { Thing } from './rules.ts'

export const paper = {
  /** s from one piece coming off the ream to the next: at first, and by the last. The first is already out on the paper, `ahead` along it. */
  every: [4.6, 3.4], ahead: 700,
  /** Where across the paper they lie, in units from the middle of it. Its edge is at 96, and a car takes what is within 34 of its middle. */
  lanes: [-70, -35, 0, 35, 70],
  /** Where the car starts, and is put back after the shredder: this far along the paper, facing the ream. */
  starts: 900,
  /** What else is on the paper. A stapler lies across it, as wide as two lanes and a bit, and comes halfway between two pieces, where the
   *  one before it was. A rubber is as wide as one, and lies in the way of a late piece: `before` s ahead of it. From which piece on each comes. */
  stapler: { half: 28, radius: 14, from: 2 }, rubber: { half: 0, radius: 16, from: 4, before: .7 },
  /** Printed lines across the paper, this far apart, to show how fast it is going. */
  lines: 148,
}

const dx = feed.slot.x - feed.ream.x, dy = feed.slot.y - feed.ream.y, long = Math.hypot(dx, dy), ux = dx / long, uy = dy / long
const along = ({ x, y }: { x: number; y: number }) => (x - feed.ream.x) * ux + (y - feed.ream.y) * uy
/** How far to the left of the middle of the paper, the way it runs. */
const across = ({ x, y }: { x: number; y: number }) => (y - feed.ream.y) * ux - (x - feed.ream.x) * uy
const edge = along(feed.edge), turn = along(feed.turn)
/** Which way the paper runs, and the way to drive against it. */
const flow = Math.atan2(uy, ux), against = flow + Math.PI
/** How high the paper is, this far along it. */
const dips = turn + (long - turn) * feed.level
const high = (s: number) => s < edge ? feed.ream.z : s < turn ? feed.ream.z + (feed.turn.z - feed.ream.z) * (s - edge) / (turn - edge) : s < dips ? feed.turn.z : feed.turn.z + (feed.slot.z - feed.turn.z) * (s - dips) / (long - dips)
const wide = (s: number) => s < turn ? feed.half : feed.half + (feed.narrow - feed.half) * (s - turn) / (long - turn)
/** A place on the paper: `s` along it from the ream, `off` to the left of the way it runs. */
export const onPaper = (s: number, off = 0) => ({ x: feed.ream.x + ux * s - uy * off, y: feed.ream.y + uy * s + ux * off, z: high(s) })
export const paperLength = long, paperTurn = turn
/** Where the car starts: out on the paper, facing the ream. */
export const paperStart = () => ({ ...onPaper(paper.starts), heading: against })

type Junk = { kind: 'stapler' | 'rubber'; due: number; off: number; s?: number; gone?: boolean }
/** What the round needs of the car's session (garage-physics.ts): to put it back by the road, and to know when the game itself has. */
type Session = { recoverNear(from: number, limit?: number): boolean; state: { recoveries: number } }

export function paperFeed({ course, car, count, seed, lost, close, shredded, bump }: { course: GarageCourse; car: GarageCar; count: number; seed: number
  /** One went into the shredder. */ lost(): void; /** One was taken after the road had turned off. */ close(): void; /** The car went into the shredder. */ shredded(): void
  /** The car ran into something on the paper. */ bump(): void }) {
  const next = random(seed), per = course.length / course.n, { lanes, every } = paper
  // Where the road is beside the paper: it joins a little way along, and after the turn the paper goes on without it.
  const joined = along({ x: -1165, y: 114 }), from = course.locate(...Object.values(onPaper(joined)) as [number, number, number]).sample
  const sample = (s: number) => from + (Math.min(s, turn) - joined) / per
  // Each piece is two lanes or more from the one before it, so that there is always somewhere to be got to.
  const lane: number[] = []
  for (let i = 0; i < count; i++) { const free = lanes.map((_, k) => k).filter(k => !i || Math.abs(k - lane[i - 1]) >= 2); lane.push(free[Math.floor(next() * free.length)]) }
  const pickups: Pickup[] = lane.map(k => ({ sample: sample(0), off: lanes[k], ...onPaper(0), taken: false, shown: false }))
  /** When each comes off the ream, and how far along it has come. */
  const due: number[] = []
  for (let i = 0; i < count; i++) due.push(i ? due[i - 1] + every[0] + (every[1] - every[0]) * i / (count - 1) + (next() - .5) * .8 : 0)
  const rode: (number | undefined)[] = pickups.map(() => undefined)
  const junk: Junk[] = []
  for (let i = 1; i < count; i++) {
    if (i >= paper.stapler.from) junk.push({ kind: 'stapler', due: (due[i - 1] + due[i]) / 2, off: clamp(lanes[lane[i - 1]], -52, 52) })
    if (i >= paper.rubber.from) junk.push({ kind: 'rubber', due: due[i] - paper.rubber.before, off: lanes[lane[i]] })
  }
  let time = 0, ran = 0, held = 0, eaten = false, speed = feed.speed
  /** For putting the car back: how long it has been down off the paper, where on the paper it last was, whether the shredder has just
   *  had it, and how often the game has put it back. */
  let off = 0, lastS = paper.starts, fed = false, seen: number | undefined
  /** Strips out of the shredder: when, and whether they were a car. */
  const bursts: { at: number; car: boolean }[] = []
  const place = (pickup: Pickup, s: number) => Object.assign(pickup, onPaper(s, pickup.off * wide(s) / feed.half), { sample: sample(s) })
  // The first is out on the paper from the start, to be seen through the countdown.
  rode[0] = paper.ahead
  place(pickups[0], paper.ahead).shown = true
  const rounds = ({ kind, off }: Junk) => kind === 'stapler' ? [-paper.stapler.half, 0, paper.stapler.half].map(by => ({ off: off + by, radius: paper.stapler.radius })) : [{ off, radius: paper.rubber.radius }]
  const onIt = () => { const s = along(car); return down(car) && s > 0 && s < long && Math.abs(across(car)) < wide(s) + 4 && Math.abs(car.z - high(s)) < 14 }

  function step() {
    time += fixedStep
    // Faster all the while that pieces are coming, and as fast as it gets from the last of them on.
    speed = feed.speed + (feed.fastest - feed.speed) * clamp(time / due[count - 1], 0, 1)
    ran += speed * fixedStep
    pickups.forEach((pickup, i) => {
      if (pickup.taken) {
        // Taken off the paper by the car, in the last stretch of it.
        if (pickup.shown && rode[i] !== undefined) { if (rode[i]! > turn) close(); rode[i] = undefined }
        return
      }
      if (rode[i] === undefined) { if (time < due[i]) return; rode[i] = 0; pickup.shown = true }
      rode[i]! += speed * fixedStep
      place(pickup, rode[i]!)
      if (rode[i]! < long - feed.eats * .4) return
      pickup.taken = true
      pickup.shown = false
      rode[i] = undefined
      bursts.push({ at: time, car: false })
      lost()
    })
    // The paper takes the car with it.
    const s = along(car), carried = onIt()
    if (carried) { car.x += ux * speed * fixedStep; car.y += uy * speed * fixedStep; held += fixedStep; lastS = s } else held = 0
    // And whatever else is on it, which a car does not drive through: it is knocked back off it, towards the shredder as often as not.
    for (const each of junk) {
      if (each.gone || time < each.due) continue
      each.s = (each.s ?? 0) + speed * fixedStep
      if (each.s > long - feed.eats * .4) { each.gone = true; continue }
      if (!carried || Math.abs(each.s - s) > 80) continue
      for (const round of rounds(each)) {
        const hit = knockOff(car, { ...onPaper(each.s, round.off), vx: 0, vy: 0, radius: round.radius })
        if (!hit) continue
        car.x += hit.nx * Math.min(6, hit.depth)
        car.y += hit.ny * Math.min(6, hit.depth)
        if (hit.knock > 90) bump()
      }
    }
    // In the slot the car is wrecked by the room itself (layouts.ts): all there is to do here is to say so.
    const inSlot = car.phase === 'crashed' && s > long - feed.eats - 30 && Math.abs(across(car)) < feed.narrow + 30 && car.z > feed.slot.z - 60
    if (inSlot && !eaten) { fed = true; bursts.push({ at: time, car: true }); shredded() }
    eaten = car.phase === 'crashed' && (eaten || inSlot)
  }

  /** Keeps the car on the paper. One that has come down on the floor beside it is put back where it left it, and one that the game has
   *  put back itself, as after the shredder, is turned to face the ream: left facing the slot it would be in it again at once.
   *  `fallen` is whether it is on the floor with the road high above it (layouts.ts). */
  function hold(session: Session, fallen: boolean) {
    seen ??= session.state.recoveries
    off = fallen ? off + fixedStep : 0
    if (off < .4 && session.state.recoveries === seen) return
    const to = fed ? paper.starts : clamp(lastS, edge + 90, turn - 110)
    if (session.recoverNear(Math.round(sample(to)), 16)) { car.heading = against; lastS = to }
    seen = session.state.recoveries
    off = 0
    fed = false
  }

  /** What there is to see of it: the lines printed across the paper, what lies on it, the stripes before the slot and what comes out of it. */
  function things(): Thing[] {
    const all: Thing[] = []
    const lie = (s: number) => ({ heading: flow, tilt: -Math.atan2(high(s + 1) - high(s), 1) })
    for (let s = ran % paper.lines; s < long - 8; s += paper.lines) all.push({ kind: 'print', ...onPaper(s), z: high(s) + .4, ...lie(s), size: [5, wide(s) * 2 - 14, .8] })
    for (const back of [4, 40, 76]) { const s = long - feed.eats - back; all.push({ kind: 'hazard', ...onPaper(s), z: high(s) + .6, ...lie(s), size: [9, wide(s) * 2 - 4, .8] }) }
    for (const { kind, s, off, gone } of junk) if (s !== undefined && !gone) all.push({ kind, ...onPaper(s, off), z: high(s) + .5, heading: flow + Math.PI / 2 })
    for (const burst of bursts) {
      const age = time - burst.at
      if (age > 1) continue
      // Strips, thrown up out of the slot and down all round it: more of them, and in the car's orange among the white, when it was a car.
      const n = burst.car ? 14 : 7
      for (let i = 0; i < n; i++) {
        const way = flow + (i / (n - 1) - .5) * 4.4, out = 14 + age * (150 + 46 * (i % 3)), rise = 34 + 230 * age - 420 * age * age
        const at = onPaper(long - feed.eats * .5)
        all.push({ kind: burst.car && i % 2 ? 'shred' : 'strip', x: at.x + Math.cos(way) * out, y: at.y + Math.sin(way) * out, z: Math.max(feed.slot.z - 150, feed.slot.z + rise), heading: way + age * (5 + i % 4), tilt: (i % 3 - 1) * 1.2 * age, size: burst.car ? [46, 7, 1] : [34, 5, 1] })
      }
    }
    return all
  }

  /** The game's own driver for it, for the tests and ?demo=: nothing while the car is off the paper, where it drives as on any road.
   *  It keeps its place against the paper, goes over to where the next piece comes and round what is in the way. `pace` is how
   *  hard it will drive: 1 is all the car has. */
  function drive(pace = 1): Controls | undefined {
    if (!onIt()) return
    const s = along(car), at = across(car), air = Math.hypot(car.vx, car.vy)
    // The nearest piece that is still to come past, and whatever lies between here and there.
    const coming = pickups.flatMap((pickup, i) => rode[i] !== undefined && !pickup.taken && rode[i]! < s + 14 ? [{ s: rode[i]!, off: pickup.off }] : []).sort((a, b) => b.s - a.s)[0]
    let want = coming && s - coming.s < 620 ? coming.off : 0
    for (const each of junk) {
      if (each.s === undefined || each.gone || each.s > s + 30 || s - each.s > 250) continue
      const reach = (each.kind === 'stapler' ? paper.stapler.half + paper.stapler.radius : paper.rubber.radius) + 17
      // Where it would cross that if it went straight for what it wants. Round the end that is nearer to that, if there is paper there.
      const part = coming && coming.s < each.s ? clamp((s - each.s) / Math.max(1, s - coming.s), 0, 1) : 1, crosses = at + (want - at) * part
      if (Math.abs(crosses - each.off) > reach && Math.abs(at - each.off) > reach) continue
      const side = Math.sign(want - each.off) || Math.sign(at - each.off) || 1, round = (way: number) => each.off + way * (reach + 5)
      want = Math.abs(round(side)) < feed.half - 16 ? round(side) : round(-side)
      break
    }
    want = clamp(want, -(feed.half - 16), feed.half - 16)
    // Where to be is up the paper from where the road leaves it, with room to see what is coming.
    const keep = 760, look = 100 + air * .2, aim = onPaper(Math.max(30, s - look), at + (want - at) * Math.min(1, look / 90))
    const wish = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading, turnTo = Math.atan2(Math.sin(wish), Math.cos(wish))
    const most = Math.abs(turnTo) > 1.3 ? 110 : clamp(speed + 1.3 * (s - keep), 40, 170 + 210 * pace)
    return { left: false, right: false, steering: clamp(turnTo * 2.2, -1, 1), gas: air < most, brake: false, boost: s > turn - 140 && Math.abs(turnTo) < .6 }
  }

  return { pickups, step, things, hold, drive,
    /** units/s the paper is running at, and whether it has the car on it. */
    speed: () => speed, carried: () => held > 0,
    /** How far along the paper each piece is, 0 to 1: nothing for one that is not on it. */
    riding: () => rode.map(s => s === undefined ? undefined : s / long),
    /** What else is on the paper, and how far along it, 0 to 1. */
    junk: () => junk.flatMap(({ kind, s, off, gone }) => s === undefined || gone ? [] : [{ kind, at: s / long, off }]),
    /** s until the next comes off the ream, if any is still to come. */
    coming: () => { const waits = due.filter((_, i) => !pickups[i].taken && rode[i] === undefined).map(at => at - time); return waits.length ? Math.max(0, Math.min(...waits)) : undefined },
    /** Is the car on the paper past where the road leaves it. */
    past: () => held > 0 && along(car) > turn + 60 }
}
export type PaperFeed = ReturnType<typeof paperFeed>
