import { groundScale } from './isometric.ts'
import deskDropArt from './assets/desk-drop.png'
import type Phaser from 'phaser'
import { yaw } from './isometric.ts'
import type { Course } from './courses.ts'

function disk(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string) {
  ctx.beginPath()
  ctx.arc(x,y,r,0,Math.PI*2)
  ctx.fillStyle = color
  ctx.fill()
}

function prop(ctx:CanvasRenderingContext2D,kind:Course['kind'],x:number,y:number,r:number,accent:string) {
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(-.34)
  disk(ctx,8,10,r,'#17162066')
  switch(kind) {
    case 'plate':
      disk(ctx,0,0,r,'#f9e0c1'); disk(ctx,0,0,r*.77,'#ce7465'); disk(ctx,0,0,r*.68,'#fff1d6')
      ctx.fillStyle='#d19d63'; ctx.fillRect(-r*.4,-r*.25,r*.8,r*.5)
      break
    case 'book':
    case 'tool':
      ctx.fillStyle=kind==='book'?'#342640':'#273335'; ctx.fillRect(-r,-r*.68,r*2,r*1.36)
      ctx.fillStyle=accent; ctx.fillRect(-r,-r*.8,r*2,r*1.14)
      ctx.fillStyle='#352e4050'; ctx.fillRect(-r*.77,-r*.62,r*.16,r*.8)
      break
    case 'shell':
      disk(ctx,0,0,r,accent); disk(ctx,-r*.12,0,r*.75,'#f9b97b'); disk(ctx,-r*.25,0,r*.5,'#f7dcb4')
      break
    case 'ball':
      disk(ctx,0,0,r,accent); disk(ctx,-r*.12,-r*.18,r*.45,'#faf1d8')
      ctx.fillStyle='#273239'; ctx.font='bold '+r*.54+'px system-ui';ctx.textAlign='center';ctx.fillText('8',-r*.12,0)
      break
    case 'piece':
      ctx.fillStyle='#eadfca';ctx.fillRect(-r,-r,r*2,r*2)
      ctx.fillStyle='#3d314d';ctx.fillRect(-r,-r,r,r);ctx.fillRect(0,0,r,r)
      disk(ctx,4,-8,r*.6,accent);disk(ctx,4,-13,r*.34,'#edede3')
      break
    case 'pot':
      disk(ctx,0,0,r,'#c77755');disk(ctx,0,0,r*.78,'#533d38')
      for(let i=0;i<5;i++)disk(ctx,Math.sin(i*1.26)*r*.4,Math.cos(i*1.26)*r*.4,r*.34,i%2?'#789e54':accent)
      break
  }
  ctx.restore()
}

export function loadDeskDrop(scene:Phaser.Scene) {
  scene.load.image('desk-drop-tabletops',deskDropArt)
}

