import { materialOf, hitLevel } from '../src/garage/impacts.ts'
import { carOverlap } from '../src/car-bounds.ts'
import { track as shed } from '../src/garage/garage-course.ts'
import { leapGain, garageScene, garageSession, stepBlade, stepGym, stepWasher, stepLooseProps, garageCar, carBody, boxOverlap } from '../src/garage/garage-physics.ts'
import type { GarageCar, GarageTrack } from '../src/garage/garage-physics.ts'
import { inHarmsWay, vacuumAt } from '../src/garage/gym.ts'
import { fixedStep } from '../src/driving.ts'
import type { Controls } from '../src/driving.ts'
import { idleControls } from '../src/room-protocol.ts'
import type { DeskPropChange, GarageMotion } from '../src/room-protocol.ts'
import { resolveCarContact } from './car-contact.ts'
import { restartCar, type GridSite } from './laps.ts'
import { routeRecovery } from '../src/garage/route-recovery.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { leapLength, powerUps } from '../src/power-ups.ts'

type Scene = ReturnType<typeof garageScene>
type Session = ReturnType<typeof garageSession>
const pause = .75             // s off the pedals, after which a person's car is standing there, not trying to get away
/** What a track adds to the Garage Shed's race: things of its own that move, and rules for each driver. */
export type Extras = (scene: Scene) => {
  /** After every car has moved. The things stand still unless `busy`. */
  step(cars: GarageCar[], busy: boolean, laps: number): void
  driver(session: Session): { step(controls: Controls): void }
  /** May a round start again with a car here? */
  clear(car: GarageCar): boolean
  readonly moving: boolean
  state(drivers: ReadonlyMap<number, { car: GarageCar }>): Pick<GarageMotion, 'office' | 'games' | 'bathroom' | 'garden' | 'kitchen' | 'nursery' | 'bedroom' | 'living' | 'supermarket' | 'beach' | 'noToaster'>
}

/** A room with another road through it, for a campaign event with a layout of its own: its track, and half the road at each point. */
export type Laid = { track: GarageTrack; edges: number[] }
export const garageRace = () => trackRace(shed)

