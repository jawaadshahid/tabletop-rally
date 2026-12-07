import { carOverlap } from '../src/car-bounds.ts'
import { circuit, createDeskProps, deskDriver, deskGridClear, looseDeskProps, soloCar, soloSurface, stepLooseProps } from '../src/desk-drop-solo-physics.ts'
import type { Controls } from '../src/driving.ts'
import type { DeskPropChange } from '../src/room-protocol.ts'
import { resolveCarContact } from './car-contact.ts'
import { restartCar } from './laps.ts'

const present = (car: ReturnType<typeof soloCar>) => car.phase !== 'crashed'
const startingSite = { ...circuit.start, nextGate: 0 }
type Site = typeof startingSite

export function deskRace() {
  const props = createDeskProps()
  const drivers = new Map<number, ReturnType<typeof deskDriver>>()
  function gridCar(site: Site, index: number) {
    const grid = restartCar(site, index)
    return soloCar(grid.x, grid.y, grid.heading)
  }
  function join(slot: number, site = startingSite, index = slot) {
    const car = gridCar(site, index)
    const driver = deskDriver(car, props, candidate =>
      [...drivers].some(([other, run]) => other !== slot && present(run.car) &&
        Math.abs(run.car.z - candidate.z) <= 15 && !!carOverlap(candidate, run.car)), site.nextGate)
    drivers.set(slot, driver)
    return driver
  }
  return {
    join,
    restartNear(anchor: { x: number; y: number; z: number }, size: number) {
      const gates = [...circuit.gateSamples, circuit.finishSample]
      const length = circuit.points.length
      const nearby: Array<{ site: Site; distance: number }> = []
      for (let sample = .125; sample < length; sample += .25) {
        const pose = circuit.pose(sample)
        const surface = soloSurface(pose.x, pose.y)
        if (surface?.kind !== 'desk') continue
        const forward = (gate: number) => (gate - sample + length) % length
        const nextGate = gates.reduce((best, gate, i) => forward(gate) < forward(gates[best]) ? i : best, 0)
        const site = { ...pose, nextGate }
        const previous = circuit.pose(gates.at(nextGate - 1)!)
        const distance = Math.hypot(pose.x - anchor.x, pose.y - anchor.y, (surface.height - anchor.z) * 3)
        const next = circuit.pose(gates[nextGate])
        const along = (car: typeof pose, gate: typeof pose) =>
          (car.x - gate.x) * Math.cos(gate.heading) + (car.y - gate.y) * Math.sin(gate.heading)
        const grid = Array.from({ length: size }, (_, i) => gridCar(site, i))
        if (!grid.every(car => along(car, next) < -15 && along(car, previous) > 15)) continue
        nearby.push({ site, distance })
      }
      nearby.sort((a, b) => a.distance - b.distance)
      return nearby.find(({ site }) => Array.from({ length: size }, (_, i) => gridCar(site, i))
        .every(car => deskGridClear(car, props)))?.site ?? startingSite
    },
    leave: (slot: number) => drivers.delete(slot),
    driver: (slot: number) => drivers.get(slot)!,
    step(inputs: Array<{ slot: number; controls: Controls }>, recoverFalls = true) {
      stepLooseProps(props)
      const finishers: Array<{ slot: number; fraction: number }> = []
      for (const { slot, controls } of inputs) {
        const fraction = drivers.get(slot)!.tick(controls, recoverFalls)
        if (fraction !== undefined) finishers.push({ slot, fraction })
      }
      const cars = inputs.map(({ slot }) => drivers.get(slot)!.car).filter(present)
      for (let a = 0; a < cars.length; a++) {
        for (let b = a + 1; b < cars.length; b++) resolveCarContact(cars[a], cars[b], circuit)
      }
      return finishers
    },
    get moving() { return props.some(p => !p.fallen && (p.vx || p.vy || p.vz)) },
    propChanges() {
      return props.flatMap((p, i): DeskPropChange[] => {
        if (p.fallen) return [[i]]
        const start = looseDeskProps[i]
        if (p.x === start.x && p.y === start.y && p.height === start.height) return []
        return [[i, p.x, p.y, p.height]]
      })
    },
  }
}
