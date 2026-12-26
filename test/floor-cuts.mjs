// Nothing stops a car from driving over the floor. So the shortest way over it, round whatever stands there, is measured against the
// shortest way within the road, between any two places on the lap. A cut that saves more than the Garage Shed's limit
// (art/garage/check-shortcuts.mjs) is driven, to see whether the game lets a driver keep the ground.
import { garageCar, garageSession } from '../src/garage/garage-physics.ts'
import { routeRecovery } from '../src/garage/route-recovery.ts'

const metre = 545, limit = .35 * metre, cell = 12, floor = 4, idle = { left: false, right: false, gas: false, brake: false }

/** Every cut that pays. `room` is the size of the room in metres; `shut` are spots, on the plan and with a reach, that only the shortcut leads through. */
export function floorCuts({ track, edges }, room, shut) {
  const { world, course } = garageSession(track), { points, n } = course, wrap = i => (i % n + n) % n
  const place = p => `(${(p.x / metre + room.x / 2).toFixed(2)}, ${(p.y / metre + room.y / 2).toFixed(2)})`
  const beside = (i, off) => {
    const a = points[wrap(i - 1)], b = points[wrap(i + 1)], p = points[wrap(i)], long = Math.hypot(b.x - a.x, b.y - a.y)
    return { x: p.x - (b.y - a.y) / long * off, y: p.y + (b.x - a.x) / long * off }
  }
  const left = -room.x / 2 * metre, back = -room.y / 2 * metre, wide = Math.ceil(room.x * metre / cell), deep = Math.ceil(room.y * metre / cell)
  const cellAt = ({ x, y }) => Math.floor((y - back) / cell) * wide + Math.floor((x - left) / cell)
  const middle = c => ({ x: left + (c % wide + .5) * cell, y: back + (Math.floor(c / wide) + .5) * cell })
  // Where the middle of a car can be: on the floor, half a car's width clear of anything solid.
  const free = Uint8Array.from({ length: wide * deep }, (_, c) => {
    const { x, y } = middle(c), ground = world.support(x, y, 3)
    if (!ground || Math.abs(ground.height) > 6 || (world.support(x, y, 0, 14)?.height ?? 0) > 6) return 0
    if (shut.some(([sx, sy, reach]) => Math.hypot(x - left - sx * metre, y - back - sy * metre) < reach * metre)) return 0
    return world.solidsNear(x, y).some(s => {
      if (s.z1 <= 2 || s.z0 >= 12) return false
      const dx = x - s.x, dy = y - s.y
      return Math.hypot(Math.max(0, Math.abs(dx * s.cos + dy * s.sin) - s.halfX), Math.max(0, Math.abs(dy * s.cos - dx * s.sin) - s.halfY)) < 11
    }) ? 0 : 1
  })
  for (const p of points) if (p.z < floor) free[cellAt(p)] = 1

  const steps = []
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (dx % 2 || dy % 2) steps.push([dx, dy, Math.hypot(dx, dy) * cell])
  /** The shortest way over the floor from one place to everywhere else. */
  function over(start) {
    const far = new Float32Array(wide * deep).fill(Infinity), from = new Int32Array(wide * deep).fill(-1), rings = [[start]]
    far[start] = 0
    for (let r = 0; r < rings.length; r++) for (let k = 0; k < (rings[r]?.length ?? 0); k++) {
      const c = rings[r][k], x = c % wide, y = Math.floor(c / wide)
      if (Math.floor(far[c] / 6) !== r) continue
      for (const [dx, dy, long] of steps) {
        const u = x + dx, v = y + dy, to = v * wide + u
        if (u < 0 || v < 0 || u >= wide || v >= deep || !free[to] || far[c] + long >= far[to] - .001) continue
        // A step of two is not to jump a corner.
        if (Math.abs(dx) === 2 && !free[y * wide + x + dx / 2] || Math.abs(dy) === 2 && !free[(y + dy / 2) * wide + x]) continue
        far[to] = far[c] + long
        from[to] = c
        ;(rings[Math.floor(far[to] / 6)] ??= []).push(to)
      }
    }
    return { far, from }
  }
  /** The shortest way within the road, from the middle of it at one sample to the middle at each of the next ones. */
  function within(start, count) {
    const lanes = Array.from({ length: 17 }, (_, k) => k / 8 - 1), spots = i => lanes.map(k => beside(i, k * (edges[wrap(i)] - 8))), every = 3, out = new Float32Array(count + every + 1)
    let long = lanes.map(k => k ? Infinity : 0), was = spots(start)
    for (let s = every; s <= count + every; s += every) {
      const now = spots(start + s)
      long = now.map(q => Math.min(...was.map((p, j) => long[j] + Math.hypot(p.x - q.x, p.y - q.y))))
      was = now
      for (let k = 0; k < every; k++) out[s - k] = long[8] - k * 21.8
    }
    return out
  }

  /** Takes a car along the cut. Does the game let it have the ground: the checkpoints it is owed, or the lead in Elimination? */
  function counts({ a, far, way }, speed) {
    const session = garageSession(track), { state } = session, { car } = state, watch = routeRecovery(session, i => edges[i])
    const road = (from, count) => Array.from({ length: count }, (_, k) => points[wrap(from + k)]).filter(p => p.z < floor), line = [...road(a - 10, 10), ...way, ...road(a + far + 1, 14)]
    Object.assign(car, garageCar(session.world, line[0].x, line[0].y, 0, 0))
    state.sample = course.locate(car.x, car.y, 0, a).sample
    watch.reset(state.sample)
    state.nextGate = course.gates.filter(g => course.ahead(g.sample) < course.ahead(state.sample)).length
    const turn = course.gates.length + 1, first = state.nextGate, owed = [...course.gates, { sample: course.finishSample }].filter(g => wrap(g.sample - a) > 0 && wrap(g.sample - a) <= far).length
    let lead = 0, at = state.sample
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], q = line[i], ticks = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / speed * 120))
      for (let t = 1; t <= ticks; t++) {
        Object.assign(car, { x: p.x + (q.x - p.x) * t / ticks, y: p.y + (q.y - p.y) * t / ticks, z: 0, vx: 0, vy: 0, phase: 'surface', wreck: undefined })
        session.tick(idle)
        watch.step()
        if (watch.told.count) return false
        lead += wrap(watch.sample - at + n / 2) - n / 2
        at = watch.sample
      }
    }
    // Past the last checkpoint and one more is how the game marks a lap that was driven back over the start line: it does not count.
    const lap = state.nextGate <= course.gates.length && state.laps * turn + state.nextGate - first >= owed
    return lap || lead > far - 25
  }

  const from = points.flatMap((p, i) => i % 7 === 0 && p.z < floor ? [i] : []), cuts = [], tried = [], kept = []
  for (const a of from) {
    const floorWay = over(cellAt(points[a])), road = within(a, n >> 1)
    for (const b of from) {
      const far = wrap(b - a), end = cellAt(points[b]), saves = road[far] - floorWay.far[end]
      if (far >= 4 && far <= n / 2 && saves > limit) cuts.push({ a, b, far, saves, end, tree: floorWay.from })
    }
  }
  cuts.sort((p, q) => q.saves - p.saves)
  for (const cut of cuts) {
    // A long one skips a checkpoint and is put back. The short ones are where a few centimetres decide, so more of them are driven.
    const apart = cut.far < 240 ? 10 : 40
    if (tried.some(c => Math.abs(c.a - cut.a) < apart && Math.abs(c.b - cut.b) < apart)) continue
    tried.push(cut)
    cut.way = []
    for (let c = cut.end; c >= 0; c = cut.tree[c]) cut.way.unshift(middle(c))
    if ([200, 350].some(speed => counts(cut, speed))) kept.push(`${place(points[cut.a])} to ${place(points[cut.b])} saves ${(cut.saves / metre).toFixed(2)} m`)
  }
  return { tried: tried.length, kept }
}
