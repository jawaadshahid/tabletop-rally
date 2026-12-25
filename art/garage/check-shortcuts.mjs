// Shortcut check for the Garage Shed's floor sections.
//
//   node art/garage/check-shortcuts.mjs [--map out.ppm]
//
// With no rails, the objects on the floor have to steer the driver. For every pair of
// floor points on the route that lie between the same two gates, this compares the
// distance along the route with the shortest path across the open floor (around the
// colliders, with room for the car). A shortcut that saves more than `limit` metres is
// reported. Ramps and the bench are not checked: the gates already force them.
//
// Cuts past a gate are checked too, for up to half a lap: the lap would not count, but in Elimination whoever is
// further round leads. There the limit is `skipLimit`, about what the tyre shortcut saves.
import { readFile, writeFile } from 'node:fs/promises'

const track = JSON.parse(await readFile(new URL('../../src/assets/garage/garage-track.json', import.meta.url)))
const mapOut = process.argv.includes('--map') ? process.argv[process.argv.indexOf('--map') + 1] : null
const metre = track.unitsPerMetre
const limit = Number(process.env.LIMIT ?? .35) * metre      // metres a shortcut may save
const skipLimit = Number(process.env.SKIP ?? 2.6) * metre  // the same, past a gate
const carRadius = 12                                         // game units kept clear around obstacles
const cell = 10
const floorTop = 3                                           // route points this low are on the floor

const points = track.points
const n = points.length
const arc = [0]
for (let i = 1; i <= n; i++) arc.push(arc[i - 1] + Math.hypot(points[i % n][0] - points[i - 1][0], points[i % n][1] - points[i - 1][1]))
const nearest = (x, y) => points.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < best[0] ? [Math.hypot(p[0] - x, p[1] - y), i] : best, [1e18, 0])[1]
const gateAt = track.gates.map(g => nearest(g.x, g.y)).sort((a, b) => a - b)
// Order the loop from the last gate, so the stretch across the start line stays in one piece.
const shift = gateAt.at(-1)
const order = i => (i - shift + n) % n
const gateOrder = gateAt.map(order).sort((a, b) => a - b)
const segmentOf = i => gateOrder.filter(g => g <= order(i)).length
// The tyre shortcut is meant to be there: through the hole in the upright tyre, to the first bend of the slalom.
const intended = (a, b) => [a, b].every(i => {
  const x = points[i][0] / metre, y = -points[i][1] / metre
  return x > 1.2 && x < 3.7 && y > -2.6 && y < .5
})

// Free space on the floor.
let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
for (const s of track.surfaces) if (s.kind === 'floor') for (let i = 0; i < s.tris.length; i += 3) {
  x0 = Math.min(x0, s.tris[i]); x1 = Math.max(x1, s.tris[i]); y0 = Math.min(y0, s.tris[i + 1]); y1 = Math.max(y1, s.tris[i + 1])
}
const W = Math.ceil((x1 - x0) / cell), H = Math.ceil((y1 - y0) / cell)
const blocked = new Uint8Array(W * H)
const blockers = track.colliders.filter(c => c.z0 < 14 && c.z1 > 2)
for (const c of blockers) {
  const cos = Math.cos(c.heading), sin = Math.sin(c.heading), reach = Math.hypot(c.halfX, c.halfY) + carRadius
  for (let j = Math.max(0, Math.floor((c.y - reach - y0) / cell)); j <= Math.min(H - 1, Math.ceil((c.y + reach - y0) / cell)); j++) {
    for (let i = Math.max(0, Math.floor((c.x - reach - x0) / cell)); i <= Math.min(W - 1, Math.ceil((c.x + reach - x0) / cell)); i++) {
      const dx = x0 + (i + .5) * cell - c.x, dy = y0 + (j + .5) * cell - c.y
      const lx = Math.abs(dx * cos + dy * sin) - c.halfX, ly = Math.abs(-dx * sin + dy * cos) - c.halfY
      if (Math.hypot(Math.max(lx, 0), Math.max(ly, 0)) <= carRadius && Math.max(lx, ly) <= carRadius) blocked[j * W + i] = 1
    }
  }
}
const edge = 14
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  if (i * cell < edge || j * cell < edge || (W - i) * cell < edge || (H - j) * cell < edge) blocked[j * W + i] = 1
}
// The route itself is always drivable, where it is on or near the floor (it also crosses over it, up on the bench).
for (const p of points) {
  if (p[2] > 14) continue
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const i = Math.floor((p[0] - x0) / cell) + di, j = Math.floor((p[1] - y0) / cell) + dj
    if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(di, dj) < 1.5) blocked[j * W + i] = 0
  }
}

