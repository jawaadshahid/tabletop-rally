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
    case 'book':
      ctx.fillStyle='#342640'; ctx.fillRect(-r,-r*.68,r*2,r*1.36)
      ctx.fillStyle=accent; ctx.fillRect(-r,-r*.8,r*2,r*1.14)
      ctx.fillStyle='#352e4050'; ctx.fillRect(-r*.77,-r*.62,r*.16,r*.8)
      break
    case 'wheel':
      disk(ctx,0,0,r,'#191b21')
      disk(ctx,0,0,r*.68,accent)
      disk(ctx,0,0,r*.46,'#393c42')
      disk(ctx,0,0,r*.18,'#eeedda')
      break
    case 'piece':
      ctx.fillStyle='#eadfca';ctx.fillRect(-r,-r,r*2,r*2)
      ctx.fillStyle='#3d314d';ctx.fillRect(-r,-r,r,r);ctx.fillRect(0,0,r,r)
      disk(ctx,4,-8,r*.6,accent);disk(ctx,4,-13,r*.34,'#edede3')
      break
    case 'duck':
      ctx.fillStyle=accent;ctx.beginPath();ctx.ellipse(0,r*.62,r*1.15,r*.3,0,0,Math.PI*2);ctx.fill()
      ctx.fillStyle='#ffd23f';ctx.beginPath();ctx.ellipse(-r*.1,r*.25,r*.85,r*.5,0,0,Math.PI*2);ctx.fill()
      ctx.fillStyle='#ff8a2b';ctx.beginPath();ctx.ellipse(r*.92,-r*.4,r*.3,r*.13,0,0,Math.PI*2);ctx.fill()
      disk(ctx,r*.4,-r*.45,r*.44,'#ffd23f');disk(ctx,r*.55,-r*.55,r*.09,'#22242c')
      break
    case 'pan':
      ctx.fillStyle='#8a5a3c';ctx.fillRect(r*.8,-r*.14,r*.95,r*.28)
      disk(ctx,0,0,r,'#1c1e24');disk(ctx,0,0,r*.86,'#3a3d46')
      ctx.fillStyle='#fbf6ea';ctx.beginPath();ctx.ellipse(-r*.08,r*.02,r*.6,r*.48,.5,0,Math.PI*2);ctx.fill()
      disk(ctx,-r*.02,-r*.02,r*.24,accent)
      break
  }
  ctx.restore()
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
  const xs = course.points.map(p => p.x), ys = course.points.map(p => p.y)
  const left = Math.min(...xs), top = Math.min(...ys)
  const scale = Math.min(124 / (Math.max(...xs) - left), 80 / (Math.max(...ys) - top))
  for (const {x,y} of course.points) ctx.lineTo(82+(x-left)*scale,12+(y-top)*scale)
  ctx.closePath();ctx.lineWidth=7;ctx.strokeStyle='#1a263e';ctx.stroke()
  ctx.lineWidth=2;ctx.strokeStyle=course.accent;ctx.stroke()
  prop(ctx,course.kind,54,56,30,course.accent)
  return canvas
}
