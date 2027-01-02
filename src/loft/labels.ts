// Original printed and handwritten storage ephemera. Transparent ink leaves
// the folded card, canvas weave and binding visible through worn patches.
type Brush=CanvasRenderingContext2D
export function parcelPrint(c:Brush,i:number,random:()=>number) {
  const ink=['#923c28','#294952','#46332a'][i%3]
  // The physical tape on the carton runs across the centre of the lid.
  c.fillStyle='#ffedb595'
  c.fillRect(0,88,256,3)
  c.fillStyle='#4b2e2060'
  c.fillRect(0,124,256,4)
  c.fillRect(0,162,256,2)
  for(let j=0;j<340;j++) {
    c.fillStyle=j%2?'#ffe9bc36':'#6b4b3824'
    c.fillRect(random()*256,87+random()*76,random()*13,1)
  }
  c.save()
  c.translate(i%2?156:100, i%3===0?62:196)
  c.rotate((i%2?1:-1)*(.05+.13*random()))
  c.textAlign='center'
  const title=['XMAS ’98','CABLES','PHOTOS','KEEP!','OLD TECH','BOXES²','MUM’S','SPARES'][i]
  if(i%3===1) {
    c.strokeStyle=ink
    c.lineWidth=4
    c.strokeRect(-82,-32,164,64)
    c.fillStyle=ink
    c.font='900 36px sans-serif'
    c.fillText(title,0,12,146)
    for(let j=0;j<270;j++)c.clearRect(random()*174-87,random()*74-37,random()*5,1.5)
  } else {
    c.fillStyle='#55341a66'
    c.fillRect(-81,-32,166,77)
    c.fillStyle=i%2?'#e9dfbd':'#fff4d9'
    c.fillRect(-84,-36,168,76)
    c.fillStyle=ink
    c.fillRect(-84,-36,168,9)
    c.font='bold italic 31px sans-serif'
    c.fillText(title,0,6,152)
    for(let x=-70;x<70;x+=4) c.fillRect(x,15,1+random()*2.4,16)
  }
  c.restore()
  c.fillStyle=ink
  c.font='bold 39px sans-serif'
  c.fillText('↑↑',14,i%3===0?221:58)
  for(let k=0;k<860;k++) {
    const x=random()*256,y=random()*256
    c.fillStyle=k%3?'#fff6dc55':'#40251844'
    c.fillRect(x,y,random()*3,1.6)
  }
}

export function travelPrint(c:Brush,i:number) {
  c.translate(64,64)
  c.rotate(i%2?.18:-.25)
  c.fillStyle='#f9e8be'
  c.beginPath()
  c.arc(0,0,54,0,Math.PI*2)
  c.fill()
  c.fillStyle=['#a33726','#205459','#294377'][i]
  c.beginPath()
  c.arc(0,0,48,0,Math.PI*2)
  c.fill()
  c.fillStyle='#ffcc70'
  c.beginPath()
  c.arc(12,-21,14,0,Math.PI*2)
  c.fill()
  c.fillStyle='#fff2d1'
  c.beginPath()
  c.moveTo(-39,-4)
  c.lineTo(-12,-34)
  c.lineTo(2,-16)
  c.lineTo(12,-26)
  c.lineTo(38,-4)
  c.fill()
  c.font='900 30px sans-serif'
  c.textAlign='center'
  c.fillText(['ALPS','1964','SKI'][i],0,25,68)
}
