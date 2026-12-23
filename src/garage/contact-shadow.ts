// The dark line where something small meets the ground. Nothing real-time falls on the baked shed, and without this a
// screw seems to hover. It is a sheet with the thing's own outline, dark under it and gone a few millimetres out.
import { Entity, Mesh, MeshInstance } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageTrack } from './garage-physics.ts'
import { plain } from './washer-spray.ts'

const corners = 24
/** How far out from the outline (units; negative is inside it) and how dark there, 0 to 255. */
const rings = [[-1.6, 175], [0, 150], [1.1, 78], [2.6, 30], [5.2, 0]]

export function contactShadow(app: AppBase, thing: GarageTrack['loose'][number], scale: number) {
  // A screw's outline is a thin bar inside its box; a sponge fills its box.
  const thin = thing.halfX > thing.halfY * 2.2, across = thing.halfY * (thin ? .62 : 1), round = thin ? across : across * .3
  const mesh = new Mesh(app.graphicsDevice), points: number[] = [0, 0, 0], shades = [0, 0, 0, rings[0][1]], indices: number[] = []
  for (const [out, shade] of rings) {
    for (let i = 0; i < corners; i++) {
      const w = 2 * Math.PI * (i + .5) / corners, x = Math.cos(w), y = Math.sin(w), radius = Math.max(.2, round + out)
      points.push((Math.sign(x) * (thing.halfX - round) + x * radius) * scale, 0, (Math.sign(y) * (across - round) + y * radius) * scale)
      shades.push(0, 0, 0, shade)
    }
  }
  for (let i = 0; i < corners; i++) {
    const next = (i + 1) % corners
    indices.push(0, next + 1, i + 1)
    for (let ring = 1; ring < rings.length; ring++) {
      const inner = (ring - 1) * corners + 1, outer = ring * corners + 1
      indices.push(inner + i, inner + next, outer + i, inner + next, outer + next, outer + i)
    }
  }
  mesh.setPositions(points)
  mesh.setColors32(shades)
  mesh.setIndices(indices)
  mesh.update()
  const node = new Entity(thing.name + ' shadow', app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, plain('Contact shadow'))], castShadows: false })
  app.root.addChild(node)
  return node
}
