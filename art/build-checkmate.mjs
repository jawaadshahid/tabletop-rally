import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const meters = cm => cm / 100
const mats = []
function material(name, rgb, roughness=.65, metallic=0) {
  const rgba = rgb.map(value => (value/255)**2.2).concat(1)
  return mats.push({name,pbrMetallicRoughness:{baseColorFactor:rgba,roughnessFactor:roughness,metallicFactor:metallic},doubleSided:true})-1
}
const oak=material('Honey oak',[180,124,77],.53), oakShade=material('Oak end grain',[139,85,53]),
  maple=material('Maple block',[208,164,108],.56), mapleShade=material('Maple seams',[171,121,75]),
  cream=material('Ivory varnish',[232,205,154],.38), walnut=material('Walnut varnish',[83,50,32],.4),
  ebon=material('Dark stained wood',[57,38,31],.44), beige=material('Maple board squares',[221,180,119],.49),
  red=material('Checker red',[157,55,44],.46), blue=material('Card ink blue',[53,75,99],.66),
  ruby=material('Card ink red',[151,56,69],.65), paper=material('Card stock',[247,231,192],.69),
  gold=material('Car amber',[232,157,40],.37), tire=material('Soft black rubber',[34,34,35],.93),
  black=material('Black marker',[47,36,30],.85), dark=material('Shadowed box interior',[58,41,38]),
  green=material('Game-box print',[69,91,79],.73), burgundy=material('Game-box red',[116,60,59],.75)
