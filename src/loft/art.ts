import '../model-decoder.ts'
import type { Application, Entity } from 'playcanvas'
import type { Part } from './route.ts'
import { loadModel } from '../load-model.ts'

// Static scenery only. Hazard animation, driving surfaces and collision belong
// to the generated section. Share the imported asset across all its instances.
const files = import.meta.glob<string>('../assets/loft/*.glb',{query:'?url&no-inline',import:'default',eager:true})
export function sectionArt(app:Application) {
  type Kit = { instantiateRenderEntity():Entity }
  const kits = new Map<string,Promise<Kit>>()
  return async (part:Part, root:Entity) => {
    const variant = part.sign>0 ? 'down' : 'up'
    const file = files['../assets/loft/'+part.id+'-'+variant+'.glb']
    if (!file) return
    if (!kits.has(file)) kits.set(file,loadModel<Kit>(app,part.name,file))
    try {
      const kit = await kits.get(file)!
      if (!root.parent) return // already retired while downloading
      const scenery = kit.instantiateRenderEntity()
      scenery.setLocalScale(545,545,545)
      root.addChild(scenery)
    } catch (error) {
      console.warn('Loft artwork unavailable',file,error)
    }
  }
}
