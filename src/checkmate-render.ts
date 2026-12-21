import { driftEffects } from './drift-effects.ts'
import { deskTexture, type DeskMaterial } from './desk-drop-materials.ts'
import { Application, Asset, Color, Entity, MeshInstance, Quat, StandardMaterial, Vec3, createGraphicsDevice, DEVICETYPE_WEBGL2 } from 'playcanvas'
import sceneUrl from './assets/checkmate-rebuild.glb?url&no-inline'
import { breakPanels, bridgeDrop, checkmateSurface, checkmateUnits, cm, mazeTrap, movablePieces, snapshotProps } from './checkmate-course.ts'
import { deskCameraDistance, trackFov } from './desk-drop-camera.ts'
import { rallyCarMesh, rallyCarEnamel, uploadMesh } from './rally-mesh.ts'
import type { LabDisplayCar } from './desk-drop-lab-render.ts'
import { cameraPitch } from './isometric.ts'
import { roomCamera } from './room-camera.ts'
import type { DeskPropChange } from './room-protocol.ts'

type View = {x:number;y:number;z:number}
const metres=1/(100*checkmateUnits)
const deg=180/Math.PI
const mix=(a:number,b:number,t:number)=>a+(b-a)*t

export async function checkmateRenderer(canvas:HTMLCanvasElement,tints:number[]){
  const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:true})
  const app=new Application(canvas,{graphicsDevice:device})
  try {
    const kit=new Asset('Checkmate Chase rebuild','container',{url:sceneUrl})
    app.assets.add(kit)
    await new Promise<void>((resolve,reject)=>{
      kit.once('load',()=>resolve())
      kit.once('error',reject)
      app.assets.load(kit)
    })
    if(!kit.resource)throw new Error("Checkmate Chase GLB did not load")
    const circuit=kit.resource.instantiateRenderEntity() as Entity
    app.root.addChild(circuit)
    const textures=new Map<DeskMaterial,ReturnType<typeof deskTexture>>()
    const finishes=new Set<StandardMaterial>()
    for(const part of circuit.findComponents('render')){
      for(const mesh of part.meshInstances??[]){
        const mat=mesh.material as StandardMaterial
        if(finishes.has(mat))continue
        finishes.add(mat)
        const name=mat.name
        const kind=/oak|maple|walnut|wood|blocks/i.test(name)?'wood'
          : /card stock/i.test(name)?'paper'
          : /black felt/i.test(name)?'felt'
          : /print/i.test(name)?'canvas'
          : /laminate|varnish|moulded/i.test(name)?'laminate'
          : /paint|skirting|stacking game/i.test(name)?'paint':undefined
        if(!kind)continue
        if(!textures.has(kind))textures.set(kind,deskTexture(device,kind))
        mat.diffuseMap=textures.get(kind)!
        mat.gloss={wood:.42,paper:.14,canvas:.23,felt:.08,laminate:.52,paint:.32}[kind]
        mat.update()
      }
    }
    const reference=circuit.findByName('scale-reference') as Entity
    const props=snapshotProps.map(item=>circuit.findByName(item.id)!)
    const paint=rallyCarEnamel()
    const cars=tints.map((tint,index)=>{
      const mesh=uploadMesh(device,rallyCarMesh(tint,index).mesh,metres)
      const car=new Entity('Driver '+(index+1),app)
      car.addComponent('render',{meshInstances:[new MeshInstance(mesh,paint)]})
      app.root.addChild(car)
      return car
    })
    const trails = driftEffects(app, checkmateSurface, metres)
    const markedTiles=props.map((node,index)=>snapshotProps[index].role==='bridge-deck'?
      (node as Entity).findComponents('render').flatMap(component=>component.meshInstances??[]).map(instance=>{
        const original=instance.material as StandardMaterial
        const marked=original.clone()
        marked.diffuse=original.diffuse.clone().mulScalar(.68)
        marked.update()
        return {instance,original,marked}
      }):[])
    reference.enabled=false
    const camera=new Entity('Checkmate camera',app)
    camera.addComponent('camera',{nearClip:.02,farClip:15,clearColor:new Color(.11,.091,.08)})
    app.root.addChild(camera)
    app.scene.ambientLight=new Color(.46,.46,.53)
    const light=new Entity('Warm game-room light',app)
    light.addComponent('light',{type:'directional',color:new Color(1,.9,.77),intensity:1.08,
      castShadows:true,shadowResolution:2048,shadowDistance:4.6,normalOffsetBias:.002,shadowBias:.12,shadowIntensity:.68})
    light.setEulerAngles(-36,132,0)
    app.root.addChild(light)
    const fill=new Entity('Cool game-room fill',app)
    fill.setRotation(new Quat().setFromDirections(Vec3.UP,new Vec3(.58,.38,.49).normalize()))
    fill.addComponent('light',{type:'directional',color:new Color(.75,.87,1),intensity:.24,castShadows:false})
    app.root.addChild(fill)
    const focus=new Vec3(), screen=new Vec3()
    const yaw=new Quat(),pitch=new Quat(),roll=new Quat()
    let width=0,height=0
    canvas.dataset.course='games'
    return (view:View,poses:(LabDisplayCar|undefined)[],changes:DeskPropChange[],upcoming?:DeskPropChange[],t=0,
      shared=false,identify?:LabDisplayCar,effect?:{orbit:number;zoom:number})=>{
      const w=canvas.clientWidth,h=canvas.clientHeight
      if(!w||!h)return
      if(w!==width||h!==height){
        const ratio=Math.min(window.devicePixelRatio||1,1.5)
        device.resizeCanvas(Math.ceil(w*ratio),Math.ceil(h*ratio));width=w;height=h
      }
      const current=new Map(changes.map(row=>[row[0],row]))
      const next=new Map(upcoming?.map(row=>[row[0],row]))
      for(const [i,node] of props.entries()){
        const from=current.get(i), to=next.get(i),item=snapshotProps[i]
        node.enabled=from?.length!==1
        for(const {instance,original,marked} of markedTiles[i])instance.material=from?marked:original
        if(!node.enabled)continue
        const x=from?.[1]??item.x,y=from?.[2]??item.y,z=from?.[3]??item.z
        node.setLocalPosition(mix(x,to?.[1]??x,t)*metres,mix(z,to?.[3]??z,t)*metres,mix(y,to?.[2]??y,t)*metres)
        if(i<movablePieces.length) {
          const angle=from?.[4]??(Math.PI/2-item.yaw), change=(to?.[4]??angle)-angle
          node.setLocalEulerAngles(item.rotation?.[0]??0,90-(angle+Math.atan2(Math.sin(change),Math.cos(change))*t)*deg,item.rotation?.[2]??0)
        }
      }
      for(const [i,car] of cars.entries()){
        const pose=poses[i]
        car.enabled=!!pose&&pose.phase!=='crashed'
        if(!pose||!car.enabled)continue
        const panel=pose.phase==='fall'&&breakPanels.find(item=>item.contains(pose.x,pose.y))
        const opening=pose.phase==='fall'?(panel?bridgeDrop(panel):mazeTrap(pose.x,pose.y)):undefined
        const drop=opening?Math.max(0,Math.min(1,(opening.lip-pose.z)/cm(1.8))):0
        car.setLocalScale(1-drop*.24,1-drop*.2,1-drop*.24)
        car.setPosition(pose.x*metres,pose.z*metres,pose.y*metres)
        yaw.setFromAxisAngle(Vec3.UP,-pose.heading*deg)
        pitch.setFromAxisAngle(Vec3.FORWARD,pose.pitch*deg)
        roll.setFromAxisAngle(Vec3.RIGHT,pose.roll*deg)
        car.setRotation(yaw.mul(pitch).mul(roll))
      }
      const orbit=Math.PI/4+(effect?.orbit??0)
      const distance=deskCameraDistance*metres
      camera.camera!.fov = trackFov(w, h, shared, effect?.zoom)
      focus.set(view.x*metres,view.z*metres,view.y*metres)
      camera.setPosition(focus.x+Math.cos(cameraPitch)*Math.cos(orbit)*distance,
        focus.y+Math.sin(cameraPitch)*distance,focus.z+Math.cos(cameraPitch)*Math.sin(orbit)*distance)
      camera.lookAt(focus)
      trails(poses)
      app.render()
      if(identify&&identify.phase!=='crashed'&&identify.phase!=='fall'){
        camera.camera!.worldToScreen(focus.set(identify.x*metres,identify.z*metres+.045,identify.y*metres),screen,w,h)
        if(screen.z>0&&screen.x>12&&screen.x<w-12&&screen.y>16&&screen.y<h)return {x:screen.x,y:screen.y}
      }
    }
  } catch(error) {
    app.destroy()
    throw error
  }
}

export async function checkmateRoomRenderer(canvas:HTMLCanvasElement,tints:number[]) {
  const draw=await checkmateRenderer(canvas,tints)
  return roomCamera((view, cars, world, shared, marker, effect) =>
    draw(view, cars, world.props, world.nextProps, world.progress, shared, marker, effect),
    { surface: checkmateSurface, followJump: false, useVictoryOrigin: false, victoryLift: 0 })
}
