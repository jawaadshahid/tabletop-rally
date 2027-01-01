// The Living Room's boss: the floor is lava. Things have been thrown down along the low part of the lap, always a cushion with something
// solid just beyond it. When somebody shouts there is a moment to get on to one before lava comes up through the boards. A cushion is
// big and the first to be reached, but it only bears a car for a while and then goes under for good, so the car has to jump on to the books
// or the box beyond it. They are real: the car climbs them, and what counts is how high its wheels are.
// It is over once the car is up the toboggan and on the coffee table. lava-view.ts draws it all.
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageSurfaceGroup } from '../garage/garage-physics.ts'
import { garageCourse, wreckRest } from '../garage/garage-physics.ts'
import { toastFor } from '../kitchen/hazards.ts'
import { living } from '../living/living-course.ts'
import { count, down, hop, lives, random, signed } from './rules.ts'
import type { Rule, Spot, Table } from './rules.ts'
import { closeCall, lastMoment } from './near-miss.ts'

export const lavaRules = {
  soaks: 2, /** Up the toboggan and on to the coffee table: how far round the lap that is, and how high. */ home: 604, up: 150,
  /** s between one time and the next, somewhere between these; s to get off the floor, and s it stays, the first time and by the sixth. */
  calm: [2.4, 4.2], warns: [2.9, 1.9], lasts: [3, 5], hardest: 5,
  /** s a cushion bears a car, and s it then takes to go down. */
  bears: 2.2, sinks: .7,
  /** units the lava stands over the floor, and how it comes up and goes, in s. */
  level: 9, rises: .45, drains: .9,
  /** units from one pair to the next, from a cushion to what lies beyond it, and to the side of the road. */
  apart: 540, beyond: 112, aside: 40,
  /** s that wheels may be in it, on the way from one to the next. */
  grace: .18,
  /** s that a car it has burnt is black and smokes, to look at: as long as the Kitchen's hob leaves one standing there, and for as long as it stays in. */
  black: toastFor + wreckRest,
}
export type PadKind = 'cushion' | 'books' | 'box'
/** `sunk` is 0 while it is as it was put there, and 1 once it is gone; `hot` how scorched it is. */
export type Pad = Spot & { kind: PadKind; heading: number; look: number; sunk: number; hot: number; stood: number; sample: number; off: number; pair: number }
export type Lava = { /** How much of the floor it has, 0 to 1; a little of it glows through the cracks before it comes. */ cover: number; level: number; pads: readonly Pad[]; at: Spot; /** Is the car still burnt by it? */ burnt: boolean }
/** Half its length and its width, and how high it is, in units. */
export const padSize: Record<PadKind, [number, number, number]> = { cushion: [62, 62, 19], books: [50, 42, 17], box: [52, 44, 18] }
/** How high a cushion is at (u, v), each -1 to 1 across it: 0 at its seam. */
export const plump = (u: number, v: number) => (1 - Math.abs(u) ** 3) * (1 - Math.abs(v) ** 3)

const floors = new Set(['floor', 'rug'])
/** Where they lie: along all of the lap that is down on the floor, clear of the vacuum's crossings and of the fire's hearth. */
export function layPads(seed: number): Pad[] {
  const course = garageCourse(living.track), per = course.length / course.n, next = random(seed + 23), pads: Pad[] = [], { apart, beyond, aside } = lavaRules, robot = living.hazards.vacuum
  const put = (sample: number, off: number, kind: PadKind, pair: number) => {
    const at = course.pose(((sample % course.n) + course.n) % course.n), x = at.x - Math.sin(at.heading) * off, y = at.y + Math.cos(at.heading) * off
    return { kind, x, y, z: at.z, heading: at.heading + (next() - .5) * .5, look: Math.floor(next() * 3), sunk: 0, hot: 0, stood: 0, sample: ((sample % course.n) + course.n) % course.n, off, pair }
  }
  const crossing = ({ x, y }: Spot) => y > 1300 && robot.path.some(([at]) => Math.abs(x - at) < robot.radius + 75)
  let pair = 0
  for (let units = 500; units < lavaRules.home * per;) {
    const first = units / per, second = (units + beyond) / per, low = [first - 5, first, second, second + 5].every(sample => course.pose(sample % course.n).z < 2)
    const side = next() < .5 ? 1 : -1, a = put(first, side * aside, 'cushion', pair), b = put(second, side * aside * (.35 - .55 * next()), next() < .6 ? 'books' : 'box', pair)
    // Nor where the cars line up.
    const lined = [a, b].some(({ x, y }) => Math.hypot(x - living.track.start.x, y - living.track.start.y) < 170)
    if (!low || lined || crossing(a) || crossing(b)) { units += 40; continue }
    pads.push(a, b)
    pair++
    units += apart
  }
  return pads
}

