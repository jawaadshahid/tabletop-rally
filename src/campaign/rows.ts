// What stands in a row where a car cannot cross on a road of an event's own: the same toys, tins, logs and books that line that room's
// race. Each is a box in the room's own model with one whole thing in it, given here; row-view.ts cuts it out and stands copies of it in
// a row, so that there is nothing more to download. This file says where each goes, with no drawing, so that a test can look.
import type { GarageCollider } from '../garage/garage-physics.ts'
import type { Paving } from './paving.ts'

type Spot3 = readonly [x: number, y: number, z: number]
/** A box round a thing in the room's model, in game units: its middle and its foot, how long, deep and high it is, which way its length lies,
 *  how big the copies are if not as big as the others, and the most triangles in one if that is not by its length. */
export type Piece = readonly [x: number, y: number, z: number, long: number, deep: number, high: number, turn: number, scale?: number, most?: number]
export type RowLook = {
  pieces: readonly Piece[]
  /** Which of the room's materials keep their picture. The rest are drawn in one go, in their colours alone. */
  pictures: readonly string[]
  /** What the room's own model is called, if not `room.` and something. */
  model?: string
  /** The ground that the things stand in, which is not cut out with them. */
  ground?: readonly string[]
  /** How big they are beside those in the race. A row of the race's stands in a box 30 deep. */
  scale: number
  /** How far off its shape in the race a thing may be to be lighter to draw, in units as it stands in the row, and about the most triangles
   *  that one 40 long is drawn in, a longer one having more (thin.ts). They keep a whole road's rows under 40,000. */
  slight: number
  most: number
}
const scale = .8

