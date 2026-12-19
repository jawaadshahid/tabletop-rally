import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const meters = cm => cm / 100
const bridgeBoxWidth = 41
const mats = []
function material(name, rgb, roughness=.65, metallic=0) {
  const rgba = rgb.map(value => (value/255)**2.2).concat(1)
  return mats.push({name,pbrMetallicRoughness:{baseColorFactor:rgba,roughnessFactor:roughness,metallicFactor:metallic},doubleSided:true})-1
}
const oak=material('Honey oak',[180,124,77],.53), oakShade=material('Oak end grain',[139,85,53]),
  maple=material('Maple block',[208,164,108],.56), mapleShade=material('Maple seams',[171,121,75]),
  cream=material('Ivory varnish',[232,205,154],.38), walnut=material('Walnut varnish',[83,50,32],.4),
  ebon=material('Dark stained wood',[57,38,31],.44), beige=material('Maple board squares',[221,180,119],.49),
  blue=material('Card ink blue',[53,75,99],.66),
  ruby=material('Card ink red',[151,56,69],.65), paper=material('Card stock',[247,231,192],.69),
  gold=material('Car amber',[232,157,40],.37), tire=material('Soft black rubber',[34,34,35],.93),
  black=material('Black marker',[47,36,30],.85), dark=material('Shadowed box interior',[58,41,38]),
  green=material('Felt-green print',[51,99,79],.73), burgundy=material('Stacking game red',[161,57,52],.75),
  violet=material('Violet puzzle-box print',[107,69,130],.77),
  turquoise=material('Turquoise box print',[66,139,149],.75)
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
function box(mat,x,y,z,w,h,d,top=true) {
  const a=x-w/2,b=x+w/2,p=z-d/2,q=z+d/2,t=y+h
  if(top)quad(mat,[a,t,p],[a,t,q],[b,t,q],[b,t,p])
  quad(mat,[a,y,p],[b,y,p],[b,y,q],[a,y,q])
  quad(mat,[a,y,p],[a,t,p],[b,t,p],[b,y,p])
  quad(mat,[b,y,p],[b,t,p],[b,t,q],[b,y,q])
  quad(mat,[b,y,q],[b,t,q],[a,t,q],[a,y,q])
  quad(mat,[a,y,q],[a,t,q],[a,t,p],[a,y,p])
}
function lathe(mat,profile,x=0,z=0,segments=24,transform=p=>p) {
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<segments;i++){
    const a=2*Math.PI*i/segments,b=2*Math.PI*(i+1)/segments
    const [r,y]=profile[j], [s,h]=profile[j+1]
    quad(mat,...[[x+r*Math.cos(a),y,z+r*Math.sin(a)],[x+s*Math.cos(a),h,z+s*Math.sin(a)],
      [x+s*Math.cos(b),h,z+s*Math.sin(b)],[x+r*Math.cos(b),y,z+r*Math.sin(b)]].map(transform))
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
const chessScale=1.125
const chessX=x=>49+(x-76)*chessScale
const chessZ=z=>69+(z-69)*chessScale
const boardSide=60*chessScale, square=boardSide/8
const boardDepth=1.2, upperDepth=.46
for(const [id,depth] of [['chessboard',boardDepth],['chessboard-layer',upperDepth]])model(id,walk(boardSide,boardSide,depth,depth),()=>{
  box(walnut,0,0,0,boardSide,depth-.05,boardSide)
  for(let row=0;row<8;row++)for(let col=0;col<8;col++)box((row+col)%2?walnut:beige,(col-3.5)*square,depth-.05,(row-3.5)*square,square,.05,square)
})
for(const kind of ['king','queen','rook','pawn-light','pawn-dark']) {
  const height={king:9,queen:8.42,rook:6.29,'pawn-light':4.15,'pawn-dark':4.15}[kind]
  model('chess-'+kind,{type:'cylinder',radiusCm:kind.startsWith('pawn')?1.69:2.6,heightCm:height},()=>chessPiece(kind))
}
const whiteChecker=material('Ivory moulded checker',[231,225,206],.38)
const blackChecker=material('Black moulded checker',[39,37,34],.36)
for(const [id,mat] of [['checker-white',whiteChecker],['checker-black',blackChecker]])model(id,slab([3,.6,3]),()=>{
  lathe(mat,[[0,0],[1.34,0],[1.49,.12],[1.49,.45],[1.39,.58],
    [1.27,.58],[1.2,.49],[1.08,.49],[1.01,.57],[.9,.57],[.84,.49],[.67,.49],
    [.61,.56],[.51,.56],[.45,.49],[.28,.49],[.23,.54],[0,.54]],0,0,20)
})
const paleMaple=material('Pale stacking blocks',[226,189,135],.56)
for(const [name,wood] of [['wood-block',maple],['wood-block-pale',paleMaple]]){
  model(name,slab([7.5,1.5,2.5]),()=>{
    box(mapleShade,0,0,0,7.31,1.41,2.31)
    box(wood,0,1.41,0,7.24,.09,2.24)
  })
}
model('bridge-ramp',walk(22.5,17,0,4),()=>ramp(maple,22.5,17,0,4))
model('board-entry-ramp',walk(28,5,0,1.2),()=>ramp(walnut,28,5,0,1.2))
const boardExitRise=boardDepth+2*upperDepth
const exitWidth=29
model('board-exit-ramp',walk(exitWidth,9,0,boardExitRise),()=>ramp(walnut,exitWidth,9,0,boardExitRise))
const birch=material('Blonde maple veneer',[246,218,173],.57)
const rim=material('Honey maple end grain',[205,151,94],.48)
function flaredRamp(name,width,endWidthCm,length,rise){
  model(name,{...walk(width,length,0,rise),endWidthCm},()=>{
    const a=width/2,b=endWidthCm/2,d=length/2
    quad(birch,[-a,0,-d],[-b,rise,d],[b,rise,d],[a,0,-d])
    quad(rim,[-b,0,d],[b,0,d],[b,rise,d],[-b,rise,d])
    for(const side of [-1,1]){
      const x=side*a,u=side*b
      face(rim,[x,0,-d],[u,rise,d],[u,0,d])
      // Raised tapered edge strips guide the wheels into the narrower opening.
      const p=[x,0,-d],q=[u,rise,d],v=[u,rise+.55,d],w=[x,.55,-d]
      const inset=([x,y,z])=>[x-side*.55,y,z]
      quad(rim,p,q,v,w);quad(rim,inset(w),inset(v),inset(q),inset(p))
      quad(maple,w,v,inset(v),inset(w))
      quad(rim,p,w,inset(w),inset(p));quad(rim,q,inset(q),inset(v),v)
    }
  })
}
flaredRamp('bridge-entry',33,22.5,23,4)
flaredRamp('maze-entry-ramp',29,21,16,3.3)
const glyphs={
  A:[2,5,7,5,5], C:[3,4,4,4,3], D:[6,5,5,5,6], E:[7,4,6,4,7],
  H:[5,5,7,5,5], I:[7,2,2,2,7], K:[5,5,6,5,5], L:[4,4,4,4,7],
  O:[2,5,5,5,2], P:[6,5,6,4,4], R:[6,5,6,5,5], S:[3,4,2,1,6],
  T:[7,2,2,2,2], U:[5,5,5,5,7], Y:[5,5,2,2,2], Z:[7,1,2,4,7],
}
function printWord(word,ink,size,point){
  const width=(word.length*4-1)*size
  for(const [letter,char] of [...word].entries()){
    const rows=glyphs[char]
    if(!rows)continue
    for(const [row,bits] of rows.entries())for(let column=0;column<3;column++){
      if(!(bits&(4>>column)))continue
      const x=(letter*4+column)*size-width/2, y=(row-2.5)*size
      quad(ink,point(x,y),point(x,y+size),point(x+size,y+size),point(x+size,y))
    }
  }
}
function lidPrint(mat,x,z,w,d,y=4.59){
  quad(mat,[x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2])
}
model('bridge-box',null,()=>{
  const w=90,d=bridgeBoxWidth
  box(dark,0,-.19,0,w,.25,d)
  for(const x of [-(w-.42)/2,(w-.42)/2])box(burgundy,x,0,0,.42,2.5,d)
  for(const z of [-(d-.42)/2,(d-.42)/2])box(burgundy,0,0,z,w,4.9,.42)
  for(const side of [-1,1]){
    box(burgundy,0,0,side*12.79,w,4.9,.42)
    box(mapleShade,0,4.9,side*12.79,89.9,.1,.32)
    box(burgundy,0,2.5,side*16.65,w,2.35,7.25)
  }
  for(const side of [-1,1]){
    printWord('STACK',paper,.9,(x,z)=>[side*x+16,4.93,side*(16.65+z)])
    printWord('STACK',paper,.54,(x,y)=>[side*x+16,2.1-y,side*(d/2+.08)])
    for(const [i,x] of [-22,-13,-4].entries()){
      const z=side*(16.65+(i-1)*1.1)
      lidPrint(paper,x,z,8,1.65,4.93)
      lidPrint(mapleShade,x,z,6.7,.16,4.98)
    }
  }
})
const boxArt=[
  ['cards','HIGH CARD',green,gold,18,3.2,8],
  ['dice','DICE',turquoise,cream,14,6.1,10.5],
  ['checkers','CHECKERS',ruby,paper,16,3.7,15],
  ['puzzle','PUZZLE',violet,gold,22,5.2,13],
]
for(const [id,title,ink,accent,w,h,d] of boxArt)model('box-'+id,
  id==='dice'?{type:'cylinder',radiusCm:6,heightCm:h}:slab([w,h,d]),()=>{
  if(id==='dice'){
    lathe(accent,[[0,0],[5.64,0],[5.81,.22],[5.81,h-.55],[0,h-.55]])
    lathe(ink,[[5.81,h-.65],[6,h-.47],[6,h-.17],[5.8,h],[0,h]])
  } else {
    box(ink,0,0,0,w-.42,h-.76,d-.42)
    box(accent,0,h-.76,0,w-.15,.16,d-.15)
    box(ink,0,h-.6,0,w,.6,d)
  }
  const top=h+.08
  if(id==='cards'){
    for(const side of [-1,1])lidPrint(accent,0,side*(d/2-.55),w-2,.14,top)
  } else if(id==='dice'){
    lidPrint(blue,0,-1.9,8,2.6,top)
  } else if(id==='checkers'){
    lidPrint(paper,0,0,w-.8,d-.8,top)
    lidPrint(ink,0,0,w-1.5,d-1.5,top+.04)
  } else {
    lidPrint(blue,0,d*.16,w-1.5,d*.54,top)
    lidPrint(accent,-w*.36,-d*.27,w*.16,d*.22,top)
  }
  printWord(title,id==='dice'?paper:cream,.34,(x,z)=>[x,top+.09,z-d*.25])
  for(const side of [-1,1]){
    printWord(title,id==='dice'?blue:paper,.26,(x,y)=>id==='dice'
      ?[side*x,h*.45-y,side*(Math.sqrt(5.81**2-x*x)+.08)]
      :[x*side,h*.45-y,side*(d/2-.12)])
  }
  if(id==='checkers')for(const x of [-w*.26,w*.26])
    box(gold,x,h*.42,d/2-.1,1.15,1.1,.38)
  if(id==='cards')lidPrint(accent,0,d/2-.75,w*.46,.36,top)
  for(let i=0;i<3;i++){
    const x=(i-1)*(id==='puzzle'?3.6:2.6), z=d*.15+(i%2)*.28
    if(id==='cards'){
      lidPrint(paper,x,z,1.52,2.21,top)
      quad(ruby,[x,top+.07,z-.62],[x-.42,top+.07,z],[x,top+.07,z+.62],[x+.42,top+.07,z])
    } else if(id==='dice'){
      lidPrint(paper,x,z,1.8,1.8,top)
      for(const [dx,dz] of [[0,0],[-.48,-.48],[.48,.48]].slice(0,i+1))lidPrint(blue,x+dx,z+dz,.26,.26,top+.07)
    } else if(id==='checkers'){
      for(let row=0;row<3;row++)for(let col=0;col<3;col++)
        lidPrint((row+col)%2?paper:ebon,x+(col-1)*.71,z+(row-1)*.71,.71,.71,top+.12)
    } else {
      const colour=[accent,paper,turquoise][i]
      lidPrint(colour,x,z,2.3,1.6,top+.08)
      lidPrint(colour,x+1.27,z-.55,.24,.63,top+.08)
    }
  }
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
// The slimmer card boxes leave room for a fifth card across the first ramp.
const launchColumns={'card-launch-wide':5,'card-launch':4}
const launchWidth=asset=>launchColumns[asset]*6.3
for(const [asset,columns] of Object.entries(launchColumns)){
  const width=launchWidth(asset)
  model(asset,walk(width,18.5,0,5.8),()=>cardSlope(width,18.5,5.8,ruby,2,columns))
}
model('maze-wedge',walk(17,11,0,4.4),()=>{
  ramp(rim,17,11,0,4.4,false)
  // Pale edge laminations read against the darker centre from the follow camera.
  for(const [a,b,mat] of [[-8.5,-8,birch],[-8,8,rim],[8,8.5,birch]]){
    quad(mat,[a,0,-5.5],[a,4.4,5.5],[b,4.4,5.5],[b,0,-5.5])
  }
})
model('maze-frame',slab([2.75,6.3,10]),()=>{
  box(rim,0,0,0,2.75,5.75,10)
  box(walnut,0,5.75,0,2.7,.12,10)
  box(birch,0,5.87,0,2.7,.43,10)
  for(const side of [-1,1])box(rim,side*1.06,6.3,0,.1,.012,10)
})
model('maze-wall',slab([1.15,2.4,10]),()=>{
  box(maple,0,0,0,1.15,2.3,10);box(birch,0,2.3,0,1.07,.1,9.96)
})
model('maze-knob',slab([4.8,4.8,4.2]),()=>{
  lathe(rim,[[0,0],[1.3,0],[1.3,.85],[2.2,1],[2.4,1.3],[2.4,3.3],[2.1,3.8],[1.5,4.1],[0,4.2]],
    0,0,24,([x,y,z])=>[x,2.4-z,y-2.1])
})
const steel=material('Polished marble steel',[169,182,190],.14,.82)
model('marble-tray',slab([10,3.6,6]),()=>{
  box(rim,0,0,0,10,.45,6)
  for(const side of [-1,1]){
    box(maple,side*4.7,.45,0,.6,1.2,6)
    box(maple,0,.45,side*2.7,8.8,1.2,.6)
    lathe(steel,Array.from({length:13},(_,i)=>[1.7*Math.sin(i*Math.PI/12),2.15-1.7*Math.cos(i*Math.PI/12)]),side*1.85,0)
  }
})
// The concept's vertical axis runs along world X. Its right edge is at Z=190.
const holes=[[93.6,244.4],[93.6,211.9],[106,228.1],[124.2,195.6],
  [150.2,246.2],[138.7,219],[156.1,205.8],[178,227.4]]
const holeRadius=3.9
model('maze-base',slab([96,2.7,53]),()=>{
  box(oakShade,0,0,0,96,.08,53)
  for(const side of [-1,1])box(oakShade,side*49.75,0,0,.5,2.5,53)
})
// Each circular opening is cut out of the mesh using a surrounding square patch.
model('maze-floor',null,()=>{
  const left=86,right=190,top=190,bottom=251, half=4.05
  const zs=[...new Set([top,bottom,...holes.flatMap(([,z])=>[z-half,z+half])])].sort((a,b)=>a-b)
  const point=(x,y,z)=>[x-138,y,z-220.5]
  const well=material('Recessed black felt',[17,12,9],.98)
  const inner=material('Dark bore wall',[76,44,26],.91)
  box(oakShade,0,-2.5,-30.42,104,3.3,.16)
  box(oakShade,0,-2.5,30.42,104,3.3,.16)
  const topFace=(x0,x1,z0,z1)=>quad(birch,point(x0,.8,z0),point(x0,.8,z1),point(x1,.8,z1),point(x1,.8,z0))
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
      const radius=inner?holeRadius:half/Math.max(Math.abs(c),Math.abs(s))
      return point(x+c*radius,y,z+s*radius)
    }
    quad(birch,ring(i,true,.8),ring(i+1,true,.8),ring(i+1,false,.8),ring(i,false,.8))
    quad(inner,ring(i,true,-2.4),ring(i+1,true,-2.4),ring(i+1,true,.8),ring(i,true,.8))
    face(well,point(x,-2.4,z),ring(i+1,true,-2.4),ring(i,true,-2.4))
  }
})
const roomWidth=496, roomDepth=293, roomX=71
const plaster=material('Sage wall paint',[123,142,119],.92)
const trim=material('Painted skirting',[218,204,172],.72)
const plankTones=[oak,material('Warm laminate',[183,128,81],.56),material('Pale laminate',[189,135,88],.56)]
const laminateJoint=material('Laminate seams',[151,99,61],.68)
model('oak-floor',walk(roomWidth,roomDepth,0,0),()=>{
  box(oak,0,-2,0,roomWidth,2,roomDepth,false)
  const edge=roomWidth/2,end=roomDepth/2, gap=.12
  const patch=(mat,x,z,u,v)=>quad(mat,[x,0,z],[x,0,v],[u,0,v],[u,0,z])
  for(let row=0,z=-end;z<end;row++,z+=6.6){
    const back=Math.min(end,z+6.6), seam=Math.min(back,z+gap)
    patch(laminateJoint,-edge,z,edge,seam)
    let left=-edge
    for(let col=0;left<edge;col++){
      const right=Math.min(edge,left+(col===0?13+(row%3)*12:43))
      const split=Math.min(right,left+gap)
      patch(laminateJoint,left,seam,split,back)
      patch(plankTones[(row*7+col*5+Math.floor(row/3))%plankTones.length],split,seam,right,back)
      left=right
    }
  }
})
model('room-wall',slab([100,24,4]),()=>{
  box(plaster,0,0,0,100,24,3)
  box(trim,0,0,1.67,100,4.5,.54)
  box(cream,0,4.5,1.75,100,.45,.45)
})
model('cabinet-foot',slab([11,23,11]),()=>{
  box(walnut,0,0,0,8.5,23,8.5)
  box(ebon,0,0,0,9,2.1,9)
})
model('cabinet-apron',null,()=>box(walnut,0,0,0,58,7,12))
model('score-pad',slab([9,.45,12]),()=>{
  box(blue,0,0,0,9,.14,12)
  box(paper,0,.14,0,8.7,.31,11.7)
  for(let i=0;i<8;i++)lidPrint(blue,0,-2.8+i*.94,7.5,.055,.48)
  lidPrint(ruby,1.4,0,.07,8.5,.49)
})
model('game-die',slab([2.6,2.6,2.6]),()=>{
  box(cream,0,0,0,2.6,2.6,2.6)
  for(const [x,z] of [[-.64,-.64],[0,0],[.64,.64]])lidPrint(black,x,z,.31,.31,2.63)
  for(const side of [-1,1])for(const x of [-.52,.52])
    quad(black,[x-.14,.85,side*1.33],[x+.14,.85,side*1.33],[x+.14,1.13,side*1.33],[x-.14,1.13,side*1.33])
})
function domino(x,y,a,b){
  box(ebon,x,y,0,2.7,.49,5.5)
  box(cream,x,y+.49,0,2.58,.13,5.37)
  lidPrint(black,x,0,2.35,.09,y+.65)
  for(const [side,value] of [[-1,a],[1,b]]){
    const pip=(dx,dz)=>lidPrint(black,x+dx,side*1.33+dz,.32,.32,y+.65)
    if(value%2)pip(0,0)
    if(value>=2){pip(-.65,-.67);pip(.65,.67)}
    if(value>=4){pip(-.65,.67);pip(.65,-.67)}
    if(value===6){pip(-.65,0);pip(.65,0)}
  }
}
model('domino',slab([2.7,.62,5.5]),()=>domino(0,0,1,2))
function tray(name,width,depth,tiles){
  model(name,slab([width,3.2,depth]),()=>{
    box(ebon,0,0,0,width,1.8,depth)
    for(const side of [-1,1])box(walnut,0,1.8,side*(depth/2-.25),width,1.4,.5)
    tiles.forEach(([a,b],i)=>domino((i-(tiles.length-1)/2)*2.9,1.8,a,b))
  })
}
tray('domino-tray',19,9,[[2,5],[6,3],[1,4],[5,5],[3,2],[4,6]])
tray('small-domino-tray',6.65,6.75,[[5,1],[2,6]])
model('game-storage',slab([32,8,16]),()=>{
  box(walnut,0,0,0,31.5,7.25,15.5)
  box(oakShade,0,7.25,0,32,.75,16)
  for(const x of [-11,11])lidPrint(gold,x,0,1.3,13,8.06)
  for(const side of [-1,1])box(ebon,0,3.1,side*7.8,5,.85,.25)
})
model('marker-stroke',null,()=>{
  quad(black,[-.36,.021,-2.6],[-.42,.021,2.05],[.32,.021,2.6],[.32,.021,-2.27])
  quad(oak,[-.27,.024,-2.25],[-.24,.024,-.98],[-.17,.024,-1.02],[-.18,.024,-2.1])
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
place('oak-floor','floor',roomX,0,146,supported)
for(const [id,x,z,yaw,length] of [
  ['north',roomX,1.5,0,roomWidth],['south',roomX,290.5,180,roomWidth],
  ['west',-175,146,90,roomDepth],['east',317,146,-90,roomDepth],
]) place('room-wall','wall-'+id,x,0,z,{...fixed,yaw,scale:[length/100,1,1]})
for(const x of [-55,-9])place('cabinet-foot','cabinet-leg-'+x,x,0,23,fixed)
place('cabinet-apron','cabinet-apron',-32,19,23,{role:'dressing'})
place('score-pad','return-score-pad',11,0,191,{...fixed,yaw:22})
const boards=[
  {id:'board-first',x:chessX(-74)+6,z:69,yaw:-13,base:0,top:boardDepth},
  {id:'board-opening',x:chessX(-14)+1,z:65,yaw:14,base:boardDepth,top:boardDepth+upperDepth},
  {id:'board',x:chessX(46)-4,z:70,yaw:-8,base:boardDepth+upperDepth,top:boardExitRise},
]
const halfBoard=boardSide/2
function boardPoint(board,u,v){
  const a=board.yaw*Math.PI/180
  return [board.x+u*Math.cos(a)+v*Math.sin(a),board.z-u*Math.sin(a)+v*Math.cos(a)]
}
function boardAt(x,z,margin=0){
  return boards.findLast(board=>{
    const a=board.yaw*Math.PI/180,dx=x-board.x,dz=z-board.z
    return Math.abs(dx*Math.cos(a)-dz*Math.sin(a))<=halfBoard-margin&&
      Math.abs(dx*Math.sin(a)+dz*Math.cos(a))<=halfBoard-margin
  })
}
const [firstBoard,,lastBoard]=boards
const [startX,startZ]=boardPoint(firstBoard,-18,halfBoard+5.8)
const [entryX,entryZ]=boardPoint(firstBoard,-18,halfBoard)
const [inX,inZ]=boardPoint(firstBoard,-18,halfBoard+2.5)
const [exitX,exitZ]=boardPoint(lastBoard,halfBoard,-16)
const [outX,outZ]=boardPoint(lastBoard,halfBoard+4.5,-16)
for(const board of boards)
  place(board.base?'chessboard-layer':'chessboard',board.id,board.x,board.base,board.z,{...supported,yaw:board.yaw})
place('board-entry-ramp','board-in',inX,0,inZ,{...supported,yaw:firstBoard.yaw+180})
place('board-exit-ramp','board-out',outX,0,outZ,{...supported,yaw:lastBoard.yaw-90})
function placeChess(asset,id,x,z,options={},lift=0){
  x=chessX(x);z=chessZ(z)
  const board=boardAt(x,z)
  if(board)place(asset,id,x,board.top+lift,z,options)
}
for(const [id,asset,x,z] of [
  [1,'king',39,67],[2,'king',20,63],[3,'rook',62,83],[4,'queen',39,48],[5,'rook',68,41],[6,'queen',67,89],
  [7,'king',-17,70],[8,'queen',-16,91],[9,'rook',-36,46],[10,'rook',-2,87],
  [11,'queen',-73,73],[12,'rook',-98,46],[13,'king',-53,46],[14,'rook',-95,88],
]) {
  placeChess('chess-'+asset,'upright-'+id,x,z,fixed)
}
for(const [tone,id,x,z,yaw] of [['light','light',58,44,48],['dark','dark',34,75,112],['light','opening',-10,49,48]])
  placeChess('chess-pawn-'+tone,'fallen-pawn-'+id,x,z,{role:'movable',rotation:[90,yaw,0],
    collider:{type:'capsule',radiusCm:1.69,lengthCm:4.15,axis:'local-y'}},1.69)
place('start-grid','start-grid',startX,.01,startZ,{role:'guide',yaw:firstBoard.yaw,scale:[2.1,1,1]})

const bridge={start:124,end:214,centreZ:39,width:22.5,height:4,columns:12,rows:9}
const bridgeMid=(bridge.start+bridge.end)/2
const deckEdge=bridge.centreZ-bridge.width/2
place('bridge-box','bridge-box',bridgeMid,0,39,{...fixed,collider:{type:'compound',boxes:[
  {centerCm:[0,0,-12.79],sizeCm:[90,4.9,.42]}, {centerCm:[0,0,12.79],sizeCm:[90,4.9,.42]},
  ...[-1,1].map(side=>({centerCm:[0,0,side*16.65],sizeCm:[90,4.85,7.25]}))
]}})
place('bridge-entry','bridge-in',112.5,0,39,{...supported,yaw:90})
place('bridge-ramp','bridge-out',222.5,0,39,{...supported,yaw:-90})
const breakCandidates=[]
for(let col=0;col<bridge.columns;col++)for(let row=0;row<bridge.rows;row++){
  const id='bridge-'+col+'-'+row
  const central=(col===6||col===7)&&(row===3||row===4)
  const weak=central||col>0&&col<bridge.columns-1&&(row<2||row>=7)
  place((col+row)%3===0?'wood-block-pale':'wood-block',id,bridge.start+3.75+col*7.5,2.5,deckEdge+1.25+row*2.5,
    {role:'bridge-deck',breakCandidate:weak})
  if(central&&col===6&&row===3)breakCandidates.push({
    id:'panel-centre',tiles:[id,'bridge-6-4','bridge-7-3','bridge-7-4'],guaranteed:true,
    boundsCm:[bridge.start+45,deckEdge+7.5,bridge.start+60,deckEdge+12.5],
  })
  if(weak&&!central&&(row===0||row===7)) breakCandidates.push({
    id:'panel-'+col+'-'+row,tiles:[id,'bridge-'+col+'-'+(row+1)],
    boundsCm:[bridge.start+7.5*col,deckEdge+row*2.5,bridge.start+7.5*(col+1),deckEdge+(row+2)*2.5],
  })
}

const jumps=[
  {id:'jump-1',gate:'jump-one-exit',x:287,z:72,exitZ:113},
  {id:'jump-2',gate:'jump-two-exit',x:237,z:169,exitZ:210},
]
for(const jump of jumps){
  const cards=jump.id==='jump-1'
  const launch=cards?'card-launch-wide':'card-launch'
  jump.width=launchWidth(launch)
  place(launch,jump.id+'-launch',jump.x,0,jump.z+9.25,supported)
  // Keep the inner edge clear of the ramp, even where a lid turns into the lane.
  const asset=cards?'box-cards':'box-dice'
  const height=(cards?3.2:6.1)*1.3
  const stacks=cards
    ? [['approach',2,1.6],['landing',31,1.45]]
    : [['approach',.2,1.23],['lip',16,1.23],['landing',31.8,1.23]]
  for(const side of [-1,1]) {
    for(const [index,[section,offset,width]] of stacks.entries()){
      const id=jump.id+'-'+section+'-'+side
      const turn=side*(index%2?-1:1)
      const layers=cards
        ? [[0,0,0],[.46,.35*side,2.4*turn],[-.24,-.28*side,-1.8*turn]]
        : [[0,0,0],[.38,.12*turn,1.2*turn]]
      for(const [level,[outward,shift,angle]] of layers.entries()){
        place(asset,level?id+'-tier-'+(level+1):id,jump.x+side*(20+outward),
          level*height,jump.z+offset+shift,{...fixed,yaw:90+angle,scale:[width,1.3,1]})
      }
    }
  }
}

place('maze-base','maze-base',138,0,220.5,fixed)
place('maze-floor','maze-floor',138,2.5,220.5,{...supported,collider:{
  type:'surface-with-holes',heightCm:.8,boundsCm:[86,190,190,251],holes:holes.map(([x,z],i)=>({
    id:'hole-'+(i+1),centerCm:[x,z],openingRadiusCm:holeRadius,triggerRadiusCm:2.15,action:'despawn'
  }))
}})
place('maze-entry-ramp','maze-in',198,0,238,{...supported,yaw:-90})
place('maze-entry-ramp','maze-out',78,0,203,{...supported,yaw:90})
place('maze-wedge','maze-launch',151.2,3.3,225.1,{...supported,yaw:-117.5})
const walls=[
  [83.83,189.2,192.17,189.2],[83.83,251.8,192.17,251.8],[85.2,190.58,85.2,192.5],[85.2,213.5,85.2,250.42],
  [190.8,190.58,190.8,227.5],[190.8,248.5,190.8,250.42],
  [110.6,240.4,110.6,250.42],[100.6,241,110,241],
  [100.5,222.4,100.5,233.5],[101.1,232.8,110,232.8],[110.6,222.4,110.6,233.5],
  [100.5,190.58,100.5,200.8],[123.3,226.8,123.3,250.42],
  [117.7,190.58,117.7,201.2],[118.3,200.5,134.1,200.5],
  [147.9,190.58,147.9,209.5],[135,208.8,147.3,208.8],
  [159.4,240,159.4,250.42],[141.2,240.6,158.8,240.6],
  [172.7,198.2,172.7,212.3],[160.8,198.9,172.1,198.9],
]
for(const [id,[x,z,a,b]] of walls.entries()){
  const d=Math.hypot(a-x,b-z),perimeter=id<6
  const yaw=Math.atan2(a-x,b-z)*180/Math.PI
  place(perimeter?'maze-frame':'maze-wall','maze-wall-'+id,(x+a)/2,perimeter?0:3.3,(z+b)/2,{...fixed,
    yaw,scale:[1,1,d/10]})
}
place('maze-knob','maze-right-knob',138,.6,185.725,{...fixed,yaw:180})
place('maze-knob','maze-front-knob',194.275,.6,218.4,{...fixed,yaw:90})
place('marble-tray','marble-tray',195.3,0,197,{...fixed,yaw:90})
for(const [i,artwork,x,z,scale,yaw=0] of [
  [1,'checkers',87,75,[1.4,1,1]],[2,'dice',245,25,[1.4,1,1]],[3,'cards',264,132,[1.5,1,1],20],
  [4,'puzzle',236,263,[1.2,1,1]],[5,'checkers',36,198,[1.2,1,1],45],[6,'dice',-28,156,[1.4,1,1.3],90],
  [7,'puzzle',111.5,60.2,[1.02,1,.95],12.8],[8,'puzzle',-12,201,[1.7,1,1.5],25],
]){
  place('box-'+artwork,'box-'+i,x,0,z,{...fixed,scale,yaw})
}
for(const [id,x,z,yaw] of [['before-bridge',88,19,-7],['card-turn',273.7,165.6,-3],['return',-58,190,-23],['chess-entry',-102,114,-12],['return-bend',-139,144,82]])
  place('domino-tray','tray-'+id,x,0,z,{...fixed,yaw})
for(const [id,x,z,yaw,scale] of [
  ['bridge-outside',111,12.9,0,[.78,1,1.14]],['card-inner',236,126,12,[.94,1,1]],
  ['second-jump-outside',298.5,157.8,31,[.91,1,.95]],['maze-outside',200.5,271,90,[1.14,1,1]],
  ['start-side',-158.2,72.4,77,[1.56,1,1.04]],
  ['game-night-centre',95,151,20,[1.26,1,1.18]],['game-night-corner',-125,246,-12,[1.2,1,1.2]],
]) place('game-storage','storage-'+id,x,0,z,{...fixed,yaw,scale})
for(const [art,id,x,z,yaw,scale] of [
  ['checkers','start-corner',-159,37,0,[1.6,1,1.1]],
  ['puzzle','jump-turn',213,147.8,44,[1.16,1,1.1]],
  ['checkers','centre-checkers',26,148,-16,[1.25,1,1.05]],['cards','centre-cards',142,163,26,[1,1,1]],
  ['puzzle','corner-puzzle',-73,261,20,[1.25,1,1.25]],['dice','corner-dice',-122,218,-12,[1.45,1,1.7]],
  ['dice','bend-inner',-124,155,21,[1,1,1]],['checkers','bend-outside',-167,182,-12,[.7,.85,.9]],
]) place('box-'+art,'dressing-'+id,x,0,z,{...fixed,yaw,scale})
place('small-domino-tray','tray-card-gap',270,0,119.9,{...fixed,yaw:90})
for(const [asset,id,x,y,z,yaw] of [
  ['domino','chess-domino',-81,1.2,70,28],['game-die','chess-die',32,1.2,88,39],
  ['game-die','bridge-die',89,0,59,-10],['domino','card-domino',280,0,119,24],
  ['game-die','card-die',262,0,154,38],['domino','maze-approach-domino',216,0,218,72],
  ['domino','return-domino',46,0,224,23],
  ['game-die','return-die',1,0,209,38],['game-die','return-die-two',8,0,208,68],
  ['domino','return-chess-domino',-69,0,154,53],
  ['domino','bend-domino',-145,0,168,52],['game-die','bend-die',-132,0,128,32],
]){
  if(id.startsWith('chess-'))placeChess(asset,id,x,z,{role:'movable',yaw})
  else place(asset,id,x,y,z,{role:'movable',yaw})
}

const chessRoute=[
  [-89,1.2,77],[-85,1.2,62],[-76,1.2,53],[-64,1.2,55],[-55,1.2,62],
  [-43,1.2,65],[-33,1.2,63],[-25,1.2,58],[-18,1.2,52],[-5,1.2,55],
  [2,1.2,66],[9,1.2,77],[23,1.2,81],[40,1.2,83],[52,1.2,75],
  [50,1.2,64],[55,1.2,54],[65,1.2,58],
].map(([x,,z])=>[chessX(x),boardAt(chessX(x),chessZ(z))?.top??0,chessZ(z)])
chessRoute.unshift([startX,0,startZ],[entryX,boardDepth,entryZ])
chessRoute.push([exitX,boardExitRise,exitZ])
const route=[
  ...chessRoute,
  [61,0,53],[76,0,51],[88,0,42],[101,0,39],[124,4,39],[152,4,43.2],[187,4,43.2],[214,4,39],[231,0,39],
  [251,0,39],[274,0,46],[285,0,59],[287,0,72],[287,5.8,90.5],[287,0,108],[287,0,123],
  [283,0,138],[270,0,149],[251,0,151],[240,0,159],[237,0,169],[237,5.8,187.5],[237,0,206],[237,0,216],
  [229,0,230],[216,0,238],[206,0,238],[190,3.3,238],
  [177,3.3,237],[163,3.3,231],[151.2,3.3,225.1],[136,3.3,217],[122,3.3,210],
  [111,3.3,207],[101,3.3,206],[94,3.3,204],[86,3.3,203],[70,0,203],
  [52,0,218],[33,0,219],[15,0,227],[-5,0,226],[-24,0,220],[-38,0,204],[-41,0,186],
  [-52,0,169],[-77,0,158],[-100,0,165],[-118,0,179],[-139,0,181],
  [-154,0,168],[-159,0,151],[-155,0,132],[-145,0,119],chessRoute[0]
]
function placeRouteEdges(prefix,start,end,spacing,halfWidth,skip) {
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
        if(skip(px,pz)||used.some(([a,b])=>Math.hypot(px-a,pz-b)<spacing*.78))continue
        used.push([px,pz])
        const scale=[1,1,[.85,1.15,1][number%3]]
        place('marker-stroke',prefix+'-'+number++,px,0,pz,{role:'guide',yaw,scale})
      }
      remaining+=spacing
    }
    remaining-=length
  }
}
// Each straight run shares a flush face. Anchor its collider on the middle
// disc so the collision ends at the two visible tips, even on angled rows.
function checkerRow(id,colour,x,z,endX,endZ,count,stack=-1){
  const dx=endX-x,dz=endZ-z
  const length=Math.hypot(dx,dz)
  const yaw=Math.atan2(dx,dz)*180/Math.PI
  const asset='checker-'+colour
  const surface=boardAt(x,z)
  if(count<3||count%2===0||length/(count-1)<3.4)throw Error('Invalid checker spacing: '+id)
  for(let i=0;i<count;i++){
    const t=i/(count-1),px=x+t*dx,pz=z+t*dz
    const board=boardAt(px,pz)
    if(!board||board!==surface||boardAt(px,pz,1.5)!==board)throw Error('Unsupported checker: '+id+' '+i)
    const name='checker-'+id+'-'+i
    const middle=i===(count-1)/2
    place(asset,name,px,board.top,pz,middle
      ? {...fixed,yaw,collider:slab([3,.6,length+3])}
      : {role:'dressing',yaw})
    if(i===stack){
      place(asset,name+'-middle',px+.18,board.top+.58,pz-.1,{role:'dressing',yaw:yaw+13})
      place(asset,name+'-top',px+.08,board.top+1.16,pz+.09,{role:'dressing',yaw:yaw-9})
    }
  }
}
// Leave room for the car to drift wide through the S bends.
checkerRow('entry','black',-123,96,-121,81,5,4)
checkerRow('first-outer','white',-140,49,-134,40,3)
checkerRow('first-apex','white',-122,35,-104,39,5,0)
checkerRow('first-inner','black',-114,69,-98,78,5)
checkerRow('crossing','black',-94,80,-85,81,3)
checkerRow('second-inner','black',-80,79,-62,74,5,0)
checkerRow('second-outer','white',-69,40,-60,36,3)
checkerRow('second-apex','white',-52,35,-35,38,5,4)
checkerRow('descent','white',-30,43,-22,57,5)
checkerRow('inside','black',-50,69,-44,80,3)
checkerRow('sweep','black',-34,93.8,-27,92,3)
checkerRow('last-inner','white',-10,67,-2,67,3)
checkerRow('last-outer','black',-16,98,5,100,5,4)
checkerRow('exit-turn','black',17,96,26,91,3)
checkerRow('exit','black',35.5,74,42.5,74,3)
const markerRanges=[
  [[exitX,exitZ],[101,39]],[[231,39],[287,72]],[[287,108],[237,169]],[[237,206],[206,238]],[[70,203],[startX,startZ]],
]
function routeIndex([x,z],last=false){
  return last?route.findLastIndex(point=>point[0]===x&&point[2]===z):route.findIndex(point=>point[0]===x&&point[2]===z)
}
for(const [from,to] of markerRanges){
  const start=routeIndex(from),end=routeIndex(to,true)
  placeRouteEdges('ink-'+start,start,end,7.1,14.5,(x,z)=>links.some(item=>{
    if(item.id==='floor'||item.asset==='bridge-box')return false
    const shape=item.collider??catalog.get(item.asset).collision
    if(shape?.type!=='box'&&shape?.type!=='surface'&&shape?.type!=='cylinder')return false
    const size=shape.type==='box'?shape.sizeCm:shape.type==='surface'?[shape.widthCm,0,shape.lengthCm]:
      [shape.radiusCm*2,shape.heightCm,shape.radiusCm*2]
    const [px,y,pz]=item.positionCm
    if(y>.05)return false
    const angle=(item.yaw??0)*Math.PI/180,dx=x-px,dz=z-pz
    return Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle))<size[0]*(item.scale?.[0]??1)/2+2.5&&
      Math.abs(dx*Math.sin(angle)+dz*Math.cos(angle))<size[2]*(item.scale?.[2]??1)/2+2.5
  }))
}
place('scale-car','scale-reference',startX,0,startZ+5,{role:'reference',yaw:firstBoard.yaw+180})

