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
  { id: 'seesaw', name: 'Balancing act', line: flat },
] as const
export const span = 12 * bay

// Alternate forgiving sections with hazards. Each bag of 20 gives 6 ordinary,
// 4 route choices, 4 jumps/crossings, 3 moving challenges and 3 surface hazards.
function draw(seed: number, index: number) {
  const bag = index & 1 ? [2,7,6,9,10,11,2,7,6,9] : [0,1,3,4,5,8,0,1,8,5]
  let h = seed ^ Math.imul(Math.floor(index / 20), 0x9e3779b1) ^ ((index & 1) * 0x45d9f3b)
  for (let i = bag.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) + 17
    const j = (h >>> 0) % (i + 1)
    ;[bag[i], bag[j]] = [bag[j], bag[i]]
  }
  // Space duplicate entries within each bag so drivers get a different
  // challenge after a breather, even if two copies landed together.
  for (let i=1; i<bag.length; i++) {
    if (bag[i] !== bag[i-1]) continue
    const j = i+1 < bag.length ? i+1 : 0
    ;[bag[i],bag[j]] = [bag[j],bag[i]]
  }
  return bag[Math.floor(((index % 20 + 20) % 20) / 2)]
}

export const crates = [340,600,860]
export function section(seed: number, index: number) {
  const kind = draw(seed,index)
  const { id, name } = sections[kind]
  const sign = (Math.imul(index ^ seed, 0x45d9f3b) & 256) ? -1 : 1
  const line = sections[kind].line.map(y => y ? sign * y : 0)
  const start = index * span
  const gap = id === 'joists' ? { left: start + 400, right: start + 800, y: line[5], half: 68 } : undefined
  const walls = []
  for (let i = 0; i < 12; i++) {
    if (gap && i >= 4 && i < 8) continue
    const extra = id === 'tunnel' || id === 'hatch' ? [0,0,15,40,55,55,55,55,40,15,0,0][i] : 0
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
  const obstacles = []
  for (const side of [-1,1]) {
    if (id === 'tunnel') obstacles.push({ x:start+600, y:side*55, heading:0, length:155, width:16 })
  }
  if (id === 'slalom') crates.forEach((x,i) => {
    obstacles.push({ x:start+x, y:sign*(i===1?-64:64), heading:0, length:36, width:48 })
  })
  walls.push(...obstacles)
  const boards = [440,660].map((x,i) => ({ x, side:sign*(i ? -1 : 1), timer:-1 }))
  const rollers = [430,760].map((x,i) => ({ x, y:0, phase:i*2.5 + sign }))
  return { index, start, kind, id, name, sign, line, walls, gap, boards, rollers, tilt:0, speed:0 }
}
export type Part = ReturnType<typeof section>

// A seeded entry point for testing a particular obstacle without editing the sequence.
export function firstSection(seed: number, id: string | null) {
  if (id) for (let i=0; i<20; i++) if (section(seed,i).id === id) return i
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
  centre(x: number) {
    const { start, line } = this.at(x)
    const t = (x - start) / bay
    const i = Math.floor(t)
    return line[i] + (line[i+1] - line[i]) * (t-i)
  }
}
