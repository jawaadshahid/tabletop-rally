// Scene authoring units are centimetres. GLB exports use metres and +Y up.
const hex = value => value.replace(/^#/, '').match(/../g).map(v=>parseInt(v,16)/255)
export const palette = Object.fromEntries(Object.entries({
  oak:'b98453', walnut:'835039', blue:'6d8486', sage:'708979', paper:'eae4cd',
  ink:'849587', graphite:'313837', metal:'b6bfbb', brass:'bd943e', felt:'365c50',
  red:'b34d47', navy:'2d4e67', yellow:'e8b34d', eraser:'dc856d', floor:'63544c',
  wall:'a0a19a', dark:'454041', cork:'8c684d', tape:'ded0a0', glass:'8aa39f',
}).map(([name,v])=>[name,hex(v)]))
const rgb = key => palette[key] ?? hex(key)
const part=(name)=>({ name, faces:[] })
const triangle=(p,a,b,c,material)=>p.faces.push({p:[a,b,c], color:rgb(material)})
function quad(p,a,b,c,d,m) { triangle(p,a,b,c,m); triangle(p,a,c,d,m) }
function box(p,x,y,z,w,h,d,m,r=0) {
  const l=x-w/2, a=x+w/2, b=y-h/2, t=y+h/2, n=z-d/2, f=z+d/2
  if (r>0) {
    const ring=(v,q)=>[[l+r,v,n+q],[a-r,v,n+q],[a-q,v,n+r],[a-q,v,f-r],[a-r,v,f-q],[l+r,v,f-q],[l+q,v,f-r],[l+q,v,n+r]]
    const bands=[ring(b,r*.6),ring(b+r,0),ring(t-r,0),ring(t,r*.6)]
    for(let row=0;row<3;row++)for(let i=0;i<8;i++)quad(p,bands[row][i],bands[row+1][i],bands[row+1][(i+1)%8],bands[row][(i+1)%8],m)
    for(let i=1;i<7;i++){triangle(p,bands[3][0],bands[3][i+1],bands[3][i],m);triangle(p,bands[0][0],bands[0][i],bands[0][i+1],m)}
    return
  }
  const P=[l,b,n],Q=[a,b,n],R=[a,b,f],S=[l,b,f],U=[l,t,n],V=[a,t,n],W=[a,t,f],X=[l,t,f]
  quad(p,U,X,W,V,m);quad(p,P,Q,R,S,m);quad(p,P,U,V,Q,m);quad(p,Q,V,W,R,m);quad(p,R,W,X,S,m);quad(p,S,X,U,P,m)
}
function tube(p,a,b,r1,r2,m,sides=16) {
  const axis=unit(sub(b,a)), x=unit(cross(Math.abs(axis[1])<.85?[0,1,0]:[1,0,0],axis)), z=cross(axis,x)
  const ring=(centre,r,i)=>add(centre,add(mul(x,Math.cos(i*2*Math.PI/sides)*r),mul(z,Math.sin(i*2*Math.PI/sides)*r)))
  for(let i=0;i<sides;i++){
    const q=ring(a,r1,i),r=ring(a,r1,i+1),s=ring(b,r2,i+1),t=ring(b,r2,i)
    quad(p,q,r,s,t,m); if(r1)triangle(p,a,r,q,m); if(r2)triangle(p,b,t,s,m)
  }
}
function torus(p,x,y,z,r,t,m) {
  const pt=(a,b)=>[x+Math.cos(a)*(r+t*Math.cos(b)),y+t*Math.sin(b),z+Math.sin(a)*(r+t*Math.cos(b))]
  for(let i=0;i<24;i++)for(let j=0;j<8;j++) {
    const a=i*Math.PI/12,b=j*Math.PI/4,c=a+Math.PI/12,d=b+Math.PI/4
    quad(p,pt(a,b),pt(c,b),pt(c,d),pt(a,d),m)
  }
}
export const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i])
export const mul=(a,s)=>a.map(v=>v*s), dot=(a,b)=>a.reduce((q,v,i)=>q+v*b[i],0)
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export const unit=a=>mul(a,1/(Math.hypot(...a)||1))

