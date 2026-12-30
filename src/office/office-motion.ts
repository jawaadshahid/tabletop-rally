// Where the home office's moving things are, as the server tells it to everyone in a room.
import { fixedStep } from '../driving.ts'
import type { CatMood } from './cat.ts'
import { officeCycle } from './hazards.ts'
import type { OfficeClock } from './hazards.ts'

export type CatNow = { spot: number; mood: CatMood; since: number; bearing: number
  /** In the campaign it is not at one of its spots, but here, `lift` units off the floor, and its yarn is somewhere else. */
  at?: { x: number; y: number; z: number; heading: number; lift: number }; ball?: { x: number; y: number; z: number } }
export type OfficeScene = { clock: OfficeClock; cat: CatNow }
/** The hazards' clock, then the cat. */
export type OfficeMotion = [time: number, swung: number, held: number, zapped: number, spot: number, mood: number, since: number, bearing: number, ...loose: number[]]

const moods: CatMood[] = ['play', 'watch', 'ready', 'swipe', 'wash']
const short = (value: number) => Math.round(value * 1000) / 1000

export const packOffice = ({ clock, cat }: OfficeScene): OfficeMotion => [clock.time, clock.swung, clock.held, clock.zapped, cat.spot, moods.indexOf(cat.mood), Math.min(99, cat.since), cat.bearing, ...cat.at && cat.ball ? [cat.at.x, cat.at.y, cat.at.z, cat.at.heading, cat.at.lift, cat.ball.x, cat.ball.y, cat.ball.z] : []].map(short) as OfficeMotion

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function officeBetween(from: OfficeMotion, to: OfficeMotion = from, part = 0): OfficeScene {
  const on = (i: number) => to[i] > from[i] ? from[i] + (to[i] - from[i]) * part : from[i]
  const passed = (to[0] - from[0] + officeCycle) % officeCycle, turn = to[7] - from[7]
  return {
    clock: { time: (from[0] + (passed < 1 ? passed * part : 0)) % officeCycle, swung: on(1), held: on(2), zapped: on(3) },
    cat: { spot: from[4], mood: moods[from[5]], since: to[5] === from[5] && to[4] === from[4] ? on(6) : from[6] + part * 6 * fixedStep,
      bearing: from[7] + Math.atan2(Math.sin(turn), Math.cos(turn)) * part, ...looseBetween(from, to, part) },
  }
}
/** The cat and its yarn in the campaign. When they turn up somewhere else they are not drawn on the way there. */
function looseBetween(from: OfficeMotion, to: OfficeMotion, part: number) {
  if (from.length < 16) return
  const on = (i: number) => from[i] + (Math.abs(to[i] - from[i]) < 60 ? (to[i] - from[i]) * part : 0), turn = to[11] - from[11]
  return { at: { x: on(8), y: on(9), z: on(10), heading: from[11] + Math.atan2(Math.sin(turn), Math.cos(turn)) * part, lift: on(12) }, ball: { x: on(13), y: on(14), z: on(15) } }
}
