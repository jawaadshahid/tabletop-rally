import type { CarState } from './driving.ts'
import type { RoomSnapshot } from './room-protocol.ts'

const baseBufferMs = 75
const maxBufferMs = 150
const lateGapMs = 20
const repeatWindowMs = 2000
const recoveryWaitMs = 3000
const recoveryPerSecondMs = 10
const maxBacklogMs = 500
const fastCatchUpAfterMs = 250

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

  private bufferMs = baseBufferMs
  private lastArrival: number | undefined
  private lastLateArrival = -Infinity

  push(snapshot: RoomSnapshot, arrival = performance.now()) {
    const latest = this.snapshots.at(-1)
    if (latest && !snapshot.idle && this.lastArrival !== undefined) {
      const serverGap = snapshot.time - latest.time
      const arrivalGap = arrival - this.lastArrival
      if (arrivalGap - serverGap > lateGapMs) {
        if (arrival - this.lastLateArrival <= repeatWindowMs) {
          this.bufferMs = Math.min(maxBufferMs, this.bufferMs + 25)
        }
        this.lastLateArrival = arrival
      } else {
        const recoveryTime = Math.max(0, arrival - Math.max(this.lastArrival, this.lastLateArrival + recoveryWaitMs))
        this.bufferMs = Math.max(baseBufferMs, this.bufferMs - recoveryTime * recoveryPerSecondMs / 1000)
      }
    }
    this.lastArrival = snapshot.idle ? undefined : arrival
    if (!latest || latest.round !== snapshot.round || snapshot.idle || latest.idle) {
      this.snapshots = [snapshot]
      this.time = snapshot.idle ? snapshot.time : snapshot.time - this.bufferMs
      return
    }
    this.snapshots.push(snapshot)
    if (this.snapshots.length > 12) this.snapshots.shift()
  }

  frame(delta: number, localSlot: number) {
    const latest = this.snapshots.at(-1)
    if (!latest) return
    const holding = !latest.idle && this.time === latest.time
    // Play through short backlogs and limit how far behind the live race we can stay.
    const start = Math.max(latest.time - maxBacklogMs, this.time)
    const delay = latest.time - start
    const extraRate = Math.max(0, delay - fastCatchUpAfterMs) / 1000
    const rate = Math.max(0.85, Math.min(1.15, 1 + (delay - this.bufferMs) / 300) + extraRate)
    this.time = Math.min(latest.time, start + Math.min(delta, 50) * rate)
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
      bufferTargetMs: this.bufferMs,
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
    this.bufferMs = baseBufferMs
    this.lastArrival = undefined
    this.lastLateArrival = -Infinity
  }
}
