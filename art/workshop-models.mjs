// Original toy rally cars and bench vise, measured in track simulation units.
// Open art/bake.html to export the PNGs used by the game.
const steel = 0xaebdbb, rubber = 0x33383b, ivory = 0xffeac7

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

const axles = [-11.6, 11]
const tyreRadius = 4
const archRadius = 4.5
const archOffsets = [-4.5, -4.3, -3.8, -2.7, -1.4, 0, 1.4, 2.7, 3.8, 4.3, 4.5]

// Each body station describes the centre deck, shoulder height and half-width.
const gtBody = [
  [-19, 6.2, 5.6, 6.1], [-18, 7.3, 7.2, 8.2], [-16, 8.05, 8.6, 9.8],
  [-12, 8.65, 9.65, 10.55], [-8, 8.65, 9.6, 10.15], [-5, 8.25, 8.9, 9.25],
  [0, 7.75, 8.45, 9.05], [4.5, 7.8, 8.8, 9.55],
  [10.5, 7.6, 9.8, 10.5], [14, 7.1, 9.15, 10.25],
  [16.5, 6.4, 7.85, 9.65], [18, 5.55, 6.35, 8.5], [19, 4.85, 5.15, 7.15],
]
const wedgeBody = [
  [-19, 7.3, 7.15, 8.8], [-17, 8.6, 8.9, 10.3], [-13, 9.15, 9.55, 10.65],
  [-8, 8.55, 9.45, 10.5], [-4, 7.95, 8.4, 9.55], [2, 7.7, 8.2, 9.25],
  [6.5, 7.25, 8.65, 9.9], [10.8, 6.7, 9.45, 10.45],
  [14.8, 5.9, 8.55, 10.3], [17, 5.05, 6.6, 9.9], [19, 4.25, 4.65, 8.5],
]

function bodyAt(profile, x) {
  const end = profile.findIndex(station => station[0] >= x)
  if (end === 0) return profile[0]
  const a = profile[end - 1], b = profile[end]
  const fraction = (x - a[0]) / (b[0] - a[0])
  return a.map((value, i) => value + (b[i] - value) * fraction)
}

function archHeight(x) {
  const offset = Math.min(...axles.map(axle => Math.abs(x - axle)))
  if (offset >= archRadius - .001) return 2
  return 4 + Math.sqrt(archRadius ** 2 - offset ** 2)
}

function shoulderCrease(x, deck, shoulder) {
  const offset = Math.min(...axles.map(axle => Math.abs(x - axle)))
  const tyreClearance = 4.45 + Math.sqrt(Math.max(0, tyreRadius ** 2 - offset ** 2))
  const crease = deck + (shoulder - deck) * .25
  // Blend the rise into the bonnet before the tyre reaches the body panel.
  const blend = Math.max(0, .65 - Math.abs(tyreClearance - crease)) / .65
  return Math.max(crease, tyreClearance) + blend * blend * .1625
}

function carBody(mesh, profile, paint, sidePaint) {
  const stations = [...new Set([...profile.map(([x]) => x),
    ...axles.flatMap(axle => archOffsets.map(offset => axle + offset))])].sort((a, b) => a - b)
  for (const side of [-1, 1]) {
    const sections = stations.map(x => {
      const [, deck, shoulder, width] = bodyAt(profile, x)
      const opening = archHeight(x)
      const archEdge = Math.max(4.2, opening + .28)
      return {
        centre: [x, 0, deck],
        crease: [x, side * width * .65, shoulderCrease(x, deck, shoulder)],
        crown: [x, side * (width - .35), Math.max(shoulder, archEdge + .38)],
        sill: [x, side * width, archEdge],
        lip: [x, side * (width - .24), opening],
        liner: [x, side * 6.4, Math.min(opening, onDeck(profile, x, side * 6.4, -.18)[2])],
      }
    })
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i]
      mesh.push([[a.centre, b.centre, b.crease, a.crease], paint, 'deck'])
      mesh.push([[a.crease, b.crease, b.crown, a.crown], paint, 'deck'])
      mesh.push([[a.crown, b.crown, b.sill, a.sill], sidePaint, 'fender'])
      mesh.push([[a.sill, b.sill, b.lip, a.lip], sidePaint])
      mesh.push([[a.lip, b.lip, b.liner, a.liner], 0x242a2b])
    }
    for (const end of [sections[0], sections.at(-1)]) {
      const bottom = [end.centre[0], 0, 2]
      // Split the nose and tail faces so their outlines follow the body creases.
      mesh.push([[bottom, end.centre, end.crease], paint])
      mesh.push([[bottom, end.crease, end.crown, end.sill, end.lip], paint])
    }
  }
}

