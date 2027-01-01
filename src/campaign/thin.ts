// Makes a thing that stands in a row (row-view.ts) lighter to draw, once, as it is cut out of its room: with fewer and larger faces for
// the same outline, since the game's camera is far enough away that the small ones are less than a dot each. There is no drawing here, so that a test can look.

/** One material's share of a thing: its corners from the middle of its foot, y up, and its triangles. `uvs` is empty if it has no picture. */
export type Share = { at: number[]; normals: number[]; uvs: number[]; colours: number[]; order: number[] }

/** The fewest triangles that a shape in a thing is left with. */
const fewest = 4
/** A thing in fewer triangles, until the next to go would be seen to: `slight` is how far off something as wide as that may be. But if that
 *  leaves more than `most` of them, they go on going. A corner only ever goes to where another one was, along an edge
 *  between them, the one that changes the shape and the colours least first; so nothing comes to stick out further than it did. */
export function thin(shares: readonly Share[], most: number, slight: number): Share[] {
  // All of it in one: corners that are in one place are one spot, though they differ in material, colour or the way they face.
  const at: number[] = [], normals: number[] = [], uvs: number[] = [], colours: number[] = [], of: number[] = [], all: number[] = []
  shares.forEach((share, s) => {
    const first = of.length
    for (const v of share.at) at.push(v)
    for (const v of share.normals) normals.push(v)
    for (let i = 0; i < share.at.length / 3 * 2; i++) uvs.push(share.uvs[i] ?? 0)
    for (const v of share.colours) colours.push(v)
    for (let i = 0; i < share.at.length; i += 3) of.push(s)
    for (const i of share.order) all.push(first + i)
  })
  let reach = 0
  for (const v of at) reach = Math.max(reach, Math.abs(v))
  const spots = new Map<number, number>(), place: number[] = [], fine = 4000 / reach
  for (let i = 0; i < of.length; i++) { const key = (Math.round(at[i * 3] * fine) * 8192 + Math.round(at[i * 3 + 1] * fine)) * 8192 + Math.round(at[i * 3 + 2] * fine); let p = spots.get(key); if (p === undefined) spots.set(key, p = spots.size); place.push(p) }
  const order: number[] = []
  for (let t = 0; t < all.length / 3; t++) { const a = all[t * 3], b = all[t * 3 + 1], c = all[t * 3 + 2]; if (place[a] !== place[b] && place[b] !== place[c] && place[c] !== place[a]) order.push(a, b, c) }

  const many = order.length / 3, alive = new Uint8Array(many).fill(1), round: number[][] = Array.from({ length: spots.size }, () => []), where = new Float64Array(spots.size * 3), off = new Float64Array(spots.size * 10), wide = new Float64Array(spots.size), age = new Int32Array(spots.size)
  place.forEach((p, i) => { for (let k = 0; k < 3; k++) where[p * 3 + k] = at[i * 3 + k] })
  /** Adds to a spot how far off a plane it would be. */
  const plane = (p: number, a: number, b: number, c: number, d: number, weight: number) => {
    const q = p * 10
    off[q] += a * a * weight; off[q + 1] += a * b * weight; off[q + 2] += a * c * weight; off[q + 3] += a * d * weight; off[q + 4] += b * b * weight
    off[q + 5] += b * c * weight; off[q + 6] += b * d * weight; off[q + 7] += c * c * weight; off[q + 8] += c * d * weight; off[q + 9] += d * d * weight
  }
  const face = (a: number, b: number, c: number) => {
    const ux = where[b * 3] - where[a * 3], uy = where[b * 3 + 1] - where[a * 3 + 1], uz = where[b * 3 + 2] - where[a * 3 + 2], vx = where[c * 3] - where[a * 3], vy = where[c * 3 + 1] - where[a * 3 + 1], vz = where[c * 3 + 2] - where[a * 3 + 2]
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
  }
  const edges = new Map<number, { t: number; a: number; b: number; count: number; bare: boolean }>()
  /** Are two corners of one material and nearly one colour? */
  const alike = (i: number, j: number) => of[i] === of[j] && Math.abs(colours[i * 4] - colours[j * 4]) + Math.abs(colours[i * 4 + 1] - colours[j * 4 + 1]) + Math.abs(colours[i * 4 + 2] - colours[j * 4 + 2]) < 60
  for (let t = 0; t < many; t++) {
    const [a, b, c] = [0, 1, 2].map(k => place[order[t * 3 + k]]), [x, y, z] = face(a, b, c), l = Math.hypot(x, y, z) || 1e-12
    for (const p of [a, b, c]) { round[p].push(t); wide[p] += l / 2; plane(p, x / l, y / l, z / l, -(x * where[a * 3] + y * where[a * 3 + 1] + z * where[a * 3 + 2]) / l, l / 2) }
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const key = Math.min(p, q) * spots.size + Math.max(p, q), was = edges.get(key); if (was) { was.count++; was.bare = !alike(order[t * 3], order[was.t * 3]) } else edges.set(key, { t, a: p, b: q, count: 1, bare: true }) }
  }
  // An edge with nothing beyond it, as round its foot, stays where it is, and so does one between two colours: a label or an eye is as plain as a shape.
  for (const { t, a, b, bare } of edges.values()) if (bare) {
    const [x, y, z] = face(...[0, 1, 2].map(k => place[order[t * 3 + k]]) as [number, number, number]), ux = where[b * 3] - where[a * 3], uy = where[b * 3 + 1] - where[a * 3 + 1], uz = where[b * 3 + 2] - where[a * 3 + 2], nx = uy * z - uz * y, ny = uz * x - ux * z, nz = ux * y - uy * x, l = Math.hypot(nx, ny, nz) || 1e-12
    for (const p of [a, b]) plane(p, nx / l, ny / l, nz / l, -(nx * where[a * 3] + ny * where[a * 3 + 1] + nz * where[a * 3 + 2]) / l, (ux * ux + uy * uy + uz * uz) * 4)
  }

  // A thing is often several shapes put together. None of them goes altogether, or a whale would have no eyes and a jar no cross on its lid.
  const shape = Int32Array.from(round.keys()), root = (p: number) => { while (shape[p] !== p) p = shape[p] = shape[shape[p]]; return p }, size = new Int32Array(spots.size)
  for (const { a, b } of edges.values()) shape[root(a)] = root(b)
  for (let t = 0; t < many; t++) size[root(place[order[t * 3]])]++
  // And what is off a little is seen sooner on a small or a thin one, as a letter on a book or a band round a crayon: each is dearer the less wide it is.
  const box = new Map<number, number[]>(), dear = new Float64Array(spots.size).fill(1)
  for (let p = 0; p < spots.size; p++) {
    const r = root(p), of = box.get(r) ?? box.set(r, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0]).get(r)!
    for (let k = 0; k < 3; k++) { of[k] = Math.min(of[k], where[p * 3 + k]); of[k + 3] = Math.max(of[k + 3], where[p * 3 + k]) }
    of[6] += wide[p] / 3
  }
  for (const [r, [x0, y0, z0, x1, y1, z1, area]] of box) if (area) dear[r] = Math.max(1, Math.min(2000, (reach * Math.hypot(x1 - x0, y1 - y0, z1 - z0) / area / 2) ** 2))

  /** What each corner at `from` becomes at `to`, where a triangle has both. */
  function becomes(from: number, to: number) {
    const map = new Map<number, number>()
    for (const t of round[from]) if (alive[t]) {
      let a = -1, b = -1
      for (let k = t * 3; k < t * 3 + 3; k++) { const p = place[order[k]]; if (p === from) a = order[k]; else if (p === to) b = order[k] }
      if (a >= 0 && b >= 0 && !map.has(a)) map.set(a, b)
    }
    return map
  }
  function cost(from: number, to: number) {
    const q = from * 10, x = where[to * 3], y = where[to * 3 + 1], z = where[to * 3 + 2]
    const far = off[q] * x * x + 2 * off[q + 1] * x * y + 2 * off[q + 2] * x * z + 2 * off[q + 3] * x + off[q + 4] * y * y + 2 * off[q + 5] * y * z + 2 * off[q + 6] * y + off[q + 7] * z * z + 2 * off[q + 8] * z + off[q + 9]
    let differs = 0
    for (const t of round[from]) if (alive[t]) {
      let a = -1, b = -1
      for (let k = t * 3; k < t * 3 + 3; k++) { const p = place[order[k]]; if (p === from) a = order[k]; else if (p === to) b = order[k] }
      if (a < 0 || b < 0) continue
      const turned = 1 - normals[a * 3] * normals[b * 3] - normals[a * 3 + 1] * normals[b * 3 + 1] - normals[a * 3 + 2] * normals[b * 3 + 2], paint = Math.hypot(colours[a * 4] - colours[b * 4], colours[a * 4 + 1] - colours[b * 4 + 1], colours[a * 4 + 2] - colours[b * 4 + 2]) / 255
      differs = Math.max(differs, turned * .01 + paint * paint * .3)
    }
    const long = (x - where[from * 3]) ** 2 + (y - where[from * 3 + 1]) ** 2 + (z - where[from * 3 + 2]) ** 2
    return (Math.max(0, far) + wide[from] * long * (differs + 1e-6)) * dear[root(to)]
  }

  // The cheapest first. One whose far end has changed since it was put in is put in again when it comes up.
  type Move = { price: number; from: number; to: number; age: number }
  const heap: Move[] = []
  const add = (from: number, to: number) => {
    const move = { price: cost(from, to), from, to, age: age[from] + age[to] }
    let i = heap.length
    while (i) { const up = i - 1 >> 1; if (heap[up].price <= move.price) break; heap[i] = heap[up]; i = up }
    heap[i] = move
  }
  const take = () => {
    const first = heap[0], last = heap.pop()!
    if (heap.length) { let i = 0; for (;;) { let k = i * 2 + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1].price < heap[k].price) k++; if (heap[k].price >= last.price) break; heap[i] = heap[k]; i = k } heap[i] = last }
    return first
  }
  for (const { a, b } of edges.values()) { add(a, b); add(b, a) }
  let left = many
  while (heap.length) {
    const { price, from, to, age: then } = take()
    if (left <= most && price > slight ** 4) break
    if (age[from] + age[to] !== then || !round[from].length) continue
    const map = becomes(from, to), moved: [corner: number, becomes: number][] = []
    const whole = root(to), gone = round[from].reduce((sum, t) => sum + (alive[t] && [0, 1, 2].some(k => place[order[t * 3 + k]] === to) ? 1 : 0), 0)
    let fits = map.size > 0 && size[whole] - gone >= fewest
    for (const t of round[from]) {
      if (!alive[t] || !fits) continue
      const ps = [0, 1, 2].map(k => place[order[t * 3 + k]]) as [number, number, number]
      if (ps.includes(to)) continue
      const k = ps.indexOf(from), corner = order[t * 3 + k], was = face(...ps)
      ps[k] = to
      const is = face(...ps), flat = was[0] * is[0] + was[1] * is[1] + was[2] * is[2], size = Math.hypot(...was) * Math.hypot(...is)
      if (flat <= size * .3) { fits = false; break }
      let into = map.get(corner)
      if (into === undefined) {
        // The side of something, whose own corner there is not: it takes its colour and the way it faces with it, but a picture would be pulled askew.
        if (shares[of[corner]].uvs.length) { fits = false; break }
        into = of.length
        for (let n = 0; n < 3; n++) { at.push(where[to * 3 + n]); normals.push(normals[corner * 3 + n]) }
        for (let n = 0; n < 4; n++) colours.push(colours[corner * 4 + n])
        of.push(of[corner]); place.push(to); uvs.push(0, 0)
        map.set(corner, into)
      }
      moved.push([t * 3 + k, into])
    }
    if (!fits) continue
    for (const [corner, into] of moved) order[corner] = into
    const near = new Set<number>()
    for (const t of round[from]) if (alive[t]) {
      const ps = [place[order[t * 3]], place[order[t * 3 + 1]], place[order[t * 3 + 2]]]
      if (ps.includes(from)) { alive[t] = 0; left--; size[whole]-- } else round[to].push(t)
    }
    round[from] = []
    round[to] = round[to].filter(t => alive[t])
    for (const t of round[to]) for (let k = 0; k < 3; k++) { const p = place[order[t * 3 + k]]; if (p !== to) near.add(p) }
    for (let k = 0; k < 10; k++) off[to * 10 + k] += off[from * 10 + k]
    wide[to] += wide[from]
    age[to]++
    for (const p of near) { add(p, to); add(to, p) }
  }

  const out = shares.map((): Share => ({ at: [], normals: [], uvs: [], colours: [], order: [] })), put = new Map<number, number>()
  for (let t = 0; t < many; t++) if (alive[t]) for (let k = t * 3; k < t * 3 + 3; k++) {
    const i = order[k], share = out[of[i]]
    let made = put.get(i)
    if (made === undefined) {
      put.set(i, made = share.at.length / 3)
      for (let n = 0; n < 3; n++) { share.at.push(at[i * 3 + n]); share.normals.push(normals[i * 3 + n]) }
      if (shares[of[i]].uvs.length) share.uvs.push(uvs[i * 2], uvs[i * 2 + 1])
      for (let n = 0; n < 4; n++) share.colours.push(colours[i * 4 + n])
    }
    share.order.push(made)
  }
  return out
}
