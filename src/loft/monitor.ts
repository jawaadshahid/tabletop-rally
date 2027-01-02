import type { SceneryWindow } from './stream.ts'
import type { GraphicsDevice } from 'playcanvas'

// Measure the interval *after* the work, including rendering and presentation.
// This is a correlation, not an attribution of all frame time to streaming.
export function monitor(device:GraphicsDevice) {
  const panel=document.createElement('output')
  panel.id='streamStats'
  document.body.appendChild(panel)
  const gaps:number[]=[]
  let last=0, refresh=0, peak=0, worst=0, work=false, samples=0
  function reset() {
    last=refresh=peak=worst=samples=0
    work=false
    gaps.length=0
  }
  const hide=()=>{last=0;work=false}
  document.addEventListener('visibilitychange',hide)
  return { reset, destroy(){document.removeEventListener('visibilitychange',hide);panel.remove()}, record(start:number, elapsed:number, busy:boolean, window:SceneryWindow, pooled:number) {
    if(document.hidden) return
    if(last) {
      const gap=start-last
      if(work) worst=Math.max(worst,gap)
      gaps[samples++%600]=gap
    }
    last=start
    work=busy
    if(busy) peak=Math.max(peak,elapsed)
    if(start<refresh) return
    refresh=start+400
    const ordered=gaps.slice().sort((a,b)=>a-b)
    const p95=ordered[Math.ceil(ordered.length*.95)-1] ?? 0
    panel.textContent='Sections +'+window.arrivals+' · Forced '+window.forced+' · Pool '+pooled+ '\nBuilding '+window.building+' · Retiring '+window.retired+' · Forced cleanup '+window.forcedRetire+
      '\nStream peak '+peak.toFixed(1)+' ms · Frame p95 '+p95.toFixed(1)+' ms'+
      '\nWorst frame after streaming '+(worst ? worst.toFixed(1)+' ms' : '—')+
      '\nLive '+window.size+' / GPU buffers+tex '+((device._vram.vb+device._vram.ib+device._vram.tex)/1048576).toFixed(1)+' MiB'
  } }
}
