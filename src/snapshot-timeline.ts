const baseBufferMs = 75
const maxBufferMs = 150
const lateGapMs = 20
const repeatWindowMs = 2000
const recoveryWaitMs = 3000
const recoveryPerSecondMs = 10
const maxBacklogMs = 500
const fastCatchUpAfterMs = 250

type TimedSnapshot = { time: number; round: number; idle?: boolean }

export class SnapshotTimeline<Snapshot extends TimedSnapshot> {
  private snapshots: Snapshot[] = []
  private time = 0
  private bufferMs: number
  private responsive: boolean
  private lastHold = -Infinity
  private smoothedRate = 1
  private protectionUntil = -Infinity

  constructor(responsive = false) {
    this.responsive = responsive
    this.bufferMs = responsive ? 50 : baseBufferMs
  }

  private adapt(excess: number, elapsed: number, arrival: number) {
    // One isolated spike is expensive to chase. Raise the target after actual
    // starvation or repeated jitter, then release the extra delay gradually.
    const stalled = this.time === this.snapshots.at(-1)?.time
    const repeated = excess > lateGapMs && arrival - this.lastLateArrival <= repeatWindowMs
    if (excess > lateGapMs) this.lastLateArrival = arrival
    // Keep the normal 50–100 ms range. Repeated gaps that exhaust playback
    // may borrow the original safety ceiling until the connection settles.
    if (repeated && excess > 75 && (stalled || arrival < this.protectionUntil)) {
      this.protectionUntil = arrival + 3000
    }
    if (stalled || repeated) {
      const need = Math.min(arrival < this.protectionUntil ? 150 : 100, Math.max(stalled ? this.bufferMs + 12 : 50, excess + 22))
      if (need > this.bufferMs || stalled) this.lastHold = arrival
      this.bufferMs = Math.max(this.bufferMs, Math.min(this.bufferMs + 15, need))
    }
    if (arrival - this.lastHold > 1500) this.bufferMs = Math.max(50, this.bufferMs - elapsed * .008)
  }
  private lastArrival: number | undefined
  private lastLateArrival = -Infinity

  push(snapshot: Snapshot, arrival = performance.now()) {
    const latest = this.snapshots.at(-1)
    if (latest && !snapshot.idle && this.lastArrival !== undefined) {
      const serverGap = snapshot.time - latest.time
      const arrivalGap = arrival - this.lastArrival
      if (this.responsive) {
        if (latest.round === snapshot.round) this.adapt(arrivalGap - serverGap, arrivalGap, arrival)
      } else if (arrivalGap - serverGap > lateGapMs) {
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
      this.smoothedRate = 1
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
    let rate = Math.max(0.85, Math.min(1.15, 1 + (delay - this.bufferMs) / 300) + extraRate)
    if (this.responsive) {
      // Filter the packet cadence out of speed corrections. Retain fast catch-up after a stall.
      const target = Math.max(.94, Math.min(1.06, 1 + (delay - this.bufferMs) / 400))
      this.smoothedRate += (target - this.smoothedRate) * (1 - Math.exp(-delta / 90))
      if (delay < this.bufferMs + 100) rate = this.smoothedRate
    }
    this.time = Math.min(latest.time, start + Math.min(delta, 50) * rate)
    while (this.snapshots.length > 1 && this.snapshots[1].time <= this.time) this.snapshots.shift()
    const [from, to] = this.snapshots
    const progress = to ? Math.max(0, (this.time - from.time) / (to.time - from.time)) : 0
    return { from, to, progress, holding, rate, bufferTargetMs: this.bufferMs }
  }

  clear() {
    this.snapshots = []
    this.lastHold = -Infinity
    this.protectionUntil = -Infinity
    this.smoothedRate = 1
    this.bufferMs = this.responsive ? 50 : baseBufferMs
    this.lastArrival = undefined
    this.lastLateArrival = -Infinity
  }
}
