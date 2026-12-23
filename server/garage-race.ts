import { carOverlap } from '../src/car-bounds.ts'
import { track } from '../src/garage/garage-course.ts'
import { garageScene, garageSession, stepBlade, stepGym, stepWasher, stepLooseProps, garageCar, carBody, boxOverlap } from '../src/garage/garage-physics.ts'
import type { GarageCar } from '../src/garage/garage-physics.ts'
import { inHarmsWay } from '../src/garage/gym.ts'
import type { Controls } from '../src/driving.ts'
import type { DeskPropChange } from '../src/room-protocol.ts'
import { resolveCarContact } from './car-contact.ts'
import { restartCar, type GridSite } from './laps.ts'

const start = { ...track.start, nextGate: 0 }

export function garageRace() {
  const scene = garageScene(track)
  const { world, props, course } = scene
  function join(slot: number, site: GridSite & { z?: number } = start, index = slot) {
    const session = garageSession(track, scene, { ...restartCar(site, index), z: site.z }, candidate =>
      [...drivers].some(([other, driver]) => other !== slot && driver.car.phase !== 'crashed' &&
        Math.abs(driver.car.z - candidate.z) <= 15 && !!carOverlap(candidate, driver.car)))
    const { state } = session
    state.nextGate = site.nextGate
    const driver = {
      car: state.car, tick: session.tick, recover: session.recover,
      get laps() { return state.laps },
      get gate() { return state.nextGate > course.gates.length ? 0 : state.nextGate },
      get sample() { return state.sample },
      get recovery() { return state.recoveries },
      get missed() { return session.frame().missed },
    }
    drivers.set(slot, driver)
    return driver
  }
  const rolling = (car: GarageCar) => Math.hypot(car.vx, car.vy) > 1 || car.phase !== 'surface'
  /** Being carried along by the treadmill, with its wheels still. */
  const carried = (car: GarageCar) => world.support(car.x, car.y, car.z)?.kind === 'treadmill'
  const threatened = (car: GarageCar) => car.phase !== 'crashed' && !!world.gym && inHarmsWay(world.gym, car)
  const drivers = new Map<number, ReturnType<typeof join>>()
  return {
    join,
    driver: (slot: number) => drivers.get(slot)!,
    leave: (slot: number) => drivers.delete(slot),
    restartNear(progress: number, size: number) {
      for (let back = 0; back < course.n; back++) {
        const sample = progress - back
        const pose = course.pose(sample)
        const nextGate = course.gates.filter(g => course.ahead(g.sample) < course.ahead(sample)).length
        const site = { ...pose, nextGate }
        const clear = Array.from({ length: size }, (_, i) => restartCar(site, i)).every(({ x, y, heading }) => {
          const floor = world.support(x, y, pose.z + 2)
          if (!floor || floor.noRecover || Math.abs(floor.height - pose.z) > 2 || world.inZone(track.noRecover, x, y, pose.z)) return false
          const body = carBody(garageCar(world, x, y, heading, pose.z))
          return !world.solidsNear(x, y).some(s => boxOverlap(body, s)) && !props.some(p => !p.fallen && boxOverlap(body, p))
        })
        if (clear) return site
      }
      return start
    },
    step(inputs: Array<{ slot: number; controls: Controls }>, recoverFalls = true, racing = false) {
      const finishers: Array<{ slot: number; fraction: number }> = []
      world.hits.length = 0
      stepLooseProps(world, props)
      for (const { slot, controls } of inputs) {
        const fraction = drivers.get(slot)!.tick(controls, recoverFalls)
        if (fraction !== undefined) finishers.push({ slot, fraction })
      }
      const cars = inputs.map(({ slot }) => drivers.get(slot)!.car).filter(c => c.phase !== 'crashed')
      for (let a = 0; a < cars.length; a++) {
        for (let b = a + 1; b < cars.length; b++) resolveCarContact(cars[a], cars[b])
      }
      stepBlade(world, cars)
      stepWasher(world, cars)
      // The gym never stops during a race. In practice it waits while every car is parked out of its reach, so an idle room goes quiet.
      if (racing || cars.some(car => rolling(car) || threatened(car))) stepGym(world, cars)
      return finishers
    },
    get moving() {
      return world.blade.timer > 0 || world.blade.rest > 0 || world.water.clock <= 11 ||
        [...drivers.values()].some(({ car }) => carried(car) || threatened(car)) || props.some(p => !p.fallen && (p.vx || p.vy || p.vz || p.spin))
    },
    garageState() {
      const flips: Record<number, [number, number]> = {}
      const fade: number[] = [], lift: number[] = []
      for (const [slot, { car }] of drivers) {
        if (car.wreck) flips[slot] = [car.wreck.towards, car.wreck.angle]
        fade[slot] = car.wreck?.fade ?? 1
        lift[slot] = car.lift
      }
      return { blade: world.blade.angle, water: { ...world.water, clock: Math.min(12, world.water.clock) }, gym: world.gymClock, fade, lift,
        ...(Object.keys(flips).length && { flips }) }
    },
    propChanges() {
      return props.flatMap((p, i): DeskPropChange[] => {
        if (p.fallen) return [[i]]
        const original = track.loose[i]
        if (p.x === original.x && p.y === original.y && p.z0 === original.z && p.heading === original.heading) return []
        return [[i, p.x, p.y, p.z0, p.heading]]
      })
    },
  }
}
