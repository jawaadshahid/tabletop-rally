import * as pc from 'playcanvas'
import { broken, jumpHeight, opening } from './hazards.ts'
import { floorOpenings } from './floor-layout.ts'
import type { Part } from './route.ts'
import { forkLane, forkProfile, hatchBridge, transitionProfile, profileHeight, elevation, eavesBank } from './elevation.ts'
import type { Primitives } from './primitives.ts'
import type { loftStorage } from './storage.ts'

// A real split through three slats. The cut edges expose the same void that
// is revealed when the panel falls. Keep one mesh for the whole preview.
function splitPanel(app:pc.Application) {
  const pos:number[]=[], uv:number[]=[], indices:number[]=[]
  function quad(...points:number[][]) {
    const i=pos.length/3
    for(const [x,h,z] of points) {
      pos.push(x,h,z)
      uv.push((x+70+h)/140,(z+52+h)/104)
    }
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  const splits=[[-17,-5,-18,8,-4,2],[7,16,4,27,16,-6],[-7,-19,-6,-27,-4,1]]
  splits.forEach((edge,row)=>{
    const z=-52+row*35
    for(let i=0;i<edge.length-1;i++) {
      const near=z+i*6.8, far=near+6.8
      for(const side of [-1,1]) {
        const a=edge[i]+side*(i%2?2:4), b=edge[i+1]+side*(i%2?4:2)
        const left=side<0?-69:a, right=side<0?a:69
        const l=side<0?-69:b, r=side<0?b:69
        quad([left,2,near],[l,2,far],[r,2,far],[right,2,near])
        const face=[[a,2,near],[b,2,far],[b,-6,far],[a,-6,near]]
        quad(...(side<0?face:face.reverse()))
        if(i===0) quad([left,2,near],[right,2,near],[right,-6,near],[left,-6,near])
        if(i===edge.length-2) quad([r,2,far],[l,2,far],[l,-6,far],[r,-6,far])
      }
    }
  })
  const mesh=new pc.Mesh(app.graphicsDevice)
  const normals=pc.calculateNormals(pos,indices)
  mesh.setPositions(pos)
  mesh.setIndices(indices)
  mesh.setNormals(normals)
  mesh.setUvs(0,uv)
  mesh.setVertexStream(pc.SEMANTIC_TANGENT,pc.calculateTangents(pos,normals,uv,indices),4)
  mesh.update()
  mesh.incRefCount()
  app.once('destroy',()=>{ mesh.decRefCount(); if(!mesh.refCount) mesh.destroy() })
  return mesh
}

export function prepareDecks(app:pc.Application,pool:Primitives) {
  const split=splitPanel(app)
  function finish(name:string,w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void,clear=false) {
    const canvas=document.createElement('canvas')
    canvas.width=w
    canvas.height=h
    const c=canvas.getContext('2d')!
    paint(c)
    // Small chips in the paint and wear along the grain.
    c.globalCompositeOperation='source-atop'
    for(let i=0;i<w*h/14;i++) {
      c.fillStyle=i%3?'#fdf4c125':'#31191345'
      c.fillRect(i*43.7%w,i*i*12.37%h,1+i%6,1)
    }
    const map=new pc.Texture(app.graphicsDevice,{name,width:w,height:h,mipmaps:true})
    map.setSource(canvas)
    const mat=new pc.StandardMaterial()
    mat.diffuseMap=map
    if(clear) {
      mat.opacityMap=map
      mat.opacityMapChannel='a'
      mat.blendType=pc.BLEND_NORMAL
      mat.depthWrite=false
    }
    mat.update()
    return mat
  }
  const caution=finish('Loft warning tape',32,256,c=>{
    c.fillStyle='#2c2627'
    c.fillRect(0,0,32,256)
    c.save()
    c.transform(1,-.72,0,1,0,0)
    c.fillStyle='#ffbe46'
    for(let i=0;i<300;i+=48) c.fillRect(0,i,32,24)
    c.restore()
    c.fillStyle='#fff4c692'
    c.fillRect(1,0,2,256)
    c.fillStyle='#26160683'
    c.fillRect(29,0,3,256)
    for(const y of [13,243]) {
      for(const [i,colour] of ['#302a28','#979390','#ffefcf'].entries()) {
        c.fillStyle=colour
        c.beginPath()
        c.arc(16,y-i,6-i*1.8,0,Math.PI*2)
        c.fill()
      }
    }
  })
  const paint=finish('Loft ramp stencil',256,256,c=>{
    for(const y of [4,243]) {
      c.fillStyle='#ef9d36'
      c.fillRect(0,y,256,9)
      c.fillStyle='#ffe890'
      c.fillRect(0,y+2,256,2)
    }
    for(const x of [70,121,172]) {
      c.fillStyle='#ffefc7'
      c.beginPath()
      c.moveTo(x,87)
      c.lineTo(x+18,87)
      c.lineTo(x+52,128)
      c.lineTo(x+18,169)
      c.lineTo(x,169)
      c.lineTo(x+34,128)
      c.fill()
    }
  },true)
  const pad=finish('Loft quilted bridge',128,128,c=>{
    const roll=c.createLinearGradient(0,0,32,0)
    for(const [i,colour] of ['#254749','#599c97','#85c7ba','#549a94','#153c42'].entries())
      roll.addColorStop(i/4,colour)
    for(let i=0;i<4;i++) {
      c.fillStyle=roll
      c.fillRect(0,0,32,128)
      c.fillStyle='#fae9a2'
      c.fillRect(10,0,8,128)
      c.translate(32,0)
    }
    c.setTransform(1,0,0,1,0,0)
    c.setLineDash([4,3])
    for(const y of [6,122]) {
      c.strokeStyle='#213e40'
      c.lineWidth=3
      c.strokeRect(-5,y,138,1)
    }
  })
  function plate(parent:pc.Entity,mat:pc.StandardMaterial,x:number,y:number,h:number,w:number,d:number,angle=0) {
    const node=pool.take('plane',mat)
    node.setLocalPosition(x,h,y)
    node.setLocalScale(w,1,d)
    node.setLocalEulerAngles(0,0,angle*180/Math.PI)
    parent.addChild(node)
  }

  // Shared profile knots describe the tops of the actual planks. No new
  // textures, per-frame mesh generation or external assets are required.
  function* ramp(root:pc.Entity,points:ReadonlyArray<readonly [number,number]>,y:number,width:number,storage:ReturnType<typeof loftStorage>,markings=true) {
    for(let i=1;i<points.length;i++) {
      const [a,ha]=points[i-1],[b,hb]=points[i]
      const angle=Math.atan2(hb-ha,b-a),x=(a+b)/2,h=(ha+hb)/2
      const length=Math.hypot(b-a,hb-ha)
      const plank=storage.timber(root,x+5*Math.sin(angle),y,h-5*Math.cos(angle),length,width,10)
      plank.setLocalEulerAngles(0,0,angle*180/Math.PI)
      if(markings && b-a>=120) plate(root,paint,x,y,h+.45,Math.min(length,100),Math.min(width,88),angle)
      yield
    }
  }

  function bankedDeck(root:pc.Entity,p:Part,storage:ReturnType<typeof loftStorage>) {
    // Small, shared-profile grid: finely subdivide the two tapered banks
    // so the triangular rendered surface tracks the bilinear driving height.
    const positions:number[]=[],uv:number[]=[],indices:number[]=[]
    const columns=[-105,-52.5,0,52.5,105]
    for(let x=0;x<=1200;x+=20) for(const y of columns) {
      positions.push(x,elevation(p,x,y),y)
      uv.push(x/240,(y+105)/105)
      const i=positions.length/3-1
      if(x && y!==columns[0]) indices.push(i-6,i-5,i,i-6,i,i-1)
    }
    const mesh=new pc.Mesh(app.graphicsDevice)
    const normals=pc.calculateNormals(positions,indices)
    mesh.setPositions(positions);mesh.setUvs(0,uv);mesh.setNormals(normals);mesh.setIndices(indices)
    mesh.setVertexStream(pc.SEMANTIC_TANGENT,pc.calculateTangents(positions,normals,uv,indices),4)
    mesh.update()
    const surface=new pc.Entity('Banked eaves boards')
    surface.addComponent('render',{meshInstances:[new pc.MeshInstance(mesh,storage.timberMaterial,surface)]})
    root.addChild(surface)
    for(const x of [300,600,900]) {
      const angle=Math.atan2(elevation(p,x+1)-elevation(p,x-1),2)
      const mark=pool.take('plane',paint)
      mark.setLocalPosition(x,elevation(p,x)+.65,0)
      mark.setLocalScale(100,1,88)
      mark.setLocalEulerAngles(-Math.atan(eavesBank(p,x))*180/Math.PI,0,angle*180/Math.PI)
      root.addChild(mark)
    }
  }

  function* decks(root:pc.Entity,part:Part,updates:Array<()=>void>,storage:ReturnType<typeof loftStorage>) {
    const {id}=part
    const profile=transitionProfile(part)
    if(profile) {
      // Full-width grid bays at both ends, a continuous deck supported by
      // stacked archive boxes or exposed timber under the eaves.
      if(id==='eaves') bankedDeck(root,part,storage)
      else yield* ramp(root,profile,0,210,storage)
      for(let x=60;x<1200;x+=120) {
        const h=profileHeight(profile,x)
        if(h<15) continue
        if(id==='box-stairs') {
          for(const y of [-58,58]) {
            const layers=Math.ceil((h-10)/32)
            for(let layer=0;layer<layers;layer++) {
              const bottom=layer*32
              const tall=Math.min(32,h-10-bottom)
              storage.supportBox(root,x,y,bottom,114,110,tall,layer+Math.floor(x/120))
            }
          }
        } else {
          storage.timber(root,x,0,h/2-5,16,210,h-10,0,true)
          // Low roof timber behind the driving lane, not overhead occlusion.
          for(const side of [-1,1]) {
            const edge=elevation(part,x,side*105)
            if(edge>12) storage.timber(root,x,side*100,edge/2-5,20,16,edge-10,0,true)
            storage.timber(root,x,side*235,h/2,22,18,h,0,true)
            storage.timber(root,x,side*235,h+24,110,18,26,0,true)
          }
        }
        yield
      }
    }
    if(id==='loft-fork') {
      const centre=part.sign*(forkLane.near+forkLane.far)/2
      const width=forkLane.far-forkLane.near
      yield* ramp(root,forkProfile.slice(1,-1),centre,width,storage)
      for(let x=375;x<880;x+=95) {
        const h=profileHeight(forkProfile,x)
        if(h>12) storage.timber(root,x,centre,h/2-5,14,width,h-10,0,true)
        yield
      }
      // Stripe the padded low lane so the choice is readable from above.
      plate(root,pad,600,-part.sign*(forkLane.near+forkLane.outer)/2,.35,460,forkLane.outer-forkLane.near)
      for(const side of [-1,1]) {
        const edge=centre+side*(width/2-3)
        for(let i=2;i<forkProfile.length-1;i++) {
          const [a,ha]=forkProfile[i-1],[b,hb]=forkProfile[i]
          const angle=Math.atan2(hb-ha,b-a)
          if(side===part.sign) plate(root,caution,(a+b)/2,edge,(ha+hb)/2+.5,Math.hypot(b-a,hb-ha),6,angle)
          else {
            const rail=storage.timber(root,(a+b)/2,edge,(ha+hb)/2+3,Math.hypot(b-a,hb-ha),6,6,0,true)
            rail.setLocalEulerAngles(0,0,angle*180/Math.PI)
          }
        }
      }
    }
    if(id==='hatch-bridge') {
      const {left,right,bridgeHalf}=hatchBridge
      storage.timber(root,(left+right)/2,0,-.2,right-left+20,bridgeHalf*2,1)
      plate(root,paint,(left+right)/2,0,.55,right-left,bridgeHalf*2)
    }
    if(id==='jump'||id==='bypass') {
      const {left,right,height:lip}=opening
      storage.timber(root,452,0,16,94,206,32,0,true)
      storage.timber(root,726,0,27,228,206,54,0,true)
      for(const [a,b] of [[200,440],[440,left],[right,840],[840,1040]]) {
        const rise=jumpHeight(b)-jumpHeight(a)
        const angle=Math.atan2(rise,b-a)
        const length=Math.hypot(b-a,rise)
        const x=(a+b)/2,h=(jumpHeight(a)+jumpHeight(b))/2
        const plank=storage.timber(root,x+5*Math.sin(angle),0,h-5*Math.cos(angle),length,210,10)
        plank.setLocalEulerAngles(0,0,angle*180/Math.PI)
        if(b-a>220) plate(root,paint,x,0,h+.35,length,210,angle)
        if(b===left||a===right) {
          const tx=b===left?left-8:right+8
          const sides=id==='jump'?[-1,1]:[-part.sign]
          for(const side of sides) plate(root,caution,tx,side*52.5,jumpHeight(tx)+.65,14,105,angle)
        }
        yield
      }
      if(id==='bypass') {
        const x=(left+right)/2,y=part.sign*52.5
        storage.timber(root,x,y,lip-6,right-left,105,12)
        plate(root,pad,x,y,lip+.32,right-left,105)
      }
    }
    if(id==='hatch'||id==='hatch-bridge'||id==='gaps'||id==='boards') {
      const cuts=floorOpenings(part)
      for(const [i,{left,right,near,far}] of cuts.entries()) {
        const y=(near+far)/2
        for(const x of [left-6,right+6]) plate(root,caution,x,y,.5,12,far-near)
        if(id==='hatch') {
          for(const side of [-1,1]) storage.timber(root,(left+right)/2,side*58,1,right-left+24,8,2)
        }
        if(id==='boards') {
          const board=part.boards[i]
          const panel=new pc.Entity('Split timber')
          panel.addComponent('render',{meshInstances:[new pc.MeshInstance(split,storage.timberMaterial,panel)]})
          if(i) panel.setLocalEulerAngles(0,180,0)
          root.addChild(panel)
          updates.push(()=>{
            panel.enabled=board.timer<broken
            panel.setLocalPosition(board.x,board.timer<0?0:Math.abs(5*Math.sin(board.timer*50)),y)
          })
        }
        yield
      }
    }
  }

  decks.samples=(root:pc.Entity)=>{
    for(const mat of [paint,caution,pad]) plate(root,mat,0,0,0,1,1)
  }
  return decks
}

