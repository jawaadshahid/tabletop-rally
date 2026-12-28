import type { Application, Entity, RenderComponent, StandardMaterial } from 'playcanvas'
import { garageCars } from '../garage/cars.ts'
import { loadModel } from '../load-model.ts'

// Only load models in the current field. Keep the blockout until its GLB arrives.
export function carModels(app:Application) {
  const kits = new Map<number,ReturnType<typeof loadModel<{instantiateRenderEntity():Entity}>>>()
  const selected = new WeakMap<Entity,number>()
  return async (root:Entity, index:number, colour:string) => {
    if (selected.get(root)===index) return
    selected.set(root,index)
    const model = garageCars[index]
    try {
      if (!kits.has(index)) kits.set(index,loadModel(app,model.name,model.model))
      const kit = await kits.get(index)!
      if (selected.get(root)!==index) return
      const body = kit.instantiateRenderEntity()
      body.setLocalScale(10,10,10)
      let paint:StandardMaterial | undefined
      for (const render of body.findComponents('render') as RenderComponent[]) {
        for (const mesh of render.meshInstances) {
          if (mesh.material?.name !== 'Paint') continue
          paint ??= mesh.material.clone() as StandardMaterial
          paint.diffuse.fromString(colour)
          paint.update()
          mesh.material = paint
        }
      }
      body.once('destroy',()=>paint?.destroy())
      for (const child of [...root.children]) child.destroy()
      root.addChild(body)
    } catch (error) {
      console.warn('Loft car model unavailable',error)
    }
  }
}
