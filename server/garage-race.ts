// The Garage Shed for a room: one garage, up to four cars in it. Same shape as deskRace and checkmateRace.
import trackData from '../src/assets/garage/garage-track.json' with { type: 'json' }
import { carOverlap } from '../src/car-bounds.ts'
import { fixedStep } from '../src/driving.ts'
import type { Controls } from '../src/driving.ts'
import { boxOverlap, carBody, garageCar, garageDriver, garageField, jetOn, offCourseDrop, stepLooseProps, stepMachines, washerWarn } from '../src/garage/garage-physics.ts'
import type { GarageCar, GarageTrack } from '../src/garage/garage-physics.ts'
import { raceLaps } from '../src/room-protocol.ts'
import type { DeskPropChange, GarageState, SharedCamera } from '../src/room-protocol.ts'
import { resolveCarContact } from './car-contact.ts'
import { stepGarageElimination } from './garage-elimination.ts'
import { restartCar } from './laps.ts'
import type { GridSite } from './laps.ts'

const track = trackData as unknown as GarageTrack
const startingSite: GridSite = { ...track.start, nextGate: 0 }
const mostHits = 12
const present = (car: GarageCar) => car.phase !== 'crashed'
const round = (value: number) => Math.round(value * 1000) / 1000

export function garageRace() {
  const field = garageField(track)
  const { world, course, props } = field
  type Run = ReturnType<typeof newDriver>
  const drivers = new Map<number, Run>()
  // A race begins with a new garage, which nothing steps during the countdown: these steps time the race.
  let steps = 0
  const times = new Map<number, number>()
  // The hardest knock of each kind since the last snapshot.
  const hits = new Map<string, [slot: number, name: string, speed: number]>()
  function note(slot: number, name: string, speed: number) {
    const key = slot + name, before = hits.get(key)
    if (before ? before[2] < speed : hits.size < mostHits) hits.set(key, [slot, name, Math.round(speed)])
  }
  function heard(slot: number) {
    for (const { name, speed } of world.hits) note(slot, name, speed)
    world.hits.length = 0
  }
  function newDriver(slot: number, site: GridSite, index: number) {
    const run = garageDriver(field, { ...restartCar(site, index), z: site.z, nextGate: site.nextGate }, candidate => [...drivers].some(([other, { car }]) =>
      other !== slot && present(car) && Math.abs(car.z - candidate.z) <= 15 && !!carOverlap(candidate, car)))
    const { state } = run, { n, gates, ahead } = course
    // Times over the line, less those backwards. A car that starts behind the line has one to make up.
    let at = ahead(state.sample), turns = at > n / 2 && !site.nextGate ? -1 : 0
    return {
      ...run, car: state.car,
      get laps() { return state.laps },
      get gate() { return state.nextGate },
      get recovery() { return state.recoveries },
      get missed() { return run.frame().missed },
      /** How far round the race the car is, in points of the course. It starts a little before the line. */
      get distance() {
        const ahead = course.ahead(state.sample)
        return state.laps * course.n + (state.nextGate === 0 && ahead > course.n / 2 ? ahead - course.n : ahead)
      },
      /** Call after each step, for the three below. */
      follow() {
        const before = at
        at = ahead(state.sample)
        if (before - at > n / 2) turns++
        else if (at - before > n / 2) turns--
      },
      /** How far the car has come, in points of the course, whether or not the laps count. */
      get progress() { return turns * n + at },
      get cut() {
        const gate = gates[state.nextGate]
        return turns >= 0 && (gate ? at > ahead(gate.sample) + 2 : state.nextGate > gates.length)
      },
      forgive() { state.nextGate = gatesBefore(at) },
      get fallen() { return state.car.phase === 'fall' && course.pose(state.sample).z - state.car.z > offCourseDrop },
    }
  }
  const gatesBefore = (at: number) => course.gates.filter(gate => course.ahead(gate.sample) <= at).length

  /** Room for `size` cars to start from this point of the course, on the flat, with a clear run ahead of them? */
  function siteAt(at: number, size: number): GridSite | undefined {
    const sample = (course.finishSample + at + course.n) % course.n, pose = course.pose(sample)
    const usable = (x: number, y: number) => {
      const ground = world.support(x, y, pose.z)
      return ground && !ground.noRecover && ground.kind !== 'pothole' && Math.abs(ground.height - pose.z) < 6 &&
        Math.hypot(ground.gx, ground.gy) < .06 && !world.inZone(track.noRecover, x, y, pose.z)
    }
    for (let on = 0; on <= 12; on += 3) {
      const { x, y } = course.pose(sample + on)
      if (!usable(x, y)) return
    }
    const site = { ...pose, nextGate: gatesBefore((at + course.n) % course.n) }
    for (let i = 0; i < size; i++) {
      const { x, y, heading } = restartCar(site, i), car = garageCar(world, x, y, heading, pose.z), body = carBody(car)
      if (!usable(x, y) || Math.abs(car.z - pose.z) > 3 || course.locate(x, y, car.z, sample).score > course.halfWidth * .7) return
      if ([...world.solidsNear(x, y), ...props.filter(prop => !prop.fallen)].some(thing => boxOverlap(body, thing))) return
    }
    return site
  }

  return {
    start: startingSite,
    join(slot: number, site = startingSite, index = slot) {
      const driver = newDriver(slot, site, index)
      drivers.set(slot, driver)
      return driver
    },
    /** Where the next round of elimination starts: as near as there is room for everyone, and rather behind than ahead. */
    restartNear(progress: number, size: number): GridSite {
      const at = ((progress % course.n) + course.n) % course.n
      for (let off = 0; off < course.n / 4; off += 2) {
        const site = siteAt(at - off, size) ?? (off < 60 ? siteAt(at + off, size) : undefined)
        if (site) return site
      }
      return startingSite
    },
    stepElimination: (camera: SharedCamera & { outsideTicks: number[] }, slots: number[]) =>
      stepGarageElimination(camera, slots.map(slot => {
        const { car, progress, cut, fallen, forgive } = drivers.get(slot)!
        return { slot, car, progress, cut, fallen, forgive }
      }), world.support),
    leave: (slot: number) => drivers.delete(slot),
    driver: (slot: number) => drivers.get(slot)!,
    step(inputs: Array<{ slot: number; controls: Controls }>, recoverFalls = true) {
      const runs = inputs.map(({ slot }) => drivers.get(slot)!)
      steps++
      stepLooseProps(world, props)
      world.hits.length = 0
      for (const [i, { slot, controls }] of inputs.entries()) {
        runs[i].move(controls, recoverFalls)
        heard(slot)
      }
      const cars = runs.map(run => run.car)
      const standing = inputs.map(({ slot }, i) => ({ slot, car: cars[i] })).filter(({ car }) => present(car))
      for (const [i, a] of standing.entries()) {
        for (const b of standing.slice(i + 1)) {
          const { vx, vy } = a.car
          resolveCarContact(a.car, b.car)
          // Both feel the same knock. Cars leaning on each other hardly change speed.
          const knock = Math.hypot(a.car.vx - vx, a.car.vy - vy)
          if (knock > 25) for (const { slot } of [a, b]) note(slot, 'Car', knock)
        }
      }
      stepMachines(world, cars)
      const thrown = world.hits.find(hit => hit.car)?.car
      if (thrown) heard(inputs[cars.indexOf(thrown)].slot)
      const finishers: Array<{ slot: number; fraction: number }> = []
      for (const [i, { slot }] of inputs.entries()) {
        const fraction = runs[i].settle()
        runs[i].follow()
        heard(slot)
        if (fraction === undefined) continue
        finishers.push({ slot, fraction })
        if (recoverFalls && runs[i].laps === raceLaps) times.set(slot, (steps - 1 + fraction) * fixedStep)
      }
      return finishers
    },
    /** Is anything going on that a parked driver should still see? */
    get moving() {
      return world.blade.speed > 0 || world.water.clock < washerWarn || jetOn(world.water) || [...drivers.values()].some(({ car }) => !present(car)) ||
        props.some(p => !p.fallen && (p.vx || p.vy || p.vz || p.spin))
    },
    propChanges() {
      return props.flatMap((p, i): DeskPropChange[] => {
        if (p.fallen) return [[i]]
        const start = track.loose[i]
        if (p.x === start.x && p.y === start.y && p.z0 === start.z && p.heading === start.heading) return []
        return [[i, round(p.x), round(p.y), round(p.z0), round(p.heading)]]
      })
    },
    /** What the other tracks have no use for. Empties the list of hits, so call it once a snapshot. */
    garageState(): GarageState {
      const { blade, water } = world
      const heardNow = [...hits.values()]
      hits.clear()
      return {
        blade: [round(blade.angle), round(blade.speed)],
        water: [Number.isFinite(water.clock) ? round(water.clock) : null, water.fired, water.pressed],
        cars: [...drivers].map(([slot, { car: { lift, wreck } }]) => wreck
          ? [slot, round(lift), round(wreck.fade), round(wreck.towards), round(wreck.angle)] : [slot, round(lift), 1]),
        clock: round(steps * fixedStep),
        times: [...times].map(([slot, seconds]) => [slot, round(seconds)]),
        ...(heardNow.length && { hits: heardNow }),
      }
    },
  }
}
