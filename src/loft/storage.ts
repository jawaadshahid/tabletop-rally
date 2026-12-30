import type { Primitives } from './primitives.ts'
import * as pc from 'playcanvas'
import { loadModel } from '../load-model.ts'
import toyKit from '../assets/loft/loft-toys.glb?url&no-inline'
import finishKit from '../assets/loft/loft-finishes.glb?url&no-inline'
import type { Part } from './route.ts'
import { backdrop,cartonSize } from './storage-layout.ts'
import { floorOpenings, floorRects } from './floor-layout.ts'

// A fixed set of shared finishes. No canvas or texture is created when streaming.
export function loftStorage(app:pc.Application,pool:Primitives) {
  let seed = 137
  const random = () => ((seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296)
  type Brush = CanvasRenderingContext2D
  function surface(name:string,w:number,h:number,draw:(c:Brush)=>void) {
    const canvas = document.createElement('canvas')
    canvas.width=w
    canvas.height=h
    const c=canvas.getContext('2d')!
    draw(c)
    const map=new pc.Texture(app.graphicsDevice,{name,width:w,height:h,mipmaps:true})
    map.setSource(canvas)
    const mat=new pc.StandardMaterial()
    mat.diffuseMap=map
    mat.update()
    return mat
  }
  function dust(c:Brush,x:number,y:number,r:number) {
    const cloud=c.createRadialGradient(x,y,0,x,y,r)
    cloud.addColorStop(0,'#ebdebe66')
    cloud.addColorStop(1,'#ebdebe00')
    c.fillStyle=cloud
    c.fillRect(x-r,y-r,2*r,2*r)
    for(let i=0;i<r*3;i++) {
      const a=random()*Math.PI*2, d=random()*r
      c.fillStyle=i%4 ? '#fff6d979' : '#64493156'
      c.fillRect(x+d*Math.cos(a),y+d*Math.sin(a),random()*2+1,1.5)
    }
  }
  function fallbackWood() { return surface('Loft pine',1024,1024,c=>{
    c.fillStyle='#573526'
    c.fillRect(0,0,1024,1024)
    for(let i=0;i<12;i++) {
      const x=i*1024/12
      c.fillStyle=['#af774f','#ba865e','#ac7752','#b88258','#bd8c62'][i%5]
      c.fillRect(x+1,0,84,1024)
      c.fillStyle='#f8cd9575'
      c.fillRect(x+2,0,1.6,1024)
      for(let j=0;j<125;j++) {
        const a=x+4+random()*77,y=random()*1200-200
        c.strokeStyle=j%3 ? '#52210315' : '#ffe5b126'
        c.beginPath()
        c.moveTo(a,y)
        c.bezierCurveTo(a-4,y+100,a+4,y+110,a,y+random()*490)
        c.stroke()
      }
      for(let y=90;y<1024;y+=256) {
        for(const a of [x+10,x+74]) {
          c.fillStyle='#633e2b'
          c.beginPath()
          c.arc(a,y,2,0,Math.PI*2)
          c.fill()
          c.fillStyle='#d6a981'
          c.fillRect(a-1,y-1,2,1)
        }
      }
    }
    for(let i=0;i<24;i++) dust(c,random()*1024,random()*1024,40+random()*65)
  }) }
  // The joist crossing leaves four open bays. Keep the same grain on both approaches.
  let wood:pc.StandardMaterial
  let approaches:pc.StandardMaterial[]
  let batten:pc.StandardMaterial
  let beam:pc.StandardMaterial
  let carton:pc.Entity | undefined
  let travelCase:pc.Entity | undefined
  let crate:pc.Entity | undefined
  let books:pc.Entity | undefined
  let alternateBooks:pc.Entity | undefined
  const caseFinishes:pc.StandardMaterial[]=[]
  const cardFinishes:pc.StandardMaterial[]=[]
  function prepareFloor(mat:pc.StandardMaterial,rough?:pc.StandardMaterial) {
    wood=mat
    // Board ends/dust are now baked into the shared 1024px albedo;
    // avoid an expensive blended plane over the entire viewport.
    wood.diffuseMapTiling.set(1,1)
    wood.normalMapTiling.set(1,2)
    wood.diffuse.fromString('#f3e9dc')
    wood.update()
    batten=(rough??mat).clone()
    batten.diffuse.fromString('#99816a')
    batten.update()
    beam=(rough??mat).clone()
    beam.diffuse.fromString('#d4b997')
    beam.update()
    approaches=[0,2/3].map(offset=>{
      const crop=mat.clone()
      crop.diffuseMapTiling.set(1/3,1)
      crop.diffuseMapOffset.set(offset,0)
      crop.normalMapTiling.set(1/3,2)
      crop.normalMapOffset.set(offset,0)
      crop.update()
      return crop
    })
  }
  const shadow=surface('Contact shadow',128,64,c=>{
    c.filter='blur(4px)'
    c.fillStyle='#38271a88'
    c.beginPath()
    c.roundRect(11,8,106,48,13)
    c.fill()
  })
  shadow.useLighting=false
  shadow.useSkybox=false
  shadow.blendType=pc.BLEND_NORMAL
  shadow.opacityMap=shadow.diffuseMap
  shadow.diffuseMap=null
  shadow.diffuse.fromString('#584431')
  shadow.opacityMapChannel='a'
  shadow.depthWrite=false
  shadow.update()
  const labels=['XMAS','KEEP','OLD TECH','CABLES','MORE BOXES','1998','MISC.','MISC. 2','BOX ∞']
  const cartons=labels.map((label,i)=>surface(label,256,256,c=>{
    const base=['#c78a50','#be8246','#daaa71'][i%3]
    c.fillStyle=base
    c.fillRect(0,0,256,256)
    c.strokeStyle='#704025'
    c.lineWidth=5
    c.strokeRect(1,1,254,254)
    c.fillStyle='#673820'
    c.fillRect(126,0,4,256)
    c.fillStyle='#f3c780ab'
    c.fillRect(103,0,50,256)
    c.fillStyle='#fff1bf88'
    c.fillRect(108,0,3,256)
    c.save()
    c.translate(125,98)
    c.rotate((random()-.5)*.22)
    c.fillStyle='#fff1ce'
    c.fillRect(-98,-41,196,82)
    c.fillStyle='#38291f'
    c.font='bold 36px sans-serif'
    c.textAlign='center'
    c.fillText(label,0,3,176)
    for(let k=-80;k<78;k+=4) c.fillRect(k,14,1+random()*2.5,14)
    c.restore()
    c.fillStyle='#773c27'
    c.font='bold 44px sans-serif'
    c.fillText('↑↑',12,228)
    if(i%2) dust(c,210,197,102)
  }))
  const trunks=['#367776','#864432','#52516b'].map((hue,i)=>surface('Travel case',256,256,c=>{
    c.fillStyle=hue
    c.fillRect(0,0,256,256)
    c.strokeStyle='#352823'
    c.lineWidth=12
    c.strokeRect(0,0,256,256)
    c.strokeStyle='#e5bb85'
    c.lineWidth=2
    c.setLineDash([6,4])
    c.strokeRect(10,10,236,236)
    for(const x of [38,197]) {
      c.fillStyle='#4a2c23'
      c.fillRect(x,0,21,256)
      c.fillStyle='#d19c51'
      c.fillRect(x-5,167,31,34)
      c.fillStyle='#53382d'
      c.fillRect(x,173,21,21)
    }
    for(const x of [0,222]) for(const y of [0,222]) {
      c.fillStyle='#b58955'
      c.fillRect(x,y,34,34)
    }
    c.save()
    c.translate(127,111)
    c.rotate(-.25)
    c.fillStyle='#fff4cf'
    c.fillRect(-49,-30,98,60)
    c.fillStyle='#a2412c'
    c.font='bold 35px sans-serif'
    c.fillText(['BHX','LHR','JFK'][i],-39,13)
    c.restore()
    dust(c,70,210,100)
  }))
  function top(root:pc.Entity,material:pc.StandardMaterial,x:number,y:number,z:number,w:number,d:number,heading=0) {
    const lid=pool.take('plane',material)
    lid.setLocalScale(w,1,d)
    lid.setLocalPosition(x,z,y)
    lid.setLocalEulerAngles(0,-heading*180/Math.PI,0)
    root.addChild(lid)
    return lid
  }
  const stickers=['XMAS 1998','KEEP','OLD TECH','PHOTOS','SPARE LINENS','WINTER'].map(label=>surface('Carton '+label,128,64,c=>{
    c.fillStyle='#dfd1ad'
    c.fillRect(0,0,128,64)
    c.fillStyle='#483b32'
    c.font='bold 16px sans-serif'
    c.textAlign='center'
    c.fillText(label,64,24,116)
    for(let x=10;x<116;x+=4) c.fillRect(x,34,1+(x%3),15)
    c.fillStyle='#9a735546'
    c.fillRect(0,60,128,4)
  }))
  const toys = ['Engine','thrown_die.0','Rocking horse'] as const
  const toyTemplates=new Map<string,pc.Entity>()
  const ready=Promise.all([
    loadModel(app,'Stored toys',toyKit).then(kit=>{
      const scene=kit.instantiateRenderEntity()
      for(const name of toys) {
        const source=scene.findByName(name) as pc.Entity | undefined
        if(!source) continue
        const item=source.clone()
        item.setPosition(0,0,0)
        item.rotate(0,25,0)
        const bounds=new pc.BoundingBox()
        let first=true
        for(const render of item.findComponents('render') as pc.RenderComponent[]) for(const mesh of render.meshInstances) {
          if(first) bounds.copy(mesh.aabb)
          else bounds.add(mesh.aabb)
          first=false
        }
        if(first) { item.destroy();continue }
        const e=bounds.halfExtents,mid=bounds.center
        const scale=21/Math.max(e.x,e.y,e.z,.00001)
        item.setLocalScale(item.getLocalScale().clone().mulScalar(scale))
        item.setLocalPosition(-mid.x*scale,(e.y-mid.y)*scale,-mid.z*scale)
        toyTemplates.set(name,item)
      }
      scene.destroy()
    }).catch(error=>console.warn('Stored toys unavailable',error)),
    loadModel(app,'Loft materials and carton',finishKit).then(kit=>{
      const scene=kit.instantiateRenderEntity()
      const floor=scene.findByName('LoftFloor') as pc.Entity | null
      const material=floor?.render?.meshInstances[0]?.material as pc.StandardMaterial | undefined
      if(!material) throw new Error('Loft floor material missing')
      carton=scene.findByName('LoftCarton') as pc.Entity | undefined
      const card=carton?.render?.meshInstances.find(mesh=>mesh.material?.name==='Garage corrugated card')?.material as pc.StandardMaterial | undefined
      travelCase=scene.findByName('LoftCase') as pc.Entity | undefined
      crate=scene.findByName('LoftCrate') as pc.Entity | undefined
      books=scene.findByName('LoftBooks') as pc.Entity | undefined
      alternateBooks=scene.findByName('LoftBooksAlt') as pc.Entity | undefined
      const rough=crate?.render?.meshInstances.find(mesh=>mesh.material?.name==='Loft rough sawn timber')?.material as pc.StandardMaterial|undefined
      prepareFloor(material,rough)
      const fabric=travelCase?.render?.meshInstances.find(mesh=>mesh.material?.name==='Travel case canvas')?.material as pc.StandardMaterial | undefined
      if(fabric) for(const tint of ['#3f6660','#774e3b','#55566b']) {
        const finish=fabric.clone()
        finish.diffuse.fromString(tint)
        finish.update()
        caseFinishes.push(finish)
      }
      if(card) for(const tint of ['#fff4df','#c7b397','#ead3b9']) {
        const finish=card.clone()
        finish.diffuse.fromString(tint)
        finish.update()
        cardFinishes.push(finish)
      }
    }).catch(error=>{
      console.warn('Loft finishes unavailable; using greybox',error)
      prepareFloor(fallbackWood())
    }),
  ])
  function toy(root:pc.Entity,x:number,y:number,z:number,choice:number) {
    const source=toyTemplates.get(toys[choice])
    if(!source) return
    const item=source.clone()
    const offset=item.getLocalPosition()
    item.setLocalPosition(x+offset.x,z+offset.y,y+offset.z)
    top(root,shadow,x+2,y+2,z,47,40,-.43)
    root.addChild(item)
  }
  return {
    ready,
    samples(root:pc.Entity) {
      for(const mat of [...approaches,...cartons,...trunks,...stickers,wood,batten,beam,shadow]) top(root,mat,0,0,0,1,1)
      toys.forEach((_,i)=>toy(root,0,0,0,i))
      if(carton) for(const shade of cardFinishes.length?cardFinishes:[undefined]) {
        const sample=carton.clone()
        for(const mesh of sample.render?.meshInstances??[]) {
          if(shade && mesh.material?.name==='Garage corrugated card') mesh.material=shade
        }
        root.addChild(sample)
      }
      for(const model of [crate,books,alternateBooks]) if(model) root.addChild(model.clone())
      if(travelCase) for(const shade of caseFinishes.length?caseFinishes:[undefined]) {
        const sample=travelCase.clone()
        for(const mesh of sample.render?.meshInstances??[]) {
          if(shade && mesh.material?.name==='Travel case canvas') mesh.material=shade
        }
        root.addChild(sample)
      }
    },
    timber(root:pc.Entity,x:number,y:number,z:number,w:number,d:number,h:number,angle=0,dark=false) {
      const node=pool.take('box',dark?batten:beam)
      node.setLocalPosition(x,z,y)
      node.setLocalScale(w,h,d)
      node.setLocalEulerAngles(0,-angle*180/Math.PI,0)
      root.addChild(node)
      return node
    },
    cast(root:pc.Entity,x:number,y:number,z:number,w:number,d:number,angle=0) {
      return top(root,shadow,x,y,z,w,d,angle)
    },
    carShadow() {
      return top(app.root,shadow,2,2,.7,50,30)
    },
    floor(root:pc.Entity,part:Part) {
      if(floorOpenings(part).length) {
        // One tiny indexed mesh with continuous world UVs; shared finishes
        // and patina, and real holes rather than opaque black rectangles.
        const pos:number[]=[],uv:number[]=[],norm:number[]=[],indices:number[]=[]
        for(const r of floorRects(part)) {
          const base=pos.length/3
          for(const [x,z] of [[r.left,r.near],[r.left,r.far],[r.right,r.far],[r.right,r.near]]) {
            pos.push(x,0,z);uv.push(x/1200,(z+512)/1024);norm.push(0,1,0)
          }
          indices.push(base,base+1,base+2,base,base+2,base+3)
        }
        const mesh=new pc.Mesh(app.graphicsDevice)
        mesh.setPositions(pos);mesh.setNormals(norm);mesh.setUvs(0,uv);mesh.setIndices(indices)
        mesh.setVertexStream(pc.SEMANTIC_TANGENT,pc.calculateTangents(pos,norm,uv,indices),4)
        mesh.update()
        const node=new pc.Entity('Cut Loft floor')
        node.setLocalPosition(0,.1,0)
        node.addComponent('render',{meshInstances:[new pc.MeshInstance(mesh,wood,node)]})
        root.addChild(node)
        return
      }
      if(part.gap) {
        top(root,approaches[0],200,0,.1,400,1024)
        top(root,approaches[1],1000,0,.1,400,1024)
        return
      }
      top(root,wood,600,0,.1,1200,1024)
      if(part.path) {
        top(root,wood,600,part.sign*1024,.1,1200,1024)
      }
    },
    carton(root:pc.Entity,part:Part,i:number) {
      // Art candidate across the ordinary side walls, not the inner hazard
      // colliders. The original collision footprint remains authoritative.
      if(!carton) return false
      const wall=part.walls[i]
      if(part.path) {
        const y=18+(i%7)*.29
        this.timber(root,wall.x-part.start,wall.y,y,wall.length*2,wall.width*2,35,wall.heading,true)
        return true
      }
      const regular=part.gap?16:24
      if(i>=regular) {
        const x=wall.x-part.start
        if(part.id==='slalom' && crate || part.id==='island' && travelCase) {
          const item=(part.id==='slalom'?crate!:travelCase!).clone()
          item.setLocalPosition(x,1,wall.y);item.setLocalScale(wall.length*2-2,46,wall.width*2-2)
          item.setLocalEulerAngles(0,-wall.heading*180/Math.PI,0)
          root.addChild(item)
          top(root,shadow,x+5,wall.y+7,.34,wall.length*2+16,wall.width*2+16,wall.heading)
          return true
        }
        if(part.id==='tunnel') {
          this.timber(root,x,wall.y,18,wall.length*2,wall.width*2,36,wall.heading,true)
          return true
        }
        return false
      }
      const x=wall.x-part.start, {w,d,h}=cartonSize(part,i)
      // The narrow wooden batten at the inside edge is the visible continuous
      // obstacle. The cartons are separated at bends instead of intersecting.
      const inward=(i%2 ? -1:1)*(wall.width-5)
      const rail=pool.take('box',batten)
      rail.setLocalPosition(x-Math.sin(wall.heading)*inward,2.7+(i%5)*.2,
        wall.y+Math.cos(wall.heading)*inward)
      rail.setLocalScale(wall.length*2,5,10)
      rail.setLocalEulerAngles(0,-wall.heading*180/Math.PI,0)
      root.addChild(rail)
      // Vary the storage story in clusters, rather than use a generic
      // repeating wall. The low batten still marks the unchanged solid edge.
      const n=(Math.abs(part.index)*3+Math.floor(i/2)*5+i%2)%12
      const variant=part.id==='luggage'||part.id==='island'
        ? (n===0||n===7 ? 'books' : n===3 ? 'crate' : n===5||n===10 ? 'carton' : 'case')
        : part.id==='shelves'||part.id==='sprint'
          ? (n%4===0?'case':n%3===0?'crate':n%3===1?'books':'carton')
          : part.id==='joists'||part.id==='boards'||part.id==='gaps'||part.id==='jump'||part.id==='bypass'||part.id==='slalom'
            ? (n%3===0?'crate':n===4?'books':n===11?'case':'carton')
            : (n===3||n===9 ? 'crate' : n===6||n===11 ? 'books' : n===4 ? 'case' : 'carton')
      const template=variant==='crate'?crate:variant==='books'?(i%2?alternateBooks??books:books):variant==='case'?travelCase:carton
      const item=(template??carton).clone()
      const isCase=!!travelCase && template===travelCase
      const isCarton=!template || template===carton
      const high=variant==='books'&&template ? h*.66 : variant==='crate'&&template ? h*1.27 : h
      const shade=(isCase ? caseFinishes:cardFinishes)[Math.abs(part.index+Math.floor(i/2)+i%2)%3]
      const materialName=isCase?'Travel case canvas':'Garage corrugated card'
      if(shade) for(const mesh of item.render?.meshInstances??[]) {
        if(mesh.material?.name===materialName) mesh.material=shade
      }
      item.setLocalPosition(x,1,wall.y)
      item.setLocalScale(w,high,d)
      item.setLocalEulerAngles(0,-wall.heading*180/Math.PI,0)
      root.addChild(item)
      // A soft cast/contact shadow offset along the one directional key;
      // one existing shared decal per prop, not a per-prop light or shadow map.
      top(root,shadow,x+high*.12,wall.y+high*.20,.34,w+18+high*.15,d+18+high*.22,wall.heading)
      if(isCarton && i%2===0) {
        const offset=d*.28
        top(root,stickers[((part.index+Math.floor(i/2))%stickers.length+stickers.length)%stickers.length],x-Math.sin(wall.heading)*offset,
          wall.y+Math.cos(wall.heading)*offset,h+1.4,w*.59,d*.26,wall.heading)
      }
      if(isCarton && (i===4 || i===13 || i===21) && w>=55) {
        const stacked=carton.clone()
        // A small parcel sitting back from the playable edge; varied heights
        // and a different angle make identifiable little storage clusters.
        const out=(i%2?1:-1)*d*.12
        const offX=x-Math.sin(wall.heading)*out, offY=wall.y+Math.cos(wall.heading)*out
        stacked.setLocalPosition(offX,high+1.4,offY)
        stacked.setLocalScale(w*.57,high*.65,d*.55)
        stacked.setLocalEulerAngles(0,-wall.heading*180/Math.PI+9,0)
        root.addChild(stacked)
        top(root,shadow,offX+2,offY+3,high+1.2,w*.63,d*.62,wall.heading)
      } else if((isCarton || isCase) && [3,6,10,17,20].includes(i)) toy(root,x,wall.y,high+1.4,Math.abs(part.index*13+i*7+part.kind)%3)
      const rear=backdrop(part,i)
      if(rear) {
        const source=part.id==='luggage'||part.id==='island' ? travelCase??carton : crate??carton
        const outer=source.clone(), height=i%2?74:86
        const rx=rear.x-part.start
        outer.setLocalPosition(rx,1,rear.y)
        outer.setLocalScale(rear.w,height,rear.d)
        outer.setLocalEulerAngles(0,-rear.heading*180/Math.PI,0)
        root.addChild(outer)
        top(root,shadow,rx+height*.12,rear.y+height*.20,.34,rear.w+24,rear.d+24,rear.heading)
      }
      return true
    },
    lid(root:pc.Entity,part:Part,i:number,lift:number) {
      const wall=part.walls[i]
      if(part.path || wall.width<36 || wall.length<40) return false
      const x=wall.x-part.start, n=Math.abs(part.index*13+i*7+part.kind)
      const prop=i===6 || i===17
      const luggage=part.id==='luggage' || n%5===1 || wall.length>90
      const material=luggage ? trunks[n%3] : cartons[n%cartons.length]
      top(root,material,x,wall.y,37.22+lift,wall.length*2-5,wall.width*2-1,wall.heading)
      if(prop) toy(root,x,wall.y,37.4+lift,n%3)
      return true
    },
  }
}
