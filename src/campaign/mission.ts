import { onChest } from './chest.ts'
import { atGate, surface, type spawn } from './motion.ts'

type Position = ReturnType<typeof spawn>
type Flag = 'missing' | 'carried' | 'returned'
export const block = { x:-8.64, z:.4, y:surface(-8.64,.4) }
export const pip = { x:-1.4, z:-3.78 }
export const besidePip = { x:-.66, z:-4.02 }
export const foot = { x:-9, z:13 }
const near = (p: Position, target: {x:number,z:number}, radius:number) =>
  Math.hypot(p.x-target.x,p.z-target.z) <= radius

export function mission(saved = '') {
  let flag: Flag = 'missing', best = 0, stars = 0, trophy = 0
  try {
    const data = JSON.parse(saved || '{}')
    if (data.flag === 'returned' || data.flag === 'carried') flag = data.flag
    if (flag === 'returned' && [1,2,3].includes(data.best)) best = data.best
    if (best && [1,2,3].includes(data.trophy) && data.trophy>=best) trophy=data.trophy
    if (Number.isInteger(data.stars)) stars = data.stars & 7
  } catch { /* An unreadable save starts a fresh mission. */ }

  const ready = (p:Position) => flag==='returned' && atGate(p)
  function action(p:Position) {
    if (flag==='carried' && p.grounded && p.y===0 && near(p,pip,1.6)) return 'Give flag to Pip'
    return ready(p) ? 'Start race · 1 lap' : ''
  }
  return {
    get flag() { return flag },
    get best() { return best },
    get trophy() { return trophy },
    display(p:Position) {
      if (!best || best===trophy || !onChest(p)) return false
      trophy=best
      return true
    },
    get stars() { return stars },
    action,
    collect(p:Position, mask:number) {
      stars |= mask
      if (flag==='missing' && p.grounded && p.y===block.y && near(p,block,1.25)) flag='carried'
    },
    // A handover cannot start a race on the same press.
    press(p:Position) {
      if (ready(p)) return 'race'
      if (!action(p)) return 'locked'
      flag='returned'
      return 'reward'
    },
    finish(place:number) {
      if (flag==='returned' && [1,2,3].includes(place)) best = Math.min(place,best || 3)
    },
    serialize: () => JSON.stringify({ flag, best, stars, trophy }),
  }
}

// Keep a missed jump local to the gap. Walking off the side is still allowed.
export function bookRecovery() {
  let last = 0
  return (p:Position) => {
    if (!p.grounded) return
    if (p.y===1.44 || p.y===2.3) last = p.y
    else if (p.y===0 && last && Math.abs(p.x+9)<1.9 && p.z>1.8 && p.z<6.2) {
      Object.assign(p,{x:-9,y:last,z:last===1.44?7:4,vy:0})
    } else last = 0
  }
}
