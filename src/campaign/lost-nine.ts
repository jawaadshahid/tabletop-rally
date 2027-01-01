// Nine after a year in the wild patch: rusted, a mirror and a wheel gone, and no spoiler, which is what stopped the mower.
// art/campaign/export_lost_nine.py makes him out of Redline. The end of the chase (long-grass-render.ts) and the finale (thing-view.ts) have him.
import { StandardMaterial } from 'playcanvas'
import type { AppBase, Entity, RenderComponent } from 'playcanvas'
import nineUrl from '../assets/campaign/lost-nine.glb?url&no-inline'
import '../model-decoder.ts'
import { loadModel } from '../load-model.ts'

/** `metres` is how many of them a game unit is. */
export async function lostNine(app: AppBase, metres: number) {
  const whole = (await loadModel(app, 'Nine', nineUrl)).instantiateRenderEntity() as Entity
  const sky = (app.root.findComponents('render') as RenderComponent[]).flatMap(render => render.meshInstances ?? []).map(({ material }) => material as StandardMaterial).find(({ name }) => name === 'Paint')?.envAtlas
  for (const render of whole.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances) {
    const material = instance.material as StandardMaterial, glass = material.name === 'Murky glass'
    if (sky) { material.envAtlas = sky; material.reflectivity = glass ? .4 : .2; material.update() }
    instance.castShadows = !glass
  }
  const part = (name: string) => {
    const node = whole.findByName(name) as Entity
    app.root.addChild(node)
    node.setLocalScale(10 * metres, 10 * metres, 10 * metres)
    node.enabled = false
    return (at?: { x: number; y: number; z: number; heading: number }) => {
      node.enabled = !!at
      if (!at) return
      node.setPosition(at.x * metres, at.z * metres, at.y * metres)
      node.setEulerAngles(0, -at.heading * 180 / Math.PI, 0)
    }
  }
  return { place: part('Nine'), /** The wheel that came off, lying down. */ wheel: part('Loose wheel') }
}
