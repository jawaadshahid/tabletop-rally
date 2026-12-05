// Original toy rally cars and bench vise, measured in track simulation units.
// Open art/bake.html to export the PNGs used by the game.
const steel = 0xaebdbb, rubber = 0x33383b, ivory = 0xffeac7
const tilt = 1 / Math.sqrt(3)

function ring(back, nose, w, z, b) {
  return [[back,-w+b],[back+b,-w],[nose-b,-w],[nose,-w+b],
    [nose,w-b],[nose-b,w],[back+b,w],[back,w-b]].map(([x,y]) => [x,y,z])
}

function shell(mesh, low, high, top, side) {
  mesh.push([high,top])
  for (let i=0; i<low.length; i++) {
    const j=(i+1)%low.length
    mesh.push([[low[i],low[j],high[j],high[i]],side])
  }
}

function box(mesh,x0,x1,y0,y1,z0,z1,colour) {
  const level = z => [[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]]
  shell(mesh,level(z0),level(z1),colour,colour)
}

function cylinder(mesh,x,y,z,radius,start,end,axis,colour) {
  const circle = offset => Array.from({length:16}, (_,i) => {
    const a=i*Math.PI/8, u=radius*Math.cos(a), v=radius*Math.sin(a)
    return axis==='y' ? [x+u,y+offset,z+v] : [x+offset,y+u,z+v]
  })
  const low=circle(start)
  shell(mesh,low,circle(end),colour,colour)
  mesh.push([low,colour])
}

function clipFace(face, distance) {
  const clipped = []
  for (let i = 0; i < face.length; i++) {
    const start = face[i]
    const end = face[(i + 1) % face.length]
    const a = distance(start)
    const b = distance(end)
    if (a >= 0) clipped.push(start)
    if ((a < 0) !== (b < 0)) {
      clipped.push(start.map((value, axis) => value + (end[axis] - value) * a / (a - b)))
    }
  }
  return clipped
}

const axles = [-11.6, 11]
// Longitudinal sections through the bumper shoulders and squared arch crown.
// Each section gives the opening height and the painted fender height above it.
const fenderProfile = [
  [-5.3, 2, 6.5, 8.6],
  [-4.8, 2, 7.6, 9.85],
  [-4.45, 5.5, 8.7, 10.45],
  [-2.4, 8.2, 9.5, 10.45],
  [2.4, 8.2, 9.5, 10.45],
  [4.45, 5.5, 8.7, 10.45],
  [4.8, 2, 7.6, 9.85],
  [5.3, 2, 6.5, 8.6],
]

const roundedFender = [
  [-6, 2, 7, 8.7], [-4.7, 2, 8, 9.7],
  [-4.3, 5.5, 8.95, 10.25], [-2.85, 7.65, 9.45, 10.5],
  [-.95, 8.35, 9.65, 10.55], [.95, 8.35, 9.65, 10.55],
  [2.85, 7.65, 9.45, 10.5], [4.3, 5.5, 8.95, 10.25],
  [4.7, 2, 8, 9.7], [6, 2, 7, 8.7],
]

function carBody(mesh, paint, fastback) {
  const wings = fastback ? roundedFender : fenderProfile
  const bevel = fastback ? 4 : 2.5
  const body = []
  shell(body, ring(-18,18,7.6,2,2), ring(-19,19,9.4,4.5,2.5), rubber, rubber)
  shell(body, ring(-19,19,9.4,4.5,bevel), ring(-18.2,17.6,8.8,7,bevel), paint, paint)
  const profile = [[-20, 2], ...axles.flatMap(axle => wings.map(([offset, height]) => [axle + offset, height])), [20, 2]]
  for (const [face, colour] of body) {
    if (face.every(([, , z]) => z === 7)) {
      mesh.push([face, colour])
      continue
    }
    for (let i = 1; i < profile.length; i++) {
      const [left, low] = profile[i - 1]
      const [right, high] = profile[i]
      const band = clipFace(clipFace(face, ([x]) => x - left), ([x]) => right - x)
      const aboveArch = clipFace(band, ([x,,z]) => z - low - (high - low) * (x - left) / (right - left))
      if (aboveArch.length >= 3) mesh.push([aboveArch, colour])
    }
  }
  for (const axle of axles) for (const side of [-1, 1]) {
    const sections = wings.map(([offset, opening, crown, width]) => {
      const x = axle + offset
      return {
        shoulder: [x, side * 6.55, Math.max(7, crown - 1.15)],
        crown: [x, side * (width - .35), crown],
        lip: [x, side * width, opening],
        liner: [x, side * 6.4, opening],
      }
    })
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i]
      const deck = ([x, y]) => [x, y, 7]
      mesh.push([[deck(a.shoulder), deck(b.shoulder), b.shoulder, a.shoulder], paint])
      mesh.push([[a.shoulder, b.shoulder, b.crown, a.crown], paint])
      mesh.push([[a.crown, b.crown, b.lip, a.lip], paint])
      mesh.push([[a.lip, b.lip, b.liner, a.liner], 0x383c3d])
    }
  }
}

