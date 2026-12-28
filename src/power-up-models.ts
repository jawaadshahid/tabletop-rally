// The toys that stand for the power-ups (power-ups.ts), one for each: a dripping jerry can, a battery, a tyre in goo, a parachute and a jet pack.
// Made here from a few shapes, so there is nothing to download. Nothing in a room lights them: their shading is painted on, lighter
// where they face up, so that they look the same on every track. The camera looks down steeply, so each leans to show its best side.
import type { PowerUpKind } from './power-ups.ts'

type Colour = readonly [r: number, g: number, b: number]
type Vec = readonly [x: number, y: number, z: number]
export type PowerUpModel = { positions: number[]; colours: number[]; indices: number[] }

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const plus = (a: Vec, b: Vec, by = 1): Vec => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: Vec): Vec => {
  const long = Math.hypot(...a) || 1
  return [a[0] / long, a[1] / long, a[2] / long]
}

/** Collects triangles. y is up, and the model leans back about x by `lean` radians. Sizes are in track units. */
function sculpture(lean: number) {
  const model: PowerUpModel = { positions: [], colours: [], indices: [] }
  const cos = Math.cos(lean), sin = Math.sin(lean)
  const leaning = ([x, y, z]: Vec): Vec => [x, y * cos - z * sin, y * sin + z * cos]
  function corner(p: Vec, normal: Vec, colour: Colour) {
    const n = leaning(unit(normal)), light = Math.min(1.12, .6 + .46 * Math.max(0, n[1]) + .07 * n[0])
    model.positions.push(...leaning(p))
    model.colours.push(...colour.map(c => Math.min(255, Math.round(c * light))), 255)
    return model.positions.length / 3 - 1
  }
  /** A flat piece with straight edges and no dents, facing `out`. */
  function flat(points: Vec[], out: Vec, colour: Colour) {
    const at = points.map(p => corner(p, out, colour))
    for (let i = 2; i < at.length; i++) model.indices.push(at[0], at[i - 1], at[i])
  }
  /** A dentless outline, seen from above, made solid from y0 up to y1, with its top edge cut back by `bevel`. */
  function slab(outline: [x: number, z: number][], y0: number, y1: number, bevel: number, colour: Colour) {
    const middle = [0, 1].map(k => outline.reduce((sum, p) => sum + p[k], 0) / outline.length), n = outline.length
    const inner = outline.map(([x, z]) => {
      const dx = x - middle[0], dz = z - middle[1], left = 1 - bevel / Math.hypot(dx, dz)
      return [middle[0] + dx * left, middle[1] + dz * left]
    })
    flat(inner.map(([x, z]) => [x, y1, z]), [0, 1, 0], colour)
    flat(outline.map(([x, z]) => [x, y0, z]), [0, -1, 0], colour)
    for (let i = 0; i < n; i++) {
      const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % n], [cx, cz] = inner[(i + 1) % n], [dx, dz] = inner[i]
      let out: Vec = [bz - az, 0, ax - bx]
      if (out[0] * (ax - middle[0]) + out[2] * (az - middle[1]) < 0) out = [-out[0], 0, -out[2]]
      out = unit(out)
      flat([[ax, y0, az], [bx, y0, bz], [bx, y1 - bevel, bz], [ax, y1 - bevel, az]], out, colour)
      flat([[ax, y1 - bevel, az], [bx, y1 - bevel, bz], [cx, y1, cz], [dx, y1, dz]], [out[0], 1, out[2]], colour)
    }
  }
  /** A profile of [out, along] turned about the line from `from` in the direction `axis`, `around` pieces round. */
  function turned(from: Vec, axis: Vec, profile: [out: number, along: number][], colour: (turn: number, step: number) => Colour, around = 20,
    swell: (turn: number, step: number) => number = () => 1) {
    const up = unit(axis), side = unit(cross(up, Math.abs(up[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), other = cross(up, side)
    const point = (i: number, step: number): Vec => {
      const a = i * 2 * Math.PI / around, out = profile[step][0] * swell(i % around, step)
      return plus(plus(plus(from, up, profile[step][1]), side, Math.cos(a) * out), other, Math.sin(a) * out)
    }
    for (let step = 0; step + 1 < profile.length; step++) {
      const [r0, h0] = profile[step], [r1, h1] = profile[step + 1], slope = h1 - h0, run = r0 - r1
      for (let i = 0; i < around; i++) {
        const normal = (k: number): Vec => {
          const a = k * 2 * Math.PI / around
          return plus(plus(plus([0, 0, 0], side, Math.cos(a) * slope), other, Math.sin(a) * slope), up, run)
        }
        const c = colour(i, step)
        const at = [corner(point(i, step), normal(i), c), corner(point(i + 1, step), normal(i + 1), c),
          corner(point(i + 1, step + 1), normal(i + 1), c), corner(point(i, step + 1), normal(i), c)]
        model.indices.push(at[0], at[1], at[2], at[0], at[2], at[3])
      }
    }
  }
  const rod = (a: Vec, b: Vec, thick: number, colour: Colour, around = 6) => {
    const way = minus(b, a), long = Math.sqrt(dot(way, way))
    turned(a, way, [[0, 0], [thick, 0], [thick, long], [0, long]], () => colour, around)
  }
  const ball = (at: Vec, [rx, long]: [number, number], axis: Vec, colour: Colour) =>
    turned(at, axis, Array.from({ length: 7 }, (_, i) => [Math.sin(i * Math.PI / 6) * rx, -Math.cos(i * Math.PI / 6) * long]), () => colour, 10)
  return { model, flat, slab, turned, rod, ball }
}

const oilBlack: Colour = [26, 18, 36], violet: Colour = [240, 226, 255], oil: Colour = [30, 20, 46]
function jerryCan() {
  const { model, slab, rod, ball, flat } = sculpture(.5)
  // On its back, its top away from the lean: a corner is cut off for the spout.
  slab([[-14, 17], [-15, 15], [-15, -12], [-12, -15], [3, -15], [15, -5], [15, 15], [14, 17]], -6, 6, 2, oilBlack)
  // The pressed cross every jerry can has.
  for (const way of [-1, 1]) {
    const [dx, dz] = [9 * way, 10], long = Math.hypot(dx, dz), [wx, wz] = [-dz / long * 1.7, dx / long * 1.7]
    slab([[-dx + wx, 3 - dz + wz], [dx + wx, 3 + dz + wz], [dx - wx, 3 + dz - wz], [-dx - wx, 3 - dz - wz]], 5, 7.2, .5, violet)
  }
  // Handle, spout and cap.
  rod([-11, 0, -14], [-11, 0, -21], 1.9, violet)
  rod([1, 0, -14], [1, 0, -21], 1.9, violet)
  rod([-12.5, 0, -21], [2.5, 0, -21], 2.2, violet)
  rod([8, 0, -9], [14, 0, -17], 4, oilBlack, 10)
  rod([13.4, 0, -16.2], [16, 0, -19.6], 4.8, violet, 10)
  // Oil running from it.
  ball([18.5, -1, -22], [3.6, 5], [.6, -.3, -.7], oil)
  ball([22, -3, -27], [2.4, 3.4], [.6, -.3, -.7], oil)
  flat([[17.6, 2.6, -23.4], [19.2, 2.8, -23.6], [18.4, 2.8, -21]], [0, 1, 0], violet)
  return model
}

const jacket: Colour = [44, 40, 52], gold: Colour = [255, 196, 30], metal: Colour = [226, 230, 238], spark: Colour = [255, 244, 120]
function battery() {
  const { model, turned, flat } = sculpture(.42)
  const profile: [number, number][] = [[0, -23], [9, -23], [10.5, -21.5], [10.5, 6], [10.5, 18], [9, 20], [4.4, 20], [4.4, 24], [0, 24]]
  const parts = [metal, metal, jacket, gold, gold, metal, metal, metal]
  turned([0, 0, 0], [0, 0, -1], profile, (_, step) => parts[step], 24)
  // A lightning bolt standing off its upper side, with a dark edge.
  const bolt = (grown: number, y: number, colour: Colour) => {
    const p = ([x, z]: [number, number]): Vec => [x * grown, y, 7 + (z - 7) * grown]
    flat([p([3.5, -5]), p([-6.5, 9]), p([-.5, 9])], [0, 1, 0], colour)
    flat([p([3.5, -5]), p([-.5, 9]), p([1.5, 5])], [0, 1, 0], colour)
    flat([p([1.5, 5]), p([7, 5]), p([-3.5, 19]), p([-.5, 9])], [0, 1, 0], colour)
  }
  bolt(1.22, 11, [20, 16, 26])
  bolt(1, 11.6, spark)
  return model
}

const rubber: Colour = [58, 58, 66], tread: Colour = [38, 38, 46], goo: Colour = [70, 240, 130], gooLight: Colour = [190, 255, 200]
function stickyTyre() {
  const { model, turned, ball, rod } = sculpture(.5)
  turned([0, 0, 0], [0, 1, 0], [[10, -7], [18, -7.5], [21, -5], [21, 5], [18, 7.5], [10, 7], [10, -7]], (i, step) => step === 2 && i % 2 ? tread : rubber, 28,
    (i, step) => (step === 2 || step === 3) && i % 2 ? 1.06 : 1)
  // The wheel: a rim and five spokes.
  turned([0, 0, 0], [0, 1, 0], [[10, -4], [10, 5.5], [8, 5.5], [8, -4]], () => metal, 24)
  for (let i = 0; i < 5; i++) rod([0, 2, 0], [Math.cos(i * 1.2566) * 8.6, 2, Math.sin(i * 1.2566) * 8.6], 1.6, metal)
  turned([0, 0, 0], [0, 1, 0], [[3.4, 0], [3.4, 4.5], [0, 4.5]], () => metal, 10)
  // Goo poured over it, with an uneven edge, running down outside in drips.
  const run = (i: number) => .5 + .3 * Math.sin(i * 1.35) + .2 * Math.sin(i * 2.9 + 1)
  turned([0, 0, 0], [0, 1, 0], [[11.5, 7.2], [13, 9.4], [17, 9.8], [21, 7.6], [23, 3]], () => goo, 28, (i, step) => step === 3 ? .9 + .13 * run(i) : step === 4 ? .86 + .18 * run(i) : 1)
  for (const [turn, long] of [[.3, 7], [1.5, 5], [2.4, 8], [3.9, 6], [5.1, 8]]) ball([Math.cos(turn) * 22, 3 - long / 2, Math.sin(turn) * 22], [2.8, long], [0, 1, 0], goo)
  for (const turn of [.8, 2.9, 4.6]) ball([Math.cos(turn) * 15.5, 9.8, Math.sin(turn) * 15.5], [2.2, .8], [0, 1, 0], gooLight)
  return model
}

const sky: Colour = [70, 150, 255], snow: Colour = [250, 252, 255], crate: Colour = [255, 150, 50], strap: Colour = [120, 62, 20]
function parachute() {
  const { model, turned, rod, slab } = sculpture(.72)
  // Eight panels, each three pieces round, hanging lowest at the seams between them.
  const dome: [number, number][] = [[24, 4], [22, 10], [17.5, 15], [10, 18.5], [0, 20]]
  turned([0, 0, 0], [0, 1, 0], dome, i => Math.floor(i / 3) % 2 ? snow : sky, 24, (i, step) => step === 0 && i % 3 ? .93 : 1)
  turned([0, 0, 0], [0, 1, 0], [[23.4, 4.4], [17, 14], [0, 18.8]], () => [40, 84, 160], 24)
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    rod([Math.cos(a) * 23.5, 4, Math.sin(a) * 23.5], [Math.cos(a) * 4, -9, Math.sin(a) * 4], .7, snow, 4)
  }
  slab([[-7, -7], [7, -7], [7, 7], [-7, 7]], -20, -9, 1.2, crate)
  slab([[-7.4, -1.6], [7.4, -1.6], [7.4, 1.6], [-7.4, 1.6]], -20.3, -8.6, .3, strap)
  return model
}

const flame: Colour = [255, 176, 40], hot: Colour = [255, 246, 190], red: Colour = [232, 58, 44]
function jetPack() {
  const { model, turned, slab, rod } = sculpture(.55)
  // Two white tanks with red noses, side by side on a dark frame, fire coming out below.
  for (const x of [-10.5, 10.5]) {
    const parts = [metal, metal, red, red, red]
    turned([x, 0, 0], [0, 0, -1], [[0, -11], [8, -11], [8.6, 9], [7.6, 14], [4.6, 18.5], [0, 20.5]], (_, step) => parts[step], 20)
    turned([x, 0, 0], [0, 0, -1], [[8.95, 1], [8.95, 4]], () => red, 20)
    turned([x, 0, 11], [0, 0, 1], [[4, 0], [7, 6], [5.6, 6], [0, 2]], () => jacket, 16)
    turned([x, 0, 15], [0, 0, 1], [[5.2, 0], [4.6, 5], [0, 16]], () => flame, 12, (i, step) => step === 1 && i % 2 ? 1.25 : 1)
    turned([x, 1.6, 15], [0, 0, 1], [[3.2, 0], [2.6, 4], [0, 10]], () => hot, 10)
  }
  slab([[-6, -8], [6, -8], [6, 8], [-6, 8]], -4, 5.5, 1.2, jacket)
  slab([[-3, -5], [3, -5], [3, 1], [-3, 1]], 5, 7, .6, red)
  for (const z of [-6, 6]) rod([-10, 3, z], [10, 3, z], 1.6, jacket)
  return model
}

export const powerUpModels: Record<PowerUpKind, () => PowerUpModel> = { slick: jerryCan, battery, sticky: stickyTyre, catch: parachute, jets: jetPack }
