// Drivers for the campaign's events, for the tests and for campaign.html?demo=. They are the game's computer driver (server/ai-driver.ts)
// shown a road that is shifted to one side where there is a reason to be there: something to collect, or whatever the event's rules advise.
import { aiDriver } from '../../server/ai-driver.ts'
import { onBed, rules } from './events.ts'
import type { CampaignEvent } from './events.ts'
import { noHands } from './swallow.ts'

/** `careless` never moves over. `onward` is for the finale: it does not turn back for Ace. */
export function campaignPilot(game: CampaignEvent, { pace = 1, careless = false, onward = false } = {}) {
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
  let caught = 0
  return () => {
    // In the Garage's vacuum there is nothing to do but wait: the driver would take it for being stuck, and come out of there backwards.
    if (rule?.swallow?.()) return noHands
    // The Beach's jellyfish lets go of a car that boosts: it does as the race's own drivers do (beach-drivers.ts).
    caught = me.car.caught ? caught + 1 : 0
    if (caught > 84 && !careless) return { ...mind.drive(me), gas: true, brake: false, boost: true }
    // The Study's paper is driven against, not along (paper-feed.ts). Off it, as round the long way back, the car drives as on any road.
    const own = !careless && !onward && (rule?.advice?.drive?.(pace) ?? game.paper?.drive(pace))
    if (own) return own
    const controls = mind.drive(me), most = careless ? Infinity : rule?.advice?.most?.() ?? Infinity
    if (Math.hypot(me.car.vx, me.car.vy) > most) Object.assign(controls, { gas: false, boost: false, brake: true })
    if (!careless && rule?.advice?.push?.()) Object.assign(controls, { gas: true, brake: false, boost: true })
    // On tiptoe across the bed.
    if (boss === 'sleeper' && !careless && !game.giant && onBed(me.car) && Math.hypot(me.car.vx, me.car.vy) > rules.sleeper.tiptoe - 15) controls.gas = false
    return controls
  }
}
