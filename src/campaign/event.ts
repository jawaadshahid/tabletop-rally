import { nurseryRace } from '../../server/nursery-race.ts'
import { aiDriver } from '../../server/ai-driver.ts'
import { fixedStep, type Controls } from '../driving.ts'

// Run the same fixed-step race and driving minds locally, without creating a room.
export function nurserySprint() {
  const race = nurseryRace(42)
  const drivers = [0,1,2].map(slot => race.join(slot))
  const cars = drivers.map(d => d.car)
  const rivals = [aiDriver(race.course, 17, .85), aiDriver(race.course, 23, .72)]
  const order: number[] = []
  let elapsed = 0, remaining = 0
  function advance(seconds: number, controls: Controls) {
    remaining += Math.min(.1, seconds)
    while (remaining >= fixedStep && !order.includes(0)) {
      remaining -= fixedStep
      elapsed += fixedStep
      const active = drivers.filter(d => !order.includes(d.slot))
      const traffic = active.map(d => d.car)
      const results = race.step(active.map(d => ({
        slot: d.slot, controls: d.slot ? rivals[d.slot-1].drive(d, traffic) : controls,
      })), true, true)
      for (const { slot } of results.sort((a,b) => a.fraction-b.fraction)) {
        if (drivers[slot].laps >= 1 && !order.includes(slot)) order.push(slot)
      }
    }
  }
  return { race, drivers, cars, order, advance, get elapsed() { return elapsed } }
}
