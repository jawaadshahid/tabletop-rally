// Where everything is at the moment a picture is drawn. The game moves in steps of 1/120 s and a picture usually covers two of
// them, but now and then one or three: drawn as it stands, a fast car hops back and forth by a step while the floor glides by.
import { between } from './gym.ts'
import type { garageSession } from './garage-physics.ts'

type Session = Pick<ReturnType<typeof garageSession>, 'state' | 'props' | 'world'>

const mix = (from: number, to: number, part: number) => from + (to - from) * part
const turn = (from: number, to: number, part: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * part

function moment({ state, props, world }: Session) {
  const { x, y, z, heading, pitch, roll, lift, wreck } = state.car
  return {
    car: { x, y, z, heading, pitch, roll, lift }, wreck: wreck && { towards: wreck.towards, angle: wreck.angle, fade: wreck.fade }, recoveries: state.recoveries,
    props: props.map(({ x, y, z0, heading, fallen }) => ({ x, y, z0, heading, fallen })),
    blade: world.blade?.angle, water: world.water?.clock, gym: world.gymClock,
  }
}

type Lean = [towards: number, angle: number]
/** A wreck in a room, part of the way from one report to the next. */
export const wreckBetween = (from: Lean | undefined, to: Lean | undefined, fade: number, nextFade: number | undefined, part: number) => from && {
  towards: to ? turn(from[0], to[0], part) : from[0], angle: to ? mix(from[1], to[1], part) : from[1], fade: to && nextFade !== undefined ? mix(fade, nextFade, part) : fade }

/** Call `note` before every step. `at` gives the last step as far as `part` (0 to 1) of the way through; the game itself is left alone. */
export function inBetween(session: Session) {
  let was = moment(session)
  return {
    note() { was = moment(session) },
    car(part: number) {
      const { car, recoveries } = session.state
      // Put back on the course: it did not drive there.
      if (recoveries !== was.recoveries) return { ...car }
      const from = was.car, wreck = car.wreck && was.wreck
        ? { ...car.wreck, towards: turn(was.wreck.towards, car.wreck.towards, part), angle: mix(was.wreck.angle, car.wreck.angle, part), fade: mix(was.wreck.fade, car.wreck.fade, part) } : car.wreck
      return { ...car, wreck, x: mix(from.x, car.x, part), y: mix(from.y, car.y, part), z: mix(from.z, car.z, part), lift: mix(from.lift, car.lift, part),
        heading: turn(from.heading, car.heading, part), pitch: turn(from.pitch, car.pitch, part), roll: turn(from.roll, car.roll, part) }
    },
    props(part: number) {
      return session.props.map((prop, i) => {
        const from = was.props[i]
        return from.fallen || prop.fallen ? prop : { ...prop, x: mix(from.x, prop.x, part), y: mix(from.y, prop.y, part),
          z0: mix(from.z0, prop.z0, part), heading: turn(from.heading, prop.heading, part) }
      })
    },
    hazards(part: number) {
      const { blade, water, gymClock } = session.world
      return {
        blade: blade && { ...blade, angle: turn(was.blade ?? blade.angle, blade.angle, part) },
        // Set off again, its clock starts from nought.
        water: water && { ...water, clock: was.water !== undefined && was.water < water.clock ? mix(was.water, water.clock, part) : water.clock },
        gym: gymClock === undefined ? undefined : between(was.gym ?? gymClock, gymClock, part),
      }
    },
  }
}
