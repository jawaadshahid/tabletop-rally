import { Asset, Entity, type Application } from 'playcanvas'
import url from '../assets/campaign/pip.glb?url&no-inline'
import { pip, block, type mission } from './mission.ts'
import { height, type makeDriver } from './driver.ts'

export async function marshal(app:Application, stage:Entity, driver:Awaited<ReturnType<typeof makeDriver>>) {
  const asset = new Asset('Wind-up marshal','container',{url})
  app.assets.add(asset)
  const kit = await new Promise<Entity>((resolve,reject) => {
    asset.once('load',()=>resolve(asset.resource!.instantiateRenderEntity()))
    asset.once('error',reject)
    app.assets.load(asset)
  })
  function place(name:string,parent:Entity,x:number,y:number,z:number) {
    const node = kit.findByName(name) as Entity
    node.reparent(parent)
    node.setLocalPosition(x,y,z)
    return node
  }
  const body = place('Pip',stage,pip.x,0,pip.z)
  body.setLocalEulerAngles(0,165,0)
  const key = place('Key',body,0,.98,0)
  const arm = place('Arm',body,-.282,.462,0)
  const other = arm.clone()
  body.addChild(other)
  other.setLocalPosition(.282,.462,0)
  other.setLocalEulerAngles(0,0,16)
  const trim = place('Trim',driver.head,0,0,0)
  const flag = place('Flag',stage,block.x,block.y+.08,block.z)
  let held = ''
  return (state:ReturnType<typeof mission>,time:number,age:number) => {
    body.enabled = age < 1.25
    if (!body.enabled) return
    const returned = state.flag==='returned'
    trim.enabled = returned
    key.setLocalEulerAngles(0,Math.floor(time*5)*12,0)
    arm.setLocalEulerAngles(0,0,returned ? -115+Math.sin(time*(age<0?4:13))*27 : -17+Math.sin(time*3)*8)
    if (held!==state.flag) {
      held=state.flag
      if (returned) {
        flag.reparent(arm)
        flag.setLocalPosition(0,-.27,0)
        flag.setLocalScale(1,1,1)
        flag.setLocalEulerAngles(0,0,100)
      } else if (held==='carried') {
        flag.reparent(driver.hand)
        flag.setLocalPosition(0,-.06,0)
        const scale = 1.8/height
        flag.setLocalScale(scale,scale,scale)
      }
    }
    if (held==='missing') flag.setLocalEulerAngles(0,Math.sin(time*2)*24,-8)
    if (held==='carried') flag.setEulerAngles(0,0,-10)
  }
}
