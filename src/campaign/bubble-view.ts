// The bubbles of the Nursery's task, over the road: round, see-through and bright at the rim, each with a ring on the road under it to
// steer for. A popped one swells and is gone.
import { BLEND_NORMAL, Color, Entity, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { Bubble } from './nursery-events.ts'

const size = 58, high = 34, popFor = .18
export function bubbleView(app: AppBase, metres: number) {
  const skin = (colour: Color, opacity: number) => {
    const material = new StandardMaterial()
    Object.assign(material, { useLighting: false, useFog: false, useSkybox: false, diffuse: new Color(0, 0, 0), emissive: colour, opacity, blendType: BLEND_NORMAL, depthWrite: false })
    material.update()
    return material
  }
  const film = skin(new Color(.55, .86, 1), .42), shine = skin(new Color(1, 1, 1), .92), mark = skin(new Color(.5, .9, 1), .5)
  const part = (parent: Entity, type: 'sphere' | 'cylinder', material: StandardMaterial, scale: [number, number, number], at: [number, number, number] = [0, 0, 0]) => {
    const node = new Entity('Bubble ' + type, app)
    node.addComponent('render', { type, material, castShadows: false, receiveShadows: false })
    node.setLocalScale(...scale)
    node.setLocalPosition(...at)
    parent.addChild(node)
    return node
  }
  const nodes: { root: Entity; ball: Entity; ring: Entity; popped: number }[] = []
  return (bubbles: readonly Bubble[], seconds: number) => {
    while (nodes.length < bubbles.length) {
      const root = new Entity('Bubble', app), ball = new Entity('Bubble ball', app)
      app.root.addChild(root)
      root.addChild(ball)
      part(ball, 'sphere', film, [1, 1, 1])
      part(ball, 'sphere', shine, [.2, .2, .2], [.2, .34, .2])
      nodes.push({ root, ball, ring: part(root, 'cylinder', mark, [size * 1.1 * metres, .002, size * 1.1 * metres], [0, 1.5 * metres, 0]), popped: -1 })
    }
    nodes.forEach((node, i) => {
      const bubble = bubbles[i]
      if (!bubble?.popped) node.popped = -1
      else if (node.popped < 0) node.popped = seconds
      const burst = node.popped < 0 ? 0 : (seconds - node.popped) / popFor
      node.root.enabled = !!bubble && burst < 1
      if (!node.root.enabled) return
      const wide = size * metres * (1 + burst * .7 + .04 * Math.sin(seconds * 3 + i))
      node.root.setLocalPosition(bubble.x * metres, bubble.z * metres, bubble.y * metres)
      node.ball.setLocalPosition(0, (high + 5 * Math.sin(seconds * 2 + i * 1.3)) * metres, 0)
      node.ball.setLocalScale(wide, wide * (1 - burst * .5), wide)
      node.ring.enabled = !burst
    })
  }
}
