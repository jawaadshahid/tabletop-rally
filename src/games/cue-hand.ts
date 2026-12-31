// The hand the cue rests on, for the campaign's pool table: an open bridge. The heel of the hand and the fingertips are down on the
// cloth, the knuckles are up, and the thumb is pressed up against the first knuckle, so that the cue runs in the groove between them.
// It is made here, not modelled, in the frame of the hand it stands in for (cue_bridge in art/games/build_games_things.py): metres,
// x along the cue towards the ball, y to the left of it, z up, and the same wrist, so that the same sleeve fits.
import { Mesh } from 'playcanvas'
import type { GraphicsDevice } from 'playcanvas'

type Spot = [x: number, y: number, z: number]
const skin = '#c58c6a', knuckle = '#b7775a', tip = '#cf9478', nail = '#ecc9b6', crease = '#a96f53'
const wrist: Spot = [-.128, .064, .032]
/** Each finger from its knuckle to its tip, and how thick it is at the knuckle. */
const fingers: [Spot[], number][] = [
  [[[-.006, .017, .036], [.027, .015, .034], [.050, .014, .022], [.066, .013, .009]], .0098],
  [[[.000, .037, .039], [.036, .042, .035], [.061, .046, .022], [.079, .049, .009]], .0101],
  [[[-.005, .057, .036], [.030, .066, .031], [.052, .073, .020], [.068, .078, .008]], .0095],
  [[[-.013, .074, .030], [.013, .086, .025], [.031, .095, .016], [.045, .100, .007]], .0084],
]
const thumb: Spot[] = [[-.062, .004, .020], [-.038, -.010, .030], [-.014, -.017, .043], [.006, -.017, .050]]