export function drawCourseArt(scene: Phaser.Scene,course:Course) {
  if (course.id === 'desk') return scene.add.image(0,0,'desk-drop-tabletops').setScale(1,1/groundScale).setDepth(-1)
  const key='course-'+course.id
  const texture=scene.textures.createCanvas(key,course.size.width,course.size.height)!
  const ctx=texture.context
  const { width,height }=course.size
  ctx.fillStyle=course.backdrop
  ctx.fillRect(0,0,width,height)
  const palette = course.id==='pockets' || course.id==='games'
    ? ['#eedaab20','#12121824'] : ['#fff0cc20','#1516261b']
  for(let y=0;y<height;y+=70) {
    ctx.fillStyle=palette[(y/70)%2]
    ctx.fillRect(0,y,width,66)
  }
  if(course.id==='games') {
    for(let y=0;y<height;y+=140)for(let x=0;x<width;x+=140) {
      ctx.fillStyle=palette[((x+y)/140)%2]
      ctx.fillRect(x,y,140,140)
    }
  }
  for(const item of course.props) prop(ctx,item.kind,item.x,item.y,item.radius,course.accent)
  const { points,portal }=course
  const inGap=(i:number)=>!!portal && i>=portal.entrance && i<portal.exit
  function segment(i:number,side:number,depth=0) {
    const p=course.pose(i,side*course.widthAt(i))
    const z=course.heightAt(i)*.4-depth
    return [p.x-z,p.y-z] as const
  }
  function quad(vertices:ReadonlyArray<readonly [number,number]>,color:string) {
    ctx.beginPath()
    for(const p of vertices)ctx.lineTo(...p)
    ctx.closePath();ctx.fillStyle=color;ctx.fill()
  }
  for(let i=0;i<points.length;i++) {
    if(inGap(i)) continue
    const next=(i+1)%points.length
    const a=segment(i,-1),b=segment(next,-1),c=segment(next,1),d=segment(i,1)
    const raised=course.heightAt(i)>0 || course.widthAt(i)<91
    if(raised) {
      const depth=course.heightAt(i)*.35+12
      quad([d,c,segment(next,1,depth),segment(i,1,depth)],'#15162188')
    }
    quad([a,b,c,d], course.widthAt(i)<91 ? (i%2?'#9a7356':'#ae8465') : course.road)
    for(const [p,q] of [[a,b],[c,d]]) {
      ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.lineWidth=5
      ctx.strokeStyle=course.accent;ctx.stroke()
    }
    if(i%3===0) {
      ctx.beginPath()
      ctx.moveTo((a[0]+d[0])/2,(a[1]+d[1])/2)
      ctx.lineTo((b[0]+c[0])/2,(b[1]+c[1])/2)
      ctx.strokeStyle='#fff4d478';ctx.lineWidth=3;ctx.stroke()
    }
  }
  if(course.boost) {
    const {x,y,radius}=course.boost
    const z=course.heightAt(course.locate(x,y).sample)*.4
    disk(ctx,x-z,y-z,radius,'#184d54');disk(ctx,x-z,y-z,radius-5,'#65e5ce')
    ctx.fillStyle='#17303b';ctx.font='bold 32px system-ui';ctx.textAlign='center'
    ctx.fillText('»',x-z,y-z+10)
  }
  if(course.spill) {
    const {x,y,radius}=course.spill
    const z=course.heightAt(course.locate(x,y).sample)*.4
    disk(ctx,x-z,y-z,radius,'#7865bb99');disk(ctx,x-z-14,y-z-16,radius*.38,'#d8c4ec50')
  }
  if(course.solid) {
    const {x,y,radius}=course.solid
    const z=course.heightAt(course.locate(x,y).sample)*.4
    prop(ctx,course.kind,x-z,y-z,radius,course.accent)
  }
  if(portal) {
    for(const sample of [portal.entrance,portal.exit+1.5]) {
      const {x,y}=course.pose(sample)
      disk(ctx,x,y,43,course.accent);disk(ctx,x,y,35,'#13262b');disk(ctx,x,y,26,'#0c191e')
    }
  }
  const finish=course.finish
  ctx.save()
  const z=course.heightAt(13)*.4
  ctx.translate(finish.x-z,finish.y-z);ctx.rotate(finish.heading)
  for(let row=0;row<12;row++)for(let col=0;col<3;col++){
    ctx.fillStyle=(row+col)%2?'#1b1e2c':'#fff2d8';ctx.fillRect(col*9-14,row*14-84,9,14)
  }
  ctx.restore()
  texture.refresh()
  return scene.add.image(0,0,key).setOrigin(0).setRotation(yaw)
}

export function courseCardArt(course:Course) {
  const canvas=document.createElement('canvas')
  canvas.width=220;canvas.height=104
  canvas.setAttribute('aria-hidden','true')
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle=course.backdrop;ctx.fillRect(0,0,220,104)
  const glow=ctx.createLinearGradient(0,0,220,104);glow.addColorStop(0,course.accent+'55');glow.addColorStop(1,'#14162755')
  ctx.fillStyle=glow;ctx.fillRect(0,0,220,104)
  ctx.beginPath()
  for(const {x,y} of course.points)ctx.lineTo(82+x/course.size.width*124,12+y/course.size.height*83)
  ctx.closePath();ctx.lineWidth=7;ctx.strokeStyle='#1a263e';ctx.stroke()
  ctx.lineWidth=2;ctx.strokeStyle=course.accent;ctx.stroke()
  prop(ctx,course.kind,54,56,30,course.accent)
  return canvas
}