const catalog = new Map()
let mesh
function model(id, collision, make) {
  mesh = new Map()
  make()
  catalog.set(id, {mesh, collision})
}
function face(mat, a,b,c) {
  const u=b.map((v,i)=>v-a[i]), v=c.map((v,i)=>v-a[i])
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
  const d=Math.hypot(...n)
  if(d<1e-9)return
  if(!mesh.has(mat))mesh.set(mat,{pos:[],norm:[]})
  const group=mesh.get(mat)
  for(const point of [a,b,c]){group.pos.push(...point.map(meters));group.norm.push(...n.map(x=>x/d))}
}
function quad(mat,a,b,c,d){face(mat,a,b,c);face(mat,a,c,d)}
function box(mat,x,y,z,w,h,d) {
  const a=x-w/2,b=x+w/2,p=z-d/2,q=z+d/2,t=y+h
  quad(mat,[a,t,p],[a,t,q],[b,t,q],[b,t,p])
  quad(mat,[a,y,p],[b,y,p],[b,y,q],[a,y,q])
  quad(mat,[a,y,p],[a,t,p],[b,t,p],[b,y,p])
  quad(mat,[b,y,p],[b,t,p],[b,t,q],[b,y,q])
  quad(mat,[b,y,q],[b,t,q],[a,t,q],[a,y,q])
  quad(mat,[a,y,q],[a,t,q],[a,t,p],[a,y,p])
}
function lathe(mat,profile,x=0,z=0,segments=24) {
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<segments;i++){
    const a=2*Math.PI*i/segments,b=2*Math.PI*(i+1)/segments
    const [r,y]=profile[j], [s,h]=profile[j+1]
    quad(mat,[x+r*Math.cos(a),y,z+r*Math.sin(a)],[x+s*Math.cos(a),h,z+s*Math.sin(a)],
      [x+s*Math.cos(b),h,z+s*Math.sin(b)],[x+r*Math.cos(b),y,z+r*Math.sin(b)])
  }
}
function ramp(mat,w,d,low,high,top=true,base=0) {
  const a=-w/2,b=w/2,p=-d/2,q=d/2
  if(top)quad(mat,[a,low,p],[a,high,q],[b,high,q],[b,low,p])
  quad(mat,[a,base,p],[a,base,q],[a,high,q],[a,low,p])
  quad(mat,[b,base,q],[b,base,p],[b,low,p],[b,high,q])
  quad(mat,[a,base,q],[b,base,q],[b,high,q],[a,high,q])
  quad(mat,[b,base,p],[a,base,p],[a,low,p],[b,low,p])
}
function chessPiece(kind) {
  const mat=kind==='king'||kind==='pawn-light'?cream:ebon
  let outline=[[0,0],[2.45,0],[2.6,.34],[2.6,.72],[2.18,1.03],[1.75,1.14],[1.45,1.65]]
  if(kind.startsWith('pawn')) {
    outline=outline.map(([r,h])=>[r*.65,h])
    lathe(mat,outline.concat([[.65,2.3],[.9,2.52],[.78,2.78],[.63,2.84],[.89,3],[1.01,3.35],[.93,3.75],[.67,4.03],[0,4.15]]))
  } else if(kind==='rook'){
    lathe(mat,outline.concat([[1.36,4.9],[1.78,5.22],[1.8,5.66],[0,5.66]]))
    for(let i=0;i<6;i++){const t=i*Math.PI/3;box(mat,1.37*Math.cos(t),5.6,1.37*Math.sin(t),.66,.69,.66)}
  } else {
    lathe(mat,outline.concat([[.8,4.5],[.93,5.75],[1.5,6.03],[1.54,6.38],[1.13,6.44],
      [1.36,7.17],[.98,7.48],[0,7.48]]))
    if(kind==='king'){box(mat,0,7.25,0,.61,1.75,.62);box(mat,0,8.02,0,1.68,.56,.62)}
    else lathe(mat,[[0,7.35],[.67,7.44],[.71,8.03],[.38,8.34],[0,8.42]])
  }
}
const slab=(size,center=[0,0,0])=>({type:'box',sizeCm:size,centerCm:center})
const walk=(width,length,start,end)=>({type:'surface',widthCm:width,lengthCm:length,startHeightCm:start,endHeightCm:end})
model('scale-car',null,()=>{
  box(tire,0,.25,0,3.45,.63,6.25);box(gold,0,.46,0,3.18,.79,7)
  box(tire,0,1.25,.05,2.25,.48,2.35);box(gold,0,1.69,.16,1.82,.14,1.29)
  for(const x of [-1.25,1.25])box(paper,x,1.04,3.3,.41,.14,.3)
})
model('chessboard',walk(60,60,1.2,1.2),()=>{
  box(walnut,0,0,0,60,1.15,60)
  for(let row=0;row<8;row++)for(let col=0;col<8;col++)box((row+col)%2?walnut:beige,(col-3.5)*7.5,1.15,(row-3.5)*7.5,7.5,.05,7.5)
})
for(const kind of ['king','queen','rook','pawn-light','pawn-dark']) {
  const height={king:9,queen:8.42,rook:6.29,'pawn-light':4.15,'pawn-dark':4.15}[kind]
  model('chess-'+kind,{type:'cylinder',radiusCm:kind.startsWith('pawn')?1.69:2.6,heightCm:height},()=>chessPiece(kind))
}
for(const [id,mat] of [['checker-red',red],['checker-dark',ebon]])model(id,slab([3,.55,3]),()=>{
  lathe(mat,[[0,0],[1.37,0],[1.5,.14],[1.5,.42],[1.36,.55],[0,.55]])
  lathe(mat,[[1.03,.55],[1.03,.57],[1.13,.57],[1.13,.55]])
})
const paleMaple=material('Pale stacking blocks',[226,189,135],.56)
for(const [name,wood] of [['wood-block',maple],['wood-block-pale',paleMaple]]){
  model(name,slab([7.5,1.5,2.5]),()=>{
    box(mapleShade,0,0,0,7.31,1.41,2.31)
    box(wood,0,1.41,0,7.24,.09,2.24)
  })
}
model('bridge-ramp',walk(22.5,17,0,4),()=>ramp(maple,22.5,17,0,4))
model('board-entry-ramp',walk(17,5,0,1.2),()=>ramp(walnut,17,5,0,1.2))
model('maze-entry-ramp',walk(14,8,0,3.3),()=>ramp(maple,14,8,0,3.3))
model('bridge-box',null,()=>{
  const w=90,d=26
  box(dark,0,-.19,0,w,.25,d)
  for(const x of [-(w-.42)/2,(w-.42)/2])box(burgundy,x,0,0,.42,2.5,d)
  for(const z of [-(d-.42)/2,(d-.42)/2])box(burgundy,0,0,z,w,4.9,.42)
  for(const z of [-12.79,12.79])box(mapleShade,0,4.9,z,89.9,.1,.32)
  for(const side of [-1,1])for(const [i,x] of [-10,-2,6].entries()){
    box(maple,x,1+i*.63,side*13.02,6,.9,.08)
  }
})
model('game-box',slab([18,4.5,8]),()=>{
  box(dark,0,0,0,17.8,4,7.8)
  box(green,0,3.8,0,18,.7,8)
  box(paper,0,4.5,0,13,.018,.35)
  for(const x of [-3.5,0,3.5])box(gold,x,4.501,1.8,1.25,.016,1.2)
})
function cardSlope(width,length,height,ink,rows,columns){
  ramp(paper,width,length,0,height,false)
  const point=(x,z)=>[x,(z+length/2)*height/length,z]
  const patch=(mat,x0,z0,x1,z1)=>quad(mat,point(x0,z0),point(x0,z1),point(x1,z1),point(x1,z0))
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const x0=-width/2+col*width/columns,x1=x0+width/columns
    const z0=-length/2+row*length/rows,z1=z0+length/rows
    const border=.24
    patch(paper,x0,z0,x1,z0+border)
    patch(paper,x0,z1-border,x1,z1)
    patch(paper,x0,z0+border,x0+border,z1-border)
    patch(paper,x1-border,z0+border,x1,z1-border)
    patch(ink,x0+border,z0+border,x1-border,z1-border)
    const x=(x0+x1)/2,z=(z0+z1)/2
    for(const offset of [-1.85,0,1.85]){
      const pip=(dx,dz)=>{const p=point(x+dx,z+offset+dz);p[1]+=.08;return p}
      quad(paper,pip(0,-.46),pip(-.32,0),pip(0,.46),pip(.32,0))
    }
  }
}
model('card-launch',walk(25.2,18.5,0,4.6),()=>cardSlope(25.2,18.5,4.6,ruby,2,4))
model('maze-card-hop',walk(6.3,8.8,0,2.6),()=>cardSlope(6.3,8.8,2.6,blue,1,1))
model('maze-wall',slab([1.15,2.4,10]),()=>{
  box(oakShade,0,0,0,1.15,2.3,10);box(maple,0,2.3,0,1.07,.1,9.96)
})
const holes=[[180,228],[181,244],[164,242],[165,216],[150,208],[147,243],[137,227],[130,244],[116,239],[116,210],[100,203],[93,229]]
// Each circular opening is cut out of the mesh using a surrounding square patch.
model('maze-floor',null,()=>{
  const left=86,right=190,top=190,bottom=251, half=3.1
  const zs=[top,bottom,...holes.flatMap(([,z])=>[z-half,z+half])].sort((a,b)=>a-b)
  const point=(x,y,z)=>[x-138,y,z-220.5]
  const well=material('Recessed black felt',[17,12,9],.98)
  const inner=material('Dark bore wall',[76,44,26],.91)
  box(oakShade,0,-2.5,-30.42,104,3.3,.16)
  box(oakShade,0,-2.5,30.42,104,3.3,.16)
  const topFace=(x0,x1,z0,z1)=>quad(maple,point(x0,.8,z0),point(x0,.8,z1),point(x1,.8,z1),point(x1,.8,z0))
  for(let j=0;j<zs.length-1;j++){
    const z0=zs[j],z1=zs[j+1], mid=(z0+z1)/2
    const openings=holes.filter(([,z])=>Math.abs(mid-z)<half).map(([x])=>x).sort((a,b)=>a-b)
    let x0=left
    for(const x of openings){topFace(x0,x-half,z0,z1);x0=x+half}
    topFace(x0,right,z0,z1)
  }
  for(const [x,z] of holes)for(let i=0;i<32;i++){
    const ring=(index,inner,y)=>{
      const angle=index*Math.PI/16, c=Math.cos(angle),s=Math.sin(angle)
      const radius=inner?2.65:half/Math.max(Math.abs(c),Math.abs(s))
      return point(x+c*radius,y,z+s*radius)
    }
    quad(maple,ring(i,true,.8),ring(i+1,true,.8),ring(i+1,false,.8),ring(i,false,.8))
    quad(inner,ring(i,true,-2.4),ring(i+1,true,-2.4),ring(i+1,true,.8),ring(i,true,.8))
    face(well,point(x,-2.4,z),ring(i+1,true,-2.4),ring(i,true,-2.4))
  }
})
model('oak-table',walk(298,242,0,0),()=>{
  box(oak,0,-4,0,298,4,242)
  for(let i=0;i<35;i++){
    const z=-116+i*6.7
    quad(i%2?oakShade:maple,[-147,.002,z],[-145,.002,z+.045],[147,.002,z+.045],[145,.002,z])
  }
})
model('marker-stroke',null,()=>{
  quad(black,[-.21,.017,-2.6],[-.3,.017,2.05],[.14,.017,2.6],[.22,.017,-2.27])
})

