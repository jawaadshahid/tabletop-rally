const baseBufferMs = 75
const maxBufferMs = 150
const lateGapMs = 20
// Leave room for the snapshot cadence and frame alignment at 20 Hz.
const jitterMarginMs = 35
const repeatWindowMs = 2000
const recoveryWaitMs = 3000
const recoveryPerSecondMs = 10
const maxBacklogMs = 500
const fastCatchUpAfterMs = 250

type TimedSnapshot = { time: number; round: number; idle?: boolean }

export class SnapshotTimeline<Snapshot extends TimedSnapshot> {
  private snapshots: Snapshot[] = []
  private time = 0
  private bufferMs = baseBufferMs
  private lastArrival: number | undefined
  private lateRunMs = 0
  private lastLateArrival = -Infinity

  push(snapshot: Snapshot, arrival = performance.now()) {
    const latest = this.snapshots.at(-1)
    if (latest && !snapshot.idle && this.lastArrival !== undefined) {
      const serverGap = snapshot.time - latest.time
      const arrivalGap = arrival - this.lastArrival
      const excess = arrivalGap - serverGap
      // Consecutive delays stack. An early catch-up packet pays that debt back.
      // A recurring small spike should neither ratchet the buffer up nor pin it high.
      this.lateRunMs = excess > lateGapMs ? this.lateRunMs + excess : 0
      const needed = this.lateRunMs + jitterMarginMs
      if (needed >= this.bufferMs) {
        if (arrival - this.lastLateArrival <= repeatWindowMs) {
          this.bufferMs = Math.min(maxBufferMs, this.bufferMs + 25, needed)
        }
        this.lastLateArrival = arrival
      } else {
        const recoveryTime = Math.max(0, arrival - Math.max(this.lastArrival, this.lastLateArrival + recoveryWaitMs))
        this.bufferMs = Math.max(baseBufferMs, this.bufferMs - recoveryTime * recoveryPerSecondMs / 1000)
      }
    }
    if (snapshot.idle) this.lateRunMs = 0
    this.lastArrival = snapshot.idle ? undefined : arrival
    if (!latest || latest.round !== snapshot.round || snapshot.idle || latest.idle) {
      this.snapshots = [snapshot]
      this.time = snapshot.idle ? snapshot.time : snapshot.time - this.bufferMs
      return
    }
    this.snapshots.push(snapshot)
    if (this.snapshots.length > 12) this.snapshots.shift()
  }

  frame(delta: number) {
    const latest = this.snapshots.at(-1)
    if (!latest) return
    const holding = !latest.idle && this.time === latest.time
    // Keep one clock as packets arrive. Brief bursts change playback rate, never direction.
    const start = Math.max(latest.time - maxBacklogMs, this.time)
    const delay = latest.time - start
    const extraRate = Math.max(0, delay - fastCatchUpAfterMs) / 1000
    const rate = Math.max(0.85, Math.min(1.15, 1 + (delay - this.bufferMs) / 300) + extraRate)
    this.time = Math.min(latest.time, start + Math.min(delta, 50) * rate)
    while (this.snapshots.length > 1 && this.snapshots[1].time <= this.time) this.snapshots.shift()
    const [from, to] = this.snapshots
    const progress = to ? Math.max(0, (this.time - from.time) / (to.time - from.time)) : 0
    return { from, to, progress, holding, bufferTargetMs: this.bufferMs }
  }

  clear() {
    this.snapshots = []
    this.bufferMs = baseBufferMs
    this.lateRunMs = 0
    this.lastArrival = undefined
    this.lastLateArrival = -Infinity
  }
}