function cabin(mesh, profile, sections, paint, glass, stripe) {
  for (const side of [-1, 1]) {
    const points = sections.map(([x, base, roof, height, top, window]) => ({
      sill: [x, side * base, bodyAt(profile, x)[1] - .15],
      edge: [x, side * roof, height - .32],
      ridge: [x, 0, height],
      top, window,
    }))
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i]
      mesh.push([[a.sill, b.sill, b.edge, a.edge], a.window ? glass : paint])
      mesh.push([[a.edge, b.edge, b.ridge, a.ridge], a.top ? glass : paint])
      if (stripe && !a.top) {
        const line = ({ ridge, edge }) => [ridge[0], side * Math.min(stripe, Math.abs(edge[1])), ridge[2] + .035]
        mesh.push([[a.ridge.map((v, j) => v + (j === 2 ? .06 : 0)), b.ridge.map((v, j) => v + (j === 2 ? .06 : 0)), line(b), line(a)], ivory])
      }
    }
  }
}

function onDeck(profile, x, y, lift = .07) {
  const [, deck, shoulder, width] = bodyAt(profile, x)
  const position = Math.abs(y)
  const crease = width * .65
  const creaseHeight = shoulderCrease(x, deck, shoulder)
  const height = position <= crease ? deck + (creaseHeight - deck) * position / crease :
    creaseHeight + (shoulder - creaseHeight) * (position - crease) / (width - .35 - crease)
  return [x, y, height + lift]
}