model('start-grid',null,()=>{
  for(let row=0;row<2;row++)for(let col=0;col<8;col++){
    box((row+col)%2?black:paper,1.5*(col-3.5),0,1.4*(row-.5),1.5,.015,1.4)
  }
})
const links=[]
function place(asset,id,x,y,z,options={}) {
  links.push({asset,id,positionCm:[x,y,z],...options})
}
const fixed={role:'fixed'}
const supported={role:'surface'}
place('oak-table','table',153,0,140,supported)
place('chessboard','board',46,0,69,supported)
place('board-entry-ramp','board-in',26,0,101.5,{...supported,yaw:180})
place('board-entry-ramp','board-out',78.5,0,54,{...supported,yaw:-90})
for(const [id,asset,x,z] of [[1,'king',42,71],[2,'king',20,73],[3,'rook',60,79],[4,'queen',39,50],[5,'rook',68,46],[6,'queen',66,83]]) {
  place('chess-'+asset,'upright-'+id,x,1.2,z,fixed)
}
place('chess-pawn-light','fallen-pawn-light',59,2.9,55,{role:'movable',rotation:[90,48,0],
  collider:{type:'capsule',radiusCm:1.69,lengthCm:4.15,axis:'local-y'}})
place('chess-pawn-dark','fallen-pawn-dark',36,2.89,79,{role:'movable',rotation:[90,112,0],
  collider:{type:'capsule',radiusCm:1.69,lengthCm:4.15,axis:'local-y'}})
