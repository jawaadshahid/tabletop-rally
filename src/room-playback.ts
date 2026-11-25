import type { CarState } from './driving.ts'
import type { RoomSnapshot } from './room-protocol.ts'

const bufferMs = 75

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
  }
}

export class RoomPlayback {
  private snapshots: RoomSnapshot[] = []
  private time = 0

  push(snapshot: RoomSnapshot) {
    const latest = this.snapshots.at(-1)
    if (!latest || latest.round !== snapshot.round) {
      this.snapshots = [snapshot]
      this.time = snapshot.time - bufferMs
      return
    }
    this.snapshots.push(snapshot)
    if (this.snapshots.length > 12) this.snapshots.shift()
  }

  frame(delta: number, localSlot: number) {
    const latest = this.snapshots.at(-1)
    if (!latest) return
    const holding = this.time === latest.time
    const delay = latest.time - this.time
    const rate = Math.max(0.85, Math.min(1.15, 1 + (delay - bufferMs) / 300))
    this.time = Math.min(latest.time, Math.max(latest.time - 250, this.time) + Math.min(delta, 50) * rate)
    while (this.snapshots.length > 1 && this.snapshots[1].time <= this.time) this.snapshots.shift()
    const [from, to] = this.snapshots
    const progress = to ? Math.max(0, (this.time - from.time) / (to.time - from.time)) : 0
    const carFor = (remote: boolean) => {
      const player = from.players.find(({ slot }) => (slot !== localSlot) === remote)
      const next = player && to?.players.find(({ slot }) => slot === player.slot)
      return player && (next ? interpolateCar(player.car, next.car, progress) : player.car)
    }
    const camera = from.race.camera
    const nextCamera = to?.race.camera
    return {
      holding,
      appliedSteeringProbe: from.players.find(({ slot }) => slot === localSlot)?.appliedSteeringProbe,
      car: carFor(false),
      remote: carFor(true),
      camera: camera && nextCamera ? {
        x: lerp(camera.x, nextCamera.x, progress),
        y: lerp(camera.y, nextCamera.y, progress),
      } : camera,
    }
  }

  clear() {
    this.snapshots = []
  }
}
