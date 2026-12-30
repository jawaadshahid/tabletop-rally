import * as pc from 'playcanvas'
import { broken, height, opening } from './hazards.ts'
import { floorOpenings } from './floor-layout.ts'
import type { Part } from './route.ts'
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

  function* decks(root:pc.Entity,part:Part,updates:Array<()=>void>,storage:ReturnType<typeof loftStorage>) {
    const {id}=part
    if(id==='jump'||id==='bypass') {
      const {left,right,height:lip}=opening
      storage.timber(root,452,0,16,94,206,32,0,true)
      storage.timber(root,726,0,27,228,206,54,0,true)
      for(const [a,b] of [[200,440],[440,left],[right,840],[840,1040]]) {
        const rise=height(part,b)-height(part,a)
        const angle=Math.atan2(rise,b-a)
        const length=Math.hypot(b-a,rise)
        const x=(a+b)/2,h=(height(part,a)+height(part,b))/2
        const plank=storage.timber(root,x+5*Math.sin(angle),0,h-5*Math.cos(angle),length,210,10)
        plank.setLocalEulerAngles(0,0,angle*180/Math.PI)
        if(b-a>220) plate(root,paint,x,0,h+.35,length,210,angle)
        if(b===left||a===right) {
          const tx=b===left?left-8:right+8
          const sides=id==='jump'?[-1,1]:[-part.sign]
          for(const side of sides) plate(root,caution,tx,side*52.5,height(part,tx)+.65,14,105,angle)
        }
        yield
      }
      if(id==='bypass') {
        const x=(left+right)/2,y=part.sign*52.5
        storage.timber(root,x,y,lip-6,right-left,105,12)
        plate(root,pad,x,y,lip+.32,right-left,105)
      }
    }
    if(id==='hatch'||id==='gaps'||id==='boards') {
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