export function bridgeHandMesh(device: GraphicsDevice) {
  const spots: number[] = [], normals: number[] = [], colours: number[] = [], indices: number[] = []
  // The colours of a mesh are taken as light, not as paint: so each is turned from the one into the other.
  const paint = (hex: string) => [1, 3, 5].map(i => Math.round(255 * (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2))
  const mixed = (a: string, b: string, by: number) => paint(a).map((v, k) => Math.round(v + (paint(b)[k] - v) * by))
  // Blender's x, y, z are the file's x, z, -y.
  const add = (p: Spot, n: Spot, colour: number[]) => { spots.push(p[0], p[2], -p[1]); normals.push(n[0], n[2], -n[1]); colours.push(...colour, 255); return spots.length / 3 - 1 }
  const minus = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: Spot, b: Spot): Spot => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const unit = (a: Spot): Spot => { const long = Math.hypot(...a) || 1; return [a[0] / long, a[1] / long, a[2] / long] }
  /** A round length through `points`, `radii` thick, `flat` times as high as it is wide, closed and rounded at both ends. */
  function hose(points: Spot[], radii: number[], tones: number[][], sides = 12, flat = 1) {
    const rings: number[][] = [], n = points.length
    // A smooth run through the joints, so that a finger bends and does not fold.
    const smooth: Spot[] = [], wide: number[] = [], toned: number[][] = [], cuts = 4
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < cuts; k++) {
      const t = k / cuts, [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(n - 1, i + 2)]]
      smooth.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)) as Spot)
      wide.push(radii[i] + (radii[i + 1] - radii[i]) * t)
      toned.push(tones[i].map((v, j) => Math.round(v + (tones[i + 1][j] - v) * t)))
    }
    smooth.push(points[n - 1]); wide.push(radii[n - 1]); toned.push(tones[n - 1])
    // Rounded off: two more rings each end, drawing in.
    const ahead = (i: number) => unit(minus(smooth[Math.min(smooth.length - 1, i + 1)], smooth[Math.max(0, i - 1)]))
    const first = ahead(0), last = ahead(smooth.length - 1), r0 = wide[0], r1 = wide[wide.length - 1], t0 = toned[0], t1 = toned[toned.length - 1]
    const path = [...[[.9, .38], [.5, .82]].map(([back, by]) => [[0, 1, 2].map(j => smooth[0][j] - first[j] * r0 * back) as Spot, r0 * by, t0] as const), ...smooth.map((p, i) => [p, wide[i], toned[i]] as const),
      ...[[.5, .82], [.9, .38]].map(([on, by]) => [[0, 1, 2].map(j => smooth[smooth.length - 1][j] + last[j] * r1 * on) as Spot, r1 * by, t1] as const)]
    let side: Spot | undefined
    path.forEach(([p, r, tone], i) => {
      const way = unit(minus(path[Math.min(path.length - 1, i + 1)][0], path[Math.max(0, i - 1)][0]))
      side ??= Math.abs(way[2]) < .9 ? cross(way, [0, 0, 1]) : cross(way, [0, 1, 0])
      const along = side[0] * way[0] + side[1] * way[1] + side[2] * way[2]
      side = unit([side[0] - way[0] * along, side[1] - way[1] * along, side[2] - way[2] * along])
      const up = cross(side, way), s = side
      rings.push(Array.from({ length: sides }, (_, k) => {
        const a = k * 2 * Math.PI / sides, c = Math.cos(a), sn = Math.sin(a)
        return add([0, 1, 2].map(j => p[j] + (s[j] * c + up[j] * sn * flat) * r) as Spot, unit([0, 1, 2].map(j => s[j] * c * flat + up[j] * sn) as Spot), tone)
      }))
    })
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) { const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][(k + 1) % sides], d = rings[i + 1][k]; indices.push(a, c, b, a, d, c) }
    for (const [ring, turn] of [[rings[0], false], [rings[rings.length - 1], true]] as const) for (let k = 1; k < sides - 1; k++) indices.push(ring[0], ring[turn ? k + 1 : k], ring[turn ? k : k + 1])
  }
  /** A ball pressed to `size`, for a knuckle or a nail, lying along `way`. */
  function lump(at: Spot, size: Spot, colour: number[], way: Spot = [1, 0, 0]) {
    const x = unit(way), y = unit(cross([0, 0, 1], x)), z = cross(x, y), rows = 6, cols = 10, start = spots.length / 3
    for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) {
      const lat = Math.PI * (r / rows - .5), lon = 2 * Math.PI * c / cols, l: Spot = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
      add([0, 1, 2].map(j => at[j] + x[j] * l[0] * size[0] + y[j] * l[1] * size[1] + z[j] * l[2] * size[2]) as Spot, unit([0, 1, 2].map(j => x[j] * l[0] / size[0] + y[j] * l[1] / size[1] + z[j] * l[2] / size[2]) as Spot), colour)
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = start + r * cols + c, b = start + r * cols + (c + 1) % cols, d = a + cols, e = b + cols; indices.push(a, b, e, a, e, d) }
  }
  const s = paint(skin), k = paint(knuckle), t = paint(tip)
  for (const [joints, r] of [...fingers, [thumb, .0112] as [Spot[], number]]) {
    const isThumb = joints === thumb
    hose(joints, [r, r * .95, r * .9, r * .82], [isThumb ? s : k, mixed(skin, crease, .35), s, t], 12)
    // The nail, on the back of the last joint.
    const [a, b] = joints.slice(-2), way = unit(minus(b, a)), up = unit(cross(cross(way, [0, 0, 1]), way)), lift = up[2] < 0 ? -1 : 1
    lump([0, 1, 2].map(j => a[j] + (b[j] - a[j]) * .78 + up[j] * lift * r * .66) as Spot, [r * .62, r * .52, r * .2], paint(nail), way)
    if (!isThumb) lump([joints[0][0] - .002, joints[0][1], joints[0][2] + r * .25], [r * 1.25, r * 1.1, r * .9], k)
  }
  // The back of the hand, rising from the wrist to the knuckles; the ball of the thumb; and the wrist, up into the sleeve.
  hose([[-.092, .042, .020], [-.064, .041, .025], [-.036, .042, .031], [-.010, .044, .034], [.000, .045, .031]], [.030, .035, .040, .041, .036], [s, s, s, mixed(skin, knuckle, .5), k], 16, .44)
  lump([-.056, .010, .018], [.030, .019, .015], s, [.8, -.45, .2])
  lump([-.074, .058, .014], [.026, .016, .012], s)
  hose([[-.074, .046, .020], [-.105, .056, .026], wrist, [wrist[0] - .03, wrist[1] + .014, wrist[2] + .012]], [.033, .030, .027, .027], [s, s, s, s], 14, .7)
  const mesh = new Mesh(device)
  mesh.setPositions(spots)
  mesh.setNormals(normals)
  mesh.setColors32(colours)
  mesh.setIndices(indices)
  mesh.update()
  return mesh
}