export const decks=[
  {id:'A',name:'Writing desk',bounds:[-112,-8,-83,-5],top:78,material:'oak'},
  {id:'B',name:'Drafting desk',bounds:[8,103,-100,-12],top:69,material:'blue'},
  {id:'C',name:'Low sorting table',bounds:[19,120,4,85],top:49,material:'sage'},
  {id:'D',name:'Reference desk',bounds:[-118,-4,28,101],top:60,material:'walnut'},
]
export const route=[
  [-99,-26],[-99,-65],[-86,-73],[-65,-73],[-55,-62],[-55,-42],[-43,-31],[-22,-31],[-15,-37],[-15,-52],[-8,-52],[8,-52],
  [24,-52],[36,-68],[36,-85],[49,-91],[85,-91],[94,-80],[94,-62],[78,-53],[67,-54],[60,-41],[66,-27],[82,-22],[82,-12],[82,7],
  [82,30],[99,36],[108,46],[108,69],[96,77],[64,77],[52,70],[52,51],[42,40],[28,40],[19,48],[-4,48],[-24,48],
  [-36,64],[-36,80],[-50,90],[-90,90],[-105,79],[-105,62],[-90,52],[-69,52],[-58,44],[-66,35],[-81,34],[-99,35],[-99,28],[-99,-5],[-99,-26],
]
export const jumps={launch:{x:82,y:72,z:-12}, landing:{x:82,zMin:5,zMax:34,width:20}, gap:16, drop:20}
export const length=route.slice(1).reduce((n,p,i)=>n+Math.hypot(p[0]-route[i][0],p[1]-route[i][1]),0)
export const assets = new Map()
const register=p=>{assets.set(p.name,p);return p.name}
function desk(d) {
  const p=part('Desk-'+d.id), [x0,x1,z0,z1]=d.bounds, w=x1-x0, depth=z1-z0
  box(p,0,-1.45,0,w,2.9,depth,d.material,.45)
  const apron=d.id==='B'?'metal':d.id==='C'?'felt':d.material
  for(const side of [-1,1]) {
    box(p,0,-5,side*(depth/2-4),w-11,4.4,1.6,apron,.2)
    for(const sign of [-1,1]) {
      const x=side*(w/2-7),z=sign*(depth/2-7)
      box(p,x,-d.top/2-1.5,z,3.4,d.top-3,3.4,apron,.25)
      box(p,x,-d.top+.8,z,4,.8,4,'graphite',.15)
      box(p,x,-4.2,z,5,2.8,5,'metal',.22)
    }
  }
  if(d.id==='A'||d.id==='D') {
    for(let i=0;i<22;i++){
      const z=-depth/2+2+i*(depth-4)/21
      const x=((i*91)%43)-21
      box(p,x,.035,z,w*.48, .075, .2, d.id==='A'?'bf8c5f':'925e47')
    }
  }
  return register(p)
}
function notebook(name,cover,open=false) {
  const p=part(name)
  if(open){
    box(p,0,.19,0,23,.38,16,cover,.15)
    for(const sign of [-1,1]) {
      box(p,sign*5.4,.61,0,10.2,.65,14.9,'paper',.1)
      for(let i=0;i<15;i++) box(p,sign*5.4,.942,-6.7+i*.89,9,.022,.05,'ink')
      box(p,sign*1.8,.945,0,.052,.02,14,'red')
    }
    for(let i=0;i<9;i++)torus(p,0,.92,-6.5+i*1.61,.4,.09,'metal')
  }else{
    box(p,0,.2,0,16,.4,21,cover,.15)
    box(p,.12,.85,0,15.4,1.05,20.3,'paper',.14)
    box(p,0,1.53,0,16,.36,21,cover,.13)
    box(p,-7.3,.9,0,1.6,1.45,21,cover,.16)
    box(p,2,1.73,-4,6,.035,3.2,'tape')
    for(let i=0;i<3;i++) box(p,2,1.76,-4.88+i*.6,4.4,.02,.087,'ink')
  }
  return register(p)
}
function ruler(name,length,width=10) {
  const p=part(name)
  const left=-width/2, right=width/2, near=-length/2, far=length/2, top=.19
  const face=(x0,x1,z0,z1,colour)=>quad(p,[x0,top,z0],[x0,top,z1],[x1,top,z1],[x1,top,z0],colour)
  // Engravings replace strips of the face, so metal and ink never overlap in depth.
  let from=near
  for(let i=1;i<length;i++){
    const z=near+i, end=left+width*(i%5===0?.65:.36)
    face(left,right,from,z,'bfc8c2')
    face(left,end,z,z+.11,'graphite')
    face(end,right,z,z+.11,'bfc8c2')
    from=z+.11
  }
  face(left,right,from,far,'bfc8c2')
  quad(p,[left,0,near],[left,0,far],[left,top,far],[left,top,near],'metal')
  quad(p,[right,0,far],[right,0,near],[right,top,near],[right,top,far],'metal')
  quad(p,[right,0,near],[left,0,near],[left,top,near],[right,top,near],'metal')
  quad(p,[left,0,far],[right,0,far],[right,top,far],[left,top,far],'metal')
  return register(p)
}
function pencil(name,color) {
  const p=part(name)
  tube(p,[0,.44,-7],[0,.44,7.15],.44,.44,color,6)
  tube(p,[0,.44,7.15],[0,.44,8.25],.44,.121,'oak',6)
  tube(p,[0,.44,8.25],[0,.44,8.62],.121,0,'graphite',6)
  tube(p,[0,.44,-7.55],[0,.44,-6.8],.45,.45,'metal',10)
  tube(p,[0,.44,-8.05],[0,.44,-7.55],.38,.43,'eraser',10)
  return register(p)
}
function notes(){
  const p=part('Ruled-notepad')
  box(p,0,.26,0,13,.52,17,'paper',.12)
  box(p,0,.05,0,13.2,.1,17.1,'cork')
  for(let i=0;i<15;i++)box(p,0,.54,-6+i*.9,11.7,.019,.062,'ink')
  for(let i=0;i<9;i++)torus(p,-5.4+i*1.36,.55,-7.9,.31,.08,'graphite')
  box(p,-4.35,.543,0,.08,.02,15,'red')
  return register(p)
}
function eraser() {
  const p=part('Eraser')
  box(p,0,.48,0,4.6,.96,2.3,'eraser',.18)
  box(p,.68,.49,0,1.65,1,2.35,'navy',.09)
  return register(p)
}
export const lampShadowComponents = []
function lamp() {
  const p=part('Desk-lamp')
  const component=(...args)=>{
    const start=p.faces.length
    tube(p,...args)
    lampShadowComponents.push(p.faces.slice(start))
  }
  component([0,0,0],[0,.65,0],6,6,'graphite',24)
  component([0,.65,0],[0,18,0],.65,.65,'metal')
  component([0,18,0],[7,26,0],.65,.65,'metal')
  component([7,24.5,0],[7,30,0],6.1,3.4,'felt',24)
  tube(p,[7,24.38,0],[7,24.53,0],5.35,5.35,'tape',24)
  return register(p)
}
function mat(name,w,d,color){
  const p=part(name)
  box(p,0,.08,0,w,.14,d,color,.035)
  for(let i=-w/2+2;i<w/2;i+=4) box(p,i,.16,0,.06,.016,d-2,'8fa899')
  for(let i=-d/2+2;i<d/2;i+=4) box(p,0,.163,i,w-2,.016,.06,'8fa899')
  return register(p)
}
function ramp(name,w,length,start,end,material) {
  const p=part(name), X=w/2, Z=length/2
  const a=[-X,start,-Z],b=[X,start,-Z],c=[X,end,Z],d=[-X,end,Z]
  quad(p,a,d,c,b,material)
  quad(p,a,[-X,0,-Z],[-X,0,Z],d,'cork')
  quad(p,b,c,[X,0,Z],[X,0,-Z],'cork')
  quad(p,a,b,[X,0,-Z],[-X,0,-Z],'cork')
  quad(p,d,[-X,0,Z],[X,0,Z],c,'cork')
  for(let i=0;i<3;i++){
    const t=.68+i*.065,z=-Z+t*length,y=start+(end-start)*t+.025
    box(p,0,y,z,w*.78,.018,.32,'tape')
  }
  return register(p)
}
function car() {
  const p=part('Toy-car-scale-reference')
  box(p,0,.79,0,3.45,1.05,7.1,'red',.3)
  box(p,0,1.54,-.13,2.67,.86,3.42,'graphite',.32)
  box(p,.13,2.01,-.22,1.9,.08,2.3,'red',.035)
  for(const side of [-1,1])for(const z of [-2.18,2.13]) tube(p,[side*1.48,.65,z],[side*1.84,.65,z],.57,.57,'graphite',12)
  for(const side of [-1,1]){
    box(p,side*1.05,.92,-3.49,.65,.29,.16,'paper')
    box(p,side*1.07,.85,3.5,.68,.21,.12,'brass')
  }
  return register(p)
}
function room() {
  const p=part('Room-shell')
  box(p,0,-1.4,0,300,2,252,'floor')
  for(let x=-146;x<=145;x+=9.4)box(p,x,-.387,0,.08,.024,249,'4e443e')
  box(p,0,-.29,6,258,.18,222,'535955',.07)
  for(let i=0;i<16;i++){
    const x=-124+i*16.3
    box(p,x,-.188,6,.24,.027,217,'5c625c')
  }
  return register(p)
}