export function rallyCar(name, livery) {
  const gt = name === 'coupe-amber'
  const paint = livery ?? (gt ? 0xffa342 : 0x418eef)
  const sidePaint = livery === undefined ? (gt ? 0xe88b30 : 0x3279cd)
    : (Math.round((livery >> 16) * .87) << 16) +
      (Math.round((livery >> 8 & 255) * .87) << 8) + Math.round((livery & 255) * .87)
  const profile = gt ? gtBody : wedgeBody
  const glass = 0x263e50
  /** @type {Array<[number[][], number, ('deck' | 'fender')?]>} */
  const mesh = []
  for (const x of axles) for (const side of [-1, 1]) {
    cylinder(mesh, x, 0, 4, tyreRadius, side * 6.7, side * 9.7, 'y', rubber)
    cylinder(mesh, x, 0, 4, 2.5, side * 9.7, side * 9.82, 'y', gt ? 0xe9bc62 : steel)
    cylinder(mesh, x, 0, 4, 1.65, side * 9.82, side * 9.89, 'y', 0x485156)
    cylinder(mesh, x, 0, 4, .75, side * 9.89, side * 9.96, 'y', steel)
  }
  carBody(mesh, profile, paint, sidePaint)
  if (gt) {
    cabin(mesh, profile, [
      [-16, 6.2, 0, 8.05], [-13.3, 7.1, 3.5, 9.3, true, false],
      [-10.6, 7.4, 4.9, 12.05, true, true], [-8.7, 7.2, 5.3, 13.15, false, false],
      [-7.9, 7.2, 5.4, 13.4, false, true], [-3.8, 6.9, 5.2, 13.45, false, false],
      [-2.9, 6.8, 4.85, 13.15, true, true], [-.6, 6.45, 3.6, 11.5, true, true],
      [3.25, 5.8, 0, 7.9],
    ], paint, glass, 1.3)
    const grille = [[19.04,-4.8,3.65],[19.04,-3.5,2.75],[19.04,3.5,2.75],
      [19.04,4.8,3.65],[19.04,3.5,4.5],[19.04,-3.5,4.5]]
    mesh.push([grille, 0x292827])
    box(mesh, 19.04, 19.09, -3.4, 3.4, 3.53, 3.68, 0xc8a661)
  } else {
    cabin(mesh, profile, [
      [-11, 6.4, 0, 9], [-8.4, 7.4, 3.9, 10.2, true, false],
      [-4.4, 7.5, 5.05, 12.4, false, false], [-3.5, 7.4, 5.3, 12.9, false, true],
      [1.9, 7.3, 5.25, 12.95, false, false], [2.9, 7.2, 5, 12.6, true, true],
      [6.4, 6.7, 3.7, 10.25, true, true], [9.25, 6.1, 0, 6.9],
    ], paint, glass, 0)
    for (const side of [-1, 1]) {
      const flash = [[9.5,1.25],[11.75,1.7],[11.15,2.7],[15.9,3.5],[12.45,1.55],[12.9,1.05]]
      for (const indices of [[0,1,2],[0,2,5],[5,2,4],[2,3,4]]) {
        mesh.push([indices.map(i => onDeck(profile, flash[i][0], side * flash[i][1], .28)), 0xc8e9ff])
      }
      mesh.push([[[-7.15,side*10.38,4.75],[-6.3,side*10.24,7.3],
        [-3.8,side*9.55,7.65],[-5.25,side*9.95,4.75]], glass])
    }
    box(mesh, 19, 19.06, -5.9, 5.9, 2.55, 3.7, 0x242a2b)
    for (const x of [-15.9, -14.7, -13.5]) {
      const points = [[x,-3.8],[x+.45,-3.8],[x+.45,3.8],[x,3.8]]
      mesh.push([points.map(([at, y]) => onDeck(profile, at, y)), 0x29363d])
    }
  }
  for (const side of [-1, 1]) {
    const headlamp = gt ? [[16.1,5.8],[17.4,5.25],[17.8,6.3],[16.5,7.45]] :
      [[15.7,6.15],[17.65,6],[17.95,7.1],[16.25,8.0]]
    mesh.push([headlamp.map(([x, y]) => onDeck(profile, x, side * y, .28)), 0xffefcf])
    const [y0, y1] = [4, 6].map(y => side * y).sort((a, b) => a - b)
    box(mesh, -19.07, -19, y0, y1, 4.65, 5.35, 0xe54b38)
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

function bake(mesh,angle,w,h,cx,cy,scale,shadow,pitch) {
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
  { id: 'coupe-amber', label: 'Amber long-bonnet GT' },
  { id: 'coupe-blue', label: 'Blue mid-engine wedge' },
  { id: 'bench-vise', label: 'Workshop bench vise' },
]

export function previewAsset(name, angle, pitch) {
  const isVise = name === 'bench-vise'
  const mesh = isVise ? vise() : rallyCar(name)
  return bake(mesh, angle, 480, 300, 240, 176, isVise ? 4.2 : 7.4, isVise ? [40,18] : [19,9], pitch)
}

export function bakeAsset(name, pitch) {
  if(name==='bench-vise')return bake(vise(),Math.PI/4,176,144,88,82,1.6,[40,18],pitch)
  const mesh=rallyCar(name), atlas=canvas(96*12,96*8)
  for(let i=0;i<96;i++) {
    const frame=bake(mesh,2*Math.PI*i/96,96,96,48,48,2,[19,9],pitch)
    atlas.getContext('2d').drawImage(frame,(i%12)*96,Math.floor(i/12)*96)
  }
  return atlas
}