export const rowLooks: Record<string, RowLook> = {
  // Books, crayons, blocks, foam bars, a xylophone, a boat, a bolster, a duck.
  nursery: { pictures: ['timber', 'knit'], scale, slight: 2.6, most: 230, pieces: [
    [991.4, 1360.9, 0, 190, 30, 46, 0], [1187.5, 1360.9, 0, 190, 30, 26, 0], [-60.6, 85.3, 0, 76, 30, 46, 0.3805], [-1623.9, 1360.9, 0, 110, 30, 46, 0],
    [813.7, -1435, 0, 110, 30, 38, 3.1416], [1340.1, 1360.9, 0, 76, 30, 38, 0], [-448.7, 846.7, 0, 76, 30, 38, 3.1104], [-1231.6, 1360.9, 0, 110, 30, 32, 0],
    [1660.6, 1006.9, 0, 76, 30, 38, -1.5708], [-1292.1, 381.1, 0, 76, 30, 38, 2.2191], [-1406.1, 736.9, 0, 76, 30, 46, 1.8307], [757.9, -77.8, 0, 30, 30, 46, -2.3963],
    [1936.4, 963.3, 0, 50, 30, 46, -1.5708], [988, -1213.7, 0, 50, 30, 38, 3.1416], [-1657.7, 682.9, 0, 110, 30, 32, 3.1416], [-1640.2, 1108, 0, 76, 30, 32, 3.1416],
    [1090.6, -196.7, 0, 110, 30, 32, -3.0285], [-1345.4, -453.2, 0, 30, 30, 46, 0.7872], [-1360.9, -496.1, 0, 30, 30, 32, 1.5442], [74.6, 202.6, 0, 30, 30, 46, 1.156],
    [944.4, -1215.7, 0, 26, 26, 28, 3.1416], [846.4, -1215.7, 0, 26, 26, 28, 3.1416], [781, -1215.7, 0, 26, 26, 34, 3.1416], [-1417, 571.4, 0, 26, 26, 28, 2.2095],
    [86.7, 239.7, 0, 30, 30, 26, 1.3628], [104.3, -415.7, 0, 26, 26, 24, -3.1122], [1927.2, 908.8, 0, 26, 26, 34, -1.5708], [737.4, -1433, 0, 26, 26, 28, 3.1416],
  ] },
  // Towels, sponges, tissues, a whale, nail polish, bottles, a crab, an octopus.
  bathroom: { pictures: ['terry', 'sponge'], scale, slight: 3, most: 145, pieces: [
    [1362.9, 699.9, 0, 84, 26, 44, -1.57], [196.9, 972.4, 0, 84, 26, 34, -3.12], [1362.9, 569, 0, 84, 26, 22, -1.57], [1362.9, 438.2, 0, 84, 26, 44, -1.57],
    [-635.3, -113.9, 0, 84, 26, 44, 1.57], [805.8, -571.9, 0, 84, 26, 34, 0], [1580.2, 634.5, 0, 84, 26, 34, -1.57], [1195.5, -424.4, 0, 84, 26, 44, 1.09],
    [-462.9, -48.8, 0, 84, 26, 22, -1.57], [1427.7, 1231, 0, 84, 26, 34, -0.65], [-871.6, 453.1, 0, 84, 26, 34, 1.57], [-1204.8, 844.4, 0, 84, 26, 34, 3.14],
    [699, 830.4, 0, 84, 26, 34, -2.15], [-1008.6, 844.4, 0, 30, 26, 44, 3.14], [1580.2, 503.6, 0, 84, 26, 28, -1.57], [-654.3, 322.3, 0, 84, 26, 34, 1.57],
    [1362.9, -782.9, 0, 56, 26, 28, -1.57], [1250.2, 1081.9, 0, 30, 26, 34, -0.33], [1286.2, 1065.2, 0, 30, 26, 44, -0.56], [1316.9, 1040, 0, 30, 26, 28, -0.8],
    [1355.8, 972.7, 0, 30, 26, 34, -1.28], [1362.3, 933.6, 0, 30, 26, 44, -1.51], [1362.9, 765.3, 0, 30, 26, 34, -1.57], [871.3, -571.9, 0, 30, 26, 44, 0],
    [1390.2, -1186.8, 479.6, 30, 26, 28, -1.62], [-1139.4, 844.4, 0, 30, 26, 22, 3.14], [1580.2, 830.7, 0, 30, 26, 44, -1.57], [1580.2, 699.9, 0, 30, 26, 22, -1.57],
    [1580.2, 438.2, 0, 30, 26, 22, -1.57], [1109.4, -1133.2, 0, 30, 26, 28, 3.14], [827.6, -354.6, 0, 30, 26, 34, 0], [1471.7, -1395, 479.6, 30, 26, 22, -2.76],
    [-1052.2, 627.1, 0, 30, 26, 28, 3.14], [763.1, 1044.1, 0, 30, 26, 28, -0.12], [-973, -626.1, 0, 22, 22, 34, 0], [-1221.2, 1361.9, 0, 22, 22, 34, 0],
    [1133.8, 1346.7, 0, 22, 22, 34, 0], [1607.2, 242, 0, 22, 22, 28, 0],
  ] },
  // Packets, tins, bread, fruit, eggs, rolled cloths, blocks.
  kitchen: { pictures: ['print', 'food', 'cloth'], scale, slight: 1.9, most: 400, pieces: [
    [1161.5, -1281.2, 490.5, 84, 28, 46, -0.04], [1624.3, -1281.4, 490.5, 110, 28, 38, 0], [804.2, 1175.8, 0, 110, 28, 26, 3.09], [-636.9, 26.6, 0, 110, 28, 38, 0],
    [-215.8, -845.1, 0, 110, 28, 46, -0.05], [1753.3, -425.4, 0, 110, 28, 38, 1.2], [-631.7, -10.2, 403.6, 110, 28, 26, 3.14], [-973.9, 26.6, 403.6, 110, 28, 26, 0],
    [-712.2, 26.6, 403.6, 110, 28, 32, 0], [-1482.7, 1034.9, 0, 110, 28, 32, 3.14], [-1314.3, 760.8, 0, 110, 28, 46, -1.24], [-1301.9, 246.4, 0, 110, 28, 46, -1.57],
    [-927.1, -221.5, 0, 110, 28, 38, 1.57], [140.1, -571.6, 0.3, 110, 28, 32, 0], [1474.4, 26.6, 5.9, 110, 28, 26, 3.14], [-952.1, 245.9, 403.6, 110, 28, 46, 0],
    [-1301.9, 115.5, 0, 110, 28, 26, -1.57], [-453, -64.9, 0, 110, 28, 26, -1.57], [2150.5, -256.2, 490.5, 56, 28, 46, 1.57], [-1256.4, 1253.4, 0, 56, 28, 26, 3.07],
    [-197.8, 960.7, 0, 56, 28, 26, -2.64], [-2180.6, -169.4, 490.5, 56, 28, 26, -1.57], [-988.6, -326.3, 0, 56, 28, 46, 0], [717, 1179.9, 0, 56, 28, 38, 3.09],
    [-595.1, 894.9, 0, 30, 28, 38, -2.67], [-1521.2, 660.7, 0, 30, 28, 46, -1.57], [-461.2, 19, 0, 30, 28, 46, -0.77], [835.4, 950.3, 6.9, 30, 28, 38, 2.69],
    [-1262.9, 1033.4, 0, 30, 28, 26, 2.96], [-1732.5, 1003.9, 0, 30, 28, 38, -1.62], [-1732.4, 965.6, 0, 30, 28, 32, -1.57], [-933.5, -316.7, 0, 30, 28, 26, 0.86],
    [1512.8, -378.7, 0, 30, 28, 46, 0.27], [1549, -345.8, 0, 30, 28, 26, 1.2], [-1942.6, 314.1, 490.5, 30, 28, 46, -2.85],
  ] },
  // Logs, bricks, stones, stumps, flowerpots.
  garden: { pictures: ['bark', 'rock', 'brick', 'clay', 'sawn'], scale, slight: 1.5, most: 250, pieces: [
    [2060.4, 1495.1, 43.6, 110, 30, 26, 1.98], [1871.3, 1683.2, 43.6, 110, 30, 32, 2.81], [1727.9, 1701.2, 43.6, 110, 30, 46, 3.14], [1466.3, 1701.2, 43.6, 110, 30, 38, 3.14],
    [1204.8, 1701.2, 43.6, 110, 30, 46, 3.14], [594.5, 1701.2, 0, 110, 30, 46, 3.14], [-190.1, 1701.2, 0, 110, 30, 38, 3.14], [-320.9, 1701.2, 0, 110, 30, 32, 3.14],
    [-1018.4, 1661.2, 0, 110, 30, 26, 3.14], [-1149.1, 1661.2, 0, 110, 30, 38, 3.14], [422.6, 354.1, 0, 110, 30, 26, 0.56], [614.6, 568.3, 0, 110, 30, 32, 0.97],
    [650.7, 690.8, 0, 56, 30, 26, 0.9], [-974.1, 256.2, 0, 110, 30, 32, 2.43], [1394.2, -1655.7, 0, 56, 30, 32, 0], [674.9, 656, 0, 56, 30, 46, 0.95],
    [-1824.1, 1144.2, 0, 56, 30, 38, -1.57], [953.6, 767.8, 0, 30, 30, 46, -0.13], [250.8, 669.5, 0, 30, 30, 46, 0.8], [1076, 681.8, 0, 30, 30, 32, -1.09],
    [1767.7, -1695.7, 0, 30, 30, 32, 0.02], [-1804.5, 1094.4, 0, 30, 30, 32, -0.01], [2151.7, 206.7, 0, 110, 30, 32, 1.57], [594.5, 1385.4, 0, 110, 30, 46, 3.14],
    [-822.2, 1345.4, 0, 110, 30, 32, 3.14], [-260, 1167.3, 0, 110, 30, 46, -0.16], [2151.7, 315.9, 0, 56, 30, 26, 1.57],
  ] },
  // What has come off the shelves: tins, milk, juice, yoghurt, cheese, eggs, fruit.
  supermarket: { pictures: ['label'], scale, slight: 2.2, most: 46, pieces: [
    [1740, -714.3, 234.9, 40.1, 40.1, 39.3, 0.4189, 0.583, 84], [112, -1540, 163.5, 49.3, 49.3, 115.6, 3.0892, 0.261], [663.9, -1679.2, 163.5, 41, 41, 107.4, 0.0524, 0.262], [662.7, -1609.3, 359.7, 34.8, 33.2, 31.1, 0.6283, 0.708],
    [50.5, -1724.4, 534.1, 34.9, 33.2, 31.1, 0, 0.708], [2321.7, 457.8, 303, 38.6, 38.6, 51.8, 0.576, 0.476], [1298.1, -1652, 359.7, 71.5, 36.7, 14.8, 0.0524, 0.688], [1534.5, -1613.5, 359.7, 82.4, 42.2, 28.4, 3.0892, 0.536],
    [-2057.6, -1024.8, 279.5, 39.7, 39.7, 26.9, 0.2618, 0.589], [-2059.1, -507.3, 279.2, 41.9, 32.5, 17.6, 2.9322, 0.732], [-2146.6, -249.7, 317.1, 37.2, 37.2, 25.3, 1.5184, 0.619], [-2104.6, 792.4, 300.5, 40.3, 40, 23.3, 0.3665, 0.661],
    [-2231.8, -247.3, 426.5, 51.9, 35.5, 14.5, 0.733, 0.745],
  ] },
  // What the day's visitors have brought and the sea has left: buckets, balls, bottles, shells, rocks, urchins.
  beach: { ground: ['sand', 'packed', 'terry', 'chalk', 'drawn', 'pool'], pictures: ['rock', 'pages'], scale, slight: 1.5, most: 250, pieces: [
    [-1495.9, 171.3, -3.4, 31.1, 27.5, 22.7, 0.8378, 0.74], [-1731.7, 499.1, 0.1, 24, 14.9, 8.1, 1.4137, 1.062], [-536, -1550.2, 4.9, 80.7, 24, 23.5, 0, 0.59], [109, -767.1, 0, 116.1, 113.8, 85.9, 2.1468, 0.204],
    [735.7, -479.6, 4.2, 34.8, 34.8, 25.2, 2.1468, 0.622], [146.3, 607.5, -1, 29, 18.1, 12.5, 2.8798, 1.026], [1288.2, 1228.4, -9.6, 90.6, 90.3, 39.5, 1.5708, 0.296], [1536.6, 559.2, 22.4, 19, 18.8, 6.1, 2.9845, 1.294],
    [1630.3, 1127.7, 20.8, 20.6, 20.1, 6, 0.1047, 1.229],
  ] },
  // Traffic cones, dumbbells, a carton, a tub, a wedge, a jerry can.
  garage: { model: 'Garage', pictures: ['Cardboard'], scale, slight: 1.3, most: 220, pieces: [
    [-1730.4, -1465, 338.2, 186, 98, 74.7, 3.0892, 0.208], [-1535.3, -1461.7, 337.9, 52.3, 52.1, 61.1, 1.5184, 0.382], [1545.1, -272.5, 0, 110.8, 110.8, 178.3, 3.0892, 0.183], [-555.9, 566.8, 0, 110.9, 50.9, 35.6, 1.4137, 0.399],
    [-327, 419.6, 0, 110.9, 50.9, 35.6, 1.7279, 0.399], [763, 343.4, 0, 119.8, 87.2, 42.1, 1.5708, 0.306], [-1616.5, 133.3, -2.2, 187.9, 121.3, 186.5, 1.2043, 0.155],
  ] },
}

