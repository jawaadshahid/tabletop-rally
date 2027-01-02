import { chicane, rafters } from './path.ts'
// Coordinates in driving units. X is continuous progress, Y runs down the screen.
// The first and last two bays are level and clear for a four-car restart.
export const bay = 100
const flat = Array<number>(13).fill(0)
const sections = [
  { id: 'box', name: 'Box canyon', line: [0,0,0,35,80,85,55,0,-45,-40,0,0,0] },
  { id: 'luggage', name: 'Old luggage', line: [0,0,0,-25,-78,-90,-90,-90,-78,-25,0,0,0] },
  { id: 'joists', name: 'Joist crossing', line: [0,0,0,30,44,44,44,44,44,30,0,0,0] },
  { id: 'sprint', name: 'Storage sprint', line: [0,0,0,0,0,12,30,45,40,18,0,0,0] },
  { id: 'slalom', name: 'Crate slalom', line: flat },
  { id: 'tunnel', name: 'Box tunnel', line: flat },
  { id: 'hatch', name: 'Open hatch', line: flat },
  { id: 'jump', name: 'Storage jump', line: flat },
  { id: 'packing', name: 'Packing spill', line: flat },
  { id: 'rollers', name: 'Runaway rolls', line: flat },
  { id: 'boards', name: 'Rotten boards', line: flat },
  { id: 'gaps', name: 'Missing planks', line: flat },
  { id: 'bypass', name: 'Jump or detour', line: flat },
  { id: 'shelves', name: 'Shelf weave', line: [0,0,0,49,72,30,-34,-72,-33,22,0,0,0] },
  { id: 'island', name: 'Trunk fork', line: flat },
  { id: 'rafters', name: 'Rafter climb', line: flat },
  { id: 'chicane', name: 'Diagonal chicane', line: flat },
  { id: 'lamps', name: 'Swinging lamps', line: flat },
  { id: 'tapes', name: 'VHS cascade', line: flat },
  { id: 'insulation', name: 'Insulation bend', line: [0,0,0,36,100,144,160,144,100,36,0,0,0] },
  { id: 'box-stairs', name: 'Box staircase', line: flat },
  { id: 'eaves', name: 'Eaves descent', line: flat },
  { id: 'loft-fork', name: 'High or low', line: flat },
  { id: 'hatch-bridge', name: 'Hatch bridge', line: flat },
] as const
export const span = 12 * bay

// Independent streams keep a section reproducible after it leaves the window.
function mix(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) >>> 0
}

// Twelve easy and twelve technical sections per bag. The two elevation
// transitions reserve easy slots, leaving the other hazards independently shuffled.
export const sectionCount = sections.length
export const raisedLevel = 96
function sequence(seed:number,index:number) {
  const block=Math.floor(index/sectionCount)
  const local=index-block*sectionCount
  const h=mix(seed ^ Math.imul(block,0x9e3779b1))
  const climb=2+2*(h%3), descent=16+2*((h>>>8)%3)
  const entryHeight=local>climb && local<=descent ? raisedLevel : 0
  const exitHeight=local>=climb && local<descent ? raisedLevel : 0
  const odd=local&1
  if(local===climb) return {kind:20,entryHeight,exitHeight}
  if(local===descent) return {kind:21,entryHeight,exitHeight}
  const bag=odd ? [2,7,6,9,10,11,12,17,18,19,22,23] : [0,1,3,4,5,8,13,14,15,16]
  let random=mix(h ^ (odd*0x45d9f3b))
  for(let i=bag.length-1;i>0;i--) {
    random=mix(random+i)
    const j=random%(i+1)
    ;[bag[i],bag[j]]=[bag[j],bag[i]]
  }
  const slot=Math.floor(local/2)-(odd?0:Number(local>climb)+Number(local>descent))
  return {kind:bag[slot],entryHeight,exitHeight}
}