place('start-grid','start-grid',26,.01,105.7,{role:'guide'})

const bridge={start:124,end:214,centreZ:39,width:22.5,height:4,boxWidth:26,columns:12,rows:9}
const bridgeMid=(bridge.start+bridge.end)/2
const deckEdge=bridge.centreZ-bridge.width/2
place('bridge-box','bridge-box',bridgeMid,0,39,{...fixed,collider:{type:'compound',boxes:[
  {centerCm:[0,2.45,-12.79],sizeCm:[90,4.9,.42]}, {centerCm:[0,2.45,12.79],sizeCm:[90,4.9,.42]}
]}})
place('bridge-ramp','bridge-in',115.5,0,39,{...supported,yaw:90})
place('bridge-ramp','bridge-out',222.5,0,39,{...supported,yaw:-90})
const breakCandidates=[]
for(let col=0;col<bridge.columns;col++)for(let row=0;row<bridge.rows;row++){
  const id='bridge-'+col+'-'+row
  const weak=col>0&&col<bridge.columns-1&&(row<2||row>=7)
  place((col+row)%3===0?'wood-block-pale':'wood-block',id,bridge.start+3.75+col*7.5,2.5,deckEdge+1.25+row*2.5,
    {role:'bridge-deck',breakCandidate:weak})
  if(weak&&(row===0||row===7)) breakCandidates.push({
    id:'panel-'+col+'-'+row,tiles:[id,'bridge-'+col+'-'+(row+1)],
    boundsCm:[bridge.start+7.5*col,deckEdge+row*2.5,bridge.start+7.5*(col+1),deckEdge+(row+2)*2.5],
  })
}

const jumps=[
  {id:'jump-1',gate:'jump-one-exit',x:278,z:80,exitZ:121},
  {id:'jump-2',gate:'jump-two-exit',x:237,z:161,exitZ:202},
]
for(const jump of jumps){
  place('card-launch',jump.id+'-launch',jump.x,0,jump.z+9.25,supported)
  // The game boxes frame the full-width straight and catch wide landings before the bend.
  for(const side of [-1,1]) {
    place('game-box',jump.id+'-approach-'+side,jump.x+side*17,0,jump.z+2,
      {...fixed,yaw:90,scale:[1.6,1.3,1]})
    place('game-box',jump.id+'-landing-'+side,jump.x+side*17,0,jump.z+31,
      {...fixed,yaw:90,scale:[1.45,1.3,1]})
  }
}

