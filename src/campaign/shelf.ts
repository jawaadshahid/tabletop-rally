import { Asset, Color, Entity, type Application, type StandardMaterial } from 'playcanvas'
import url from '../assets/campaign/shelf.glb?url&no-inline'
import { ramp } from './motion.ts'
import { lid } from './chest.ts'

export async function trophyShelf(app:Application, stage:Entity) {
  const asset = new Asset('Nursery trophy shelf','container',{url})
  app.assets.add(asset)
  const kit = await new Promise<Entity>((resolve,reject) => {
    asset.once('load',()=>resolve(asset.resource!.instantiateRenderEntity()))
    asset.once('error',reject)
    app.assets.load(asset)
  })
  const display = new Entity('Toy chest',app)
  stage.addChild(display)
  const shelf = kit.findByName('Shelf') as Entity
  const cup = kit.findByName('Cup') as Entity
  const pennant = kit.findByName('Pennant') as Entity
  shelf.reparent(display)
  shelf.setLocalPosition(lid.x-3,ramp.height,lid.z)
  shelf.setLocalEulerAngles(0,90,0)
  cup.reparent(shelf)
  const metal = (cup.render!.meshInstances[0].material as StandardMaterial).clone()
  for (const mesh of cup.render!.meshInstances) mesh.material = metal
  for (const [x,z] of [[-2.6,12.6],[-13,12.3],[-21,12.3],[-28.9,12.2],[-33.7,12],
    [ramp.foot,8.6],[ramp.foot,13.8],[ramp.lip,8.6],[ramp.lip,13.8]]) {
    const marker = pennant.clone()
    display.addChild(marker)
    marker.setLocalPosition(x,x===ramp.lip ? ramp.height : 0,z)
    marker.setLocalEulerAngles(0,90,0)
  }
  let previous=0, appeared=0
  return (visible:boolean,place:number,time:number) => {
    display.enabled = visible
    if (!visible) return
    cup.enabled = !!place
    if (!place) return
    if (previous!==place) {
      previous=place
      appeared=time
      metal.diffuse = new Color().fromString(['','#ffbf35','#c9dcf2','#cb7534'][place])
      metal.update()
    }
    const progress = Math.min(1,(time-appeared)*2)
    cup.setLocalPosition(0,.25*(1-progress)**2,0)
    cup.setLocalEulerAngles(0,360*progress,0)
  }
}
