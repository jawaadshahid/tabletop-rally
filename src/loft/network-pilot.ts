import type { Controls } from '../driving.ts'
import { idleControls, isDriverOut, type RoomSnapshot } from '../room-protocol.ts'
import { Loft } from './route.ts'
import { loftPilot } from './pilot.ts'

// A client-side driver, NOT a local simulation or a server AI seat. Steer
// against the latest received snapshot so a large presentation buffer does
// not make an unattended test pointless; the normal input transport and
// buffered presentation still measure the effects of the network.
export class LoftNetworkPilot {
  private road?: Loft
  private lastSnapshot?: RoomSnapshot
  private lastArrival=0
  private nextInput=0
  private active=false
  private round?: number

  sample(update:{snapshot?:RoomSnapshot;slot?:number;reconnecting?:boolean;closed?:boolean},now:number,paused=false):Controls|undefined {
    const {snapshot,slot}=update
    if(snapshot && snapshot!==this.lastSnapshot) {
      this.lastSnapshot=snapshot
      this.lastArrival=now
    }
    const car=snapshot?.players.find(p=>p.slot===slot && !p.reconnecting && !p.computer)?.car
    if(paused || update.reconnecting || update.closed || slot!==0 || !snapshot?.loft || !car ||
        snapshot.race.phase!=='racing' || isDriverOut(snapshot.race,slot) || now-this.lastArrival>600) {
      // Never drive blind through a long snapshot gap, nor during recovery.
      if(!this.active) return
      this.active=false
      return {...idleControls}
    }
    if(!this.active || this.round!==snapshot.round) {
      this.nextInput=now
      this.active=true
      this.round=snapshot.round
    }
    // Bound work and control traffic to 25 samples per second, independent
    // of display refresh rate. OnlineRoom still deduplicates and keeps alive.
    if(now<this.nextInput) return
    this.nextInput=now+40
    if(this.road?.seed!==snapshot.loft.seed) this.road=new Loft(snapshot.loft.seed)
    this.road.stream(car.x)
    const input=loftPilot(this.road,car,slot)
    const steering=Math.round((input.steering??0)*20)/20
    // Tag digital steering direction transitions for the existing network
    // probe. No touch sample is generated for an automated input.
    return {...input,steering,left:steering<-.1,right:steering>.1}
  }
}
