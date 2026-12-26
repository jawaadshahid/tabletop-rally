// Where the Garden's hazards are, as the server tells it to everyone in a room.
import { gardenCycle, moleEvery } from './hazards.ts'
import type { BeeMood, GardenClock } from './hazards.ts'

/** The time; the ball's place off its path, its speed and how long ago it went in; the seesaw's tilt; the bees' place, mood, how long
 *  they have been in it and how far along the road they are; which spot the mole is at and which it was at before. */
export type GardenMotion = number[]

const moods: BeeMood[] = ['home', 'warn', 'chase', 'sting', 'return']
export const packGarden = ({ time, ball, tilt, bees, moles }: GardenClock): GardenMotion =>
  [time, ball.x, ball.y, ball.vx, ball.vy, ball.scored, tilt, bees.x, bees.y, bees.z, moods.indexOf(bees.mood), bees.since, bees.sample, ...moles].map(v => Math.round(v * 1000) / 1000)

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function gardenBetween(from: GardenMotion, to: GardenMotion = from, part = 0): GardenClock {
  const passed = (to[0] - from[0] + gardenCycle) % gardenCycle, same = passed < 1
  const mix = (i: number) => same ? from[i] + (to[i] - from[i]) * part : from[i], on = (i: number) => to[i] > from[i] ? mix(i) : from[i]
  // A ball that has been put back for a new round does not roll there.
  const rolled = Math.hypot(to[1] - from[1], to[2] - from[2]) < 90, ball = (i: number) => rolled ? mix(i) : from[i]
  const flew = Math.hypot(to[7] - from[7], to[8] - from[8]) < 90, bees = (i: number) => flew ? mix(i) : from[i]
  const time = (from[0] + (same ? passed * part : 0)) % gardenCycle, turn = (t: number) => Math.floor(t / moleEvery)
  // The mole is at its next spot from the very moment its turn begins.
  const dug = turn(time) === turn(from[0]) ? from : to
  return {
    time, tilt: mix(6), moles: [dug[13], dug[14]],
    ball: { x: ball(1), y: ball(2), vx: ball(3), vy: ball(4), scored: on(5) },
    bees: { x: bees(7), y: bees(8), z: bees(9), mood: moods[from[10]], since: from[10] === to[10] ? on(11) : from[11], sample: from[12] },
  }
}
