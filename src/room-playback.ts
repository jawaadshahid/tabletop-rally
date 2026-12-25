import { SnapshotTimeline } from './snapshot-timeline.ts'
import type { CarState } from './driving.ts'
import { isDriverOut } from './room-protocol.ts'
import type { DeskCarMotion, RoomSnapshot } from './room-protocol.ts'

function lerp(a: number, b: number, progress: number) {
  return a + (b - a) * progress
}

function interpolateCar(from: CarState, to: CarState, progress: number): CarState {
  // Practice resets can jump farther than a car can drive between snapshots.
  if (Math.hypot(to.x - from.x, to.y - from.y) > 60) return from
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

export class RoomPlayback {
  private timeline: SnapshotTimeline<RoomSnapshot>

  constructor(responsive = false) {
    this.timeline = new SnapshotTimeline<RoomSnapshot>(responsive)
  }

  push(snapshot: RoomSnapshot, arrival = performance.now()) {
    this.timeline.push(snapshot, arrival)
  }

  frame(delta: number, localSlot: number) {
    const frame = this.timeline.frame(delta)
    if (!frame) return
    const { from, to, progress, holding, bufferTargetMs } = frame
    const cars: Array<CarState | undefined> = []
    const deskCars: Array<DeskCarMotion | undefined> = []
    for (const player of from.players) {
      const next = to?.players.find(({ slot }) => slot === player.slot)
      const smooth = next && player.desk?.recovery === next.desk?.recovery
      cars[player.slot] = smooth ? interpolateCar(player.car, next.car, progress) : player.car
      const motion = player.desk
      if (motion && !isDriverOut(from.race, player.slot)) {
        deskCars[player.slot] = smooth && next.desk ? { ...motion,
          pitch: lerp(motion.pitch, next.desk.pitch, progress),
          roll: lerp(motion.roll, next.desk.roll, progress),
        } : motion
      }
    }
    const camera = from.race.camera
    const nextCamera = to?.race.camera
    return {
      rate: frame.rate,
      holding,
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
    this.timeline.clear()
  }
}
