import { writeFile } from 'node:fs/promises'
import { deflateSync, crc32 } from 'node:zlib'
import { scene, assets, transform, sub, dot, unit, cross, decks, route } from './desk-drop-geometry.mjs'

const triangles=scene.filter(i=>i.extras?.role!=='scale only').flatMap(i=>assets.get(i.asset).faces.map(f=>({
  color:f.color, points:f.p.map(p=>transform(p,i)),
  floor:i.asset==='Room-shell', car:i.asset==='Toy-car-scale-reference',
})))
function projector(direction,centre,scale,w,h) {
  const view=unit(direction)
  const right=unit(cross(Math.abs(view[1])>.999?[0,0,-1]:[0,1,0],view))
  const up=unit(cross(view,right))
  return point=>{
    const p=sub(point,centre)
    return [dot(p,right)*scale+w/2,-dot(p,up)*scale+h/2,dot(p,view)]
  }
}
function raster(vertices,width,height,draw) {
  const [a,b,c]=vertices
  const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1]
  const det=ux*vy-uy*vx
  if(Math.abs(det)<.0001)return
  const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0])))
  const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])))
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++) {
    const dx=x+.5-a[0],dy=y+.5-a[1],s=(dx*vy-dy*vx)/det,t=(ux*dy-uy*dx)/det
    if(s>=0&&t>=0&&s+t<=1)draw(x+y*width,s,t)
  }
}
const shadowSize=1370
const light=unit([-0.47,0.78,0.47])
const projectLight=projector(light,[0,33,0],4,shadowSize,shadowSize)
const shadows=new Float32Array(shadowSize**2).fill(-Infinity)
for(const {points} of triangles) {
  const p=points.map(projectLight)
  raster(p,shadowSize,shadowSize,(id,s,t)=>{
    const z=p[0][2]+(p[1][2]-p[0][2])*s+(p[2][2]-p[0][2])*t
    if(z>shadows[id])shadows[id]=z
  })
}
function png(name,width,height,image) {
  function chunk(type,bytes) {
    const head=Buffer.alloc(8),tail=Buffer.alloc(4)
    head.writeUInt32BE(bytes.length);head.write(type,4)
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4),bytes])))
    return Buffer.concat([head,bytes,tail])
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2
  const scan=Buffer.alloc((width*3+1)*height)
  for(let y=0;y<height;y++)image.copy(scan,y*(width*3+1)+1,y*width*3,(y+1)*width*3)
  return writeFile(name,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(scan,{level:8})),chunk('IEND',Buffer.alloc(0))]))
}
function render(w,h,direction,center,zoom) {
  const rgb=Buffer.alloc(w*h*3)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const amount=(1-Math.hypot((x-w*.46)/w,(y-h*.4)/h))*.7
    const p=(y*w+x)*3
    rgb[p]=34+amount*42;rgb[p+1]=43+amount*41;rgb[p+2]=44+amount*38
  }
  const project=projector(direction,center,zoom,w,h)
  const depth=new Float32Array(w*h).fill(-Infinity)
  const directionToCamera=unit(direction)
  for(const {points,color} of triangles){
    const p=points.map(project)
    let normal=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])))
    if(dot(normal,directionToCamera)<0)normal=normal.map(value=>-value)
    const base=.66+.38*Math.max(0,dot(normal,light))
    const l=points.map(projectLight)
    const vector=(vertices,index)=>[vertices[0][index],vertices[1][index]-vertices[0][index],vertices[2][index]-vertices[0][index]]
    const [z,zs,zt]=vector(p,2),[lx,lxs,lxt]=vector(l,0),[ly,lys,lyt]=vector(l,1),[lz,lzs,lzt]=vector(l,2)
    raster(p,w,h,(index,s,t)=>{
      const d=z+zs*s+zt*t
      if(d<=depth[index])return
      depth[index]=d
      const X=Math.floor(lx+lxs*s+lxt*t),Y=Math.floor(ly+lys*s+lyt*t),Z=lz+lzs*s+lzt*t
      let occlusion=0
      if(X>=4&&X<shadowSize-4&&Y>=4&&Y<shadowSize-4){
        for(let dy=-3;dy<=3;dy+=3)for(let dx=-3;dx<=3;dx+=3) {
          if(shadows[(Y+dy)*shadowSize+X+dx]>Z+1.2)occlusion++
        }
      }
      const shade=base*(1-.33*occlusion/9)
      const p=index*3
      rgb[p]=Math.min(255,color[0]*shade*255)
      rgb[p+1]=Math.min(255,color[1]*shade*255)
      rgb[p+2]=Math.min(255,color[2]*shade*255)
    })
  }
  return {rgb,project}
}
const size = 2304
const scale = 5.5
const tilt = 20*Math.PI/180
const view = [Math.sin(tilt)*Math.SQRT1_2,Math.cos(tilt),Math.sin(tilt)*Math.SQRT1_2]
// This view has world +X toward the right and +Z toward the left, both toward the bottom.
const result = render(size,size,view,[0,0,0],scale)
await png(new URL('../src/assets/desk-drop.png',import.meta.url),size,size,result.rgb)

const geometry = {
  scale, size, route, decks,
  bridges: scene.filter(i=>i.extras?.role==='drivable bridge').map(i=>({
    x:i.x, y:i.y, z:i.z, yaw:i.yaw, run:i.extras.gapCm, rise:i.extras.riseCm, width:i.extras.clearWidthCm,
  })),
  obstacles: scene.filter(i=>/binder|hardback|desk-lamp|notepad/i.test(i.asset)).map(i=>({
    x:i.x, y:i.y, z:i.z, yaw:i.yaw,
    width:i.asset==='Desk-lamp'?12:i.asset==='Open-ring-binder'?23:i.asset==='Ruled-notepad'?13:16,
    depth:i.asset==='Desk-lamp'?12:i.asset==='Open-ring-binder'?16:i.asset==='Ruled-notepad'?17:21,
  })),
}
await writeFile(new URL('../src/desk-drop-layout.ts',import.meta.url),
  '// Generated by art/bake-desk-drop.mjs from the approved Desk Drop scene.\nexport const deskLayout = '+JSON.stringify(geometry,null,2)+'\n')