place('maze-floor','maze-floor',138,2.5,220.5,{...supported,collider:{
  type:'surface-with-holes',heightCm:.8,boundsCm:[86,190,190,251],holes:holes.map(([x,z],i)=>({
    id:'hole-'+(i+1),centerCm:[x,z],openingRadiusCm:2.65,triggerRadiusCm:2.05,action:'despawn'
  }))
}})
place('maze-entry-ramp','maze-in',194,0,236,{...supported,yaw:-90})
place('maze-entry-ramp','maze-out',82,0,211,{...supported,yaw:90})
const walls=[
  [86,190,190,190],[86,251,190,251],[86,190,86,204],[86,218,86,251],[190,190,190,229],[190,243,190,251],
  [170,190,170,225],[149,229,149,251],[125,190,125,226],[103,222,103,251],
  [92,197,105,197],[110,202,125,202],[130,199,147,199],[153,209,170,209],
  [176,212,183,212],[152,244,163,244],[114,244,125,244],[90,235,103,235],
]
for(const [i,[x,z,a,b]] of walls.entries()){
  const d=Math.hypot(a-x,b-z)
  place('maze-wall','maze-wall-'+i,(x+a)/2,3.3,(z+b)/2,{...fixed,
    yaw:Math.atan2(a-x,b-z)*180/Math.PI,scale:[1,1,d/10],collider:slab([1.15,2.4,d])})
}
const hops=[{id:'maze-hop-inner',x:125,z:222,wall:'maze-wall-8'},
  {id:'maze-hop-outer',x:149,z:234,wall:'maze-wall-7'}]
for(const hop of hops)for(const [part,sign,yaw] of [['in',1,-90],['out',-1,90]]){
  place('maze-card-hop',hop.id+'-'+part,hop.x+sign*4.4,3.3,hop.z,{...supported,yaw})
}
for(const [i,x,z,scale,yaw=0] of [
  [1,85,69,[1.4,1,1]],[2,245,28,[1.4,1,1]],[3,258,130,[1.5,1,1],20],
  [4,197,249,[1.2,1,1]],[5,52,200,[1.2,1,1],45],[6,48,152,[1,1,1],90],
  [7,103,60,[1.2,1,1]],
]){
  place('game-box','box-'+i,x,0,z,{...fixed,scale,yaw})
}

const route=[
  [26,0,106],[26,1.2,96],[26,1.2,90],[32,1.2,84],[44,1.2,84],[52,1.2,75],
  [50,1.2,64],[54,1.2,53],[65,1.2,58],[76,1.2,54],
  [90,0,51],[99,0,43],[107,0,39],[124,4,39],[183,4,39],[214,4,39],[231,0,39],
  [248,0,39],[266,0,49],[276,0,66],[278,0,80],[278,4.6,98.5],[278,0,116],[278,0,126],
  [275,0,138],[262,0,143],[246,0,147],[238,0,153],[237,0,161],[237,4.6,179.5],[237,0,198],[237,0,209],
  [234,0,223],[224,0,235],[210,0,236],[190,3.3,236],
  [177,3.3,236],[170,3.3,234],[161,3.3,222],[154,3.3,217],[147,3.3,219],[141,3.3,232],
  [133,3.3,236],[125,3.3,235],[119,3.3,231],[114,3.3,219],[105,3.3,212],[86,3.3,211],
  [69,0,211],[52,0,218],[34,0,215],[21,0,203],[16,0,186],[21,0,166],[25,0,148],
  [22,0,132],[24,0,117],[26,0,106]
]
function placeRouteEdges(prefix,start,end,spacing,halfWidth,asset,role,height,skip=()=>false) {
  let remaining=2, number=0
  const used=[]
  for(let index=start;index<end;index++) {
    const [x,,z]=route[index], [nextX,,nextZ]=route[index+1]
    const dx=nextX-x,dz=nextZ-z,length=Math.hypot(dx,dz)
    const yaw=Math.atan2(dx,dz)*180/Math.PI
    while(remaining<length){
      for(const side of [-1,1]){
        const px=x+(dx*remaining+side*dz*halfWidth)/length
        const pz=z+(dz*remaining-side*dx*halfWidth)/length
        if(skip(px,pz)||used.some(([a,b])=>Math.hypot(px-a,pz-b)<spacing*.65))continue
        used.push([px,pz])
        place(asset,prefix+'-'+number++,px,height,pz,{role,yaw})
      }
      remaining+=spacing
    }
    remaining-=length
  }
}
placeRouteEdges('checker',2,9,3.85,7.9,'checker-red','fixed',1.2,
  (x,z)=>x<17.6||x>74.4||z<40.6||z>97.4)
const marker=(start,end)=>placeRouteEdges('ink-'+start,start,end,7.4,12,'marker-stroke','guide',0)
for(const [start,end] of [[9,12],[16,20],[22,28],[30,35],[48,57]])marker(start,end)
place('scale-car','scale-reference',26,0,111,{role:'reference',yaw:180})