/** What the car drives on: a cushion as it bulges, and a flat top with sides that wheels get up. */
export function padSurfaces(pads: readonly Pad[]): GarageSurfaceGroup[] {
  return pads.map(({ kind, x, y, z, heading }) => {
    const [halfX, halfY, high] = padSize[kind], cos = Math.cos(heading), sin = Math.sin(heading), tris: number[] = []
    const lines = kind === 'cushion' ? [-1, -.88, -.7, -.45, 0, .45, .7, .88, 1] : [-1, -.62, .62, 1], grown = kind === 'cushion' ? 1 : 1.32
    const corner = (u: number, v: number) => { const a = u * halfX * grown, b = v * halfY * grown; return [x + a * cos - b * sin, y + a * sin + b * cos, z + .2 + (kind === 'cushion' ? plump(u, v) * high : Math.max(Math.abs(u), Math.abs(v)) > .9 ? 0 : high)] }
    for (let i = 0; i < lines.length - 1; i++) for (let j = 0; j < lines.length - 1; j++) {
      const [a, b, c, d] = [corner(lines[i], lines[j]), corner(lines[i + 1], lines[j]), corner(lines[i + 1], lines[j + 1]), corner(lines[i], lines[j + 1])]
      tris.push(...a, ...b, ...c, ...a, ...c, ...d)
    }
    return { kind, grip: 1, noRecover: true, tris }
  })
}