function rallyCar(name) {
  const fastback = name === 'coupe-amber'
  const paint = fastback ? 0xff9f38 : 0x5bc1ff
  const mesh=[]
  for (const x of axles) for (const side of [-1,1]) {
    cylinder(mesh,x,0,4,4,side*6.7,side*9.75,'y',rubber)
    cylinder(mesh,x,0,4,2.15,side*9.75,side*9.86,'y',steel)
    cylinder(mesh,x,0,4,.9,side*9.86,side*9.94,'y',rubber)
  }
  carBody(mesh, paint, fastback)
  if (fastback) {
    // A low bonnet and a continuous slope from the short roof into the tail.
    shell(mesh, ring(-15.8,7.3,7.4,7,1.8), ring(-10.8,4.6,6.6,10.4,1.4), paint, 0x456473)
    shell(mesh, ring(-10.8,4.6,6.6,10.4,1.4), ring(-5.8,1.5,5.7,12.9,1.65), paint, 0x456473)
    shell(mesh, ring(-5.8,1.5,5.7,12.9,1.65), ring(-5,.8,5.25,13.35,1.7), paint, paint)
    for (const side of [-1, 1]) {
      const sill = [[-9.1,side*7.43,7],[-7.5,side*7.43,7]]
      const window = [[-6.9,side*6.63,10.4],[-5.5,side*6.63,10.4]]
      const roof = [[-3.95,side*5.73,12.9],[-2.75,side*5.73,12.9]]
      mesh.push([[...sill, window[1], window[0]], paint])
      mesh.push([[...window, roof[1], roof[0]], paint])
    }
    box(mesh,8.1,16.4,-1.5,1.5,7,7.1,ivory)
    box(mesh,-4.6,.45,-1.5,1.5,13.35,13.45,ivory)
    for (const y of [-6.55,6.55]) {
      cylinder(mesh,0,y,7.15,1.45,15.6,16.8,'x',ivory)
    }
  } else {
    // The hatch has a taller, longer roof, an upright tail and a visor spoiler.
    shell(mesh, ring(-16.4,7.2,7.85,7,.85), ring(-13.8,2.4,6.9,14.55,.85), paint, 0x365a70)
    shell(mesh, ring(-13.8,2.4,6.9,14.55,.85), ring(-13.5,2.1,6.65,15.15,.8), ivory, paint)
    for (const side of [-1, 1]) {
      mesh.push([[[-8.2,side*7.88,7],[-6.7,side*7.88,7],
        [-7.7,side*6.93,14.55],[-9,side*6.93,14.55]], paint])
    }
    box(mesh,-15,-12.6,-7.2,7.2,14.1,14.95,paint)
    for (const [y0,y1] of [[-5,-3.5],[3.5,5]]) box(mesh,7.55,16.15,y0,y1,7,7.1,ivory)
    for (const y of [-5.9,5.9]) box(mesh,17.65,18.65,y-1.6,y+1.6,4.9,6.5,0xffdeb0)
  }
  for (const y of [-5.9,5.9]) {
    box(mesh,-18.65,-17.9,y-1.6,y+1.6,4.9,6.5,0xe54b38)
  }
  return mesh
}

