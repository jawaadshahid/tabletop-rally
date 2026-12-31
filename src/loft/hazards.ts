import { fixedStep as dt, type CarState } from '../driving.ts'
import { crates, type Part } from './route.ts'
import { elevation, hatchBridge, forkOpening } from './elevation.ts'

export const spill = [{x:420,y:52},{x:730,y:-52}]
export const broken = .42
export const opening = { left:500, right:612, height:68 }

export const tapes = Array.from({length:8},(_,i)=>360+i*68)
export function tilt(p:Part,i:number) {
  return p.cascade < 0 ? 0 : Math.min(1,Math.max(0,(p.cascade-Math.abs(p.trigger-i)*.135)/.19))**2
}
export function insulation(x:number) {
  return 84-32*((x-600)/160)**2
}

export function advance(part: Part, time: number) {
  if (part.id === 'boards') {
    for (const board of part.boards) if (board.timer >= 0) board.timer += dt
  } else if (part.id === 'tapes' && part.cascade >= 0) {
    part.cascade += dt
  } else if (part.id === 'lamps') {
    for (const lamp of part.lamps) {
      const phase = time*3.4 + (lamp.x-425)/350
      lamp.y = lamp.side*(39+52*Math.sin(phase))
      lamp.speed = lamp.side*52*3.4*Math.cos(phase)
    }
  } else if (part.id === 'rollers') {
    for (const roll of part.rollers) roll.y = 76 * Math.sin(2.8*time + roll.phase)
  }
}

// Heights shared by mesh endpoints, wheels and shadows.
export function jumpHeight(x:number) {
  if (x <= 440) return Math.max(0,x-200)*.2
  if (x <= 500) return 48 + (x-440)/3
  return Math.max(0, Math.min(68,(1040-x)*.34))
}
export function height(p: Part, x: number, y=0) {
  return elevation(p,x,y)+((p.id==='jump'||p.id==='bypass')?jumpHeight(x):0)
}

export function laneOffset(p: Part, x: number, side: number) {
  const ramp = Math.max(0, Math.min(1,(x-150)/240,(1050-x)/240))
  switch (p.id) {
    case 'island':
    case 'hatch':
    case 'hatch-bridge': return side*(20 + 79*ramp)
    case 'loft-fork': return side*(20+65*ramp)
    case 'joists': return side*(19+20*ramp)
    case 'tunnel': return side*(19 + 85*ramp)
    case 'slalom': {
      let turn = 0
      crates.forEach((centre,i) => {
        turn += Math.max(0,1-Math.abs(x-centre)/215)*(i===1?1:-1)
      })
      return turn*p.sign*66 + side*15
    }
    case 'lamps': return p.sign*Math.max(-1,Math.min(1,(x-600)/162))*52*ramp + side*19
    case 'tapes': return -p.sign*26*ramp + side*20
    case 'insulation': return p.sign*28*ramp + side*22
    case 'packing': return 60*Math.sin((x-575)/100)*ramp + side*18
    case 'bypass': return side*(20+32*ramp)
    case 'gaps': return p.sign*Math.max(-1,Math.min(1,(x-590)/135))*57*ramp + side*17
    case 'boards': return p.sign*Math.max(-1,Math.min(1,(x-550)/95))*52*ramp + side*17
    default: return side*19
  }
}

export function traverse(p: Part, car: CarState, previous: number) {
  const x = car.x - p.start
  const y = car.y
  switch (p.id) {
    case 'hatch':
      if(x>=420 && x<=780 && Math.abs(y)<54) return false
      break
    case 'hatch-bridge':
      if(x>=hatchBridge.left && x<=hatchBridge.right && Math.abs(y)>hatchBridge.bridgeHalf && Math.abs(y)<hatchBridge.half) return false
      break
    case 'loft-fork':
      if(forkOpening(p,x,y)) return false
      // The lower route is broad, but quilted padding trades speed for safety.
      if(x>365 && x<835 && y*p.sign<0) car.vx*=Math.exp(-.3*dt)
      break
    case 'box-stairs':
    case 'eaves':
      // Local grade only. Never change the shared driving integration.
      car.vx-=180*dt*(height(p,x+1,y)-height(p,x-1,y))/2
      car.vy-=230*dt*(height(p,x,y+1)-height(p,x,y-1))/2
      break
    case 'insulation':
      if (Math.abs(x-600)<160 && Math.abs(y*p.sign-insulation(x))<42) {
        car.vx *= Math.exp(-3.5*dt)
        car.vy *= Math.exp(-3.5*dt)
      }
      break
    case 'lamps':
      for (const lamp of p.lamps) {
        if (Math.abs(x-lamp.x)>35 || Math.abs(y-lamp.y)>32) continue
        // Deflect into the open lane. A glancing hit cannot pin a car to a wall.
        const side = Math.abs(lamp.y)>54 ? -lamp.side : Math.sign(y-lamp.y) || -lamp.side
        car.y = lamp.y+side*32.1
        car.vy = side*Math.max(100,side*lamp.speed+65)
        car.vx *= .82
      }
      break
    case 'tapes':
      for (const [i,centre] of tapes.entries()) {
        if (Math.abs(x-centre)>=34) continue
        if (p.cascade < 0 && Math.abs(y*p.sign-43)<22) {
          p.trigger = i
          p.cascade = 0
          car.vx *= .76
        }
        const fall = tilt(p,i)
        if (fall>0 && y*p.sign>31-70*Math.sin(fall*Math.PI/2) && y*p.sign<60) {
          car.vx *= Math.exp(-(fall<1 ? 4 : 1.4)*dt)
          car.vy -= p.sign*dt*(fall<1 ? 380 : 80)
        }
      }
      break
    case 'packing':
      if (spill.some(s => Math.abs(x-s.x)<90 && Math.abs(y-s.y)<54)) {
        car.vx *= Math.exp(-2.2*dt)
        car.vy *= Math.exp(-2.2*dt)
      }
      break
    case 'gaps':
    case 'boards':
      for (const board of p.boards) {
        if (Math.abs(x-board.x)>70 || y*board.side < 0) continue
        if (board.timer >= broken) return false
        if (board.timer < 0) board.timer = 0
      }
      break
    case 'rollers':
      for (const roll of p.rollers) {
        const dx = x-roll.x, dy = y-roll.y
        const distance = Math.hypot(dx,dy)
        if (distance >= 31 || !distance) continue
        const nx = dx/distance, ny = dy/distance
        car.x += nx*(31-distance)
        car.y += ny*(31-distance)
        const impulse = Math.max(0,-car.vx*nx-car.vy*ny)*.68
        car.vx += impulse*nx
        car.vy += impulse*ny
      }
      break
    case 'bypass':
    case 'jump': {
      const { left,right } = opening
      const lip = p.entryHeight+opening.height
      // The padded bridge stays at lip height. Keep momentum by jumping instead.
      if (p.id === 'bypass' && y*p.sign > 0 && x >= left && x <= right && car.vz === undefined) {
        car.z = lip
        car.vx *= Math.exp(-2.6*dt)
        return true
      }
      if (previous-p.start <= left && x > left) {
        car.z = lip
        car.vz = car.vx*.5
      }
      if (car.vz !== undefined) {
        car.vz -= 700*dt
        car.z = (car.z ?? lip) + car.vz*dt
        if (x > left && x < right) return car.z >= lip
        if (car.z > height(p,x)) return true
        delete car.vz
      } else if (x > left && x < right) return false
      break
    }
  }
  car.z = height(p,x,y)
  return true
}