type Triangles = { h0: number; group: GarageSurfaceGroup }[]
/** `triangles` are the world's own, so that a cushion can go down under a car. */
export function lavaBoss(table: Table, pads: Pad[], triangles: Triangles): Rule & { lava(): Lava } {
  const { race, per, ease } = table, { course } = race, me = race.driver(0), { car } = me, next = random(table.seed + 5), life = lives(ease, lavaRules.soaks), { bears, sinks, level, rises, drains } = lavaRules
  const own = pads.map(({ kind, x, y }) => triangles.filter(({ group }) => group.kind === kind && Math.hypot(group.tris[0] - x, group.tris[1] - y) < 130))
  const harder = ([first, last]: number[], times: number) => first + (last - first) * Math.min(1, times / lavaRules.hardest)
  let wading = 0, times = 0, stage: 'calm' | 'warns' | 'hot' | 'drains' = 'calm', since = 0, long = 4.2, burnt = false, told = false, black = 0
  const turn = (to: typeof stage, lasts: number) => { stage = to; since = 0; long = lasts }
  const justInTime = lastMoment()
  const total = ((lavaRules.home - me.sample + course.n) % course.n) * per, home = () => table.along() > total - 200 && car.z > lavaRules.up && down(car)
  /** Lives left: the last of them is the one that must not be lost. */
  const left = () => life.allowed + 1 - life.lost, still = () => count(left(), 'life').replace('lifes', 'lives')
  const height = () => stage === 'hot' ? level * Math.min(1, since / rises) : stage === 'drains' ? level * (1 - since / long) : 0
  /** The one the car is on, if it is. */
  const under = () => pads.find(({ kind, x, y, heading, sunk }) => {
    const dx = car.x - x, dy = car.y - y, cos = Math.cos(heading), sin = Math.sin(heading), [halfX, halfY] = padSize[kind]
    return sunk < 1 && Math.abs(dx * cos + dy * sin) < halfX && Math.abs(dy * cos - dx * sin) < halfY
  })
  const ahead = (pad: Pad) => signed(pad.sample - me.sample, course.n) * per

  function sink(pad: Pad, to: number) {
    const by = (Math.min(1, to) - pad.sunk) * (padSize[pad.kind][2] + 6)
    pad.sunk = Math.min(1, to)
    for (const triangle of own[pads.indexOf(pad)]) triangle.h0 -= by
  }

  return {
    step() {
      since += fixedStep
      if (since >= long) {
        if (stage === 'calm') { turn('warns', harder(lavaRules.warns, times) * (ease ? 1.25 : 1)); table.say('The floor is lava!', long); table.moment('warn') }
        else if (stage === 'warns') { turn('hot', harder(lavaRules.lasts, times) * (ease ? .8 : 1)); burnt = told = false; times++; table.moment('bang') }
        else if (stage === 'hot') turn('drains', drains)
        else turn('calm', lavaRules.calm[0] + next() * (lavaRules.calm[1] - lavaRules.calm[0]))
      } else if (stage === 'warns' && Math.ceil(long - since) < Math.ceil(long - since + fixedStep)) table.moment('warn')
      const wet = stage === 'hot' || stage === 'drains', on = down(car) ? under() : undefined
      for (const pad of pads) {
        if (pad.kind !== 'cushion' || pad.sunk >= 1) continue
        if (wet && pad === on) pad.stood += fixedStep
        pad.hot = Math.min(1, pad.stood / bears)
        if (pad.stood > bears * .45 && pad === on && stage === 'hot' && !told) { told = true; table.moment('warn'); table.say('It’s sinking! Jump!', 1.4) }
        // Once it has begun to go nothing stops it.
        if (pad.stood > bears) sink(pad, pad.sunk + fixedStep / sinks)
      }
      wading = stage === 'hot' && since > rises && down(car) && car.z < level - 2.5 ? wading + fixedStep : 0
      // How a burnt car looks, and nothing else: it drives as it did.
      black = Math.max(black - fixedStep, black > 0 && wet && down(car) && car.z < height() ? fixedStep : 0)
      // Up on something with no time to spare, or with the lava already coming.
      if (justInTime(stage === 'warns' ? long - since : stage === 'hot' ? -since : Infinity, down(car) && car.z >= level - 2.5, stage === 'hot' && burnt)) closeCall(car, table.moment)
      if (burnt || wading < lavaRules.grace) return
      burnt = true
      black = lavaRules.black
      life.lost++
      clearDrift(car)
      hop(car, .4, 260)
      table.moment('grab')
    },
    outcome: () => life.over() ? { stars: 0, line: 'Toast.' } : home() ? { stars: life.stars(), line: life.lost ? `You made it to the table. ${count(life.lost, 'burn')}.` : 'You never touched the lava!' } : undefined,
    done: () => Math.max(0, Math.min(1, table.along() / total)),
    hud: () => (stage === 'warns' ? 'Get off the floor: ' + Math.ceil(long - since) : stage === 'hot' ? 'Stay up there!' : `${Math.max(0, Math.min(99, Math.round(table.along() / total * 100)))}% across`) + ' · ' + still(),
    marks: () => stage !== 'warns' ? [] : pads.filter(pad => !pad.sunk && ahead(pad) > -60 && ahead(pad) < 1300).map(({ x, y, z, kind }) => ({ x, y, z, radius: Math.max(...padSize[kind].slice(0, 2)) + 24, tone: 'ghost' })),
    lava: () => ({ cover: stage === 'warns' ? .16 * Math.min(1, since / long) ** 2 : stage === 'hot' ? Math.min(1, .16 + since / rises) : stage === 'drains' ? 1 - since / long : 0, level: Math.max(3, height()), pads, at: { x: car.x, y: car.y, z: car.z }, burnt: black > 0 }),
    goal: () => course.pose(lavaRules.home),
    advice: {
      off: () => 0,
      drive() {
        const still: Controls = { left: false, right: false, gas: false, brake: false }, on = under(), speed = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
        const go = (pad: Pad, over = false): Controls => {
          const dx = pad.x - car.x, dy = pad.y - car.y, far = Math.hypot(dx, dy), way = Math.atan2(dy, dx) - car.heading, off = Math.atan2(Math.sin(way), Math.cos(way)), back = Math.abs(off) > 1.75, wish = far < 16 ? 0 : Math.min(Math.abs(off) > (over ? 1 : .45) && far < 220 && !back ? 70 : 340, over ? 90 + far * 2 : 45 + far * 2.2)
          const bend = back ? Math.atan2(Math.sin(off + Math.PI), Math.cos(off + Math.PI)) : off
          return { ...still, gas: back ? speed < -wish : speed < wish - 10, brake: back ? speed > -wish : speed > wish + 12, steering: Math.max(-1, Math.min(1, bend * 2.6)) * (back ? -1 : 1) }
        }
        if (car.z > 60 || stage === 'calm' || stage === 'drains' && car.z > 30) return
        if (stage === 'warns' && !on) {
          if (car.z > 14 && course.pose(me.sample).z > 14) return go({ ...pads[0], ...course.pose(me.sample) })
          // The solid ones are best, if there is time; a cushion will do, and is used up.
          const time = long - since, near = pads.filter(pad => !pad.sunk && ahead(pad) > 30).sort((a, b) => ahead(a) - ahead(b)), best = near.filter(pad => ahead(pad) / 215 < time - .2)
          const pick = best.find(({ kind }) => kind !== 'cushion') ?? best[0] ?? near[0]
          return pick && ahead(pick) < 900 ? go(pick) : undefined
        }
        if (on && on.kind === 'cushion' && on.stood > .15) { const solid = pads.find(pad => pad.pair === on.pair && pad !== on); if (solid) return go(solid, true) }
        return on ? go(on) : stage === 'hot' || stage === 'drains' ? (car.z > level + 4 ? { ...still, brake: speed > 15 } : undefined) : undefined
      },
    },
  }
}
