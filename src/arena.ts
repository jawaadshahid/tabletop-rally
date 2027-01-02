import type { Box } from './projectiles.ts'
export const radius = 1500
export function ring(n: number, r: number, start = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = start + (2 * Math.PI * i) / n
    return { x: r * Math.cos(a), y: r * Math.sin(a), heading: a + Math.PI }
  })
}
export const blocks: Box[] = ring(4, 680, Math.PI / 4).map((p) => ({ ...p, w: 96, h: 96, angle: 0.16, top: 145 }))
export const pockets = ring(4, 1060, 0.52)
export const floor = (x: number, y: number) => {
  const a = Math.abs(x),
    b = Math.abs(y),
    m = Math.max(a, b)
  return m <= 205 ? 54 : Math.min(a, b) <= 100 ? Math.max(0, (54 * (440 - m)) / 235) : 0
}
export const safe = (s: number) =>
  radius *
  Math.max(0, Math.min(1, 1 - (0.35 * (s - 180)) / 60, 0.65 - (0.5 * (s - 240)) / 60, 0.15 - (0.15 * (s - 300)) / 15))
export const pads = (r: number) => [...ring(6, Math.min(875, 0.81 * r)), { x: 0, y: 0 }]
export const switches = ring(4, 1120, 0.19)
export const names = ['Train', 'Barrage', 'Hand', 'Tower']
export const tower: Box = { x: -800, y: 0, w: 55, h: 285, angle: 0, top: 120 }
export const train = (age: number) => ({ x: -1300 + age * 1300, y: -780 })
export const barrage = (age: number) => [-1, 0, 1].map((i) => ({ x: age * i * 330, y: 1100 - age * 970 }))
export type Item = 'normal' | 'bounce' | 'homing' | 'triple' | 'mine' | 'pulse' | 'oil' | 'horn' | 'jets'
export type BattleView = {
  tick: number
  ack: number[]
  items: [
    kind: Item | null,
    ammo: number,
    shield: number,
    protectedUntil: number,
    stunnedUntil: number,
    outside: number,
    battery: number,
  ][]
  pads: number[]
  shots: [x: number, y: number, z: number, kind: string, owner: number, target: number][]
  drops: [number, number, string, number, number][]
  hazards: [start: number, id: number, owner: number, x: number, y: number][]
  events: [number, number, number, string][]
}
