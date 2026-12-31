// What stands in a row where a car cannot cross on a road of an event's own (road-view.ts): toys in the Nursery, toiletries in the
// Bathroom, tins in the shop. Each is a few plain shapes, as the shopping is (shopping.ts), and a whole road's worth of them is one
// mesh with its colours in its corners, so that some hundreds of them cost a phone one thing to draw and not hundreds.
import { Mesh } from 'playcanvas'
import type { GraphicsDevice } from 'playcanvas'

/** A shape of a thing: a colour (a number is one of the thing's own, counted on from its first), how long, high and wide in units, and
 *  where its foot is: along the row, up and across. A `lying` tube or cone has its axis along the row; a cone `down` stands on its point. */
type Part = { s: 'box' | 'ball' | 'tube' | 'cone'; c: number | string; size: [number, number, number]; at?: [number, number, number]; lying?: boolean; down?: boolean }
const cream = '#f6efe0', dark = '#35302c', steel = '#c9ced2'
/** Every kind of thing, about 20 to 30 units long. */
export const rowThings = {
  // The Nursery's: a lettered cube, a striped ball, rings on a peg, a drum, a spinning top, a duck, a book, a crayon and a brick.
  cube: [{ s: 'box', c: 0, size: [20, 20, 20] }, { s: 'box', c: cream, size: [13, .7, 13], at: [0, 20, 0] }, { s: 'box', c: 1, size: [7, .6, 7], at: [0, 20.6, 0] }],
  ball: [{ s: 'ball', c: 0, size: [21, 21, 21] }, { s: 'ball', c: 1, size: [21.6, 6, 21.6], at: [0, 7.5, 0] }],
  rings: [{ s: 'tube', c: 0, size: [21, 5, 21] }, { s: 'tube', c: 1, size: [18, 5, 18], at: [0, 5, 0] }, { s: 'tube', c: 2, size: [15, 5, 15], at: [0, 10, 0] }, { s: 'tube', c: 3, size: [12, 5, 12], at: [0, 15, 0] }, { s: 'ball', c: 4, size: [9, 9, 9], at: [0, 19, 0] }],
  drum: [{ s: 'tube', c: 0, size: [21, 15, 21] }, { s: 'tube', c: cream, size: [22.4, 2.4, 22.4] }, { s: 'tube', c: cream, size: [22.4, 2.4, 22.4], at: [0, 13, 0] }],
  top: [{ s: 'cone', c: 0, size: [21, 13, 21], down: true }, { s: 'tube', c: 1, size: [21, 3, 21], at: [0, 13, 0] }, { s: 'tube', c: cream, size: [3.4, 8, 3.4], at: [0, 16, 0] }, { s: 'ball', c: 2, size: [6.5, 6.5, 6.5], at: [0, 22, 0] }],
  duck: [{ s: 'ball', c: '#f2c84b', size: [23, 15, 17] }, { s: 'ball', c: '#f2c84b', size: [11.5, 11.5, 11.5], at: [6.5, 11, 0] }, { s: 'cone', c: '#e8843a', size: [6, 4.4, 4.4], at: [14, 14.4, 0], lying: true }, { s: 'ball', c: dark, size: [1.9, 1.9, 12.3], at: [9, 17.6, 0] }],
  book: [{ s: 'box', c: 0, size: [29, 1.1, 21] }, { s: 'box', c: cream, size: [27.4, 3.6, 19.6], at: [0, 1.1, .7] }, { s: 'box', c: 0, size: [29, 1.1, 21], at: [0, 4.7, 0] }, { s: 'box', c: cream, size: [17, .4, 5], at: [0, 5.8, -3] }],
  crayon: [{ s: 'tube', c: 0, size: [23, 9, 9], at: [-3, 0, 0], lying: true }, { s: 'cone', c: 0, size: [7, 7.4, 7.4], at: [12, .8, 0], lying: true }, { s: 'tube', c: dark, size: [2, 9.6, 9.6], at: [-9, -.3, 0], lying: true }, { s: 'tube', c: dark, size: [2, 9.6, 9.6], at: [4, -.3, 0], lying: true }],
  brick: [{ s: 'box', c: 0, size: [28, 11, 15] }, { s: 'tube', c: 0, size: [7, 2.4, 7], at: [-7, 11, 0] }, { s: 'tube', c: 0, size: [7, 2.4, 7], at: [7, 11, 0] }],
  // The Bathroom's: a bottle with its cap, a pot of cream, a bar of soap and a bath bomb.
  bottle: [{ s: 'tube', c: 0, size: [14, 22, 14] }, { s: 'cone', c: 0, size: [14, 5, 14], at: [0, 22, 0] }, { s: 'tube', c: cream, size: [6.4, 6, 6.4], at: [0, 24.6, 0] }],
  pot: [{ s: 'tube', c: cream, size: [19, 10, 19] }, { s: 'tube', c: 0, size: [20.4, 5, 20.4], at: [0, 10, 0] }],
  soap: [{ s: 'ball', c: 0, size: [26, 10, 17] }, { s: 'ball', c: cream, size: [13, 2, 7], at: [0, 8.6, 0] }],
  bomb: [{ s: 'ball', c: 0, size: [19, 19, 19] }, { s: 'ball', c: 1, size: [19.4, 19.4, 5], at: [0, -.2, 0] }],
  // The Kitchen's and the shop's: a tin with its label, a packet, a carton with a ridge, a jar, an orange and an apple.
  tin: [{ s: 'tube', c: steel, size: [18, 23, 18] }, { s: 'tube', c: 0, size: [18.6, 15, 18.6], at: [0, 4, 0] }, { s: 'tube', c: cream, size: [18.9, 4, 18.9], at: [0, 9.5, 0] }],
  packet: [{ s: 'box', c: 0, size: [22, 27, 9] }, { s: 'box', c: cream, size: [14, 9, 9.6], at: [0, 12, 0] }],
  carton: [{ s: 'box', c: cream, size: [15, 22, 15] }, { s: 'box', c: 0, size: [15.6, 9, 15.6], at: [0, 5, 0] }, { s: 'box', c: cream, size: [15, 5, 2.4], at: [0, 22, 0] }],
  jar: [{ s: 'tube', c: 0, size: [16, 18, 16] }, { s: 'tube', c: cream, size: [16.5, 7, 16.5], at: [0, 5, 0] }, { s: 'tube', c: steel, size: [17, 3.4, 17], at: [0, 18, 0] }],
  fruit: [{ s: 'ball', c: 0, size: [19, 17.5, 19] }, { s: 'tube', c: '#4d6b34', size: [1.8, 3.6, 1.8], at: [0, 16.4, 0] }],
  // The Garage Shed's: a paint tin with a drip down it, an offcut, a jar of screws and a length of pipe.
  paint: [{ s: 'tube', c: steel, size: [20, 19, 20] }, { s: 'tube', c: 0, size: [20.8, 2.4, 20.8], at: [0, 17.6, 0] }, { s: 'box', c: 0, size: [4, 9, 1], at: [3, 9, 10] }, { s: 'tube', c: cream, size: [20.5, 8, 20.5], at: [0, 4, 0] }],
  offcut: [{ s: 'box', c: '#c9a36b', size: [26, 13, 16] }, { s: 'box', c: '#b08a55', size: [26.2, 1.4, 16.2], at: [0, 5.6, 0] }],
  pipe: [{ s: 'tube', c: steel, size: [32, 10, 10], lying: true }, { s: 'tube', c: 0, size: [5, 11.6, 11.6], at: [-12, -.8, 0], lying: true }],
  // The Garden's and the Beach's: a stone, a flower pot with earth in it, a log, a pebble and a bit of driftwood.
  stone: [{ s: 'ball', c: 0, size: [26, 15, 20] }],
  flowerpot: [{ s: 'cone', c: '#c0714a', size: [27, 26, 27], at: [0, -8, 0], down: true }, { s: 'tube', c: '#cc7d55', size: [23, 4, 23], at: [0, 15, 0] }, { s: 'tube', c: '#4b372b', size: [19, .8, 19], at: [0, 18.6, 0] }],
  log: [{ s: 'tube', c: '#6b4a33', size: [34, 11, 11], lying: true }, { s: 'tube', c: '#c9a878', size: [1, 9, 9], at: [17, 1, 0], lying: true }, { s: 'tube', c: '#c9a878', size: [1, 9, 9], at: [-17, 1, 0], lying: true }],
  pebble: [{ s: 'ball', c: 0, size: [22, 11, 17] }],
  driftwood: [{ s: 'tube', c: '#b7ab9a', size: [36, 8, 8], lying: true }, { s: 'tube', c: '#b7ab9a', size: [12, 5, 5], at: [6, 3, 5], lying: true }],
} satisfies Record<string, Part[]>
export type RowThing = keyof typeof rowThings

