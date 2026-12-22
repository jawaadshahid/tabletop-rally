// A garage shared with other drivers. The server moves the cars; this plays its reports back smoothly.
import type { Controls } from '../driving.ts'
import { OnlineRoom } from '../online-room.ts'
import type { RoomUpdate } from '../online-room.ts'
import type { GarageState, RaceSetupCommand } from '../room-protocol.ts'
import { garageCourse, garageWorld } from './garage-physics.ts'
import type { GarageTrack } from './garage-physics.ts'
import type { GarageCarPose, GarageLighting, GarageLoosePose } from './garage-render.ts'

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const turn = (from: number, to: number, t: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t

export type RoomCar = GarageCarPose & { vx: number; vy: number; rearSlip?: number }

export function garageRoom(track: GarageTrack, code: string, name: string, report: (update: RoomUpdate) => void) {
  const world = garageWorld(track), course = garageCourse(track)
  let latest: RoomUpdate = {}
  const online = new OnlineRoom(code, name, update => {
    latest = update
    report(update)
  }, undefined, 'garage')
  let heard: GarageState | undefined
  let sample = 0, recovery = -1, round = -1

  /** The garage as it was a moment ago, or nothing until the server has answered. */
  function frame(delta: number) {
    const { slot } = latest
    const now = online.frame(delta)
    if (!now?.desk || !now.garage || slot === undefined) return
    const { desk, garage, nextGarage } = now, t = desk.progress
    const cars = now.cars.map((car, i): RoomCar | undefined => {
      const motion = desk.cars[i]
      if (!car || car.z === undefined || !motion) return
      const row = garage.cars.find(([driver]) => driver === i), next = nextGarage?.cars.find(([driver]) => driver === i) ?? row
      const fade = row && next ? next[2] > row[2] ? row[2] : lerp(row[2], next[2], t) : 1
      const { recovery: _, missed: __, ...pose } = motion
      return { ...car, z: car.z, ...pose, rearSlip: motion.slide, lift: row && next ? lerp(row[1], next[1], t) : 0,
        ...(motion.phase === 'crashed' && { wreck: { fade } }) }
    })
    const changes = new Map(desk.props.map(row => [row[0], row])), upcoming = new Map(desk.nextProps?.map(row => [row[0], row]))
    const props = track.loose.map(({ name, x, y, z, heading }, id): GarageLoosePose => {
      const row = changes.get(id), next = upcoming.get(id)
      if (row?.length === 1) return { name, x, y, z0: z, heading, fallen: true }
      const from = [row?.[1] ?? x, row?.[2] ?? y, row?.[3] ?? z, row?.[4] ?? heading]
      const to = next && next.length > 1 ? [next[1] ?? x, next[2] ?? y, next[3] ?? z, next[4] ?? heading] : from
      return { name, x: lerp(from[0], to[0], t), y: lerp(from[1], to[1], t), z0: lerp(from[2], to[2], t), heading: turn(from[3], to[3], t), fallen: false }
    })
    // The blade only ever turns one way.
    const angle = garage.blade[0], swing = nextGarage ? (nextGarage.blade[0] - angle + 2 * Math.PI) % (2 * Math.PI) : 0
    world.blade.angle = angle + swing * t
    world.blade.speed = garage.blade[1]
    const clock = garage.water[0], later = nextGarage?.water[0]
    world.water.clock = clock === null ? Infinity : later != null && later > clock ? lerp(clock, later, t) : clock
    world.water.fired = garage.water[1]
    world.water.pressed = garage.water[2]
    if (heard !== garage) {
      heard = garage
      for (const [driver, name, speed] of garage.hits ?? []) if (driver === slot) world.hits.push({ name, speed })
    }
    const local = cars[slot], player = latest.snapshot?.players.find(each => each.slot === slot)
    if (!local || !player) return
    const back = desk.cars[slot]?.recovery ?? 0
    const spot = course.locate(local.x, local.y, local.z, back === recovery && desk.round === round ? sample : undefined)
    sample = spot.sample
    recovery = back
    round = desk.round
    const scene: GarageLighting = { sample, shade: world.inZone(track.shade, local.x, local.y, local.z)?.level ?? 1,
      overhead: !!world.inZone(track.overhead, local.x, local.y, local.z), blade: world.blade, water: world.water }
    return { slot, local, cars, props, scene, charge: player.car.charge ?? 1, missed: desk.cars[slot]?.missed, laps: player.laps, round,
      lost: (local.phase === 'surface' || local.phase === 'landed') && spot.score > course.halfWidth * 2.2,
      clock: nextGarage && nextGarage.clock > garage.clock ? lerp(garage.clock, nextGarage.clock, t) : garage.clock }
  }
  return {
    world, frame,
    drive: (controls: Controls, recover = false) => online.sendControls(controls, recover),
    leave: () => online.leave(),
    rename: (next: string) => online.setName(next),
    /** Ready up, start, and so on. The server ignores it if the lobby has changed since we last heard. */
    race(command: RaceSetupCommand) {
      const setup = latest.snapshot?.race.setup
      if (setup) online.updateRaceSetup(setup.revision, command)
    },
  }
}
