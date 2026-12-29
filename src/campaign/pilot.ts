// Drivers for the campaign's events, for the tests and for campaign.html?demo=. They are the game's computer driver (server/ai-driver.ts)
// shown a road that is shifted to one side where there is a reason to be there: something to collect, or the baby's hand to keep away from.
import { aiDriver } from '../../server/ai-driver.ts'
import { nursery } from '../nursery/nursery-course.ts'
import { onBed, rules } from './events.ts'
import type { CampaignEvent } from './events.ts'

/** `careless` never moves over. */
export function campaignPilot({ boss, race, pickups, me, rule }: CampaignEvent, { pace = 1, careless = false } = {}) {
  const { course } = race, { n } = course, wrap = (value: number) => ((value % n) + n) % n
  // Which side of the road the crib is on, at each of the baby's spots.
  const spots = boss !== 'baby' ? [] : nursery.hazards.baby.spots.map(({ grab }) => {
    const { sample } = course.locate(grab.x, grab.y, grab.z), { x, y, heading } = course.pose(sample)
    return { sample, away: -Math.sign((grab.y - y) * Math.cos(heading) - (grab.x - x) * Math.sin(heading)) }
  })
  const off = (sample: number) => {
    if (careless) return 0
    if (rule) return rule.advice?.off?.(sample) ?? 0
    if (boss) return (spots.find(spot => wrap(spot.sample - sample + 8) < 26)?.away ?? 0) * 62
    const next = pickups.filter(pickup => !pickup.taken && pickup.shown).map(pickup => ({ off: pickup.off, ahead: wrap(pickup.sample - sample + 4) })).reduce((a, b) => b.ahead < a.ahead ? b : a, { off: 0, ahead: 60 })
    return next.off
  }
  const mind = aiDriver({ ...course, pose(sample: number) {
    const pose = course.pose(sample), side = off(wrap(sample))
    return { ...pose, x: pose.x - Math.sin(pose.heading) * side, y: pose.y + Math.cos(pose.heading) * side }
  } }, 5, pace)
  return () => {
    const own = !careless && rule?.advice?.drive?.()
    if (own) return own
    const controls = mind.drive(me), most = careless ? Infinity : rule?.advice?.most?.() ?? Infinity
    if (Math.hypot(me.car.vx, me.car.vy) > most) Object.assign(controls, { gas: false, boost: false, brake: true })
    // On tiptoe across the bed.
    if (boss === 'sleeper' && !careless && onBed(me.car) && Math.hypot(me.car.vx, me.car.vy) > rules.sleeper.tiptoe - 15) controls.gas = false
    return controls
  }
}