function vise() {
  const mesh=[], teal=0x507872
  shell(mesh,ring(-33,34,18,0,5),ring(-32,33,17,5,5),teal,teal)
  box(mesh,-23,26,-8,8,5,14,0x414e50)
  for (const x of [-20,14]) {
    box(mesh,x-5,x+5,-17,17,9,25,teal)
    box(mesh,x-6,x+6,-18,18,24,29,steel)
  }
  cylinder(mesh,0,0,11,4,-40,-20,'x',steel)
  cylinder(mesh,-38,0,11,1.8,-20,20,'y',steel)
  for (const y of [-20,20]) cylinder(mesh,-38,y,11,3,-2,2,'y',steel)
  return mesh
}

function canvas(w,h) {
  const c=document.createElement('canvas')
  c.width=w
  c.height=h
  return c
}

function bake(mesh,angle,w,h,cx,cy,scale,shadow,pitch=Math.asin(tilt)) {
  const c=canvas(w*2,h*2), ctx=c.getContext('2d'), k=2*scale
  const tilt=Math.sin(pitch), lift=Math.cos(pitch)
  const project=([x,y,z])=>{
    const u=x*Math.cos(angle)-y*Math.sin(angle), v=x*Math.sin(angle)+y*Math.cos(angle)
    return [cx*2+u*k,cy*2+(v*tilt-z*lift)*k,(v*lift+z*tilt)*k]
  }
  ctx.beginPath()
  for(let i=0;i<=48;i++) {
    const a=i*Math.PI/24
    const [x,y]=project([2+shadow[0]*Math.cos(a),3+shadow[1]*Math.sin(a),0])
    if(i===0)ctx.moveTo(x,y)
    else ctx.lineTo(x,y)
  }
  ctx.fillStyle='rgba(42,30,26,.35)'
  ctx.fill()
  const img=ctx.getImageData(0,0,c.width,c.height), depth=new Float64Array(c.width*c.height).fill(-Infinity)
  for(const [face,colour] of mesh) {
    const points=face.map(project), a=points[0]
    for(let i=1;i<points.length-1;i++) {
      const b=points[i], d=points[i+1]
      const u=b.map((v,j)=>v-a[j]), v=d.map((n,j)=>n-a[j])
      const det=u[0]*v[1]-u[1]*v[0]
      if(Math.abs(det)<1e-7)continue
      const nx=u[1]*v[2]-u[2]*v[1], ny=u[2]*v[0]-u[0]*v[2]
      const light=.74+.33*Math.max(0,Math.sign(det)*(-.35*nx-.78*ny+.51*det)/Math.hypot(nx,ny,det))
      const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],d[0]))), x1=Math.min(c.width,Math.ceil(Math.max(a[0],b[0],d[0])))
      const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],d[1]))), y1=Math.min(c.height,Math.ceil(Math.max(a[1],b[1],d[1])))
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        const dx=x+.5-a[0],dy=y+.5-a[1], s=(dx*v[1]-dy*v[0])/det, t=(u[0]*dy-u[1]*dx)/det
        if(s<0||t<0||s+t>1)continue
        const id=y*c.width+x,z=a[2]+s*u[2]+t*v[2]
        if(z<depth[id])continue
        depth[id]=z
        img.data.set([((colour>>16)&255)*light,((colour>>8)&255)*light,(colour&255)*light,255],id*4)
      }
    }
  }
  ctx.putImageData(img,0,0)
  const out=canvas(w,h)
  out.getContext('2d').drawImage(c,0,0,w,h)
  return out
}

export const workshopAssets = [
  { id: 'coupe-amber', label: 'Amber rally fastback' },
  { id: 'coupe-blue', label: 'Blue rally hatchback' },
  { id: 'bench-vise', label: 'Workshop bench vise' },
]

export function previewAsset(name, angle, pitch) {
  const isVise = name === 'bench-vise'
  const mesh = isVise ? vise() : rallyCar(name)
  return bake(mesh, angle, 480, 300, 240, 176, isVise ? 4.2 : 7.4, isVise ? [40,18] : [19,9], pitch)
}

export function bakeAsset(name) {
  if(name==='bench-vise')return bake(vise(),Math.PI/4,160,120,80,70,1.6,[40,18])
  const mesh=rallyCar(name), atlas=canvas(96*12,80*8)
  for(let i=0;i<96;i++) {
    const frame=bake(mesh,2*Math.PI*i/96,96,80,48,46,2,[19,9])
    atlas.getContext('2d').drawImage(frame,(i%12)*96,Math.floor(i/12)*80)
  }
  return atlas
}