const gate=(id,centerCm,halfWidthCm)=>({id,centerCm,halfWidthCm})
const kit={
  id:'checkmate-chase-rebuild',version:2,
  coordinates:{placement:'centimetres [x,height,z]',gltf:'metres, +Y up, +Z down the plan'},
  carReferenceCm:{length:7,height:1.83,width:3.45},
  models:Object.fromEntries([...catalog].map(([id,value])=>[id,{collider:value.collision}])),
  instances:links,
  route:{direction:'clockwise',centerlineCm:route,
    gates:[
      gate('start-finish',[26,0,106],8),gate('chessboard-exit',[76,1.2,54],8),
      gate('bridge-exit',[233,0,39],11),gate('jump-one-exit',[278,0,121],13),
      gate('jump-two-exit',[237,0,202],13),gate('maze-entry',[190,3.3,236],7),
      gate('maze-exit',[86,3.3,211],7),
    ],
  },
  bridge:{deckBoundsCm:[bridge.start,deckEdge,bridge.end,deckEdge+bridge.width],heightCm:bridge.height,
    boxBoundsCm:[bridge.start,26,bridge.end,52],breakCandidates,maxWeakPanels:5},
  jumps:jumps.map(jump=>({...jump,length:18.5,width:25.2,height:4.6})),
  maze:{hops,interiorProgressX:[129,161],wallsCm:walls},
}
function quaternion(rotation) {
  const [x,y,z]=rotation.map(n=>n*Math.PI/360)
  const s=Math.sin,c=Math.cos
  return [s(x)*c(y)*c(z)-c(x)*s(y)*s(z),c(x)*s(y)*c(z)+s(x)*c(y)*s(z),
    c(x)*c(y)*s(z)-s(x)*s(y)*c(z),c(x)*c(y)*c(z)+s(x)*s(y)*s(z)]
}
function exportGLB(filename,instances) {
  const doc={asset:{version:'2.0',generator:'Checkmate Chase Rebuild Kit'},scene:0,scenes:[{nodes:[]}],nodes:[],
    meshes:[],accessors:[],bufferViews:[],buffers:[],materials:mats}
  const chunks=[]
  let offset=0
  function put(values,bounds) {
    const data=Buffer.from(new Float32Array(values).buffer), view=doc.bufferViews.length
    doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target:34962})
    chunks.push(data);offset+=data.length
    const entry={bufferView:view,componentType:5126,count:values.length/3,type:'VEC3'}
    if(bounds){entry.min=[Infinity,Infinity,Infinity];entry.max=[-Infinity,-Infinity,-Infinity]
      for(let i=0;i<values.length;i++){const j=i%3;entry.min[j]=Math.min(entry.min[j],values[i]);entry.max[j]=Math.max(entry.max[j],values[i])}
    }
    return doc.accessors.push(entry)-1
  }
  const indices=new Map()
  for(const item of instances){
    if(!indices.has(item.asset)){
      const primitives=[]
      for(const [mat,group] of catalog.get(item.asset).mesh)primitives.push({
        attributes:{POSITION:put(group.pos,true),NORMAL:put(group.norm,false)},material:mat,mode:4
      })
      indices.set(item.asset,doc.meshes.push({name:item.asset,primitives})-1)
    }
    const node={name:item.id, mesh:indices.get(item.asset),translation:item.positionCm.map(meters)}
    if(item.rotation||item.yaw)node.rotation=quaternion(item.rotation??[0,item.yaw,0])
    if(item.scale)node.scale=item.scale
    doc.scenes[0].nodes.push(doc.nodes.push(node)-1)
  }
  doc.buffers.push({byteLength:offset})
  const json=Buffer.from(JSON.stringify(doc)), pad=(4-json.length%4)%4
  const header=Buffer.alloc(12), jsonHead=Buffer.alloc(8), binHead=Buffer.alloc(8)
  header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+pad+offset,8)
  jsonHead.writeUInt32LE(json.length+pad);jsonHead.writeUInt32LE(0x4e4f534a,4)
  binHead.writeUInt32LE(offset);binHead.writeUInt32LE(0x004e4942,4)
  fs.writeFileSync(filename,Buffer.concat([header,jsonHead,json,Buffer.alloc(pad,0x20),binHead,...chunks]))
}
exportGLB(path.join(root,'src/assets/checkmate-rebuild.glb'),links)
fs.writeFileSync(path.join(root,'src/checkmate-course.json'),JSON.stringify(kit,null,2)+'\n')
