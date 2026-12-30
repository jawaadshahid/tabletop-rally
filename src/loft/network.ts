import { OnlineRoom, type RoomUpdate } from '../online-room.ts'
import { roomCodePattern, isDriverOut } from '../room-protocol.ts'
import { fitSharedView } from '../track-camera.ts'
import { advance } from './hazards.ts'
import type { LoftRace } from './race.ts'

const params = new URLSearchParams(location.search)
const button = (id:string) => document.querySelector<HTMLButtonElement>('#'+id)!
const viewport = () => ({ width:innerWidth, height:innerHeight })

export function connectLoft(prepare:(field:{slot:number;model?:number}[], shouldWarm:()=>boolean)=>Promise<void>) {
  const url = new URL(location.href)
  const requested = params.get('room')
  const practice = !requested && params.has('rtt') && !params.has('network')
  if (!requested && !practice && !params.has('network')) {
    button('host').onclick = () => { location.href = 'loft.html?network=1' }
    return
  }
  const code = requested && roomCodePattern.test(requested) ? requested :
    Array.from(crypto.getRandomValues(new Uint8Array(8)), b=>b.toString(16).padStart(2,'0')).join('')
  url.searchParams.set('room',code)
  for (const key of ['network','seed','section','auto','cpu']) url.searchParams.delete(key)
  if (!practice) history.replaceState(null,'',url)
  document.body.classList.add('online')
  const action = button('action'), invite = button('invite'), exit = button('exit')
  const bots = document.querySelector<HTMLSelectElement>('#bots')!
  const status = document.querySelector<HTMLElement>('#banner')!
  const latency = Math.min(500,Math.max(0,Number(params.get('rtt')) || 0))
  const cpu = Math.max(0,Math.min(3,Number(params.get('cpu') ?? (practice ? 3 : 0))|0))
  let current:RoomUpdate = {}
  let fieldKey='', preparing=false, preparation=0
  function report(update:RoomUpdate) {
    current = update
    const {snapshot,slot} = update
    status.textContent = update.message ?? ''
    if (!snapshot || slot === undefined || update.reconnecting) {
      action.disabled = true
      return
    }
    const { phase,setup } = snapshot.race
    const lobby = phase === 'practice'
    const key = snapshot.players.map(p=>p.slot+'-'+(p.model??0)).join(',')
    if(key!==fieldKey) {
      fieldKey=key
      preparing=true
      const ticket=++preparation
      const shouldWarm=()=>ticket===preparation && (current.snapshot?.race.phase==='practice' || current.snapshot?.race.phase==='finished')
      void prepare(snapshot.players,shouldWarm).catch(error=>console.warn('Loft preparation unavailable',error)).finally(()=>{
        if(ticket!==preparation) return
        preparing=false
        report(current)
      })
    }
    const host = slot === 0
    const ready = setup.ready.includes(slot)
    const guests = snapshot.players.filter(p=>p.slot!==0)
    const waiting = guests.some(p=>!setup.ready.includes(p.slot))
    invite.hidden = !lobby || practice
    bots.hidden = !host || !lobby
    bots.value = String(setup.computers ?? 0)
    for (const option of bots.options) option.disabled = Number(option.value)>4-snapshot.players.filter(p=>!p.computer).length
    action.hidden = !lobby && phase!=='finished'
    action.disabled = preparing || (lobby ? host && (!guests.length || waiting) : ready)
    action.textContent = lobby ? host ? 'Start' : ready ? 'Unready' : 'Ready' : ready ? 'Waiting…' : 'Rematch'
    if (lobby) status.textContent = guests.length ? (host && waiting ? 'Waiting for ready' : 'Elimination') +
      ' · '+snapshot.players.length+' drivers' : 'Invite a friend or add AI'
    if (lobby && preparing) status.textContent='Preparing cars…'
    if (phase==='countdown' && !update.message) status.textContent = 'Race starts in '+snapshot.race.countdown
  }
  const room = new OnlineRoom(code,'',report,undefined,undefined,viewport,latency,0,cpu,'loft')
  action.onclick = () => {
    const race = current.snapshot?.race
    if (!race || current.slot === undefined || preparing) return
    room.updateRaceSetup(race.setup.revision, race.phase==='finished' ? {action:'rematch'} :
      current.slot===0 ? {action:'start'} : {action:'ready',ready:!race.setup.ready.includes(current.slot)})
  }
  bots.onchange = () => {
    if (current.snapshot) room.updateRaceSetup(current.snapshot.race.setup.revision,{action:'computers',count:Number(bots.value)})
  }
  invite.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url.href)
      invite.textContent = 'Copied'
    } catch { window.prompt('Share this Loft room',url.href) }
  }
  exit.onclick = () => { room.leave(); location.href = 'loft.html' }
  window.addEventListener('resize',()=>room.reportViewport())
  window.addEventListener('blur',()=>room.releaseControls())
  return { room, latency, read:()=>current }
}

type Frame = NonNullable<ReturnType<OnlineRoom['frame']>>
// Reconstruct static geometry locally. Time, board breaks, cars and camera come
// from the same buffered snapshot pair. No client-side race step is run.
export function present(race:LoftRace, frame:Frame) {
  const { state, time, players, race:result, round } = frame.loft!
  const camera = frame.camera ?? {x:100,y:0}
  race.camera = {x:camera.x,y:camera.y}
  race.round = round
  race.road.stream(camera.x)
  for (const part of race.road.active.values()) {
    if (part.id==='rollers' || part.id==='lamps') advance(part,time)
    if (part.id==='tapes') {
      const row = state.tapes?.find(([i])=>i===part.index)
      part.cascade = row?.[1] ?? -1
      part.trigger = row?.[2] ?? 0
    }
    if (part.id==='boards') {
      const row = state.boards.find(([i])=>i===part.index)
      part.boards.forEach((b,i)=>{ b.timer = row?.[i+1] ?? -1 })
    }
  }
  for (const d of race.drivers) {
    const player = players.find(p=>p.slot===d.slot)
    const car = frame.cars[d.slot]
    d.active = !!player && !!car && !isDriverOut(result,d.slot)
    d.lives = player ? result.lives?.[d.slot] ?? 3 : 0
    if (car) d.car = {...car,charge:player?.car.charge,vz:state.vertical.find(([slot])=>slot===d.slot)?.[1]}
  }
  return frame.camera?.boundary && fitSharedView(innerWidth,innerHeight,frame.camera.boundary)
}
