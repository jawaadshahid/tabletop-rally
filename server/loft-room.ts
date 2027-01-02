import { LoftRace } from '../src/loft/race.ts'
import { laneOffset } from '../src/loft/hazards.ts'
import { eliminationGrace, type LoftState } from '../src/room-protocol.ts'
import type { CarState, Controls } from '../src/driving.ts'
import type { EliminationState } from './elimination.ts'
import { aiDriver } from './ai-driver.ts'
import type { LoftPractice } from '../src/loft/practice.ts'
import { firstSection } from '../src/loft/route.ts'

type Driver = { slot:number; car:CarState; ai?: { seed:number; pace:number } }

export class LoftRoom {
  race: LoftRace
  readonly practice?: LoftPractice
  constructor(practice?: LoftPractice) { this.practice=practice; this.race = this.createRace() }

  private createRace() {
    const seed = this.practice?.seed ?? crypto.getRandomValues(new Int32Array(1))[0]
    return new LoftRace(seed,firstSection(seed,this.practice?.section ?? null))
  }
  minds = new Map<number,ReturnType<typeof aiDriver>>()

  renew() {
    this.minds.clear()
    this.race = this.createRace()
  }

  begin(x:number, y:number) {
    this.minds.clear()
    this.race.restart(x,y)
  }

  join(slot: number, index = slot) {
    const { x,y } = this.race.camera
    const driver = this.race.drivers[slot]
    driver.active = true
    driver.outside = 0
    driver.car = this.race.gridAt(x,y,index,this.race.heading)
    return driver
  }

  computer(driver: Driver, cars: CarState[]) {
    const { slot,car,ai } = driver
    const road = this.race.road
    if (!this.minds.has(slot)) {
      const side = slot%2 ? 1 : -1
      const line = (x: number) => {
        const p = road.at(x)
        if (!p) return 0
        return road.centre(x) + laneOffset(p,x-p.start,side)
      }
      this.minds.set(slot,aiDriver({ open:true, pose(x) {
        const current = road.at(driver.car.x)
        if (current?.path) {
          const along = current.path.project(driver.car.x-current.start,driver.car.y)
          const target = current.path.pose(along+x-driver.car.x,side*18)
          return { ...target,x:current.start+target.x }
        }
        return { x, y:line(x), heading:Math.atan2(line(x+10)-line(x-10),20) }
      } },ai!.seed,ai!.pace))
    }
    return this.minds.get(slot)!.drive({car,sample:car.x},cars)
  }

  step<T extends Driver>(players:T[], camera:EliminationState, controls:Map<number,Controls>) {
    const pack = players.map(p=>this.race.drivers[p.slot])
    this.race.view = camera.boundary ?? this.race.view
    const leader = this.race.drive(pack,slot=>controls.get(slot)!)
    Object.assign(camera,this.race.camera)
    camera.leaderSlot = leader.slot
    camera.recoveries = pack.filter(d=>d.active && d.outside>0).map(d=>[d.slot,eliminationGrace-d.outside])
    const spectators = players.every(p=>p.ai)
    const losers = pack.filter(d=>!d.active || (spectators && d!==leader)).reverse().map(d=>d.slot)
    return losers.length ? { winner:players.find(p=>p.slot===leader.slot)!,losers } : undefined
  }

  snapshot(): LoftState {
    const { road,time,drivers } = this.race
    const boards: LoftState['boards'] = []
    const tapes: [number,number,number][] = []
    for (const part of road.active.values()) {
      if (part.id === 'tapes' && part.cascade>=0) tapes.push([part.index,part.cascade,part.trigger])
      if (part.id === 'boards') boards.push([part.index,part.boards[0].timer,part.boards[1].timer])
    }
    return { seed:road.seed,time,boards,tapes,vertical:drivers.flatMap(d=>d.car.vz===undefined ? [] : [[d.slot,d.car.vz]]) }
  }
}