/** A number from 0 to 1 that is always the same for the same `i`. */
const chance = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
/** Where a thing stands: which, where its middle is, which way its length lies, and how big it is. */
export type Stood = { piece: number; x: number; y: number; z: number; heading: number; scale: number }

/** How much room there is from a place to the nearest of `lines`, `nx, ny` being the way to look. */
function behind(lines: readonly (readonly Spot3[])[]) {
  const walls = lines.flatMap(line => line.slice(1).map((to, i) => [line[i], to] as const)).filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > .01)
  return (x: number, y: number, z: number, nx: number, ny: number) => walls.reduce((found, [a, b]) => {
    if (Math.abs(a[0] - x) > 90 || Math.abs(a[1] - y) > 90 || Math.abs(a[2] - z) > 20) return found
    const vx = b[0] - a[0], vy = b[1] - a[1], over = nx * vy - ny * vx
    if (Math.abs(over) < 1e-9) return found
    const t = ((a[0] - x) * vy - (a[1] - y) * vx) / over, u = ((a[0] - x) * ny - (a[1] - y) * nx) / over
    return t > 1 && u >= 0 && u <= 1 ? Math.min(found, t) : found
  }, Infinity)
}
/** The middle of an edge line, which has two sides. */
export const middles = (lines: readonly { a: readonly Spot3[]; b: readonly Spot3[] }[]) => lines.map(({ a, b }) => a.map((left, i): Spot3 => [(left[0] + b[i][0]) / 2, (left[1] + b[i][1]) / 2, left[2]]))

