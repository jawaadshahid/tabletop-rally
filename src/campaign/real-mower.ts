// The mower in the campaign's film: the very one that lies upside down in the Garage a year later, the right way up. art/campaign/export_mower.py
// makes it out of the Garage's own. The chase (long-grass-render.ts) and the finale (thing-view.ts) have it too.
import { StandardMaterial } from 'playcanvas'
import type { AppBase, Entity, RenderComponent } from 'playcanvas'
import mowerUrl from '../assets/campaign/mower.glb?url'
import '../model-decoder.ts'
import { loadModel } from '../load-model.ts'
import { clippings } from './rough-mower.ts'

/** Half its width over the wheels, in units of the Garden, and how far its front edge is ahead of its engine. */
export const mowerHalf = 165, mowerEngine = 185

/** `metres` is how many of them a game unit is. Its front edge is at its own x = 0. */
export async function realMower(app: AppBase, metres: number) {
  const mower = (await loadModel(app, 'Mower', mowerUrl)).instantiateRenderEntity()
  mower.name = 'Mower'
  // What the cars mirror, it mirrors: the Garden's sky.
  const paint = (app.root.findComponents('render') as RenderComponent[]).flatMap(render => render.meshInstances ?? []).map(({ material }) => material as StandardMaterial).find(({ name }) => name === 'Paint')
  for (const render of mower.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances) {
    const material = instance.material as StandardMaterial
    if (paint?.envAtlas) { material.envAtlas = paint.envAtlas; material.reflectivity = .35; material.update() }
    // Each part that throws a shadow is drawn a second time: these four are its whole outline.
    instance.castShadows = /green|Black plastic|catcher|shroud|Tyre/.test(material.name)
  }
  app.root.addChild(mower as Entity)
  const fling = clippings(app, mower as Entity)
  let busy = false
  return {
    place(x: number, y: number, z: number, heading: number, roll = 0) {
      mower.setPosition(x * metres, z * metres, y * metres)
      mower.setEulerAngles(roll * 180 / Math.PI, -heading * 180 / Math.PI, 0)
    },
    /** `t` is how long ago it caught the car. With none, everything is put away. */
    caught(t?: number) {
      if (t === undefined && !busy) return
      busy = t !== undefined
      fling(t ?? -1)
    },
  }
}
