// The fried egg in the Kitchen's frying pan. It is part of the room's one model (frying_pan in art/kitchen/kitchen_models.py), and in the egg
// run (egg.ts) it is not there until the car has brought it: it is taken out of the room, and the very same egg, out of the room's own model
// and lit as the room is, is what the egg off the car turns into.
import { BUFFER_STATIC, Entity, INDEXFORMAT_UINT32, IndexBuffer, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, Vec3 } from 'playcanvas'
import type { AppBase, RenderComponent, StandardMaterial, Texture } from 'playcanvas'
import { kitchen } from '../kitchen/kitchen-course.ts'
import { facesOf, repainted } from './no-shortcut.ts'
import { partOfRoom } from './room-view.ts'

export function panEgg(app: AppBase, metres: number) {
  const pan = kitchen.hazards.burners[2], x = pan.x * metres, z = pan.y * metres, low = pan.z * metres + .034
  const egg = new Entity('Fried egg', app), middle = new Vec3(x, low, z)
  // All there is this near to the middle of the pan and no lower than its bottom, whose own triangles reach further out.
  const shown = partOfRoom(app, corners => corners.every(at => Math.hypot(at.x - x, at.z - z) < .052 && at.y > low - .001), (from, corners) => {
    // The same corners in the same buffer, and only the egg's triangles.
    const mesh = new Mesh(app.graphicsDevice)
    mesh.vertexBuffer = from.mesh!.vertexBuffer
    mesh.indexBuffer[0] = new IndexBuffer(app.graphicsDevice, INDEXFORMAT_UINT32, corners.length, BUFFER_STATIC, new Uint32Array(corners).buffer)
    mesh.primitive[0] = { type: PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: corners.length, indexed: true }
    mesh.aabb = from.mesh!.aabb
    const node = new Entity('Fried egg ' + from.material!.name, app), part = new MeshInstance(mesh, from.material!)
    part.mask = MASK_AFFECT_LIGHTMAPPED
    node.addComponent('render', { meshInstances: [part], castShadows: false })
    // Where the room stands, about the middle of the pan's bottom.
    const where = from.node.getWorldTransform()
    node.setLocalPosition(where.getTranslation().sub(middle))
    node.setLocalRotation(from.node.getRotation())
    node.setLocalScale(where.getScale())
    egg.addChild(node)
  })
  egg.setLocalPosition(middle)
  egg.enabled = false
  app.root.addChild(egg)
  // The egg's shade is baked into the bottom of the pan. Without it, that is lit as it is round the egg: each dot by those out there, the nearer
  // the more. It is there again once there is an egg to throw it.
  const bottom = (app.root.findComponents('render') as RenderComponent[]).filter(({ entity }) => entity.name === 'room.').flatMap(({ meshInstances }) => meshInstances).find(({ material }) => material?.name === 'gloss')!
  const units = 1 / metres, faces = facesOf(bottom, face => face.every(at => Math.hypot(at.x - pan.x, at.y - pan.y) < .062 * units && Math.abs(at.z - low * units) < .4)), { lightMap } = bottom.material as StandardMaterial
  let away = false, clear = false
  const lights: ((shown: boolean) => void)[] = []
  const wipe = (on: boolean) => { if (on !== clear) { clear = on; for (const light of lights) light(!on) } }
  for (const picture of [lightMap!, (bottom.material!.getParameter('gamesShade') as { data: Texture }).data]) void repainted(picture, faces, () => true, (dots, was, now, at, step) => {
    const out = dots.filter(({ x, y }) => { const far = Math.hypot(x - pan.x, y - pan.y) * metres; return far > .052 && far < .058 })
    for (const dot of dots) {
      if (Math.hypot(dot.x - pan.x, dot.y - pan.y) * metres > .052) continue
      const weigh = out.map(({ x, y }) => 1 / ((x - dot.x) ** 2 + (y - dot.y) ** 2)), all = weigh.reduce((a, b) => a + b, 0)
      for (let k = 0; k < step; k++) now[at(dot) + k] = Math.round(out.reduce((sum, each, i) => sum + was[at(each) + k] * weigh[i], 0) / all)
    }
  }).then(light => { lights.push(light); if (clear) light(false) })
  return {
    /** How high it lies, in units. */
    bottom: low / metres,
    /** Takes the one that is always there out of the pan, or puts it back. */
    take(out: boolean) { if (out !== away) { away = out; shown(!out) } },
    /** The one that the car brought: how far it has spread, 0 to 1, and how high it stands as it settles, 1 being as it lies. Nothing for none. */
    draw(spread?: number, high = 1) {
      egg.enabled = spread !== undefined
      wipe(away && !egg.enabled)
      if (spread !== undefined) egg.setLocalScale(spread, high, spread)
    },
  }
}
