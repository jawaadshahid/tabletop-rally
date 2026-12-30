import * as pc from 'playcanvas'
import {loadModel} from '../load-model.ts'
import kitUrl from '../assets/loft/loft-hazards.glb?url&no-inline'

type Shape='LoftVHS'|'LoftPendant'|'LoftPaperRoll'|'LoftPackingScatter'|'LoftInsulation'
export function hazardArt(app:pc.Application) {
  const templates=new Map<Shape,pc.Entity>()
  const shapes:Shape[]=['LoftVHS','LoftPendant','LoftPaperRoll','LoftPackingScatter','LoftInsulation']
  const ready=loadModel(app,'Loft hazard props',kitUrl).then(kit=>{
    const scene=kit.instantiateRenderEntity()
    for(const shape of shapes) {
      const source=scene.findByName(shape) as pc.Entity|null
      if(!source) throw new Error('Missing model '+shape)
      templates.set(shape,source.clone())
    }
    scene.destroy()
  }).catch(error=>console.warn('Loft hazard art unavailable',error))
  return {
    ready,
    samples(root:pc.Entity) {
      for(const template of templates.values()) root.addChild(template.clone())
    },
    make(name:Shape,root:pc.Entity,x:number,y:number,z:number,w:number,d:number,h:number,angle=0) {
      const model=templates.get(name)?.clone()
      if(!model) return
      model.setLocalPosition(x,z,y)
      model.setLocalScale(w,h,d)
      model.setLocalEulerAngles(0,-angle*180/Math.PI,0)
      root.addChild(model)
      return model
    },
  }
}
