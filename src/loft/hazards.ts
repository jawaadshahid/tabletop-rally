import { fixedStep as dt, type CarState } from '../driving.ts'
import { crates, type Part } from './route.ts'

export const spill = [{x:420,y:52},{x:730,y:-52}]
export const broken = .42
export const opening = { left:500, right:612, height:68 }

export function advance(part: Part, cars: CarState[], time: number) {
  if (part.id === 'boards') {
    for (const board of part.boards) if (board.timer >= 0) board.timer += dt
  } else if (part.id === 'rollers') {
    for (const roll of part.rollers) roll.y = 76 * Math.sin(2.8*time + roll.phase)
  } else if (part.id === 'seesaw') {
    let torque = 0
    for (const car of cars) {
      const offset = car.x - part.start - 600
      if (Math.abs(offset) <= 200) torque -= offset / 200
    }
    part.speed += (12*torque - 22*part.tilt - 6*part.speed)*dt
    part.tilt += part.speed*dt
    if (Math.abs(part.tilt) > .19) {
      part.tilt = Math.sign(part.tilt)*.19
      part.speed = 0
    }
  }
}

// Heights shared by mesh endpoints, wheels and shadows.
export function height(p: Part, x: number) {
  if (p.id === 'jump') {
    if (x <= 440) return Math.max(0,x-200)*.2
    if (x <= 500) return 48 + (x-440)/3
    return Math.max(0, Math.min(68,(1040-x)*.34))
  }
  if (p.id === 'seesaw') {
    if (x < 400) return Math.max(0,x-200)/200*(44-200*p.tilt)
    if (x > 800) return Math.max(0,1000-x)/200*(44+200*p.tilt)
    return 44+(x-600)*p.tilt
  }
  return 0
}

export function laneOffset(p: Part, x: number, side: number) {
  const ramp = Math.max(0, Math.min(1,(x-150)/240,(1050-x)/240))
  switch (p.id) {
    case 'hatch': return side*(20 + 79*ramp)
    case 'tunnel': return side*(19 + 85*ramp)
    case 'slalom': {
      let turn = 0
      crates.forEach((centre,i) => {
        turn += Math.max(0,1-Math.abs(x-centre)/215)*(i===1?1:-1)
      })
      return turn*p.sign*66 + side*15
    }
    case 'packing': return 60*Math.sin((x-575)/100)*ramp + side*18
    case 'boards': return p.sign*Math.max(-1,Math.min(1,(x-550)/95))*52*ramp + side*17
    default: return side*19
  }
}

export function traverse(p: Part, car: CarState, previous: number) {
  const x = car.x - p.start
  const y = car.y
  switch (p.id) {
    case 'hatch': return x < 420 || x > 780 || Math.abs(y) >= 54
    case 'packing':
      if (spill.some(s => Math.abs(x-s.x)<90 && Math.abs(y-s.y)<54)) {
        car.vx *= Math.exp(-2.2*dt)
        car.vy *= Math.exp(-2.2*dt)
      }
      break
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
    case 'seesaw': {
      // Project gravity down the shared deck, including the two hinged approaches.
      const slope = (height(p,x+1)-height(p,x-1))/2
      car.vx -= 520*slope/(1+slope*slope)*dt
      break
    }
    case 'jump': {
      const { left,right,height:lip } = opening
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
  car.z = height(p,x)
  return true
}