/** How far between one and the next, the most that a straight thing may stand off a bend, and the least room there is behind the face of a row: its collider. */
const gap = 2.5, off = 3, least = 10
/** How deep and how high the things in a row are, near enough, and the longest that one collider of a row is. */
const deep = 22, tall = 22, longest = 160
/** An edge with each of its points once: in a tight bend the inside edge waits at its corner while the road goes round. */
function once(face: readonly Spot3[], back: readonly Spot3[]) {
  const line: Spot3[] = [], far: Spot3[] = []
  face.forEach((at, i) => { const was = line.at(-1); if (!was || Math.hypot(at[0] - was[0], at[1] - was[1]) > .01) { line.push(at); far.push(back[i]) } })
  return { line, far }
}
/** The colliders of a layout, with those of its rows made again to be what is drawn there. The layout's own are boxes as long as the middle
 *  of the road is, which leaves holes between them on the outside of a bend. These follow the edge itself: their near side is where a row
 *  begins, they are as deep and as high as what stands in it, and none reaches another part of the road. `kerbs` and `lines` are the
 *  road's as paving.ts reads them. */
export function solidRows(colliders: readonly GarageCollider[], { kerbs, lines }: Pick<Paving, 'kerbs' | 'lines'>): GarageCollider[] {
  const room = behind([...kerbs.map(({ a }) => a), ...middles(lines)]), made: GarageCollider[] = []
  const half = (a: Spot3, b: Spot3) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]] as const
  const pieces = kerbs.flatMap(({ a, b }) => a.slice(1).map((to, i) => ({ from: half(a[i], b[i]), to: half(to, b[i + 1]), thick: Math.hypot(b[i][0] - a[i][0], b[i][1] - a[i][1]) / 2 })))
  /** Is a box a length of a row: is its middle on the middle of it, and is it as thick? */
  const inRow = ({ name, x, y, z0, halfY }: GarageCollider) => name === 'Edge block' && pieces.some(({ from: [ax, ay, az], to: [bx, by, bz], thick }) => {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(ax + dx * t - x, ay + dy * t - y) < 4 && Math.abs(az + (bz - az) * t - z0 - 2) < 12 && Math.abs(halfY - thick) < 2
  })
  for (const { a, b } of kerbs) {
    const { line, far } = once(a, b)
    const spans: { from: Spot3; to: Spot3; side: number; thick: number }[] = []
    for (let i = 1; i < line.length; i++) {
      const from = line[i - 1], to = line[i], long = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / long, uy = (to[1] - from[1]) / long
      const side = (far[i][0] - to[0] + far[i - 1][0] - from[0]) * -uy + (far[i][1] - to[1] + far[i - 1][1] - from[1]) * ux < 0 ? -1 : 1
      const space = Math.min(...[.1, .5, .9].map(t => room(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2], -uy * side, ux * side))), thick = Math.max(least, Math.min(deep, space - 1))
      // A straight stretch is one box.
      const was = spans.at(-1)
      if (was && was.side === side && Math.abs(was.thick - thick) < .5 && Math.abs(was.from[2] - to[2]) < 1) {
        const l = Math.hypot(to[0] - was.from[0], to[1] - was.from[1])
        if (l < longest && Math.abs((from[0] - was.from[0]) * (to[1] - was.from[1]) - (from[1] - was.from[1]) * (to[0] - was.from[0])) / l < .2) { was.to = to; continue }
      }
      spans.push({ from, to, side, thick })
    }
    const way = ({ from, to }: typeof spans[number]) => Math.atan2(to[1] - from[1], to[0] - from[0])
    spans.forEach((span, i) => {
      const { from, to, side, thick } = span, heading = way(span), ux = Math.cos(heading), uy = Math.sin(heading)
      /** Where the row bends round the road, a box goes on behind the next one, or there would be a wedge between their backs. */
      const on = (next: typeof span | undefined, sign: number) => { if (!next) return 0; const turn = (way(next) - heading) * sign * side, bend = Math.atan2(Math.sin(turn), Math.cos(turn)); return bend < 0 ? thick * Math.tan(Math.min(1, -bend) / 2) : 0 }
      const before = on(spans[i - 1], -1), after = on(spans[i + 1], 1), long = Math.hypot(to[0] - from[0], to[1] - from[1]) + before + after, shift = (after - before) / 2
      made.push({ name: 'Edge block', x: (from[0] + to[0]) / 2 + ux * shift - uy * side * thick / 2, y: (from[1] + to[1]) / 2 + uy * shift + ux * side * thick / 2, z0: Math.min(from[2], to[2]) - 2, z1: Math.max(from[2], to[2]) + tall, halfX: long / 2, halfY: thick / 2, heading })
    })
  }
  return [...colliders.filter(box => !inRow(box)), ...made]
}

