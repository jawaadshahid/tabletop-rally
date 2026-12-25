// The washing-up liquid that has run out of the bottle, and lies in a pool all round it. It is one picture, painted here when the track
// loads: clear green gel, thick enough to have an edge, with the kitchen window shining in it. It never changes.
import { BLEND_NORMAL, Color, Entity, Mesh, MeshInstance } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { lit, painted } from './fire.ts'
import { kitchen } from './kitchen-course.ts'

const clamp = (v: number) => Math.min(1, Math.max(0, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
/** Drops that landed apart: across and along from the bottle's middle, and radius, in units. */
const apart = [[-86, -66, 5], [84, -96, 6.5], [-74, -118, 4], [40, -146, 5], [92, 40, 4], [-88, 58, 5.5], [-30, 128, 4]]

export function soapPool(app: AppBase, metres: number, bottle: { x: number; y: number; z: number; halfX: number; halfY: number }) {
  // The pool's edge is the one that cars slip on.
  const pool = kitchen.track.surfaces.find(s => s.kind === 'soap')
  if (!pool) throw new Error('There is no soap')
  const rim = Array.from({ length: 72 }, () => 0), spots = Array.from({ length: pool.tris.length / 3 }, (_, i) => [pool.tris[3 * i] - bottle.x, pool.tris[3 * i + 1] - bottle.y])
  const midX = spots.reduce((sum, [x]) => sum + x, 0) / spots.length, midY = spots.reduce((sum, [, y]) => sum + y, 0) / spots.length
  const corners = [...new Map(spots.map(([x, y]) => [Math.round(x) + ',' + Math.round(y), { a: Math.atan2(y - midY, x - midX), r: Math.hypot(x - midX, y - midY) }])).values()].filter(c => c.r > 20).sort((p, q) => p.a - q.a)
  for (const i of rim.keys()) {
    const a = i * Math.PI / 36 - Math.PI, k = corners.findIndex(c => c.a > a), to = corners[k < 0 ? 0 : k], from = corners[(k < 0 ? corners.length : k || corners.length) - 1]
    const gap = (to.a - from.a + 2 * Math.PI) % (2 * Math.PI), t = clamp(((a - from.a + 2 * Math.PI) % (2 * Math.PI)) / gap)
    rim[i] = from.r + (to.r - from.r) * t * t * (3 - 2 * t)
  }
  const edgeAt = (a: number) => { const k = (a + Math.PI) / Math.PI * 36, i = Math.floor(k); return rim[i % 72] + (rim[(i + 1) % 72] - rim[i % 72]) * (k - i) }
  const halfX = 100, halfY = 156, wide = 320, high = 500, step = 2 * halfX / wide
  /** How thick it lies at a spot, 0 to 1: rounded at its edge, level inside, and drawn up a little where it meets the bottle. */
  const thick = (x: number, y: number) => {
    let deep = edgeAt(Math.atan2(y - midY, x - midX)) - Math.hypot(x - midX, y - midY)
    for (const [ax, ay, r] of apart) deep = Math.max(deep, r - Math.hypot(x - ax, y - ay))
    if (deep <= 0) return 0
    const lift = Math.max(0, 1 - Math.hypot(Math.max(0, Math.abs(x) - bottle.halfX * .8), Math.max(0, Math.abs(y) - bottle.halfY * .92)) / 12)
    const run = .05 * Math.sin(.055 * x + .9 * Math.sin(.031 * y)) * Math.sin(.043 * y + .6) * clamp(deep / 18)
    return .8 * Math.sqrt(1 - (1 - clamp(deep / 11)) ** 2) + run + .22 * lift * lift
  }
  const heights = new Float32Array((wide + 2) * (high + 2)), at = (i: number, j: number) => heights[j * (wide + 2) + i]
  for (let j = 0; j < high + 2; j++) for (let i = 0; i < wide + 2; i++) heights[j * (wide + 2) + i] = thick(((i - .5) / wide * 2 - 1) * halfX, ((j - .5) / high * 2 - 1) * halfY)
  const picture = painted(app, 'Soap', wide, high, false, (u, v) => {
    const i = Math.floor(u * wide) + 1, j = Math.floor(v * high) + 1, h = at(i, j), x = (u * 2 - 1) * halfX, y = (v * 2 - 1) * halfY
    if (h <= 0) return [.03, .3, .13, 0]
    // Its slope, and so what it mirrors: the sky along the edge that faces the light, and a window with a bar where it lies nearly level.
    const nx = (at(i - 1, j) - at(i + 1, j)) / step * 5, ny = (at(i, j - 1) - at(i, j + 1)) / step * 5, light = (-nx - ny) * Math.SQRT1_2
    const rimLight = smooth(.35, .95, light) * smooth(2.6, 1.1, Math.hypot(nx, ny)), shade = smooth(.2, 1.6, -light)
    let pane = 0
    for (const [px, py, w, t] of [[-46, -62, 9, 26], [44, -96, 7, 17], [-44, 44, 6, 20], [47, 30, 5, 13]]) {
      const bend = x - px - .10 * (y - py) + 14 * nx, along = y - py + 14 * ny
      pane = Math.max(pane, smooth(w, w - 2.5, Math.abs(bend)) * smooth(t, t - 3, Math.abs(along)) * smooth(.8, 1.9, Math.abs(along + 2)))
    }
    // Light goes through it and gathers inside the far edge; it is darkest where it is deep, against the bottle.
    const deep = smooth(.3, 1.05, h), through = .30 * smooth(.25, 1.1, -light) * (1 - smooth(1.4, 2.6, -light)), dark = .25 * shade * (1 - deep)
    const shine = Math.min(1, .62 * pane + .85 * rimLight), mix = (c: number) => c * (1 - dark) + through * (1 - c) + shine * (1 - c)
    return [mix(.20 - .12 * deep), mix(.80 - .20 * deep), mix(.38 - .16 * deep), Math.max(smooth(0, .35, h) * (.52 + .20 * deep), .92 * shine)]
  })
  const material = lit(picture, new Color(1, 1, 1), BLEND_NORMAL), mesh = new Mesh(app.graphicsDevice), node = new Entity('Soap pool', app), x = halfX * metres, y = halfY * metres
  material.update()
  mesh.setPositions([-x, 0, -y, x, 0, -y, x, 0, y, -x, 0, y])
  mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
  mesh.setIndices([0, 1, 2, 0, 2, 3])
  mesh.update()
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
  node.setPosition(bottle.x * metres, (bottle.z + .9) * metres, bottle.y * metres)
  app.root.addChild(node)
}
