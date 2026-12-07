import { carOverlap } from '../src/car-bounds.ts'
import { circuit, createDeskProps, deskDriver, looseDeskProps, soloCar, stepLooseProps } from '../src/desk-drop-solo-physics.ts'
import type { Controls } from '../src/driving.ts'
import type { DeskPropChange } from '../src/room-protocol.ts'
import { resolveCarContact } from './car-contact.ts'
import { restartCar } from './laps.ts'

const present = (car: ReturnType<typeof soloCar>) => car.phase !== 'crashed'

export function deskRace() {
  const props = createDeskProps()
  const drivers = new Map<number, ReturnType<typeof deskDriver>>()
  function join(slot: number) {
    const grid = restartCar({ ...circuit.start, nextGate: 0 }, slot)
    const driver = deskDriver(soloCar(grid.x, grid.y, grid.heading), props, candidate =>
      [...drivers].some(([other, run]) => other !== slot && present(run.car) &&
        Math.abs(run.car.z - candidate.z) <= 15 && !!carOverlap(candidate, run.car)))
    drivers.set(slot, driver)
    return driver
  }
  return {
    join,
    leave: (slot: number) => drivers.delete(slot),
    driver: (slot: number) => drivers.get(slot)!,
    step(inputs: Array<{ slot: number; controls: Controls }>) {
      stepLooseProps(props)
      const finishers: Array<{ slot: number; fraction: number }> = []
      for (const { slot, controls } of inputs) {
        const fraction = drivers.get(slot)!.tick(controls)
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
