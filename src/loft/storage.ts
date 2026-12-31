import { tinTemplate,enamel } from './tin.ts'
import { arrow,cavity,crossing,foamShade,lampPool } from './details.ts'
import { bentRails,warmBentRails } from './bent-rails.ts'
import { parcelPrint,travelPrint } from './labels.ts'
import type { Primitives } from './primitives.ts'
import * as pc from 'playcanvas'
import { loadModel } from '../load-model.ts'
import toyKit from '../assets/loft/loft-toys.glb?url&no-inline'
import finishKit from '../assets/loft/loft-finishes.glb?url&no-inline'
import type { Part } from './route.ts'
import { backdrop,arrangement } from './storage-layout.ts'
import { floorOpenings, floorRects } from './floor-layout.ts'
import { joistLane, joistLinks } from './elevation.ts'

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
  const finishes=new Map<string,pc.StandardMaterial[]>()
  function prepareFloor(mat:pc.StandardMaterial,rough?:pc.StandardMaterial) {
    wood=mat
    // Board ends/dust are now baked into the shared 1024px albedo;
    // avoid an expensive blended plane over the entire viewport.
    wood.diffuseMapTiling.set(1,1)
    wood.normalMapTiling.set(1,2)
    wood.diffuse.fromString('#f8f4ee')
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
    c.fillStyle='#38271a90'
    c.beginPath()
    c.roundRect(11,8,106,48,13)
    c.fill()
  })
  shadow.useLighting=false
  shadow.useSkybox=false
  shadow.blendType=pc.BLEND_NORMAL
  shadow.opacityMap=shadow.diffuseMap
  shadow.diffuseMap=null
  shadow.diffuse.fromString('#4e4033')
  shadow.opacityMapChannel='a'
  shadow.depthWrite=false
  shadow.update()
  // Allocate the large illustrated fallback lids only when the kit failed.
  let cartons:pc.StandardMaterial[]=[],trunks:pc.StandardMaterial[]=[]
  function fallbackLids() {
    const labels=['XMAS','KEEP','OLD TECH','CABLES','MORE BOXES','1998','MISC.','MISC. 2','BOX ∞']
    cartons=labels.map((label,i)=>surface(label,256,256,c=>{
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
    trunks=['#367776','#864432','#52516b'].map((hue,i)=>surface('Travel case',256,256,c=>{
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
  }
  function top(root:pc.Entity,material:pc.StandardMaterial,x:number,y:number,z:number,w:number,d:number,heading=0) {
    const lid=pool.take('plane',material)
    lid.setLocalScale(w,1,d)
    lid.setLocalPosition(x,z,y)
    lid.setLocalEulerAngles(0,-heading*180/Math.PI,0)
    root.addChild(lid)
    return lid
  }
  function print(name:string,size:number,draw:(c:Brush)=>void,height=size) {
    const mat=surface(name,size,height,draw)
    mat.opacityMap=mat.diffuseMap
    mat.opacityMapChannel='a'
    mat.blendType=pc.BLEND_NORMAL
    mat.depthWrite=false
    mat.update()
    return mat
  }
  const stickers=Array.from({length:8},(_,i)=>print('Parcel '+i,192,c=>{
    c.scale(.75,.75)
    parcelPrint(c,i,random)
  }))
  const travel=[0,1,2].map(i=>print('Travel '+i,128,c=>travelPrint(c,i)))
  const cutaway=new pc.StandardMaterial()
  cutaway.diffuse.fromString('#464458')
  cutaway.opacity=.22
  cutaway.blendType=pc.BLEND_NORMAL
  cutaway.depthWrite=false
  cutaway.update()
  const video=['SUMMER 92','SPORT','XMAS 87','WEDDING'].map((name,i)=>surface(name,128,64,c=>{
    c.fillStyle='#fff4d8'
    c.fillRect(0,0,128,64)
    c.fillStyle=['#127e87','#c34035','#ca8237','#4c5675'][i]
    c.fillRect(0,0,128,16)
    c.fillStyle='#273141'
    c.font='bold italic 24px sans-serif'
    c.fillText(name,6,48,116)
  }))
  const direction=print('Worn stencil',64,arrow,96)
  const voidFloor=surface('Pipework',256,256,cavity)
  voidFloor.useLighting=false
  voidFloor.update()
  const ties=print('Joist fittings',512,crossing,128)
  const foam=print('Packing contact',256,foamShade,128)
  const glow=print('Pendant light',128,lampPool)
  glow.useLighting=false
  glow.update()
  const tin=tinTemplate(app.graphicsDevice,surface('Enamel',256,256,enamel))
  app.once('destroy',()=>tin.destroy())
  const round=shadow.clone()
  round.opacityMap=surface('Round shadow',64,64,c=>{
    c.filter='blur(2px)'
    c.fillStyle='#261a1699'
    c.beginPath()
    c.arc(32,32,26,0,Math.PI*2)
    c.fill()
  }).diffuseMap
  round.update()
  function placeTin(root:pc.Entity,x:number,y:number,w:number,h:number,angle:number) {
    const node=tin.clone()
    node.setLocalScale(w,h,w)
    node.setLocalPosition(x,.2,y)
    node.setLocalEulerAngles(0,-angle*180/Math.PI,0)
    root.addChild(node)
    top(root,round,x+h*.14,y+h*.22,.38,w*1.23+h*.36,w*1.23+h*.49)
  }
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
      travelCase=scene.findByName('LoftCase') as pc.Entity | undefined
      crate=scene.findByName('LoftCrate') as pc.Entity | undefined
      books=scene.findByName('LoftBooks') as pc.Entity | undefined
      alternateBooks=scene.findByName('LoftBooksAlt') as pc.Entity | undefined
      const rough=crate?.render?.meshInstances.find(mesh=>mesh.material?.name==='Loft rough sawn timber')?.material as pc.StandardMaterial|undefined
      if(!carton) throw new Error('Loft carton missing')
      prepareFloor(material,rough)
      function palette(source:pc.Entity|undefined,name:string,colours:string[]) {
        const mat=source?.render?.meshInstances.find(m=>m.material?.name===name)?.material as pc.StandardMaterial|undefined
        if(!mat)return
        finishes.set(name,colours.map(tint=>{
          const finish=mat.clone()
          finish.diffuse.fromString(tint)
          finish.update()
          return finish
        }))
      }
      palette(travelCase,'Travel case canvas',['#458582','#a35038','#495782','#b78b45'])
      palette(crate,'Stored blanket',['#9fb6bc','#f6e4c5','#ae5249','#759485'])
      palette(carton,'Garage corrugated card',['#fff4df','#c4b098','#f8d2a9'])
      palette(carton,'Old parcel tape',['#d69554','#c0a576','#be8447'])
    }).catch(error=>{
      console.warn('Loft finishes unavailable; using greybox',error)
      carton=undefined
      prepareFloor(fallbackWood())
      fallbackLids()
    }),
  ])
  function toy(root:pc.Entity,x:number,y:number,z:number,choice:number) {
    const source=toyTemplates.get(toys[choice])
    if(!source) return
    const item=source.clone()
    const offset=item.getLocalPosition()
    item.setLocalPosition(x+offset.x,z+offset.y,y+offset.z)
    top(root,shadow,x+2,y+2,z,42,24,-.43)
    root.addChild(item)
  }
  return {
    ready,
    get timberMaterial() { return beam },
    samples(root:pc.Entity) {
      placeTin(root,0,0,1,1,0)
      warmBentRails(app,root,beam,batten)
      for(const mat of [...approaches,...cartons,...trunks,...stickers,...travel,cutaway,...video,direction,voidFloor,ties,foam,glow,wood,batten,beam,shadow]) top(root,mat,0,0,0,1,1)
      toys.forEach((_,i)=>toy(root,0,0,0,i))
      for(const model of [carton,travelCase,crate,books,alternateBooks]) if(model) root.addChild(model.clone())
    },
    timber(root:pc.Entity,x:number,y:number,z:number,w:number,d:number,h:number,angle=0,dark=false) {
      const node=pool.take('box',dark?batten:beam)
      node.setLocalPosition(x,z,y)
      node.setLocalScale(w,h,d)
      node.setLocalEulerAngles(0,-angle*180/Math.PI,0)
      root.addChild(node)
      return node
    },
    supportBox(root:pc.Entity,x:number,y:number,z:number,w:number,d:number,h:number,i:number,label=false) {
      if(!carton) return this.timber(root,x,y,z+h/2,w,d,h,0,true)
      const item=carton.clone()
      for(const mesh of item.render?.meshInstances??[]) {
        const palette=finishes.get(mesh.material?.name??'')
        if(palette) mesh.material=palette[i%palette.length]
      }
      item.setLocalPosition(x,z,y)
      item.setLocalScale(w,h,d)
      root.addChild(item)
      if(label) top(root,stickers[i%stickers.length],x,y,z+h+.6,w*.92,d*.92)
      return item
    },
    mark(root:pc.Entity,x:number,y:number,heading:number) {
      top(root,direction,x,y,.55,26,36,heading)
    },
    lamp(root:pc.Entity,x:number) {
      return [top(root,glow,x,0,.45,102,102),top(root,round,x,0,.4,63,63)]
    },
    packing(root:pc.Entity,x:number,y:number) {
      top(root,foam,x,y,.26,200,128,x>500?Math.PI:0)
    },
    below(root:pc.Entity,x:number,y:number,w:number,d:number) {
      // Allow for camera pitch so the back edge doesn't reveal clear colour.
      top(root,voidFloor,x,y-29,-80,w,d+4)
    },
    joists(root:pc.Entity,y:number) {
      for(const sign of [-1,1]) {
        this.below(root,600,y+sign*148,400,294)
        this.below(root,600,y+sign*443,400,292)
      }
      for(const x of [412,520,668,788]) this.timber(root,x,y,-44,18,1024,44,0,true)
      for(const x of [398,802]) this.timber(root,x,y,-12,4,1024,24,0,true)
      const width=joistLane.half-joistLane.inner
      for(const side of [-1,1]) this.timber(root,600,y+side*(joistLane.inner+width/2),-6,400,width,12)
      for(const link of joistLinks) this.timber(root,400+link,y,-5,20,136,10)
    },
    tunnel(root:pc.Entity) {
      const lid=new pc.Entity('Archive box')
      root.addChild(lid)
      if(carton) {
        const shell=carton.clone()
        shell.setLocalScale(310,14,142)
        shell.setLocalPosition(600,36,0)
        lid.addChild(shell)
        top(lid,stickers[4],600,0,50.42,151,139)
      } else this.timber(lid,600,0,43,310,142,14)
      top(root,shadow,607,9,.36,377,201)
      return lid
    },
    cassette(tape:pc.Entity,i:number,sign:number) {
      // Camera-facing sticker, plus the reverse if that side lands face up.
      for(const face of sign===1?[1]:[1,-1]) {
        const label=top(tape,video[i%4],0,face*6.65,45.5,48,24)
        label.setLocalEulerAngles(face*90,0,0)
      }
      const meshes=(tape.findComponents('render') as pc.RenderComponent[]).flatMap(r=>r.meshInstances)
      const original=meshes.map(m=>m.material)
      let revealing=false
      return (near:boolean)=>{
        if(near===revealing)return
        revealing=near
        meshes.forEach((m,i)=>{m.material=near?cutaway:original[i]})
      }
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
        top(root,approaches[0],200,part.sign*1024,.1,400,1024)
        top(root,approaches[1],1000,part.sign*1024,.1,400,1024)
        return
      }
      top(root,wood,600,0,.1,1200,1024)
      for(const sign of [-1,1]) if(part.line.some(y=>y*sign>16)) top(root,wood,600,sign*1024,.1,1200,1024)
      if(part.path) {
        bentRails(app,root,part,beam,batten)
        // Deep pockets beyond the curves. Pairs sit clear of the back
        // of the rails, with their centres reflected along with the path.
        const pockets=part.id==='rafters'
          ? [[600,283,128],[180,309,90],[1020,309,92]]
          : [[375,-109,95],[825,113,92]]
        for(const [i,[x,z,w]] of pockets.entries()) {
          const y=z*part.sign
          if(i===1 && books) {
            const stack=books.clone()
            stack.setLocalPosition(x,.2,y)
            stack.setLocalScale(w*.9,34,w)
            stack.setLocalEulerAngles(0,-23,0)
            root.addChild(stack)
            top(root,shadow,x+6,y+9,.36,w,w*1.32,.4)
          } else placeTin(root,x,y,w,41,i===0?-.23:.27)
        }
        top(root,wood,600,part.sign*1024,.1,1200,1024)
      }
    },
    carton(root:pc.Entity,part:Part,i:number) {
      // Keep the visible inner edge on the unchanged collision footprint.
      if(!carton) return false
      const wall=part.walls[i]
      const regular=part.gap?16:24
      if(i>=regular) {
        const x=wall.x-part.start
        if(part.id==='slalom' && crate || part.id==='island' && travelCase) {
          const item=(part.id==='slalom'?crate!:travelCase!).clone()
          const trim=part.id==='slalom'?8:0
          const y=wall.y-Math.sign(wall.y)*trim/2
          const d=wall.width*2-2-trim
          item.setLocalPosition(x,.25,y)
          item.setLocalScale(wall.length*2-2,46,d)
          if(part.id==='island') {
            for(const mesh of item.render?.meshInstances??[]) {
              const palette=finishes.get(mesh.material?.name??'')
              if(palette) mesh.material=palette[0]
            }
            top(root,travel[1],x-35,0,45.7,50,50)
            top(root,travel[0],x+23,12,45.7,40,40)
          }
          item.setLocalEulerAngles(0,-wall.heading*180/Math.PI,0)
          root.addChild(item)
          top(root,shadow,x+8,y+13,.34,wall.length*2+34,d+46,wall.heading)
          return true
        }
        if(part.id==='tunnel') {
          this.timber(root,x,wall.y,18,wall.length*2,wall.width*2,36,wall.heading,true)
          return true
        }
        return false
      }
      const x=wall.x-part.start
      // The narrow wooden batten at the inside edge is the visible continuous
      // obstacle. The cartons are separated at bends instead of intersecting.
      const inward=(i%2 ? -1:1)*(wall.width-5)
      const rail=pool.take('box',batten)
      rail.setLocalPosition(x-Math.sin(wall.heading)*inward,2.7+(i%5)*.2,
        wall.y+Math.cos(wall.heading)*inward)
      rail.setLocalScale(wall.length*2,5,10)
      rail.setLocalEulerAngles(0,-wall.heading*180/Math.PI,0)
      root.addChild(rail)
      // At square steps into the wide forks, join the batten across the
      // exposed end of the wall instead of leaving a tempting open slot.
      if(i>=2 && !wall.heading && !part.gap) {
        const previous=part.walls[i-2]
        const step=wall.y-previous.y
        if(!previous.heading && step) {
          const inside=i%2 ? -1:1
          this.timber(root,x-50+Math.sign(step)*inside*3,wall.y-step/2+inside*41,2.6,9,Math.abs(step),5,0,true)
        }
      }
      const {style,n,w,d,h,heading,x:px,y}=arrangement(part,i)
      if(style==='C' && Math.min(w,d)>52 && i===8+part.kind%6) {
        placeTin(root,px,y,Math.min(w,d),h*.77,heading-.25)
        return true
      }
      const template=style==='T'?crate:style==='B'?((i+part.index)%4<2?alternateBooks:books):style==='L'?travelCase:carton
      const item=(template??carton).clone()
      const isCase=template===travelCase && !!template
      const isCarton=!template || template===carton
      for(const mesh of item.render?.meshInstances??[]) {
        const palette=finishes.get(mesh.material?.name??'')
        if(palette) mesh.material=palette[Math.floor(n/7)%palette.length]
      }
      item.setLocalPosition(px,.25,y)
      item.setLocalScale(w,h,d)
      item.setLocalEulerAngles(0,-heading*180/Math.PI,0)
      root.addChild(item)
      const size=style==='B'?.83:1
      top(root,shadow,px+h*.14,y+h*.20,.36,w*size*1.2+h*.34,d*1.25+h*.54,heading)
      const z=h+.65
      const display=(isCarton || isCase) && Math.min(w,d)>51 && n%5===2
      if(isCarton && !display && !(n%4===1 && w>53)) top(root,stickers[(n+Math.floor(n/7))%stickers.length],px,y,z,w*.98,d*.975,heading)
      if(isCase && !display && Math.floor(n/8)%2===1) {
        const s=Math.min(w*.46,d*.65)
        top(root,travel[n%3],px,y,h*.975+.72,s,s,heading)
      }
      if(display) toy(root,px,y,isCase?h*.975+.6:z,(Math.floor(n/5)+Math.floor(i/2))%3)
      else if(isCarton && n%4===1 && w>53) {
        const stacked=carton.clone()
        const angle=heading+.18
        stacked.setLocalPosition(px,z+.1,y)
        stacked.setLocalScale(w*.73,24,d*.56)
        stacked.setLocalEulerAngles(0,-angle*180/Math.PI,0)
        root.addChild(stacked)
        top(root,shadow,px+3,y+4,z+.05,w*.9,d*.78,angle)
        top(root,stickers[n%stickers.length],px,y,z+24.5,w*.71,d*.55,angle)
      }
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
      if(!cartons.length || part.path || wall.width<36 || wall.length<40) return false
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