export const scene=[]
function place(asset,name,x,y,z,yaw=0,pitch=0,extras={}) {
  scene.push({asset,name,x,y,z,yaw,pitch,extras})
}
room()
place('Room-shell','Room context',0,0,0,0,0,{role:'context'})
for(const d of decks) {
  const [x0,x1,z0,z1]=d.bounds
  place(desk(d),d.name,(x0+x1)/2,d.top,(z0+z1)/2,0,0,{role:'drive surface',topCm:d.top})
}
notebook('Open-ring-binder','graphite',true)
notebook('Navy-hardback','navy');notebook('Oxide-hardback','red')
notes();eraser();lamp();pencil('Graphite-pencil','yellow');pencil('Red-pencil','red')
mat('Felt-desk-mat',34,28,'felt')
mat('Landing-cutting-mat',20,30,'sage')
ruler('Loose-steel-ruler',16,2.6)
ramp('Launch-book-ramp',16,20,0,3,'navy')
ramp('Landing-taper',20,27,1.1,0,'felt')
car()
const bridge=(type,name,a,b,width)=> {
  const [x,y,z]=a,[X,Y,Z]=b
  const p=part(type), length=Math.hypot(X-x,Z-z), w=width/2
  const rows=[[-4,.10],[0,.10],[length,Y-y+.10],[length+4,Y-y+.10]]
  for(let i=1;i<rows.length;i++){
    const [za,ya]=rows[i-1],[zb,yb]=rows[i]
    quad(p,[-w,ya,za],[-w,yb,zb],[w,yb,zb],[w,ya,za],'metal')
    for(const side of [-1,1]){
      const u=w*side
      quad(p,[u,ya,za],[u,ya-.42,za],[u,yb-.42,zb],[u,yb,zb],'graphite')
    }
    for(let z=za+.38;z<zb-.4;z+=.9){
      const h=ya+(yb-ya)*(z-za)/(zb-za)
      box(p,-w+.64,h+.05,z,Math.round(z)%5===0?1.04:.55,.025,.09,'graphite')
      if(type==='Paired-ruler-ramp') box(p,.03,h+.04,z,.12,.021,.54,'brass')
    }
  }
  register(p)
  place(type,name,x,y,z,Math.atan2(X-x,Z-z),0,{role:'drivable bridge',riseCm:Y-y,gapCm:length,clearWidthCm:width})
}
bridge('Downhill-ruler-bridge','A to B · marked steel ruler',[-8,78,-52],[8,69,-52],11.4)
bridge('Uphill-ruler-bridge','C to D · uphill ruler',[19,49,48],[-4,60,48],11.4)
bridge('Paired-ruler-ramp','D to A · long paired rulers',[-99,60,28],[-99,78,-5],13)
place('Launch-book-ramp','B · jump launch',82,69,-22,0,0,{role:'launch across gap',heading:'+Z'})
place('Landing-taper','C · descent landing',82,49,18.5,0,0,{role:'landing'})
place('Landing-cutting-mat','C · sorting mat',103,49.025,19,0,0,{role:'tabletop detail'})
place('Felt-desk-mat','A · writing mat',-84,78,-49,.04)
place('Desk-lamp','A · lamp landmark',-25,78,-70,.45)
place('Open-ring-binder','A · open binder island',-36,78,-53,.12)
place('Navy-hardback','A · navy book',-73,78,-52,-.16)
place('Ruled-notepad','A · small ruled pad',-79,78,-17,.15)
place('Open-ring-binder','B · drafting binder',57,69,-74,-.17)
place('Oxide-hardback','B · closed reference book',76.3,69,-75,0)
place('Ruled-notepad','B · index pad',28,69,-27,-.3)
place('Navy-hardback','C · notebook island',46,49,17,.14)
place('Open-ring-binder','C · sorting binder',34,49,69,-.14)
place('Ruled-notepad','C · ruled pad',101,49,16,.13)
place('Open-ring-binder','D · open atlas',-80,60,72,.17)
place('Oxide-hardback','D · reference book',-54,60,64,1.53)
place('Navy-hardback','D · book set',-15,60,73,0)
// Each group lists the graphite pencil, then the red pencil and eraser positions.
for(const [x,y,z,a,redX,redZ,eraserX,eraserZ] of [
  [-33,78,-26,.9,-34.5,-29,-31,-22], [-67,78,-37,1.14,-69,-39,-64,-33],
  [-32.5,78,-75.5,1.1,-34.5,-74,-33,-66.5],
  [40,69,-76,.65,36.5,-77.5,44,-74], [50,69,-19,1.4,25,-17,53,-16],
  [54,69,-29,.4,51,-31,57.5,-26.5],
  [33,49,23,.9,31.5,20,35,27], [57,49,18,.14,55,16,60,21], [102,49,49,1.34,100,47,105,52],
  [-107,60,47,.10,-109,45,-104,50], [-20,60,91,1.5,-22,89,-17,94],
  [-61,60,73.5,.98,-63,70.5,-58.5,77.5], [-109,60,93,1.7,-111,91,-106,96],
]) {
  place('Graphite-pencil','Pencil lane cue',x,y,z,a)
  place('Red-pencil','Red pencil',redX,y,redZ,a+.18)
  place('Eraser','Eraser',eraserX,y,eraserZ,-a)
}
place('Toy-car-scale-reference','7 cm toy car · scale reference',-99,78,-41,0,0,{role:'scale only'})
place('Loose-steel-ruler','B · drafting straightedge',33,69,-33,.62)
const tape=part('Start-tape')
for(let i=0;i<4;i++) box(tape,-3+i*2,.035,0,1.1,.05,.56,'tape')
register(tape)
place('Start-tape','A · taped start marks',-99,78,-26)