/** Stands things along the rows of a road, `sizes` of them to choose from. `face` is where a row's collider begins, which is where a car
 *  stops: the near side of every thing is on it. `back` is on its far side. `others` are lines that nothing may stick out over. */
export function standRows(rows: readonly { face: readonly Spot3[]; back: readonly Spot3[] }[], sizes: readonly { long: number; deep: number; turn: number }[], others: readonly (readonly Spot3[])[] = []): Stood[] {
  const stood: Stood[] = [], short = sizes.reduce((best, size, i) => size.long < sizes[best].long ? i : best, 0)
  const room = behind([...rows.map(({ face }) => face), ...others])
  /** Those that go round the tightest bend as well as the shortest does. */
  const small = [...sizes.keys()].filter(i => sizes[i].long < Math.max(sizes[short].long * 1.15, 25))
  const lately: number[] = []
  let count = 0
  for (const { face, back } of rows) {
    const { line, far: behind } = once(face, back)
    if (line.length < 2) continue
    const far = [0]
    for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
    const end = far.at(-1)!
    const at = (s: number) => {
      let i = 1
      while (i < line.length - 1 && far[i] < s) i++
      const t = (s - far[i - 1]) / (far[i] - far[i - 1]), a = line[i - 1], b = line[i]
      return { i, x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t }
    }
    /** Does a thing this long lie along the row from `s`, near enough? */
    const lies = (s: number, long: number) => {
      if (s + long > end + off) return false
      const a = at(s), b = at(s + long), l = Math.hypot(b.x - a.x, b.y - a.y)
      if (l < long * .9) return false
      for (let k = a.i; k < b.i; k++) if (Math.abs((line[k][0] - a.x) * (b.y - a.y) - (line[k][1] - a.y) * (b.x - a.x)) / l > off) return false
      return true
    }
    /** How far a straight thing from `a` to `b` would stand out into the road, where the row bends round that. */
    const sag = (a: ReturnType<typeof at>, b: ReturnType<typeof at>, nx: number, ny: number) => { let most = 0; for (let k = a.i; k < b.i; k++) most = Math.max(most, (line[k][0] - a.x) * nx + (line[k][1] - a.y) * ny); return most }
    const choose = (s: number) => {
      // Any of them that lies along the bend here, but none that has just been; and if there is none, any of the short ones but the last.
      const from = Math.floor(chance(count++) * sizes.length)
      for (let k = 0; k < sizes.length; k++) { const i = (from + k) % sizes.length; if (!lately.includes(i) && lies(s, sizes[i].long)) { lately.push(i); if (lately.length > sizes.length / 2) lately.shift(); return i } }
      const last = lately.at(-1), ones = small.filter(i => i !== last), i = ones.length ? ones[from % ones.length] : short
      lately.push(i)
      if (lately.length > sizes.length / 2) lately.shift()
      return i
    }
    const list: number[] = []
    let s = 0
    while (s + sizes[short].long <= end + off) { const i = choose(s); list.push(i); s += sizes[i].long + gap }
    if (!list.length) continue
    // What is left over at the end goes between them.
    const spare = Math.max(0, end - (s - gap)) / list.length
    s = spare / 2
    for (const piece of list) {
      const { long, deep, turn } = sizes[piece], a = at(s), b = at(Math.min(end, s + long)), l = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / l, uy = (b.y - a.y) / l
      s += long + gap + spare
      const middle = at(Math.min(end, s - spare - gap - long / 2)), away = behind[middle.i], side = (away[0] - line[middle.i][0]) * -uy + (away[1] - line[middle.i][1]) * ux < 0 ? -1 : 1, nx = -uy * side, ny = ux * side
      const space = Math.max(least, room(middle.x, middle.y, middle.z, nx, ny)), small = Math.max(.5, Math.min(1, space / deep)), out = Math.min(space, deep * small) / 2 + sag(a, b, nx, ny)
      const x = (a.x + b.x) / 2 + nx * out, y = (a.y + b.y) / 2 + ny * out
      // Two rows that meet, as on the inside of a hairpin: one thing on the corner is enough.
      if (stood.some(other => Math.hypot(other.x - x, other.y - y) < (Math.min(long, deep) + Math.min(sizes[other.piece].long, sizes[other.piece].deep)) * .3 && Math.abs(other.z - a.z) < 20)) continue
      // It is turned the way it lies in the race, or the title of a book would be upside down.
      const heading = Math.atan2(uy, ux)
      stood.push({ piece, x, y, z: Math.min(a.z, b.z), heading: Math.cos(heading - turn) < 0 ? heading + Math.PI : heading, scale: small })
    }
  }
  return stood
}
