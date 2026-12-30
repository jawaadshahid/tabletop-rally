import { insulation } from './hazards.ts'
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
      const model=shape==='LoftInsulation' ? blanket(app,source.render!.meshInstances[0].material!) : source.clone()
      templates.set(shape,model)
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

// One continuous blanket on the simulation's curved patch. Use the fibre map
// from the kit and share the mesh between signs by reflecting its parent.
function blanket(app:pc.Application,material:pc.Material) {
  const pos:number[]=[],uv:number[]=[],indices:number[]=[]
  for(let i=0;i<=64;i++) for(let j=0;j<=16;j++) {
    const k=i*17+j
    const edge=Math.min(i,64-i,j,16-j)
    const fuzz=Math.sin(k*k*67.57)*1.5+Math.cos(k*11.133)
    const x=440+i*5+(i===0||i===64?fuzz:0)
    const z=insulation(x)+(j-8)*5.25+(j===0||j===16?fuzz:0)
    const h=edge===0?.2:4+fuzz+1.2*Math.sin(i*.38+j*.65)
    pos.push(x,h,z)
    uv.push(i/10,j/8)
    if(i&&j) indices.push(k-18,k-17,k,k-18,k,k-1)
  }
  const mesh=new pc.Mesh(app.graphicsDevice)
  mesh.setPositions(pos)
  mesh.setNormals(pc.calculateNormals(pos,indices))
  mesh.setUvs(0,uv)
  mesh.setIndices(indices)
  mesh.update()
  const node=new pc.Entity('Curved insulation')
  node.addComponent('render',{meshInstances:[new pc.MeshInstance(mesh,material,node)]})
  return node
}
