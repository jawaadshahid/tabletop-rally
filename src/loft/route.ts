// Coordinates in driving units. X is continuous progress, Y runs down the screen.
// The first and last two bays are level and clear for a four-car restart.
export const bay = 100
const sections = [
  { name: 'Box canyon', line: [0,0,0,35,80,85,55,0,-45,-40,0,0,0] },
  { name: 'Old luggage', line: [0,0,0,-25,-78,-90,-90,-90,-78,-25,0,0,0] },
  { name: 'Joist crossing', line: [0,0,0,30,44,44,44,44,44,30,0,0,0] },
  { name: 'Storage sprint', line: [0,0,0,0,0,12,30,45,40,18,0,0,0] },
]
export const span = 12 * bay

// Shuffle a pair of bends and a pair of crossings/sprints independently.
// Indexing by group lets a client reconstruct any section without replaying a seed.
export function section(seed: number, index: number) {
  let h = Math.imul(Math.floor(index / 4), 0x9e3779b1) ^ seed
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h ^= h >>> 16
  const slot = index & 3
  const kind = (slot % 2) * 2 + (((h >>> (slot % 2)) ^ (slot >> 1)) & 1)
  const sign = (h & (4 << slot)) ? -1 : 1
  const line = sections[kind].line.map(y => y ? sign * y : 0)
  const start = index * span
  const gap = kind === 2 ? { left: start + 400, right: start + 800, y: line[5], half: 68 } : undefined
  const walls = []
  for (let i = 0; i < 12; i++) {
    if (gap && i >= 4 && i < 8) continue
    const dy = line[i+1] - line[i]
    const heading = Math.atan2(dy, bay)
    for (const side of [-1, 1]) {
      walls.push({
        x: start + (i + .5) * bay - side * Math.sin(heading) * 46,
        y: line[i] + dy / 2 + side * (105 + Math.cos(heading) * 46),
        heading, length: Math.hypot(bay, dy) / 2 + 2, width: 46,
      })
    }
  }
  return { index, start, kind, name: sections[kind].name, line, walls, gap }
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
