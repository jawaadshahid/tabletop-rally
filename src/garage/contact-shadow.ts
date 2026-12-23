// Nothing real-time falls on the baked shed, so what moves in it brings its own shade: the dark line where it meets the
// ground, without which a screw seems to hover, and the shadow it throws away from the window.
import { Entity, Mesh, MeshInstance } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageTrack, GarageWorld } from './garage-physics.ts'
import { plain } from './washer-spray.ts'

/** Seen from above: a box with rounded corners, or a circle when `round` is its whole half width. In units. */
export type Outline = { halfX: number; halfY: number; round: number }

const corners = 32
/** As dark as the baked shadows round it, 0 to 255. */
export const castShade = 142
/** How far out from the outline (units; negative is inside it) and how dark there. */
const contactRings = [[-1.6, 175], [0, 150], [1.1, 78], [2.6, 30], [5.2, 0]]

/** A sheet of rings round a middle; `shades` is how dark each ring is, from the middle out. */
function ringSheet(app: AppBase, name: string, shades: number[]) {
  const mesh = new Mesh(app.graphicsDevice), indices: number[] = []
  mesh.clear(true, true, 1 + shades.length * corners, corners * 3 + (shades.length - 1) * corners * 6)
  for (let i = 0; i < corners; i++) {
    const next = (i + 1) % corners
    indices.push(0, next + 1, i + 1)
    for (let ring = 1; ring < shades.length; ring++) {
      const inner = (ring - 1) * corners + 1, outer = ring * corners + 1
      indices.push(inner + i, inner + next, outer + i, inner + next, outer + next, outer + i)
    }
  }
  const positions = new Float32Array((1 + shades.length * corners) * 3)
  mesh.setPositions(positions)
  mesh.setColors32([0, 0, 0, shades[0], ...shades.flatMap(shade => Array.from({ length: corners }, () => [0, 0, 0, shade]).flat())])
  mesh.setIndices(indices)
  mesh.update()
  const node = new Entity(name, app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, plain(name))], castShadows: false })
  app.root.addChild(node)
  return { node, positions, update: () => { mesh.setPositions(positions); mesh.update() } }
}

/** The point `out` beyond the outline in direction w, and whether it faces `away`. */
function edge({ halfX, halfY, round }: Outline, w: number, out: number) {
  const x = Math.cos(w), y = Math.sin(w), radius = Math.max(.2, round + out)
  return [Math.sign(x) * (halfX - round) + x * radius, Math.sign(y) * (halfY - round) + y * radius]
}

/** The dark line round the foot of a thing. */
export function contactShadow(app: AppBase, name: string, outline: Outline, scale: number) {
  const { node, positions, update } = ringSheet(app, name + ' contact shadow', contactRings.map(([, shade]) => shade))
  contactRings.forEach(([out], ring) => {
    for (let i = 0; i < corners; i++) {
      const [x, y] = edge(outline, 2 * Math.PI * (i + .5) / corners, out), at = (1 + ring * corners + i) * 3
      positions[at] = x * scale
      positions[at + 2] = y * scale
    }
  })
  update()
  return node
}

/**
 * The shadow a thing standing on the ground throws: its outline, swept as far as its top's shadow falls. `fall` is that
 * way in units, for a thing one unit high. `lay` puts it down in the world; it stops short at the edge of the bench.
 */
export function castShadow(app: AppBase, name: string, outline: Outline, height: number, fall: readonly [number, number], scale: number) {
  const { node, positions, update } = ringSheet(app, name + ' shadow', [castShade, castShade * .5, 0])
  const reach = height * Math.hypot(...fall), blur = .5 + reach * .035
  let last: number[] = []
  function lay(x: number, y: number, z: number, heading: number, support?: GarageWorld['support']) {
    const now = [x, y, z, heading]
    if (last.length && now.every((value, k) => Math.abs(value - last[k]) < .01)) return
    last = now
    const cos = Math.cos(heading), sin = Math.sin(heading)
    for (let i = 0; i < corners; i++) {
      const w = 2 * Math.PI * (i + .5) / corners, [px, py] = edge(outline, w, -.4)
      const wx = Math.cos(w) * cos - Math.sin(w) * sin, wy = Math.cos(w) * sin + Math.sin(w) * cos
      const far = wx * fall[0] + wy * fall[1] > 0
      let long = far ? height : 0
      const bx = x + px * cos - py * sin, by = y + px * sin + py * cos
      while (support && long > 0 && Math.abs((support(bx + fall[0] * long, by + fall[1] * long, z, 2)?.height ?? -99) - z) > 1.5) long -= height / 6
      long = Math.max(0, long)
      const soft = far ? blur : .4
      for (let ring = 0; ring < 3; ring++) {
        const at = (1 + ring * corners + i) * 3, out = (ring - 1) * soft
        positions[at] = (bx + fall[0] * long + wx * out) * scale
        positions[at + 2] = (by + fall[1] * long + wy * out) * scale
      }
    }
    positions[0] = x * scale
    positions[2] = y * scale
    node.setPosition(0, z * scale, 0)
    update()
  }
  return { node, lay }
}

/** What a loose thing looks like from above: a screw or a nail is a thin bar inside its box; a sponge fills its box. */
export function looseOutline({ halfX, halfY }: GarageTrack['loose'][number]): Outline {
  const thin = halfX > halfY * 2.2, across = halfY * (thin ? .62 : 1)
  return { halfX, halfY: across, round: thin ? across : across * .3 }
}
