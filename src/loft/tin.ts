import * as pc from 'playcanvas'

// A shortbread tin saved for sewing supplies. One revolved profile, one
// draw including the lip, inset lid and brass bands. UVs sample concentric
// rings at the edge of the illustration for the wall and rolled seams.
export function tinTemplate(device:pc.GraphicsDevice,material:pc.StandardMaterial) {
  const pos:number[]=[],uv:number[]=[],indices:number[]=[]
  const profile=[[.47,0,126],[.48,.05,123],[.48,.08,125],[.48,.76,125],
    [.495,.77,121],[.5,.81,120],[.5,.94,119],[.49,.99,118],[.47,1,116],[.45,.98,112]]
  for(const [r,y,pixel] of profile) for(let i=0;i<40;i++) {
    const a=i*Math.PI/20,x=Math.cos(a),z=Math.sin(a)
    const k=pos.length/3,j=k-i+(i+1)%40
    pos.push(r*x,y,r*z)
    uv.push(.5+x*pixel/256,.5+z*pixel/256)
    if(k>=40) indices.push(k-40,k,j,k-40,j,j-40)
  }
  const centre=pos.length/3
  pos.push(0,.98,0)
  uv.push(.5,.5)
  for(let i=0;i<40;i++) indices.push(centre,centre-40+(i+1)%40,centre-40+i)
  const mesh=new pc.Mesh(device)
  mesh.setPositions(pos)
  mesh.setNormals(pc.calculateNormals(pos,indices))
  mesh.setUvs(0,uv)
  mesh.setIndices(indices)
  mesh.update()
  const node=new pc.Entity('Sewing tin')
  node.addComponent('render',{meshInstances:[new pc.MeshInstance(mesh,material,node)]})
  return node
}

export function enamel(c:CanvasRenderingContext2D) {
  c.translate(128,128)
  function disc(x:number,y:number,r:number,colour:string) {
    c.beginPath()
    c.arc(x,y,r,0,Math.PI*2)
    c.fillStyle=colour
    c.fill()
  }
  const gold='#edc277',cream='#ffeed0',blue='#23435c'
  disc(0,0,181,blue)
  disc(0,0,123,gold)
  disc(0,0,116,'#573324')
  disc(0,0,114,blue)
  disc(0,0,107,gold)
  disc(0,0,104,blue)
  for(let i=0;i<48;i++) {
    c.rotate(Math.PI/24)
    disc(0,98,i%2?1.4:2.4,gold)
  }
  disc(0,0,89,'#437c87')
  disc(21,-47,26,cream)
  for(let i=0;i<15;i++)disc((i*37%111)-55,-13-i*11%48,1.6,cream)
  for(const x of [-54,-29,-12,51,66]) {
    const y=-74+Math.abs(x)*.75
    for(let i=0;i<3;i++) {
      const w=8+i*6
      c.fillStyle=blue
      c.beginPath()
      c.moveTo(x,y+i*14)
      c.lineTo(x+w,y+i*14+28)
      c.lineTo(x-w,y+i*14+28)
      c.fill()
    }
  }
  c.fillStyle='#a83d2a'
  c.fillRect(-91,-10,182,54)
  c.fillStyle=gold
  for(const y of [-10,40]) c.fillRect(-91,y,182,3)
  c.textAlign='center'
  c.fillStyle=cream
  c.font='bold 41px Georgia, serif'
  c.fillText('NOËL',0,30,158)
  c.font='bold 15px sans-serif'
  c.fillText('SHORTBREAD',0,62,105)
  for(let i=0;i<1200;i++) {
    c.fillStyle=i%3?'#ffe8ce45':'#271a1555'
    c.fillRect(i*47.31%256-128,i*i*18.567%256-128,2,1)
  }
}