// The colours in a mesh's corners are taken as amounts of light, not as the numbers a screen is sent.
const rgb = (hex: string) => [1, 3, 5].map(at => Math.round(255 * (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2))
/** One mesh of things: each a kind, where its foot is in the scene's own axes (metres, y up), which way its length lies in radians
 *  about up, and its colours. `scale` is the metres in a unit. */
export function rowMesh(device: GraphicsDevice, metres: number, things: { kind: RowThing; at: [number, number, number]; turn: number; colours: string[] }[]) {
  const spots: number[] = [], normals: number[] = [], colours: number[] = [], indices: number[] = []
  for (const { kind, at, turn, colours: own } of things) {
    const cos = Math.cos(turn), sin = Math.sin(turn), scale = metres * 1.15
    for (const part of rowThings[kind] as Part[]) {
      const [long, high, wide] = part.size, [px, py, pz] = part.at ?? [0, 0, 0], tint = rgb(typeof part.c === 'string' ? part.c : own[part.c % own.length]), first = spots.length / 3
      /** A corner: where it is in the part's own box, -1 to 1 along and across and 0 to 1 up, and which way its face looks. */
      const corner = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
        const lx = px + x * long / 2, ly = py + y * high, lz = pz + z * wide / 2, n = Math.hypot(nx / long, ny / high, nz / wide) || 1, ax = nx / long / n, ay = ny / high / n, az = nz / wide / n
        spots.push(at[0] + (lx * cos - lz * sin) * scale, at[1] + ly * scale, at[2] + (lx * sin + lz * cos) * scale)
        normals.push(ax * cos - az * sin, ay, ax * sin + az * cos)
        colours.push(tint[0], tint[1], tint[2], 255)
        return spots.length / 3 - 1
      }
      /** A triangle, wound so that it faces the way its corners' normals look. */
      const tri = (a: number, b: number, c: number) => {
        const p = (i: number, k: number) => spots[i * 3 + k], ux = p(b, 0) - p(a, 0), uy = p(b, 1) - p(a, 1), uz = p(b, 2) - p(a, 2), vx = p(c, 0) - p(a, 0), vy = p(c, 1) - p(a, 1), vz = p(c, 2) - p(a, 2)
        const out = (uy * vz - uz * vy) * (normals[a * 3] + normals[b * 3] + normals[c * 3]) + (uz * vx - ux * vz) * (normals[a * 3 + 1] + normals[b * 3 + 1] + normals[c * 3 + 1]) + (ux * vy - uy * vx) * (normals[a * 3 + 2] + normals[b * 3 + 2] + normals[c * 3 + 2])
        if (out >= 0) indices.push(a, b, c)
        else indices.push(a, c, b)
      }
      const face = (a: number, b: number, c: number, d: number) => { tri(a, b, c); tri(a, c, d) }
      if (part.s === 'box') {
        for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
          const made = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const p = [0, 0, 0]; p[axis] = sign; p[(axis + 1) % 3] = u; p[(axis + 2) % 3] = v * sign; const n = [0, 0, 0]; n[axis] = sign; return corner(p[0], (p[1] + 1) / 2, p[2], n[0], n[1], n[2]) })
          face(made[0], made[1], made[2], made[3])
        }
      } else if (part.s === 'ball') {
        const rows = 6, round = 10
        for (let r = 0; r <= rows; r++) for (let k = 0; k <= round; k++) { const up = Math.cos(Math.PI * r / rows), out = Math.sin(Math.PI * r / rows), a = 2 * Math.PI * k / round; corner(out * Math.cos(a), (1 - up) / 2, out * Math.sin(a), out * Math.cos(a) * long, -up * high, out * Math.sin(a) * wide) }
        for (let r = 0; r < rows; r++) for (let k = 0; k < round; k++) { const a = first + r * (round + 1) + k; face(a, a + 1, a + round + 2, a + round + 1) }
      } else {
        // A tube or a cone about its axis: `along` runs 0 to 1 up it, and the two others go round. Lying, the axis is the row's.
        const round = 12, cone = part.s === 'cone', lying = !!part.lying
        const set = (along: number, u: number, v: number, nAlong: number, nu: number, nv: number) => lying ? corner(along * 2 - 1, (u + 1) / 2, v, nAlong * long, nu * high, nv * wide) : corner(u, part.down ? 1 - along : along, v, nu * long, (part.down ? -nAlong : nAlong) * high, nv * wide)
        const foot: number[] = [], head: number[] = []
        for (let k = 0; k <= round; k++) { const a = 2 * Math.PI * k / round, u = Math.cos(a), v = Math.sin(a); foot.push(set(0, u, v, cone ? .5 : 0, u, v)); head.push(set(1, cone ? 0 : u, cone ? 0 : v, cone ? .5 : 0, u, v)) }
        for (let k = 0; k < round; k++) face(foot[k], foot[k + 1], head[k + 1], head[k])
        // Its ends.
        for (const [along, out] of cone ? [[0, -1]] : [[0, -1], [1, 1]]) {
          const middle = set(along, 0, 0, out, 0, 0), rim = Array.from({ length: round + 1 }, (_, k) => { const a = 2 * Math.PI * k / round; return set(along, Math.cos(a), Math.sin(a), out, 0, 0) })
          for (let k = 0; k < round; k++) tri(middle, rim[k], rim[k + 1])
        }
      }
    }
  }
  const mesh = new Mesh(device)
  mesh.setPositions(spots)
  mesh.setNormals(normals)
  mesh.setColors32(colours)
  mesh.setIndices(indices)
  mesh.update()
  return mesh
}
