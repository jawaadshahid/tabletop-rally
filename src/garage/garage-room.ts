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

export function garageRoom(track: GarageTrack, code: string, name: string, pick: string | undefined, report: (update: RoomUpdate) => void) {
  const world = garageWorld(track), course = garageCourse(track)
  let latest: RoomUpdate = {}
  const online = new OnlineRoom(code, name, update => {
    latest = update
    report(update)
  }, undefined, 'garage', true)
  if (pick) online.pickCar(pick)
  let heard: GarageState | undefined
  // Where each car is on the course, to look for it near there in the next frame.
  const spots: ({ sample: number; recovery: number } | undefined)[] = []
  let round = -1

  /** The garage as it was a moment ago, or nothing until the server has answered. Light and sound are as they are for the car in
   *  view: one's own, or `eyes`, the driver being watched. */
  function frame(delta: number, eyes?: number) {
    const { slot } = latest
    const now = online.frame(delta)
    if (!now?.desk || !now.garage || slot === undefined) return
    const { desk, garage, nextGarage } = now, t = desk.progress
    const cars = now.cars.map((car, i): RoomCar | undefined => {
      const motion = desk.cars[i]
      if (!car || car.z === undefined || !motion) return
      const row = garage.cars.find(([driver]) => driver === i), next = nextGarage?.cars.find(([driver]) => driver === i) ?? row
      const fade = row && next ? next[2] > row[2] ? row[2] : lerp(row[2], next[2], t) : 1
      const angle = row?.[4] ?? 0, over = next?.[4] === undefined ? angle : lerp(angle, next[4], t)
      const { recovery: _, missed: __, ...pose } = motion
      return { ...car, z: car.z, ...pose, rearSlip: motion.slide, lift: row && next ? lerp(row[1], next[1], t) : 0,
        ...(motion.phase === 'crashed' && { wreck: { fade, towards: row?.[3] ?? 0, angle: over } }) }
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
    // In elimination a driver who is out has no car until the next round: then it is whoever is left.
    const seat = eyes !== undefined && cars[eyes] ? eyes : cars[slot] ? slot : cars.findIndex(Boolean)
    // What the others run into, where they are. Two cars that touch both report it: that is one sound.
    const knocks: { name: string; speed: number; x: number; y: number }[] = []
    if (heard !== garage) {
      heard = garage
      const hits = garage.hits ?? [], bumped = hits.some(([driver, name]) => driver === seat && name === 'Car')
      for (const [driver, name, speed] of hits) {
        const car = cars[driver]
        if (driver === seat) world.hits.push({ name, speed })
        else if (car && !(bumped && name === 'Car')) knocks.push({ name, speed, x: car.x, y: car.y })
      }
    }
    const inView = cars[seat], local = cars[slot] ?? inView, player = latest.snapshot?.players.find(each => each.slot === slot)
    if (!local || !inView || !player) return
    if (round !== desk.round) spots.length = 0
    round = desk.round
    const found = cars.map((car, i) => {
      if (!car) return
      const recovery = desk.cars[i]?.recovery ?? 0, before = spots[i]
      const spot = course.locate(car.x, car.y, car.z, before?.recovery === recovery ? before.sample : undefined)
      spots[i] = { sample: spot.sample, recovery }
      return spot
    })
    const spot = found[slot], { sample } = found[seat]!
    const scene: GarageLighting = { sample, samples: found.map(each => each?.sample ?? 0), shade: world.inZone(track.shade, inView.x, inView.y, inView.z)?.level ?? 1,
      // In a shared view, any car beneath the bench has to be seen.
      overhead: (now.camera ? cars.filter(car => car && Math.hypot(car.x - inView.x, car.y - inView.y) < 800) : [inView])
        .some(car => world.inZone(track.overhead, car!.x, car!.y, car!.z)), blade: world.blade, water: world.water }
    return { slot, local, seat, inView, camera: now.camera, cars, knocks, props, scene, charge: player.car.charge ?? 1, missed: desk.cars[slot]?.missed, laps: player.laps, round,
      lost: (local.phase === 'surface' || local.phase === 'landed') && !!spot && spot.score > course.halfWidth * 2.2,
      clock: nextGarage && nextGarage.clock > garage.clock ? lerp(garage.clock, nextGarage.clock, t) : garage.clock }
  }
  return {
    world, frame,
    drive: (controls: Controls, recover = false) => online.sendControls(controls, recover),
    leave: () => online.leave(),
    pick: (car: string) => online.pickCar(car),
    rename: (next: string) => online.setName(next),
    /** Ready up, start, and so on. The server ignores it if the lobby has changed since we last heard. */
    race(command: RaceSetupCommand) {
      const setup = latest.snapshot?.race.setup
      if (setup) online.updateRaceSetup(setup.revision, command)
    },
  }
}
