import { Application, Asset, BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, StandardMaterial, Vec3,
  createGraphicsDevice, DEVICETYPE_WEBGL2 } from 'playcanvas'
import sceneUrl from './assets/checkmate-chase.glb?url&no-inline'
import { deskRallyCar } from './desk-drop-lab-render.ts'
import { deskCameraDistance, deskSharedView } from './desk-drop-camera.ts'
import { cameraPitch } from './isometric.ts'
import { checkmateScale } from './checkmate-route.ts'
import { checkmateLayout } from './checkmate-layout.ts'
import { victoryCamera } from './race-celebration.ts'
import type { DeskPropChange } from './room-protocol.ts'
import type { RoomPlayback } from './room-playback.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'

type Pose = Pick<LabCar,'x'|'y'|'z'|'heading'|'pitch'|'roll'|'phase'>
type View = { x: number; y: number; z: number }
type Frame = NonNullable<ReturnType<RoomPlayback['frame']>>
const metre = 1 / checkmateScale
const deg = 180 / Math.PI
const mix = (a: number,b: number,t: number) => a+(b-a)*t
const moving = checkmateLayout.instances.filter(node=>node.role === 'dynamic' || node.role === 'actuator')

export async function checkmateRenderer(canvas: HTMLCanvasElement, tints: number[]) {
  const device = await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:true})
  const app = new Application(canvas,{graphicsDevice:device})
  try {
    const kit = new Asset('Checkmate Chase', 'container', { url:sceneUrl })
    app.assets.add(kit)
    await new Promise<void>((resolve,reject)=>{
      kit.once('load',()=>resolve())
      kit.once('error',reject)
      app.assets.load(kit)
    })
    if (!kit.resource) throw new Error('Checkmate container returned no resource')
    const model = kit.resource.instantiateRenderEntity() as Entity
    app.root.addChild(model)
    model.findByName('7 cm scale reference')!.enabled = false
    const nodes = moving.map(instance=>{
      const node = model.findByName(instance.name) as Entity | null
      if (!node) throw new Error('Checkmate model is missing '+instance.name)
      return { node, instance }
    })
    const canopy = model.findByName('Card canopy') as Entity
    const canopyMeshes = canopy.findComponents('render').flatMap(render=>render.meshInstances ?? [])
    const canopyMaterials = canopyMeshes.map(mesh=>mesh.material)
    const ghost = canopyMeshes.map(mesh=>{
      const material = (mesh.material as StandardMaterial).clone()
      material.opacity=.25; material.blendType=BLEND_NORMAL; material.depthWrite=false
      material.update()
      return material
    })
    const lamps = ['Chess pendant','Cards pendant'].map(name=>model.findByName(name)!)
    const cue = new StandardMaterial()
    cue.diffuse = Color.WHITE
    cue.diffuseVertexColor = true
    cue.emissive = new Color(.12,.09,.07)
    cue.gloss = .19
    cue.update()
    const path = checkmateLayout.raceGeometry.main
    const trim = new Mesh(device), positions: number[] = [], colours: number[] = [], normals: number[] = []
    const cueColours = [[235,203,157],[227,179,127],[242,178,187],[189,208,158],[203,225,211]]
    const anchors = checkmateLayout.raceGeometry.checkpoints
    const tile = (x:number,y:number,z:number,dx:number,dz:number,side:number,w:number,h:number,palette:number[])=>{
      const point = (length:number,width:number)=>[x+dx*length-dz*(side+width),y,z+dz*length+dx*(side+width)]
      for (const vertex of [point(-h,-w),point(-h,w),point(h,w),point(-h,-w),point(h,w),point(h,-w)]) {
        positions.push(...vertex);normals.push(0,1,0);colours.push(...palette,255)
      }
    }
    let sector=0,carry=0
    for (let i=1;i<path.length;i++) {
      if (sector+1<anchors.length && i>=anchors[sector+1].routeSample) sector++
      const a=path[i-1],b=path[i],d=Math.hypot(b[0]-a[0],b[2]-a[2])
      carry+=d
      if (carry < .33 || !d) continue
      carry=0
      const dx=(b[0]-a[0])/d,dz=(b[2]-a[2])/d
      const edge=b[1]>.018?.094:.104
      tile(b[0],b[1]+.0022,b[2],dx,dz,-edge,.008,.015,cueColours[sector])
      tile(b[0],b[1]+.0022,b[2],dx,dz,edge,.008,.015,cueColours[sector])
    }
    const [sx,sy,sz]=path[0], startHeading=Math.atan2(path[1][2]-sz,path[1][0]-sx)
    for(let row=0;row<2;row++)for(let lane=-4;lane<5;lane++)if((row+lane)%2===0)
      tile(sx+row*.012*Math.cos(startHeading),sy+.0024,sz+row*.012*Math.sin(startHeading),
        Math.cos(startHeading),Math.sin(startHeading),lane*.023,.010,.005,[241,218,176])
    trim.setPositions(positions);trim.setNormals(normals);trim.setColors32(colours);trim.update()
    const motifs=new Entity('Sector tile cues and starting grid',app)
    motifs.addComponent('render',{meshInstances:[new MeshInstance(trim,cue)],castShadows:false})
    app.root.addChild(motifs)
    const camera = new Entity('Checkmate Chase camera',app)
    camera.addComponent('camera',{nearClip:.03,farClip:15,clearColor:new Color(.09,.078,.087)})
    app.root.addChild(camera)
    app.scene.ambientLight = new Color(.46,.41,.46)
    const key = new Entity('Warm ceiling bounce',app)
    key.addComponent('light',{type:'directional',color:new Color(1,.87,.71),intensity:1.05})
    key.setEulerAngles(55,28,0)
    app.root.addChild(key)
    for (const {id,position,colour} of checkmateLayout.lights) {
      const lamp = new Entity(id + ' pool of light',app)
      lamp.addComponent('light',{type:'omni',color:new Color().fromString(colour),intensity:1.1,range:2.4,castShadows:false})
      lamp.setPosition(position[0],position[1],position[2])
      app.root.addChild(lamp)
    }
    const carMaterial = new StandardMaterial()
    carMaterial.diffuse = Color.WHITE
    carMaterial.diffuseVertexColor = true
    carMaterial.gloss = .56
    carMaterial.update()
    const shadowMat = new StandardMaterial()
    shadowMat.diffuse=Color.BLACK; shadowMat.useLighting=false; shadowMat.opacity=.25
    shadowMat.blendType=BLEND_NORMAL;shadowMat.depthWrite=false;shadowMat.update()
    const cars = tints.map((tint,i)=>{
      const { mesh:data } = deskRallyCar(tint,i)
      const mesh = new Mesh(device), positions:number[] = [], colours:number[] = []
      for (let j=0;j<data.data.length;j+=6) {
        positions.push(...data.data.slice(j,j+3).map(x=>x*metre))
        colours.push(...data.data.slice(j+3,j+6).map(x=>Math.round(x**2.2*255)),255)
      }
      mesh.setPositions(positions); mesh.setNormals(data.normals); mesh.setColors32(colours); mesh.update()
      const car = new Entity('Driver '+(i+1),app)
      car.addComponent('render',{meshInstances:[new MeshInstance(mesh,carMaterial)]})
      app.root.addChild(car)
      const shadow = new Entity('Car contact shadow',app)
      shadow.addComponent('render',{type:'sphere',material:shadowMat,castShadows:false})
      shadow.setLocalScale(.070,.001,.038)
      app.root.addChild(shadow)
      return { car, shadow }
    })
    let width=0,height=0
    const focus = new Vec3(), screen = new Vec3()
    canvas.dataset.course='games'
    return {
      destroy: () => app.destroy(),
      draw(view: View, poses: (Pose | undefined)[], changes: DeskPropChange[], upcoming?: DeskPropChange[], progress=0,
        shared=false, identify?: Pose, effect?: { orbit: number; zoom: number }) {
        const w=canvas.clientWidth,h=canvas.clientHeight
        if (!w || !h) return
        if (w!==width || h!==height) {
          const ratio = Math.min(device.maxPixelRatio,window.devicePixelRatio || 1,1.5)
          device.resizeCanvas(Math.ceil(w*ratio),Math.ceil(h*ratio))
          width=w;height=h
        }
        const current = new Map(changes.map(row=>[row[0],row]))
        const next = new Map(upcoming?.map(row=>[row[0],row]))
        nodes.forEach(({node,instance},id)=>{
          const row = current.get(id), future = next.get(id)
          node.enabled = row?.length !== 1
          if (!node.enabled) return
          const [x,z,y] = instance.position
          const yaw = 2*Math.atan2(instance.rotation[1],instance.rotation[3])
          const heading = row?.[4] ?? yaw
          const angle = (future?.[4] ?? heading)-heading
          node.setLocalPosition(mix(row?.[1] !== undefined ? row[1]*metre : x,future?.[1] !== undefined ? future[1]*metre : row?.[1] !== undefined ? row[1]*metre : x,progress),
            mix(row?.[3] !== undefined ? row[3]*metre : z,future?.[3] !== undefined ? future[3]*metre : row?.[3] !== undefined ? row[3]*metre : z,progress),
            mix(row?.[2] !== undefined ? row[2]*metre : y,future?.[2] !== undefined ? future[2]*metre : row?.[2] !== undefined ? row[2]*metre : y,progress))
          node.setLocalEulerAngles(mix(row?.[5] ?? 0,future?.[5] ?? row?.[5] ?? 0,progress)*deg,
            (heading+Math.atan2(Math.sin(angle),Math.cos(angle))*progress)*deg,0)
        })
        cars.forEach(({car,shadow},i)=>{
          const pose = poses[i]
          car.enabled = !!pose && pose.phase !== 'crashed'
          shadow.enabled = car.enabled
          if (!pose || !car.enabled) return
          car.setPosition(pose.x*metre,pose.z*metre,pose.y*metre)
          car.setEulerAngles(-pose.roll*deg,-pose.heading*deg,pose.pitch*deg)
          shadow.setPosition(pose.x*metre,Math.max(.001,pose.z*metre+.001),pose.y*metre)
          shadow.setEulerAngles(0,-pose.heading*deg,0)
        })
        const underCanopy=poses.some(p=>p && Math.hypot(p.x*metre-1,p.y*metre+.03)<.30)
        canopyMeshes.forEach((mesh,i)=>{mesh.material=(underCanopy?ghost:canopyMaterials)[i]})
        lamps.forEach((lamp,i)=>{
          const [x,,y]=checkmateLayout.lights[i].position
          lamp.enabled=!poses.some(p=>p && Math.hypot(p.x*metre-x,p.y*metre-y)<.62)
        })
        const orbit = Math.PI/4+(effect?.orbit ?? 0),distance = deskCameraDistance*metre
        const halfHeight = shared ? deskSharedView.height/2 : Math.max(265,430*h/w)
        camera.camera!.fov = 2*Math.atan(halfHeight / deskCameraDistance / (effect?.zoom ?? 1))*deg
        focus.set(view.x*metre,view.z*metre,view.y*metre)
        camera.setPosition(focus.x + Math.cos(cameraPitch)*Math.cos(orbit)*distance,
          focus.y + Math.sin(cameraPitch)*distance,focus.z + Math.cos(cameraPitch)*Math.sin(orbit)*distance)
        camera.lookAt(focus)
        app.render()
        if (identify && identify.phase !== 'crashed') {
          camera.camera!.worldToScreen(focus.set(identify.x*metre,identify.z*metre+.045,identify.y*metre),screen,w,h)
          if (screen.z > 0 && screen.x > 12 && screen.x < w-12 && screen.y > 16 && screen.y < h) return { x:screen.x,y:screen.y }
        }
      },
    }
  } catch(error) {
    app.destroy()
    throw error
  }
}