export function trackRace(track: GarageTrack, more?: Extras, widthAt = (_sample: number) => track.halfWidth) {
  const start = { ...track.start, nextGate: 0 }
  const scene = garageScene(track), extras = more?.(scene)
  const { world, props, course } = scene
  function join(slot: number, site: GridSite & { z?: number } = start, index = slot) {
    const occupied = (candidate: GarageCar) =>
      [...drivers].some(([other, driver]) => other !== slot && driver.car.phase !== 'crashed' &&
        Math.abs(driver.car.z - candidate.z) <= 15 && !!carOverlap(candidate, driver.car))
    const session = garageSession(track, scene, { ...restartCar(site, index), z: site.z }, occupied)
    const { state } = session
    state.nextGate = site.nextGate
    const own = extras?.driver(session), route = routeRecovery(session, widthAt)
    // The other rooms' rules for each driver put a jammed car back. The Garage Shed has none, so its cars get this.
    const unstick = extras ? undefined : officeUnstick({ ...session, recover: putBack })
    /** Back on the road where the car last was on it, or where it has got to, if it has backed away from there since: never further on,
     *  give or take one point of the road, a little over half a car. */
    function putBack() {
      const { n } = course, was = state.sample
      session.recover()
      const on = ((state.sample - was) % n + n) % n
      if (on > 1 && on < n / 2) session.recoverNear(was)
    }
    const driver = {
      slot, car: state.car, tick: session.tick, recover: session.recover,
      get laps() { return state.laps },
      get gate() { return state.nextGate > course.gates.length ? 0 : state.nextGate },
      get sample() { return route.blocked ? route.sample : state.sample },
      get leadSample() { return route.sample },
      get blockedBranch() { return route.blocked || !!state.car.leaping },
      /** What the wheels are on: `treadmill`, `floor`, `air`… */
      get surface() { return state.surface },
      get recovery() { return state.recoveries },
      get missed() { return session.frame().missed },
      own, route, unstick,
      /** s since a person had a pedal down. */
      still: 0,
    }
    drivers.set(slot, driver)
    return driver
  }
  // Keep the strongest impact per driver between broadcasts, never the full collider names.
  const impacts = new Map<number, NonNullable<GarageMotion['hits']>[number]>()
  function record(slot: number, name: string, speed: number) {
    const previous = impacts.get(slot)
    if (previous && previous[2] >= speed) return
    const material = materialOf(name)
    if (hitLevel(material, speed)) impacts.set(slot, [slot, material, Math.round(speed)])
  }
  const rolling = (car: GarageCar) => Math.hypot(car.vx, car.vy) > 1 || car.phase !== 'surface'
  /** Being carried along by the treadmill, with its wheels still. */
  const carried = (car: GarageCar) => world.support(car.x, car.y, car.z)?.kind === 'treadmill'
  const threatened = (car: GarageCar) => car.phase !== 'crashed' && !!world.gym && inHarmsWay(world.gym, car)
  /** Held by something that lets go by itself: fighting its way up the belt, or in the pull of the shop vacuum, which would drag a car
   *  that is put back on the road there straight in again. */
  const held = ({ surface, car: { x, y } }: ReturnType<typeof join>) => surface === 'treadmill' || !!world.gym && vacuumAt(world.gymClock).pull > 0 &&
    Math.hypot(x - world.gym.vacuum.mouth[0], y - world.gym.vacuum.mouth[1]) < world.gym.vacuum.reach
  const drivers = new Map<number, ReturnType<typeof join>>()
  /** Could a car stand here, clear of everything? What a round restarted here asks, and a capsule put here. */
  function standing({ x, y, z, heading }: { x: number; y: number; z: number; heading: number }) {
    const floor = world.support(x, y, z + 2)
    if (!floor || floor.noRecover || Math.abs(floor.height - z) > 2 || world.inZone(track.noRecover, x, y, z)) return false
    const car = garageCar(world, x, y, heading, z), body = carBody(car)
    if (world.gym && inHarmsWay(world.gym, car)) return false
    if (extras && !extras.clear(car)) return false
    return !world.solidsNear(x, y).some(s => boxOverlap(body, s)) && !props.some(p => !p.fallen && boxOverlap(body, p))
  }
  let picks: ReturnType<typeof powerUps> | undefined
  return {
    join,
    /** Puts capsules on the road for this race: power-ups.ts. Not on a slippery patch, nor where a car could not stand. */
    usePowerUps() {
      picks = powerUps(course, spot => standing({ ...spot, heading: course.pose(spot.sample).heading }) &&
        (world.support(spot.x, spot.y, spot.z + 2)?.grip ?? 0) >= 1)
    },
    /** The road, for whoever has to find their way round it without eyes: see ai-driver.ts. */
    course,
    driver: (slot: number) => drivers.get(slot)!,
    /** What waits for a driver's press: power-ups.ts. */
    carries: (slot: number) => picks?.carries(slot) ?? [],
    /** Would a leap on the jets from here come down on the road further on, pointing along it? For the computer drivers. */
    leapsWell(slot: number) {
      const { car, sample } = drivers.get(slot)!, cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      // Every place it might touch down, a little short and a little long.
      return [-130, 0, 130].every(off => {
        const x = car.x + cos * (leapLength + off), y = car.y + sin * (leapLength + off), ground = world.support(x, y, car.z + 100, 0)
        if (!ground || ground.noRecover) return false
        const spot = course.locate(x, y, ground.height), forward = (spot.sample - sample + course.n) % course.n, along = course.pose(spot.sample).heading - car.heading
        return spot.score < course.halfWidth * .7 && forward > 20 && forward < course.n * leapGain(leapLength) / course.length && Math.cos(along) > .8
      })
    },
    leave: (slot: number) => drivers.delete(slot),
    restartNear(progress: number, size: number) {
      for (let back = 0; back < course.n; back++) {
        const sample = progress - back
        const pose = course.pose(sample)
        const nextGate = course.gates.filter(g => course.ahead(g.sample) < course.ahead(sample)).length
        const site = { ...pose, nextGate }
        const clear = Array.from({ length: size }, (_, i) => restartCar(site, i)).every(({ x, y, heading }) => standing({ x, y, z: pose.z, heading }))
        if (clear) return site
      }
      return start
    },
    /** `computer` says that nobody is at the wheel. A car that is jammed in the Garage Shed is put back on the road, a person's only in a race:
     *  anywhere else there is a Recover button. */
    step(inputs: Array<{ slot: number; controls: Controls; computer?: boolean }>, recoverFalls = true, racing = false) {
      const finishers: Array<{ slot: number; fraction: number }> = []
      world.hits.length = 0
      stepLooseProps(world, props)
      for (const { slot, controls } of inputs) {
        world.hits.length = 0
        const fraction = drivers.get(slot)!.tick(controls, recoverFalls)
        for (const hit of world.hits) record(slot, hit.name, hit.speed)
        if (fraction !== undefined) finishers.push({ slot, fraction })
      }
      const cars = inputs.map(({ slot }) => drivers.get(slot)!.car).filter(c => c.phase !== 'crashed')
      for (let a = 0; a < cars.length; a++) {
        for (let b = a + 1; b < cars.length; b++) {
          const { vx, vy } = cars[a]
          resolveCarContact(cars[a], cars[b])
          const impulse = Math.hypot(vx - cars[a].vx, vy - cars[a].vy)
          if (impulse > 28) {
            const driver = inputs.find(input => drivers.get(input.slot)?.car === cars[a])
            if (driver) record(driver.slot, 'Car', impulse)
          }
        }
      }
      world.hits.length = 0
      stepBlade(world, cars)
      stepWasher(world, cars)
      // The gym never stops during a race. In practice it waits while every car is parked out of its reach, so an idle room goes quiet.
      if (racing || cars.some(car => rolling(car) || threatened(car))) stepGym(world, cars)
      if (extras) {
        extras.step(cars, racing || cars.some(rolling), Math.max(0, ...inputs.map(({ slot }) => drivers.get(slot)!.laps)))
        for (const { slot, controls } of inputs) drivers.get(slot)!.own!.step(controls)
      } else {
        for (const { slot, controls, computer } of inputs) {
          const driver = drivers.get(slot)!
          const unstick = driver.unstick!, { gas, brake, boost } = controls
          if (computer) {
            if (!held(driver)) unstick.step(controls)
          } else if (racing) {
            // A person who brakes, backs up, stands on both pedals or lets go of them means to: only gas and boost count as trying, and a
            // pause begins the count again.
            driver.still = gas || brake || boost ? 0 : driver.still + fixedStep
            if (driver.still > pause) unstick.rest()
            else if (!held(driver)) unstick.step(brake ? idleControls : controls)
          }
        }
      }
      // What the moving things did, to whichever car it was.
      for (const { name, speed, car } of world.hits) {
        const struck = car && inputs.find(({ slot }) => drivers.get(slot)!.car === car)
        if (struck) record(struck.slot, name, speed)
      }
      world.hits.length = 0
      for (const { slot } of inputs) drivers.get(slot)!.route.step()
      if (racing) picks?.step(inputs.map(({ slot, controls }) => {
        const { car, recover } = drivers.get(slot)!
        // What is over it: a surface to drive on, or anything solid.
        const over = (z: number) => {
          const top = world.support(car.x, car.y, z, 160)?.height, solids = world.solidsNear(car.x, car.y).filter(s => s.z0 > z && s.z0 < z + 160 && boxOverlap({ ...carBody(car), z0: s.z0, z1: s.z0 + 1 }, s))
          const low = Math.min(top !== undefined && top > z ? top : Infinity, ...solids.map(s => s.z0))
          return low < Infinity ? low : undefined
        }
        return { slot, car, recover, over, use: controls.use, boost: controls.boost && !controls.brake, steer: controls.steering ?? (controls.right ? 1 : 0) - (controls.left ? 1 : 0) }
      }))
      return finishers
    },
    get moving() {
      return world.blade.left > 0 || world.blade.rest > 0 || world.water.clock <= 11 || !!extras?.moving ||
        [...drivers.values()].some(({ car, route }) => carried(car) || threatened(car) || route.told.left > 0) || props.some(p => !p.fallen && (p.vx || p.vy || p.vz || p.spin))
    },
    garageState(): GarageMotion {
      const flips: Record<number, [number, number]> = {}
      const fade: number[] = [], lift: number[] = [], skipped: Record<number, string> = {}
      for (const [slot, { car, route }] of drivers) {
        if (route.told.missed) skipped[slot] = route.told.missed
        if (car.wreck) flips[slot] = [car.wreck.towards, car.wreck.angle]
        fade[slot] = car.wreck?.fade ?? 1
        lift[slot] = car.lift
      }
      const hits = [...impacts.values()]
      impacts.clear()
      return { blade: world.blade.angle, ...(hits.length && { hits }),
        ...(world.blade.speed && { bladeSpeed: world.blade.speed }), water: { ...world.water, clock: Math.min(12, world.water.clock) }, gym: world.gymClock, fade, lift,
        ...(Object.keys(flips).length && { flips }), ...(Object.keys(skipped).length && { skipped }), ...(picks && { pick: picks.motion() }),
        ...extras?.state(drivers) }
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
