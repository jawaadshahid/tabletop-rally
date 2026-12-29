// What the campaign's tasks have you collect, over the road: bubbles, and stars that glow in the dark. Each has a ring on the road under
// it to steer for. One that has been taken swells and is gone. `alarm` is a pulsing ring round the phone while it has to be reached.
import { BLEND_NORMAL, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { Pickup } from './events.ts'

const size = 58, high = 34, goneIn = .18
export function pickupView(app: AppBase, metres: number, kind: 'bubble' | 'star') {
  const skin = (colour: Color, opacity: number) => {
    const material = new StandardMaterial()
    Object.assign(material, { useLighting: false, useFog: false, useSkybox: false, diffuse: new Color(0, 0, 0), emissive: colour, opacity, blendType: BLEND_NORMAL, depthWrite: false, cull: CULLFACE_NONE })
    material.update()
    return material
  }
  const star = kind === 'star', film = star ? skin(new Color(.75, 1, .45), .95) : skin(new Color(.55, .86, 1), .42), shine = skin(new Color(1, 1, 1), .92)
  const mark = star ? skin(new Color(.6, 1, .35), .5) : skin(new Color(.5, .9, 1), .5), warning = skin(new Color(1, .62, .1), .55)
  const part = (parent: Entity, type: 'sphere' | 'cylinder', material: StandardMaterial, scale: [number, number, number], at: [number, number, number] = [0, 0, 0]) => {
    const node = new Entity('Pickup ' + type, app)
    node.addComponent('render', { type, material, castShadows: false, receiveShadows: false })
    node.setLocalScale(...scale)
    node.setLocalPosition(...at)
    parent.addChild(node)
    return node
  }
  /** A five-pointed star, tilted back to face the camera above. */
  const mesh = new Mesh(app.graphicsDevice), rim = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? .24 : .55, a = Math.PI / 2 + i * Math.PI / 5; return [r * Math.cos(a), r * Math.sin(a), 0] })
  mesh.setPositions([0, 0, .1, 0, 0, -.1, ...rim.flat()])
  mesh.setNormals(Array.from({ length: 12 }, () => [0, 0, 1]).flat())
  mesh.setIndices(rim.flatMap((_, i) => { const a = 2 + i, b = 2 + (i + 1) % 10; return [0, a, b, 1, b, a] }))
  mesh.update()
  const root = new Entity('Pickups', app)
  app.root.addChild(root)
  const ring = part(root, 'cylinder', warning, [1, .002, 1])
  ring.enabled = false
  const nodes: { root: Entity; ball: Entity; ring: Entity; gone: number }[] = []
  return (pickups: readonly Pickup[], seconds: number, alarm?: { x: number; y: number; z: number }) => {
    ring.enabled = !!alarm
    if (alarm) {
      const wide = (120 + 60 * Math.abs(Math.sin(seconds * 6))) * metres
      ring.setLocalPosition(alarm.x * metres, (alarm.z + 10) * metres, alarm.y * metres)
      ring.setLocalScale(wide, .002, wide)
    }
    while (nodes.length < pickups.length) {
      const own = new Entity('Pickup', app), ball = new Entity('Pickup body', app)
      root.addChild(own)
      own.addChild(ball)
      if (star) ball.addComponent('render', { meshInstances: [new MeshInstance(mesh, film)], castShadows: false, receiveShadows: false })
      else { part(ball, 'sphere', film, [1, 1, 1]); part(ball, 'sphere', shine, [.2, .2, .2], [.2, .34, .2]) }
      nodes.push({ root: own, ball, ring: part(own, 'cylinder', mark, [size * 1.1 * metres, .002, size * 1.1 * metres], [0, 1.5 * metres, 0]), gone: -1 })
    }
    nodes.forEach((node, i) => {
      const pickup = pickups[i]
      if (!pickup?.taken) node.gone = -1
      else if (node.gone < 0) node.gone = seconds
      const burst = node.gone < 0 ? 0 : (seconds - node.gone) / goneIn
      node.root.enabled = !!pickup && (pickup.taken ? burst < 1 : pickup.shown)
      if (!node.root.enabled) return
      const wide = size * metres * (star ? 1.25 : 1) * (1 + burst * .7 + .04 * Math.sin(seconds * 3 + i))
      node.root.setLocalPosition(pickup.x * metres, pickup.z * metres, pickup.y * metres)
      node.ball.setLocalPosition(0, (high + 5 * Math.sin(seconds * 2 + i * 1.3)) * metres, 0)
      node.ball.setLocalScale(wide, wide * (1 - burst * .5), wide)
      // Rocking a little.
      if (star) node.ball.setLocalEulerAngles(-72, 45 + 16 * Math.sin(seconds * 2.4 + i), 0)
      node.ring.enabled = !burst
    })
  }
}