const heapKey = new Float32Array(W * H * 8), heapId = new Int32Array(W * H * 8)
function distances(source) {
  const dist = new Float32Array(W * H).fill(Infinity)
  let size = 0
  const push = (key, id) => {
    let k = size++
    while (k) {
      const p = (k - 1) >> 1
      if (heapKey[p] <= key) break
      heapKey[k] = heapKey[p]; heapId[k] = heapId[p]; k = p
    }
    heapKey[k] = key; heapId[k] = id
  }
  const pop = () => {
    size--
    const key = heapKey[size], id = heapId[size]
    let k = 0
    for (;;) {
      let m = 2 * k + 1
      if (m >= size) break
      if (m + 1 < size && heapKey[m + 1] < heapKey[m]) m++
      if (heapKey[m] >= key) break
      heapKey[k] = heapKey[m]; heapId[k] = heapId[m]; k = m
    }
    heapKey[k] = key; heapId[k] = id
  }
  dist[source] = 0
  push(0, source)
  while (size) {
    const d = heapKey[0], at = heapId[0]
    pop()
    if (d > dist[at]) continue
    const ci = at % W, cj = (at / W) | 0
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue
      const i = ci + di, j = cj + dj
      if (i < 0 || j < 0 || i >= W || j >= H || blocked[j * W + i]) continue
      const next = d + (di && dj ? 1.4142 : 1) * cell
      if (next < dist[j * W + i]) { dist[j * W + i] = next; push(next, j * W + i) }
    }
  }
  return dist
}
const cellOf = p => Math.min(H - 1, Math.max(0, Math.floor((p[1] - y0) / cell))) * W + Math.min(W - 1, Math.max(0, Math.floor((p[0] - x0) / cell)))

const floor = []
for (let i = 0; i < n; i += 8) if (points[i][2] < floorTop) floor.push(i)
const found = []
for (const a of floor) {
  const dist = distances(cellOf(points[a]))
  for (const b of floor) {
    const past = segmentOf(a) !== segmentOf(b) || order(b) <= order(a)
    if (a === b || past && (b - a + n) % n > n / 2) continue
    const along = (arc[b] - arc[a] + arc[n]) % arc[n], direct = dist[cellOf(points[b])]
    if (intended(a, b) && along - direct < 2.6 * metre) continue
    // Only count it if the route between the two is not mostly off the floor (ramps, bench).
    if (along - direct > (past ? skipLimit : limit)) found.push({ a, b, saves: (along - direct) / metre, along: along / metre, direct: direct / metre })
  }
}
// Report the worst per start region.
found.sort((p, q) => q.saves - p.saves)
const shown = []
for (const f of found) {
  if (shown.some(s => Math.abs(s.a - f.a) < 60 && Math.abs(s.b - f.b) < 60)) continue
  shown.push(f)
}
const at = i => '(' + (points[i][0] / metre).toFixed(2) + ', ' + (-points[i][1] / metre).toFixed(2) + ')'
console.log(shown.length ? 'Shortcuts over ' + (limit / metre) + ' m, or ' + (skipLimit / metre) + ' m past a gate (coordinates are Blender x, y in metres):' : 'No shortcut saves more than ' + (limit / metre) + ' m, or ' + (skipLimit / metre) + ' m past a gate.')
for (const f of shown.slice(0, 14)) {
  console.log(`  ${at(f.a)} -> ${at(f.b)}: route ${f.along.toFixed(2)} m, across the floor ${f.direct.toFixed(2)} m, saves ${f.saves.toFixed(2)} m`)
}
if (mapOut) {
  const rows = []
  for (let j = H - 1; j >= 0; j--) for (let i = 0; i < W; i++) rows.push(blocked[j * W + i] ? [40, 40, 50] : [210, 210, 200])
  for (const p of points) { const i = Math.floor((p[0] - x0) / cell), j = Math.floor((p[1] - y0) / cell); if (i >= 0 && j >= 0 && i < W && j < H) rows[(H - 1 - j) * W + i] = [220, 60, 40] }
  await writeFile(mapOut, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), Buffer.from(rows.flat())]))
}
process.exitCode = shown.length ? 1 : 0