// The loose masking-tape pieces form each edge. Keep the middle as exposed furniture.
const loop=route.slice(0,-1)
function edgePoint(index,offset) {
  const [x,z]=loop[index%loop.length]
  const [px,pz]=loop[(index-1+loop.length)%loop.length]
  const [nx,nz]=loop[(index+1)%loop.length]
  const before=unit([z-pz,0,px-x]), after=unit([nz-z,0,x-nx])
  const miter=unit(add(before,after))
  const width=offset/Math.max(.65,dot(miter,after))
  return [x+miter[0]*width,z+miter[2]*width]
}
function deskHeight(id,x,z) {
  if(id==='A'&&Math.abs(x+84)<18&&Math.abs(z+49)<15)return .22
  if(id==='B'&&Math.abs(x-82)<8&&z>=-32&&z<=-12)return .1+(z+32)*.15
  if(id==='C'&&Math.abs(x-82)<10&&z>=5&&z<=32)return .1+(32-z)*1.1/27
  return .1
}
function clipSegment(a,b,bounds) {
  const [x0,x1,z0,z1]=bounds
  const limits=[[x0+.22,x1-.22],[z0+.22,z1-.22]]
  let start=0,end=1
  for(let axis=0;axis<2;axis++){
    const [lo,hi]=limits[axis], delta=b[axis]-a[axis]
    if(!delta) {
      if(a[axis]<lo||a[axis]>hi)return
      continue
    }
    const t0=(lo-a[axis])/delta,t1=(hi-a[axis])/delta
    start=Math.max(start,Math.min(t0,t1))
    end=Math.min(end,Math.max(t0,t1))
  }
  if(start<end)return [start,end]
}
for(const d of decks) {
  const p=part('Masking-tape-outline-'+d.id)
  const [x0,,z0]=d.bounds
  const local=([x,z])=>[x-x0,deskHeight(d.id,x,z),z-z0]
  for(const edge of [-4.35,4.35])for(let i=0;i<loop.length;i++){
    const insideA=edgePoint(i,edge-.43), outsideA=edgePoint(i,edge+.43)
    const insideB=edgePoint(i+1,edge-.43), outsideB=edgePoint(i+1,edge+.43)
    const inner=clipSegment(insideA,insideB,d.bounds), outer=clipSegment(outsideA,outsideB,d.bounds)
    if(!inner||!outer)continue
    const from=Math.max(inner[0],outer[0]), to=Math.min(inner[1],outer[1])
    const distance=Math.hypot(insideB[0]-insideA[0],insideB[1]-insideA[1])
    if((to-from)*distance<1)continue
    const pieces=Math.ceil((to-from)*distance/14)
    const gap=.36/distance
    const along=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
    for(let section=0;section<pieces;section++) {
      const a=from+(to-from)*section/pieces+gap
      const b=from+(to-from)*(section+1)/pieces-gap
      if(a>=b)continue
      const colour=(section+i)%4===0?'dbbd86':'ead6aa'
      quad(p,local(along(insideA,insideB,a)),local(along(insideA,insideB,b)),
        local(along(outsideA,outsideB,b)),local(along(outsideA,outsideB,a)),colour)
    }
  }
  register(p)
  place(p.name,d.id+' · masking-tape route outline',x0,d.top,z0,0,0,{role:'visual route markings',collision:false})
}

export function rotation(yaw,pitch) {
  return [Math.sin(pitch/2)*Math.cos(yaw/2),Math.cos(pitch/2)*Math.sin(yaw/2),
    -Math.sin(pitch/2)*Math.sin(yaw/2),Math.cos(pitch/2)*Math.cos(yaw/2)]
}
export function transform(v,i) {
  const ca=Math.cos(i.yaw),sa=Math.sin(i.yaw),cp=Math.cos(i.pitch),sp=Math.sin(i.pitch)
  const [x,y,z]=v, a=y*cp-z*sp,b=y*sp+z*cp
  return [i.x+x*ca+b*sa,i.y+a,i.z-x*sa+b*ca]
}
