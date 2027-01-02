// Where the finale's two halves meet. The run down the stripes (long-grass.ts) is on a page and a lawn of its own, and the towing (rules.ts)
// is on the Garden's road: so the run comes out on a copy of that bit of road, and the Garden has the end of the lawn laid over its
// gravel (finish-view.ts). The one stops as the other starts: the same bend, with the car, Nine and the mower standing in it the same way.
// `d` is units past the banner and `side` how far to the right of the middle of the road. No drawing here, so that a test can hold it to both.
import { fixedStep } from '../driving.ts'
import { place, runLength } from './long-grass.ts'

/** The Garden's road from the banner on, every third of its points: x, y, and which way it goes. test/long-grass.test.mjs holds it to the road. */
export const bend: [x: number, y: number, heading: number][] = [
  [1546.79, -1545.07, 0], [1612.18, -1545.07, 0], [1677.56, -1545.07, 0], [1742.95, -1545.07, 0], [1808.16, -1542, .18], [1870.8, -1524.07, .45], [1926.89, -1490.86, .73], [1972.08, -1443.89, .96],
  [2003.82, -1386.99, 1.24], [2020.13, -1323.89, 1.51], [2021.95, -1258.56, 1.57], [2021.95, -1193.18, 1.57], [2021.95, -1127.79, 1.57], [2021.95, -1062.4, 1.57], [2019.46, -997.15, 1.79], [1998.28, -935.64, 2.13],
]
/** Which point of the Garden's road the first of those is, and how many units apart its points are. */
export const bendFrom = 926, apart = 21.789314537407044
/** Which point of it the car starts from with Nine on the rope. */
export const towFrom = 951
export const finish = {
  /** How far past the banner the car stops, and how far to the side: where a car that starts there is put down. */
  car: (towFrom - bendFrom) * apart, lane: -16,
  /** Nine is this far behind it, and was left a little to the right; the mower's front edge is this far behind. */
  rope: 74, nine: 28, mower: 430,
  /** The lawn goes on this far past the banner, and then there is gravel; and half its width, between the logs and stones. */
  lawn: 500, half: 104,
  /** s: the car is there, and so at the latest is the mower; how long the picture looks at Nine for; and when all of it is over. */
  out: 2.3, looks: 1.2, climbs: 3.3, leaves: 5.2,
}
/** s of the Garden's clock gone by as the towing starts: it used to start 610 units further back. With this the sprinkler, the ball and the mole
 *  further on are met as they were. */
export const towClock = 1.6
export type Place = { x: number; y: number; heading: number }

/** On the Garden's own road. Before the banner it is straight. */
export function inGarden(d: number, side = 0): Place {
  const u = Math.min(d / (3 * apart), bend.length - 1.001), i = Math.max(0, Math.floor(u)), k = u - i, [ax, ay, a] = bend[i], [bx, by, b] = bend[i + 1], heading = a + (b - a) * Math.max(0, k)
  return { x: ax + (bx - ax) * k - Math.sin(heading) * side, y: ay + (by - ay) * k + Math.cos(heading) * side, heading }
}
const banner = place(runLength)
/** A spot of the Garden on the run's lawn, whose last stripe goes the other way. */
export const onLawn = ({ x, y, heading }: Place): Place => ({ x: banner.x + bend[0][0] - x, y: banner.y + bend[0][1] - y, heading: heading + banner.heading })
/** On the run, `s` units along it: down its stripes, and then round the bend. */
export const along = (s: number, side = 0): Place => s <= runLength ? place(s, side) : onLawn(inGarden(s - runLength, side))

/** How far to the side Nine, and what follows the car's way to him, is at `d`. */
const ease = (k: number) => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t) }
export const ropeSide = (d: number) => finish.nine + (finish.lane - finish.nine) * ease((d - finish.car + finish.rope) / (finish.rope - 20))
/** Nine, and the spots from him to the car that waits in front of him: he is pulled along them. */
export const nineAt = () => inGarden(finish.car - finish.rope, finish.nine)
export const ropeWay = () => Array.from({ length: 13 }, (_, i) => inGarden(finish.car - finish.rope - 4 + i * 6, ropeSide(finish.car - finish.rope - 4 + i * 6)))

/** `seconds` past the banner: how far on the car is, and how far to the side. It goes round Nine on his left and pulls in ahead of him. */
export function drivesOut(seconds: number, side: number) {
  const where = (t: number) => {
    const d = finish.car * (1 - (1 - Math.min(1, t / finish.out)) ** 1.54), by = side + (-46 - side) * ease(d / 330)
    return { d, side: by + (finish.lane - by) * ease((d - finish.car + 130) / 130) }
  }
  const now = where(seconds), before = where(Math.max(0, seconds - fixedStep))
  return { ...now, turned: now.d - before.d > .01 ? Math.atan2(now.side - before.side, now.d - before.d) : 0 }
}
/** How far past the banner the mower's front edge is by then, if it was `gap` units behind the car. It rolls on as fast as it came, and stops. */
export function rollsOut(seconds: number, gap: number) {
  const far = finish.car - finish.mower + gap
  return -gap + far * (1 - (1 - Math.min(1, seconds * 366 / (1.5 * far))) ** 1.5)
}

/** What lies along the gravel there, as in the Garden: x, y, half its length and which way it lies, and what it is. */
export const edging: [x: number, y: number, long: number, heading: number, what: 'log' | 'stones' | 'bricks' | 'stump' | 'stone'][] = [
  [1547, -1696, 55, 0, 'stones'], [1678, -1696, 55, 0, 'log'], [1794, -1655, 55, .07, 'bricks'], [1943, -1612, 55, .49, 'stones'], [2060, -1511, 55, .92, 'log'], [2125, -1369, 55, 1.36, 'bricks'],
  [2133, -1237, 55, 1.57, 'log'], [2133, -1106, 55, 1.57, 'stones'], [2172, -1010, 55, 1.63, 'log'], [1779, -1434, 28, .07, 'log'], [1838, -1417, 15, .49, 'stone'], [1876, -1387, 15, .84, 'stump'],
  [1901, -1346, 15, 1.2, 'stone'], [1911, -1259, 55, 1.57, 'log'], [1911, -1128, 55, 1.57, 'bricks'], [1870, -1639, 13, 0, 'stump'], [2006, -1565, 13, 0, 'stump'], [2099, -1441, 13, 0, 'stump'],
  [2130, -1026, 13, 0, 'stump'], [2012, -1598, 13, 0, 'stone'], [2117, -1468, 13, 0, 'stone'], [2159, -1171, 13, 0, 'stump'], [1842, -1384, 13, 0, 'stump'], [1868, -1354, 13, 0, 'stone'],
  [1883, -1317, 13, 0, 'stump'], [1885, -1193, 13, 0, 'stump'], [2155, -1300, 9, 0, 'stone'],
]
/** The bees' hive beside it, on its post. */
export const hive = { x: 2248, y: -1327, high: 163 }