export async function checkmateRoomRenderer(canvas:HTMLCanvasElement,tints:number[]) {
  const renderer = await checkmateRenderer(canvas,tints)
  const view:View = {x:0,y:0,z:0}
  let round:number|undefined, recovery:number|undefined
  return (frame:Frame,slot:number,delta:number,identify=false)=>{
    const world = frame.desk
    if (!world) return
    let cars = frame.cars.map((car,i)=>{
      const motion = world.cars[i]
      return car && car.z !== undefined && motion ? {...car,...motion,z:car.z} : undefined
    })
    const local = cars[slot]
    const target = frame.camera ?? local
    if (!target) return
    const blend=frame.camera || world.round!==round || local?.recovery!==recovery ? 1 : 1-Math.exp(-Math.min(delta,50)/130)
    view.x=mix(view.x,target.x,blend);view.y=mix(view.y,target.y,blend);view.z=mix(view.z,target.z ?? 0,blend)
    round=world.round;recovery=local?.recovery
    const effect=victoryCamera()
    if (effect) {
      const winner=effect.pose?.desk && effect.pose.car.z !== undefined
        ? {...effect.pose.car,...effect.pose.desk,z:effect.pose.car.z} : cars[effect.slot]
      if (winner) {
        view.x=mix(view.x,winner.x,effect.push*(1-effect.pull))
        view.y=mix(view.y,winner.y,effect.push*(1-effect.pull))
        if (effect.pose && !effect.showGrid) {
          cars = cars.map((car,i)=>i===effect.slot?{...winner,recovery:car?.recovery ?? 0}:undefined)
        }
      }
    }
    return renderer.draw(view,cars,world.props,world.nextProps,world.progress,!!frame.camera,identify?local:undefined,effect)
  }
}

