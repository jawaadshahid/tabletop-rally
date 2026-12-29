// Drivers for the Nursery's events, for the tests and for campaign.html?demo=. They are the game's computer driver (server/ai-driver.ts)
// shown a road that is shifted to one side where there is a reason to be there: a bubble to pop, or the baby's hand to keep away from.
import { aiDriver } from '../../server/ai-driver.ts'
import { nursery } from '../nursery/nursery-course.ts'
import type { NurseryEvent } from './nursery-events.ts'

/** `careless` never moves over. */
export function nurseryPilot({ event, race, bubbles, me }: NurseryEvent, { pace = 1, careless = false } = {}) {
  const { course } = race, { n } = course, wrap = (value: number) => ((value % n) + n) % n
  // Which side of the road the crib is on, at each of the baby's spots.
  const spots = nursery.hazards.baby.spots.map(({ grab }) => {
    const { sample } = course.locate(grab.x, grab.y, grab.z), { x, y, heading } = course.pose(sample)
    return { sample, away: -Math.sign((grab.y - y) * Math.cos(heading) - (grab.x - x) * Math.sin(heading)) }
  })
  const off = (sample: number) => {
    if (careless) return 0
    if (event === 'boss') {
      const near = spots.find(spot => { const ahead = wrap(spot.sample - sample + 8); return ahead < 26 })
      return near ? near.away * 62 : 0
    }
    if (event !== 'task') return 0
    const next = bubbles.filter(bubble => !bubble.popped).map(bubble => ({ bubble, ahead: wrap(bubble.sample - sample + 4) })).reduce<{ bubble?: { off: number }; ahead: number }>((a, b) => b.ahead < a.ahead ? b : a, { ahead: 60 })
    return next.bubble?.off ?? 0
  }
  const shifted = { ...course, pose(sample: number) {
    const pose = course.pose(sample), side = off(wrap(sample))
    return { ...pose, x: pose.x - Math.sin(pose.heading) * side, y: pose.y + Math.cos(pose.heading) * side }
  } }
  const mind = aiDriver(shifted, 5, pace)
  return () => mind.drive(me)
}