// The lap gate is perpendicular to the next centreline segment. Align it with
// the ramp before the turn, keeping the painted guide strokes unchanged.
const centerlineCm=route.toSpliced(chessRoute.length,0,[outX,boardExitRise/2,outZ])
const gate=(id,centerCm,halfWidthCm)=>({id,centerCm,halfWidthCm})
const kit={
  id:'checkmate-chase-rebuild',version:6,
  coordinates:{placement:'centimetres [x,height,z]',gltf:'metres, +Y up, +Z down the plan'},
  carReferenceCm:{length:7,height:1.83,width:3.45},
  models:Object.fromEntries([...catalog].map(([id,value])=>[id,{collider:value.collision}])),
  instances:links,
  route:{direction:'clockwise',centerlineCm,
    gates:[
      gate('start-finish',chessRoute[0],14),gate('chessboard-exit',chessRoute.at(-1),exitWidth/2),
      gate('bridge-exit',[233,0,39],11),gate('jump-one-exit',[287,0,113],14),
      gate('jump-two-exit',[237,0,210],14),gate('maze-entry',[190,3.3,238],10.5),
      gate('maze-exit',[86,3.3,203],10.5),
    ],
  },
  bridge:{deckBoundsCm:[bridge.start,deckEdge,bridge.end,deckEdge+bridge.width],heightCm:bridge.height,
    boxBoundsCm:[bridge.start,bridge.centreZ-bridgeBoxWidth/2,bridge.end,bridge.centreZ+bridgeBoxWidth/2],
    breakCandidates,maxWeakPanels:5},
  jumps:jumps.map(jump=>({...jump,length:18.5,height:5.8})),
  maze:{interiorProgressX:[109,161],wallsCm:walls},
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
  function put(values,bounds,target=34962,size=3) {
    const data=Buffer.from(values.buffer), view=doc.bufferViews.length
    doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target})
    const padding=(4-data.length%4)%4
    chunks.push(data,Buffer.alloc(padding));offset+=data.length+padding
    const vertex=target===34962
    const entry={bufferView:view,componentType:vertex?5126:5123,count:vertex?values.length/size:values.length,type:vertex?'VEC'+size:'SCALAR'}
    if(bounds){entry.min=[Infinity,Infinity,Infinity];entry.max=[-Infinity,-Infinity,-Infinity]
      for(let i=0;i<values.length;i++){const j=i%3;entry.min[j]=Math.min(entry.min[j],values[i]);entry.max[j]=Math.max(entry.max[j],values[i])}
    }
    return doc.accessors.push(entry)-1
  }
  const indices=new Map()
  for(const item of instances){
    if(!indices.has(item.asset)){
      const primitives=[]
      for(const [mat,{pos,norm}] of catalog.get(item.asset).mesh){
        const seen=new Map(),positions=[],normals=[],uv=[],triangles=[]
        for(let i=0;i<pos.length;i+=3){
          const point=pos.slice(i,i+3).map(Math.fround),normal=norm.slice(i,i+3).map(Math.fround)
          const key=point.concat(normal).join(',')
          let index=seen.get(key)
          if(index===undefined){
            index=seen.size
            seen.set(key,index);positions.push(...point);normals.push(...normal)
            // Local projection keeps the grain fixed to moving game pieces.
            const [x,y,z]=normal.map(Math.abs)
            const repeat=item.asset==='oak-floor' ? .46 : .16
            uv.push((x>y && x>z ? point[2] : point[0])/repeat,
              (y>=x && y>=z ? point[2] : point[1])/repeat)
          }
          triangles.push(index)
        }
        if(seen.size>65536)throw new Error('Mesh exceeds index range for '+item.asset)
        primitives.push({attributes:{
          TEXCOORD_0:put(Float32Array.from(uv),false,34962,2),
          POSITION:put(Float32Array.from(positions),true),NORMAL:put(Float32Array.from(normals),false),
        },indices:put(Uint16Array.from(triangles),false,34963),material:mat,mode:4})
      }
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
