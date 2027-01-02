import { Entity, type StandardMaterial } from 'playcanvas'

// Only pool plain leaves owned by the preview. Imported models, multi-part
// obstacles and animated parents retain their normal PlayCanvas lifecycle.
export class Primitives {
  private owned=new WeakSet<Entity>()
  private boxes:Entity[]=[]
  private planes:Entity[]=[]
  get count() { return this.boxes.length+this.planes.length }
  take(type:'box'|'plane', material:StandardMaterial) {
    const node=(type==='box'?this.boxes:this.planes).pop()
    if(node) {
      node.render!.material=material
      node.enabled=true
      return node
    }
    const fresh=new Entity()
    fresh.addComponent('render',{type,material})
    this.owned.add(fresh)
    return fresh
  }
  destroy() {
    for (const node of [...this.boxes,...this.planes]) node.destroy()
    this.boxes.length=this.planes.length=0
  }
  *release(root:Entity) {
    let budget=12
    while(root.children.length) {
      const child=root.children[root.children.length-1] as Entity
      const type=child.render?.type
      if(this.count<192 && this.owned.has(child) && (type==='box'||type==='plane') && !child.children.length) {
        child.enabled=false
        root.removeChild(child)
        ;(type==='box'?this.boxes:this.planes).push(child)
      } else child.destroy()
      if(!--budget) {
        budget=12
        yield
      }
    }
    root.destroy()
  }
}
