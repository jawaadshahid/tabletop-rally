// Shared finishes for the parts seen between floorboards and on the course.
// Generated at boot, including the soft occlusion under the packing chips.
type Brush=CanvasRenderingContext2D

export function cavity(c:Brush) {
  c.fillStyle='#716460'
  c.fillRect(0,0,256,256)
  for(let x=0;x<256;x+=32) {
    c.fillStyle='#1c1a22'
    c.fillRect(x,0,2,256)
    c.fillStyle='#463739'
    c.fillRect(x+2,0,1,256)
  }
  // Old copper water pipes with sleeves running under the exposed joists.
  for(const y of [113,133]) {
    const g=c.createLinearGradient(0,y,0,y+11)
    for(const [i,hue] of ['#443036','#a76541','#76412e','#30232a','#141019'].entries())g.addColorStop(i/4,hue)
    c.fillStyle=g
    c.fillRect(0,y,256,11)
    for(const x of [45,161]) {
      c.fillStyle='#342b2a'
      c.fillRect(x,y-1,10,12)
      c.fillStyle='#86765a'
      c.fillRect(x,y,9,4)
    }
  }
  c.lineWidth=4
  for(const [i,hue] of ['#15151d','#71382d','#19191e'].entries()) {
    c.strokeStyle=hue
    c.beginPath()
    c.moveTo(0,60+i*9)
    c.bezierCurveTo(80,145-i*20,139,10+i*20,256,56+i*13)
    c.stroke()
  }
  const shade=c.createRadialGradient(154,136,14,128,128,156)
  shade.addColorStop(0,'#18101b18')
  shade.addColorStop(1,'#3028236b')
  c.fillStyle=shade
  c.fillRect(0,0,256,256)
}

export function crossing(c:Brush) {
  // Worn edge paint, washer, bolt and two steel ties on each plank.
  for(const y of [3,118]) {
    c.fillStyle='#ffc865'
    c.fillRect(0,y,512,7)
    c.fillStyle='#553c23'
    for(let x=0;x<512;x+=24)c.fillRect(x,y,10,7)
  }
  for(const x of [19,493]) {
    const g=c.createLinearGradient(x-9,0,x+9,0)
    for(const [i,hue] of ['#413838','#b4a996','#736761','#302a29'].entries())g.addColorStop(i/3,hue)
    c.fillStyle=g
    c.fillRect(x-9,1,18,126)
    for(const y of [20,50,78,108]) {
      for(const [i,hue] of ['#433e39','#ab9774','#ecdaa9'].entries()) {
        c.fillStyle=hue
        c.beginPath()
        c.arc(x,y-i*.7,5-i*1.3,0,Math.PI*2)
        c.fill()
      }
    }
  }
}

export function arrow(c:Brush) {
  c.fillStyle='#fff2c9'
  c.beginPath()
  c.moveTo(5,5)
  c.lineTo(32,5)
  c.lineTo(63,44)
  c.lineTo(63,52)
  c.lineTo(32,91)
  c.lineTo(5,91)
  c.lineTo(40,48)
  c.fill()
  for(let i=0;i<44;i++) c.clearRect(i*43.7%64,i*i*15.1%96,1+i%6,1)
}

export function foamShade(c:Brush) {
  c.fillStyle='#34242377'
  c.filter='blur(1.6px)'
  // Same seeded centres as build_hazards.py, including Blender Y to GL Z.
  for(let i=0;i<28;i++) {
    c.beginPath()
    c.ellipse(129+((i*71)%166-83)*1.28,65-((i*33)%92-46),9,3,-i*1.8,0,Math.PI*2)
    c.fill()
  }
}

export function lampPool(c:Brush) {
  const g=c.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'#ffefadbe')
  g.addColorStop(.46,'#ffdd7da5')
  g.addColorStop(.58,'#ffca6e82')
  g.addColorStop(1,'#ffbe5d00')
  c.fillStyle=g
  c.fillRect(0,0,128,128)
}
