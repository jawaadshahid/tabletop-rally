import { Asset, Entity, type Application } from 'playcanvas'
import url from '../assets/campaign/driver.glb?url&no-inline'
import { carHalfLength } from '../car-bounds.ts'
import { nursery } from '../nursery/nursery-course.ts'

export const height = .45 * 2 * carHalfLength * 18 / nursery.track.unitsPerMetre

export async function makeDriver(parent: Entity, app: Application) {
  const asset = new Asset('Pilot', 'container', { url })
  app.assets.add(asset)
  const model = await new Promise<Entity>((resolve,reject) => {
    asset.once('load', () => resolve(asset.resource!.instantiateRenderEntity()))
    asset.once('error', reject)
    app.assets.load(asset)
  })
  const root = new Entity('On foot', app)
  parent.addChild(root)
  root.addChild(model)
  const scale = height / 1.8
  model.setLocalScale(scale,scale,scale)
  const bone = (name:string) => {
    const joint = model.findByName(name)
    if (!joint) throw new Error('Missing driver bone ' + name)
    return joint
  }
  const pelvis = bone('Hips'), spine = bone('Chest'), neck = bone('Head')
  const sides = ['L','R'].map((suffix,i) => ({
    side: i ? -1 : 1, hip: bone('Thigh'+suffix), knee: bone('Knee'+suffix),
    ankle: bone('Foot'+suffix), shoulder: bone('Arm'+suffix),
    elbow: bone('Elbow'+suffix), wrist: bone('Hand'+suffix),
  }))
  let stride = 0, facing = 0, weight = 0, landing = 0, airborne = false
  function pose(dt:number, distance:number, heading:number, grounded:boolean, vy:number, time:number) {
    const turn = heading-facing
    facing += Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*17))
    root.setLocalEulerAngles(0,facing*180/Math.PI,0)
    if (grounded && airborne) landing = 1
    airborne = !grounded
    landing *= Math.exp(-dt*12)
    weight += (Math.min(1,distance/Math.max(.001,dt*3))-weight)*(1-Math.exp(-dt*14))
    if (grounded) stride += distance*2*Math.PI/(height*2.85)
    const swing = Math.sin(stride)*weight
    pelvis.setLocalPosition(0,.901 + .037*weight*Math.cos(2*stride)-landing*.14,0)
    pelvis.setLocalEulerAngles(0,8*swing,0)
    spine.setLocalEulerAngles(-5-11*weight-landing*18+Math.sin(time*3),-17*swing,3*swing)
    neck.setLocalEulerAngles(6+weight*7,9*swing,0)
    for (const {side,hip,knee,ankle,shoulder,elbow,wrist} of sides) {
      const lift = Math.max(0,side*Math.cos(stride))
      const thigh = grounded ? 7+side*swing*43+lift*weight*25+landing*32 : 38+side*25+vy*2
      const bend = grounded ? 12+lift*weight*78+landing*53 : 66+side*18
      hip.setLocalEulerAngles(thigh,0,side*1.5)
      knee.setLocalEulerAngles(-bend,0,0)
      ankle.setLocalEulerAngles(bend-thigh-20*lift*weight,0,0)
      shoulder.setLocalEulerAngles(-13-side*swing*48,0,side*(grounded?4:42))
      elbow.setLocalEulerAngles(26+weight*53+side*swing*12,0,0)
      wrist.setLocalEulerAngles(-9,0,0)
    }
  }
  return { root, pose, head: neck as Entity, hand: bone('HandL') as Entity }
}
