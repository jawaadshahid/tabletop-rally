import { Application, Asset, BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, Quat, StandardMaterial, Vec3,
  createGraphicsDevice, DEVICETYPE_WEBGL2 } from 'playcanvas'
import sceneUrl from './assets/checkmate-chase.glb?url&no-inline'
import { deskRallyCar } from './desk-drop-lab-render.ts'
import { deskCameraDistance, deskSharedView } from './desk-drop-camera.ts'
import { cameraPitch } from './isometric.ts'
import { checkmateScale } from './checkmate-route.ts'
import { cardCrossing, checkmateFixtures, checkmateLayout, hiddenCheckmateNodes } from './checkmate-course.ts'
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
    for (const name of hiddenCheckmateNodes) model.findByName(name)!.enabled=false
    for (const fixture of checkmateFixtures) {
      const source=model.findByName(fixture.source)!
      const original=checkmateLayout.instances.find(instance=>instance.name===fixture.source)!
      const clone=source.clone()
      const size=('collider' in original && original.collider && 'sizeCm' in original.collider ? original.collider.sizeCm : undefined) ?? fixture.sizeCm
      clone.name=fixture.name
      const [width,height,depth]=fixture.sizeCm
      clone.setLocalScale(width/(size[0] ?? width),height/(size[1] ?? height),depth/(size[2] ?? depth))
      clone.setLocalEulerAngles(0,fixture.rotation*deg,0)
      clone.setLocalPosition(...fixture.position)
      model.addChild(clone)
    }
    model.findByName('Snake head sign')!.setLocalPosition(.76,0,1.32)
    const verticesByAsset = new Map<string, number[]>()
    const nodes = moving.map(instance=>{
      const node = model.findByName(instance.name) as Entity | null
      if (!node) throw new Error('Checkmate model is missing '+instance.name)
      let vertices = verticesByAsset.get(instance.asset)
      if (!vertices) {
        vertices = []
        const unique = new Set<string>()
        for (const part of node.findComponents('render')) for (const mesh of part.meshInstances ?? []) {
          const points: number[] = []
          mesh.mesh?.getPositions(points)
          for(let i=0;i<points.length;i+=3){
            const vertex=[points[i],points[i+1],points[i+2]], key=vertex.join(',')
            if(!unique.has(key)){unique.add(key);vertices.push(...vertex)}
          }
        }
        verticesByAsset.set(instance.asset,vertices)
      }
      if (instance.asset==='Frosted-marble') for(const part of node.findComponents('render')) {
        for(const mesh of part.meshInstances ?? []) {
          const glass=(mesh.material as StandardMaterial).clone()
          glass.gloss=.93
          glass.specular=new Color(.72,.78,.77)
          glass.update()
          mesh.material=glass
        }
      }
      return { node, instance, vertices }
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
    const tile = (x:number,y:number,z:number,dx:number,dz:number,side:number,w:number,h:number,palette:number[],slope=0)=>{
      const point = (length:number,width:number)=>[x+dx*length-dz*(side+width),y+slope*length,z+dz*length+dx*(side+width)]
      for (const vertex of [point(-h,-w),point(-h,w),point(h,w),point(-h,-w),point(h,w),point(h,-w)]) {
        positions.push(...vertex);normals.push(0,1,0);colours.push(...palette,255)
      }
    }
    const [sx,sy,sz]=path[0], startHeading=Math.atan2(path[1][2]-sz,path[1][0]-sx)
    for(let row=0;row<2;row++)for(let lane=-4;lane<5;lane++)if((row+lane)%2===0)
      tile(sx+row*.012*Math.cos(startHeading),sy+.0024,sz+row*.012*Math.sin(startHeading),
        Math.cos(startHeading),Math.sin(startHeading),lane*.023,.010,.005,[241,218,176])
    const deck = cardCrossing.profileCm.map(point=>point.map(value=>value/100))
    const paperEdge=new StandardMaterial()
    paperEdge.diffuse=new Color(.72,.62,.47)
    paperEdge.update()
    for(let i=0;i<deck.length-1;i++) {
      const [x,y,z]=deck[i], [endX,endY,endZ]=deck[i+1]
      const length=Math.hypot(endX-x,endZ-z), dx=(endX-x)/length, dz=(endZ-z)/length
      const slope=(endY-y)/length, half=cardCrossing.widthCm/200
      const midX=(x+endX)/2,midY=(y+endY)/2,midZ=(z+endZ)/2
      const angle=Math.atan2(dx,dz)*deg, thickness=.008
      const root=new Entity('Card crossing section',app)
      root.setPosition(midX,midY-thickness/2,midZ)
      root.setEulerAngles(0,angle,0)
      const plank=new Entity('Rigid card deck',app)
      plank.addComponent('render',{type:'box',material:paperEdge})
      plank.setLocalEulerAngles(-Math.atan(slope)*deg,0,0)
      plank.setLocalScale(half*2,thickness,Math.hypot(length,endY-y))
      root.addChild(plank)
      app.root.addChild(root)
      const count=Math.ceil(length/.11)
      for(let row=0;row<count;row++) for(const lane of [-1,0,1]) {
        const along=length*(row+.5)/count
        const px=x+dx*along, py=y+slope*along+.002, pz=z+dz*along
        const side=lane*half*2/3, w=half/3-.001, h=length/count/2-.001
        tile(px,py,pz,dx,dz,side,w,h,[248,226,184],slope)
        tile(px,py+.0006,pz,dx,dz,side,w-.006,h-.007,[135,37,61],slope)
        tile(px,py+.0012,pz,dx,dz,side,.011,.014,[237,181,123],slope)
      }
      if(i===1) for(const direction of [-1,1]) {
        const support=new Entity('Laminated card stack pier',app)
        support.addComponent('render',{type:'box',material:paperEdge})
        support.setPosition(midX+direction*.06*dx,midY/2-thickness/2,midZ+direction*.06*dz)
        support.setEulerAngles(0,angle,0)
        support.setLocalScale(.19,midY-thickness,.072)
        app.root.addChild(support)
      }
    }
    // Short clusters reinforce decisions while fixed game pieces define the running lane.
    function arrows(samples:number[],palette:number[]) {
      for(const index of samples) {
        const [x,y,z]=path[index], before=path[index-1], after=path[index+1]
        const heading=Math.atan2(after[2]-before[2],after[0]-before[0])
        for(const arm of [-1,1]) {
          const a=heading-arm*.66, offset=arm*.017
          tile(x-Math.sin(heading)*offset,y+.0035,z+Math.cos(heading)*offset,
            Math.cos(a),Math.sin(a),0,.008,.026,palette)
        }
      }
    }
    arrows([21,24,33,36,49,52,69,72,89,92],[218,167,110])
    arrows([114,116,120,122,151,153,174,177],[230,212,165])
    arrows([185,188,224,226,232,235],[193,73,77])
    arrows([244,247,250,266,269,278,281,304,307],[229,189,102])
    arrows([318,321,331,334,360,363,380,383],[229,212,158])
    const snake=checkmateLayout.instances.find(item=>item.name==='Snake-slide')
    if (snake && 'collider' in snake && snake.collider.shape==='ribbon') {
      const profile=snake.collider.profileCm
      for(let i=3;i<profile.length-1;i+=4) {
        const [x,y,z]=profile[i].map(n=>n/100)
        const [nx,ny,nz]=profile[i+1].map(n=>n/100)
        const length=Math.hypot(nx-x,nz-z)
        tile(x,y+.002,z,(nx-x)/length,(nz-z)/length,0,.068,.013,[183,198,76],(ny-y)/length)
      }
    }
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
    const focus = new Vec3(), screen = new Vec3(), localUp = new Vec3()
    const rotationOffset = new Quat(), dominoFrom=new Quat(), dominoTo=new Quat(), dominoPose=new Quat()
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
        nodes.forEach(({node,instance,vertices},id)=>{
          const row = current.get(id), future = next.get(id)
          node.enabled = row?.length !== 1
          if (!node.enabled) return
          const [x,z,y] = instance.position
          const yaw = 2*Math.atan2(instance.rotation[1],instance.rotation[3])
          const heading = row?.[4] ?? yaw
          const angle = (future?.[4] ?? heading)-heading
          const at = (from:number|undefined,to:number|undefined,original:number) => {
            const prev = from === undefined ? original : from*metre
            return mix(prev,to === undefined ? prev : to*metre,progress)
          }
          node.setLocalEulerAngles(mix(row?.[5] ?? 0,future?.[5] ?? row?.[5] ?? 0,progress)*deg,
            (heading+Math.atan2(Math.sin(angle),Math.cos(angle))*progress)*deg,
            mix(row?.[6] ?? 0,future?.[6] ?? row?.[6] ?? 0,progress)*deg)
          if ('group' in instance && instance.group === 'domino-row') {
            dominoFrom.setFromEulerAngles((row?.[5] ?? 0)*deg,heading*deg,(row?.[6] ?? 0)*deg)
            dominoTo.setFromEulerAngles((future?.[5] ?? row?.[5] ?? 0)*deg,(future?.[4] ?? heading)*deg,
              (future?.[6] ?? row?.[6] ?? 0)*deg)
            node.setLocalRotation(dominoPose.slerp(dominoFrom,dominoTo,progress))
            node.setLocalPosition(at(row?.[1],future?.[1],x),at(row?.[3],future?.[3],z),at(row?.[2],future?.[2],y))
            return
          }
          rotationOffset.copy(node.getLocalRotation()).invert().transformVector(Vec3.UP,localUp)
          let lowest=Infinity
          for(let i=0;i<vertices.length;i+=3) {
            lowest=Math.min(lowest,vertices[i]*localUp.x+vertices[i+1]*localUp.y+vertices[i+2]*localUp.z)
          }
          // The simulation sends the contact height. Keep the lowest rotated vertex on it.
          node.setLocalPosition(at(row?.[1],future?.[1],x),
            at(row?.[3],future?.[3],z)-(Number.isFinite(lowest)?lowest:0),at(row?.[2],future?.[2],y))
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



