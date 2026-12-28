import { stepCar, fixedStep, type Controls, type CarState } from '../driving.ts'
import { carOverlap } from '../car-bounds.ts'
import { eliminationGrace } from '../room-protocol.ts'
import { deskSharedView } from '../track-camera.ts'
import { resolveCarContact } from '../../server/car-contact.ts'
import { advance, laneOffset, traverse } from './hazards.ts'
import { Loft, span, bay } from './route.ts'

export function grid(x: number, y: number, slot: number, heading = 0): CarState {
  const back = 55*Math.floor(slot/2), side = slot%2 ? 23 : -23
  return { x:x-back*Math.cos(heading)-side*Math.sin(heading),
    y:y-back*Math.sin(heading)+side*Math.cos(heading), heading, z: 0, vx: 0, vy: 0 }
}

export class LoftRace {
  road: Loft
  drivers = [0,1,2,3].map(slot => ({
    slot, car: grid(100, 0, slot), lives: 3, active: true, outside: 0,
  }))
  camera = { x: 100, y: 0 }
  view = deskSharedView
  heading = 0
  countdown = 2
  pause = 0
  winner?: number
  roundWinner?: number
  round = 1
  time = 0
  constructor(seed: number, index = 0) {
    this.road = new Loft(seed)
    this.road.stream(index*span)
    this.restart(index*span+100)
    this.round = 1
  }

  // Restart on a full-width bay, clear of either lip of a crossing.
  restart(x: number, atY?:number) {
    const part = this.road.at(x)
    const local = x - part.start
    const bend = part.path && atY !== undefined ? part.path.pose(Math.max(100,Math.min(part.path.length-100,
      part.path.project(local,atY)))) : undefined
    this.heading = bend?.heading ?? 0
    if (part.kind >= 4 && local > 100 && local < 1100) {
      x = part.start + (local < 320 ? 100 : 1100)
    }
    if (part.gap && x >= part.gap.left - 100 && x <= part.gap.right + 100) x = part.gap.right + 120
    x = bend ? part.start+bend.x : Math.round(x / bay) * bay
    this.road.stream(x)
    const y = bend?.y ?? this.road.centre(x)
    this.camera = { x, y }
    let next = 0
    for (const d of this.drivers) {
      d.active = d.lives > 0
      d.outside = 0
      if (d.active) d.car = grid(x, y, next++, this.heading)
    }
    this.round++
    this.roundWinner = undefined
    this.countdown = 2
  }

  pilot(car: CarState, slot: number): Controls {
    const part = this.road.at(car.x+105)
    const lane = laneOffset(part, car.x+105-part.start, slot%2 ? 1 : -1)
    const here = this.road.at(car.x)
    const target = here.path?.pose(here.path.project(car.x-here.start,car.y)+105,lane)
    const aim = (target ? Math.atan2(target.y-car.y,here.start+target.x-car.x)
      : Math.atan2(this.road.centre(car.x + 105) + lane - car.y, 105)) - car.heading
    const steering = Math.max(-1, Math.min(1, 3 * Math.atan2(Math.sin(aim), Math.cos(aim))))
    const pace = [416, 400, 365, 331][slot]
    return { left: false, right: false, gas: (here.path ? Math.hypot(car.vx,car.vy) : car.vx) < pace, brake: false, steering }
  }

  constrain(car: CarState, previous = car.x) {
    const surface = this.road.at(car.x)
    if (!surface || !traverse(surface,car,previous)) return false
    for (const part of this.road.active.values()) {
      if (car.x < part.start - bay || car.x > part.start + span + bay) continue
      const gap = part.gap
      if (gap && car.x >= gap.left && car.x < gap.right && Math.abs(car.y - gap.y) > gap.half) return false
      for (const wall of part.walls) {
        if (Math.abs(car.x - wall.x) > wall.length+wall.width+24) continue
        const hit = carOverlap(car, wall, wall.length, wall.width)
        if (!hit) continue
        const { nx, ny, depth } = hit
        car.x -= nx * depth
        car.y -= ny * depth
        const impulse = Math.max(0, car.vx * nx + car.vy * ny) * 1.2
        car.vx -= impulse * nx
        car.vy -= impulse * ny
      }
    }
    return true
  }

  tick(input?: Controls) {
    if (this.winner !== undefined) return
    if (this.pause > 0) {
      this.pause -= fixedStep
      if (this.pause <= 0) this.restart(this.drivers[this.roundWinner!].car.x,this.drivers[this.roundWinner!].car.y)
      return
    }
    if (this.countdown > 0) { this.countdown -= fixedStep; return }
    const pack = this.drivers.filter(d => d.active)
    this.drive(pack, slot => slot === 0 && input ? input : this.pilot(this.drivers[slot].car,slot))
    for (const d of pack) if (!d.active) d.lives--
    const leader = pack.find(d => d.active)!
    if (pack.filter(d => d.active).length === 1) {
      this.roundWinner = leader.slot
      if (this.drivers.filter(d => d.lives > 0).length === 1) this.winner = leader.slot
      else this.pause = 1.6
    }
  }

  // Room matches share the driving step. Only the room owns lives and round changes.
  drive(pack: typeof this.drivers, control: (slot: number) => Controls) {
    this.time += fixedStep
    for (const part of this.road.active.values()) advance(part,this.time)
    const previous = this.drivers.map(d => d.car.x)
    for (const d of pack) {
      stepCar(d.car, control(d.slot))
    }
    for (const a of pack) for (const b of pack) {
      if (a.slot < b.slot) resolveCarContact(a.car, b.car)
    }
    const safe = new Set(pack.filter(d => this.constrain(d.car,previous[d.slot])))
    pack.sort((a,b) => this.road.progress(b.car) - this.road.progress(a.car))
    const leader = pack.find(d=>safe.has(d)) ?? pack[0]
    const follow = 1 - Math.exp(-fixedStep / .15)
    this.camera.x += (leader.car.x - this.camera.x) * follow
    // Keep both paths on screen when the leader takes an outside lane.
    const route = this.road.at(leader.car.x)
    const split = route.id === 'hatch' || route.id === 'tunnel' || route.id === 'island'
    const targetY = split ? 0 : leader.car.y
    this.camera.y += (targetY - this.camera.y) * follow
    for (const d of pack) {
      const outside = Math.abs(d.car.x - this.camera.x) > this.view.width/2 ||
        Math.abs(d.car.y - this.camera.y) > this.view.height/2
      d.outside = d !== leader && outside ? d.outside + fixedStep : 0
      if (d !== leader && (!safe.has(d) || d.outside >= eliminationGrace)) {
        d.active = false
      }
    }
    this.road.stream(this.camera.x)
    return leader
  }
}
