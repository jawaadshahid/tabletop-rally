import '../model-decoder.ts'
import type { Application, Entity } from 'playcanvas'
import type { Part } from './route.ts'
import { loadModel } from '../load-model.ts'

// Optional static kits must fit the preview's shared startup budget.
const files = import.meta.glob<string>(['../assets/loft/*-up.glb','../assets/loft/*-down.glb'],{query:'?url&no-inline',import:'default',eager:true})
export function sectionArt(app:Application) {
  const templates=new Map<string,Entity>()
  const ready=Promise.all(Object.entries(files).map(async ([path,file])=>{
    try {
      const kit=await loadModel(app,path,file)
      const scenery=kit.instantiateRenderEntity()
      scenery.setLocalScale(545,545,545)
      templates.set(path,scenery)
    } catch(error) {
      console.warn('Loft artwork unavailable',path,error)
    }
  }))
  return {
    ready,
    samples(root:Entity) {
      for(const template of templates.values()) root.addChild(template.clone())
    },
    attach(part:Part,root:Entity) {
      const variant=part.sign>0 ? 'down' : 'up'
      const template=templates.get('../assets/loft/'+part.id+'-'+variant+'.glb')
      if(template) root.addChild(template.clone())
    },
  }
}
