import { SnapshotTimeline } from './snapshot-timeline.ts'
import type { CarState } from './driving.ts'
import { isDriverOut, raceLaps } from './room-protocol.ts'
import type { DeskCarMotion, PlayerState, RoomSnapshot } from './room-protocol.ts'

function lerp(a: number, b: number, progress: number) {
  return a + (b - a) * progress
}

function interpolateCar(from: CarState, to: CarState, progress: number): CarState {
  // Practice resets can jump farther than a car can drive, or fly on its jets, between snapshots.
  if (Math.hypot(to.x - from.x, to.y - from.y) > 110) return from
  const angle = to.heading - from.heading
  return {
    x: lerp(from.x, to.x, progress),
    y: lerp(from.y, to.y, progress),
    heading: from.heading + Math.atan2(Math.sin(angle), Math.cos(angle)) * progress,
    vx: lerp(from.vx, to.vx, progress),
    vy: lerp(from.vy, to.vy, progress),
    ...(from.z !== undefined && to.z !== undefined && {z:lerp(from.z,to.z,progress)}),
  }
}

// Ease the last confirmed ground velocity to zero over 40 ms. Never
// extrapolate the simulation clock, input acknowledgements or shared camera.
function coast(previous: RoomSnapshot, from: RoomSnapshot, player: PlayerState, heldMs: number) {
  const { race } = from
  const gap = from.time - previous.time
  if (gap < 40 || gap > 60 || race.mode !== 'laps' || race.camera ||
      (race.phase !== 'practice' && race.phase !== 'racing') ||
      previous.race.phase !== race.phase || previous.race.setup.track !== race.setup.track ||
      player.reconnecting || player.laps >= raceLaps || player.desk?.phase !== 'surface' ||
      player.desk.slide || player.desk.missed || from.garage?.skipped?.[player.slot]) return
  const prior = previous.players.find(p => p.slot === player.slot)
  if (!prior || prior.reconnecting || prior.desk?.phase !== 'surface' || prior.desk.slide ||
      prior.desk.recovery !== player.desk.recovery) return
  const { car } = player
  const last = prior.car
  const speed = Math.hypot(car.vx, car.vy)
  if (speed < 20 || Math.abs(car.heading - last.heading) > .1 ||
      Math.abs((car.z ?? 0) - (last.z ?? 0)) > 1 ||
      Math.hypot(car.vx - last.vx, car.vy - last.vy) > speed * .2 ||
      Math.hypot(car.x - last.x - car.vx * gap / 1000, car.y - last.y - car.vy * gap / 1000) > 2 ||
      from.players.some(p => p !== player && Math.hypot(p.car.x - car.x, p.car.y - car.y) < 64)) return
  const t = Math.min(heldMs / 40, 1)
  const seconds = t * (2 - t) * Math.min(.02, 5 / speed)
  return { ...car, x: car.x + car.vx * seconds, y: car.y + car.vy * seconds }
}

export class RoomPlayback {
  private coastSource?: RoomSnapshot
  private coastMs = 0
  private timeline = new SnapshotTimeline<RoomSnapshot>()

  push(snapshot: RoomSnapshot, arrival = performance.now()) {
    this.timeline.push(snapshot, arrival)
  }

  frame(delta: number, localSlot: number, now = performance.now()) {
    const frame = this.timeline.frame(delta, now)
    if (!frame) return
    const { from, to, progress, holding, bufferTargetMs } = frame
    if (this.coastSource !== from) {
      this.coastSource = from
      this.coastMs = 0
    }
    if (holding) this.coastMs = frame.heldMs
    let coasting = false
    const cars: Array<CarState | undefined> = []
    const deskCars: Array<DeskCarMotion | undefined> = []
    for (const player of from.players) {
      const next = to?.players.find(({ slot }) => slot === player.slot)
      const smooth = next && player.desk?.recovery === next.desk?.recovery
      // Resume interpolation from the last displayed position. Discard the
      // offset at discontinuities, and never modify a server snapshot.
      const projected = this.coastMs && frame.previous && (!next || smooth)
        ? coast(frame.previous, from, player, this.coastMs) : undefined
      const start = projected ?? player.car
      if (projected && holding && frame.heldMs - delta < 40) coasting = true
      cars[player.slot] = smooth ? interpolateCar(start, next.car, progress) : start
      const motion = player.desk
      if (motion && !isDriverOut(from.race, player.slot)) {
        deskCars[player.slot] = smooth && next.desk ? { ...motion,
          pitch: lerp(motion.pitch, next.desk.pitch, progress),
          roll: motion.roll + Math.atan2(Math.sin(next.desk.roll - motion.roll), Math.cos(next.desk.roll - motion.roll)) * progress,
        } : motion
      }
    }
    const camera = from.race.camera
    const nextCamera = to?.race.camera
    return {
      ...(from.loft && { loft: { state: from.loft, race: from.race, players: from.players, round: from.round,
        time: to?.loft ? lerp(from.loft.time,to.loft.time,progress) : from.loft.time } }),
      holding, coasting, unstable: frame.unstable,
      bufferTargetMs,
      appliedSteeringProbe: from.players.find(({ slot }) => slot === localSlot)?.appliedSteeringProbe,
      cars,
      desk: from.deskProps && { models: from.players.map(p => [p.slot, p.model ?? 0] as const), garage: from.garage, nextGarage: to?.garage, cars: deskCars, props: from.deskProps, nextProps: to?.deskProps, progress, round: from.round },
      camera: camera && nextCamera ? {
        ...(camera.boundary && { boundary: camera.boundary }),
        x: lerp(camera.x, nextCamera.x, progress),
        y: lerp(camera.y, nextCamera.y, progress),
        ...(camera.z !== undefined && nextCamera.z !== undefined && { z: lerp(camera.z, nextCamera.z, progress) }),
      } : camera,
    }
  }

  clear() {
    this.coastSource = undefined
    this.timeline.clear()
  }
}
