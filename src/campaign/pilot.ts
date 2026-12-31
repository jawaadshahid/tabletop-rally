// Drivers for the campaign's events, for the tests and for campaign.html?demo=. They are the game's computer driver (server/ai-driver.ts)
// shown a road that is shifted to one side where there is a reason to be there: something to collect, or whatever the event's rules advise.
import { aiDriver } from '../../server/ai-driver.ts'
import { onBed, rules } from './events.ts'
import type { CampaignEvent } from './events.ts'

/** `careless` never moves over. */
export function campaignPilot(game: CampaignEvent, { pace = 1, careless = false } = {}) {
  const { boss, race, pickups, me, rule } = game, { course } = race, { n } = course, wrap = (value: number) => ((value % n) + n) % n
  const off = (sample: number) => {
    if (careless) return 0
    if (rule) return rule.advice?.off?.(sample) ?? 0
    if (boss) return 0
    // On the Study's paper they come close together, and it does not swing away for the next until it has the one in front.
    const next = pickups.filter(pickup => !pickup.taken && pickup.shown).map(pickup => ({ off: pickup.off, ahead: wrap(pickup.sample - sample + (game.paper ? 8 : 4)) })).reduce((a, b) => b.ahead < a.ahead ? b : a, { off: 0, ahead: 60 })
    return next.off
  }
  const mind = aiDriver({ ...course, pose(sample: number) {
    const pose = course.pose(sample), side = off(wrap(sample))
    return { ...pose, x: pose.x - Math.sin(pose.heading) * side, y: pose.y + Math.cos(pose.heading) * side }
  } }, 5, pace)
  return () => {
    // The Study's paper is driven against, not along (paper-feed.ts). Off it, as round the long way back, the car drives as on any road.
    const own = !careless && (rule?.advice?.drive?.() ?? game.paper?.drive(pace))
    if (own) return own
    const controls = mind.drive(me), most = careless ? Infinity : rule?.advice?.most?.() ?? Infinity
    if (Math.hypot(me.car.vx, me.car.vy) > most) Object.assign(controls, { gas: false, boost: false, brake: true })
    if (!careless && rule?.advice?.push?.()) Object.assign(controls, { gas: true, brake: false, boost: true })
    // On tiptoe across the bed.
    if (boss === 'sleeper' && !careless && !game.giant && onBed(me.car) && Math.hypot(me.car.vx, me.car.vy) > rules.sleeper.tiptoe - 15) controls.gas = false
    // Out of the way of the giant's hand.
    const dodge = careless ? undefined : game.giant?.advice()
    if (dodge?.brake) Object.assign(controls, { gas: false, boost: false, brake: Math.hypot(me.car.vx, me.car.vy) > 40 })
    else if (dodge?.boost) Object.assign(controls, { gas: true, brake: false, boost: true })
    return controls
  }
}