export const crates = [340,600,860]
export function section(seed: number, index: number) {
  const {kind,entryHeight,exitHeight}=sequence(seed,index)
  const { id, name } = sections[kind]
  const variant = mix(seed + Math.imul(index,0x9e3779b1))
  const sign = variant & 1 ? -1 : 1
  const line = sections[kind].line.map(y => y ? sign * y : 0)
  const start = index * span
  const gap = id === 'joists' ? { left: start + 400, right: start + 800, y: line[5], half: 68 } : undefined
  const path = id === 'rafters' ? rafters(sign) : id === 'chicane' ? chicane(sign) : undefined
  const walls = []
  if (path) {
    for (const s of path.segments) {
      for (const side of [-1,1]) {
        const mid = path.pose(s.at+s.size/2,side*132)
        walls.push({...mid,x:start+mid.x,length:s.size/2+20,width:32})
      }
    }
  } else {
    for (let i = 0; i < 12; i++) {
      if (gap && i >= 4 && i < 8) continue
      const extra = id === 'tunnel' || id === 'hatch' || id === 'island' || id === 'loft-fork' || id === 'hatch-bridge' ? [0,0,15,40,55,55,55,55,40,15,0,0][i] : 0
      const dy = line[i+1] - line[i]
      const heading = Math.atan2(dy, bay)
      for (const side of [-1, 1]) {
        walls.push({
          x: start + (i + .5) * bay - side * Math.sin(heading) * 46,
          y: line[i] + dy / 2 + side * (105 + extra + Math.cos(heading) * 46),
          heading, length: Math.hypot(bay, dy) / 2 + 2, width: 46,
        })
      }
    }
  }
  const obstacles = []
  for (const side of [-1,1]) {
    if (id === 'tunnel') obstacles.push({ x:start+600, y:side*55, heading:0, length:155, width:16 })
  }
  if (id === 'slalom') crates.forEach((x,i) => {
    obstacles.push({ x:start+x, y:sign*(i===1?-64:64), heading:0, length:36, width:48 })
  })
  if (id === 'island') obstacles.push({ x:start+600, y:0, heading:0, length:110, width:52 })
  if (id === 'loft-fork') obstacles.push({ x:start+600, y:0, heading:0, length:310, width:17 })
  walls.push(...obstacles)
  const boards = (id === 'gaps' ? [390,790] : [420+(variant%41),680+((variant>>>8)%41)]).map((x,i) => ({ x, side:sign*(i ? -1 : 1), timer:id === 'gaps' ? 1 : -1 }))
  const rollers = [430,760].map((x,i) => ({ x, y:0, phase:i*2.5 + sign }))
  const lamps = [425,775].map((x,i)=>({ x, side:sign*(i?-1:1), y:sign*(i?-1:1)*(39+52*Math.sin(i)), speed:0 }))
  return { entryHeight, exitHeight, lamps, trigger:0, cascade:-1, index, start, path, kind, id, name, sign, line, walls, gap, boards, rollers }
}
export type Part = ReturnType<typeof section>

// A seeded entry point for testing a particular obstacle without editing the sequence.
export function firstSection(seed: number, id: string | null) {
  if (id) for (let i=0; i<sectionCount; i++) if (section(seed,i).id === id) return i
  return 0
}

export class Loft {
  seed: number
  active = new Map<number, ReturnType<typeof section>>()
  constructor(seed: number) {
    this.seed = seed
    this.stream(0)
  }
  stream(x: number) {
    const here = Math.floor(x / span)
    for (const i of this.active.keys()) if (Math.abs(i - here) > 1) this.active.delete(i)
    for (let i = here - 1; i <= here + 1; i++) {
      if (!this.active.has(i)) this.active.set(i, section(this.seed, i))
    }
  }
  at(x: number) {
    return this.active.get(Math.floor(x / span))!
  }
  progress({x,y}:{x:number;y:number}) {
    const part = this.at(x)
    if (part?.path) return part.start+span*part.path.project(x-part.start,y)/part.path.length
    return x
  }
  centre(x: number) {
    const { start, line } = this.at(x)
    const t = (x - start) / bay
    const i = Math.floor(t)
    return line[i] + (line[i+1] - line[i]) * (t-i)
  }
}
