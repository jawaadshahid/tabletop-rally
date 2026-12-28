const baseBufferMs = 75
const maxBufferMs = 150
const steadyBufferMs = 60
const lateGapMs = 25
const repeatWindowMs = 2000
const recoveryWaitMs = 3000
const recoveryPerSecondMs = 10
const maxBacklogMs = 500
const fastCatchUpAfterMs = 250
// Updates are 25 ms old on average. Counting from a little more leaves room for one that comes 40 ms late.
const updateAgeMs = 40
// With less than this left to play, ease off so as not to run out.
const nearlyOutMs = 20
// Two gaps this much longer than they should be, up to this far apart, are a connection that keeps
// stalling. Wait far enough behind it for the next one to pass unseen, at the cost of later steering.
const stallMs = 100
const stallMemoryMs = 10_000
const maxStallBufferMs = 250
const stallRecoveryPerSecondMs = 50

type TimedSnapshot = { time: number; round: number; idle?: boolean }

export class SnapshotTimeline<Snapshot extends TimedSnapshot> {
  private snapshots: Snapshot[] = []
  private previous?: Snapshot
  private heldMs = 0
  private lastGap = -Infinity
  private unstableUntil = -Infinity
  private excessMs = 0
  private time = 0
  private bufferMs = baseBufferMs
  private lastArrival: number | undefined
  private activeSince = 0
  private lastLateArrival = -Infinity
  private sinceArrivalMs = 0
  /** How late the newest update came, against when it was due. */
  private lateMs = 0
  private stall?: { at: number; excess: number }

  push(snapshot: Snapshot, arrival = performance.now()) {
    const latest = this.snapshots.at(-1)
    this.sinceArrivalMs = 0
    if (!latest || latest.round !== snapshot.round || snapshot.idle || latest.idle) {
      // Keep learned protection between rounds but discard stale incidents.
      this.previous = undefined
      this.heldMs = this.excessMs = this.lateMs = 0
      this.lastGap = this.unstableUntil = this.lastLateArrival = -Infinity
      this.snapshots = [snapshot]
      this.lastArrival = snapshot.idle ? undefined : arrival
      this.activeSince = arrival
      this.time = snapshot.idle ? snapshot.time : snapshot.time - this.bufferMs
      return
    }
    if (this.lastArrival !== undefined) {
      const serverGap = snapshot.time - latest.time
      const arrivalGap = arrival - this.lastArrival
      if (arrivalGap >= 100) {
        if (arrivalGap >= 180 || arrival - this.lastGap <= repeatWindowMs) this.unstableUntil = arrival + 3000
        this.lastGap = arrival
      }
      // A short late packet followed by an early one cancels out. Sustained
      // smaller delays still accumulate. Size protection to outstanding delay.
      const excess = arrivalGap - serverGap
      // Forget 20 ms per second so a change in baseline latency ages out.
      const outstanding = Math.max(0, this.excessMs - serverGap * .02)
      this.lateMs = Math.min(maxBacklogMs, Math.max(0, this.lateMs - serverGap * .02 + excess))
      this.excessMs = Math.min(maxBufferMs, Math.max(0, outstanding + excess))
      if (excess > 0 && this.excessMs > lateGapMs) {
        if (arrival - this.lastLateArrival <= repeatWindowMs) {
          const needed = Math.min(maxBufferMs, this.excessMs + 45)
          this.bufferMs = Math.max(this.bufferMs, Math.min(needed, this.bufferMs + 25))
        }
        this.lastLateArrival = arrival
      } else {
        const quietStart = Math.max(this.activeSince, this.lastLateArrival)
        const recoveryTime = Math.max(0, arrival - Math.max(this.lastArrival, quietStart + recoveryWaitMs))
        if (this.bufferMs <= maxBufferMs) {
          this.bufferMs = Math.max(steadyBufferMs, this.bufferMs - recoveryTime * recoveryPerSecondMs / 1000)
        } else if (!this.stall || arrival - this.stall.at > stallMemoryMs) {
          this.bufferMs = Math.max(maxBufferMs, this.bufferMs - recoveryTime * stallRecoveryPerSecondMs / 1000)
        }
      }
      if (excess >= stallMs) {
        const recent = this.stall && arrival - this.stall.at <= stallMemoryMs ? this.stall : undefined
        if (recent) {
          // The smaller of the two: one freak gap must not set the wait by itself.
          const needed = Math.min(maxStallBufferMs, Math.min(recent.excess, excess) + 45)
          this.bufferMs = Math.max(this.bufferMs, needed)
        }
        this.stall = { at: arrival, excess }
      }
    }
    this.lastArrival = arrival
    this.snapshots.push(snapshot)
    if (this.snapshots.length > 12) this.snapshots.shift()
  }

  frame(delta: number, now = performance.now()) {
    const latest = this.snapshots.at(-1)
    if (!latest) return
    const holding = !latest.idle && this.time === latest.time
    this.heldMs = holding ? this.heldMs + delta : 0
    if (this.heldMs >= 50) this.unstableUntil = now + 3000
    const unstable = !latest.idle && now < this.unstableUntil
    // Keep one clock as packets arrive. Brief bursts change playback rate, never direction.
    const start = Math.max(latest.time - maxBacklogMs, this.time)
    const delay = latest.time - start
    this.sinceArrivalMs += delta
    const extraRate = Math.max(0, delay - Math.max(fastCatchUpAfterMs, this.bufferMs + 100)) / 1000
    // Judge the pace by where the server is now, not by the newest update to arrive: one late update
    // must not slow the cars, nor the next, on time, hurry them.
    const behind = delay + this.lateMs + this.sinceArrivalMs - updateAgeMs
    const pace = Math.max(0.85, Math.min(1.15, 1 + (behind - this.bufferMs) / 300) + extraRate)
    const rate = delay < nearlyOutMs ? Math.min(pace, 0.85) : pace
    this.time = Math.min(latest.time, start + Math.min(delta, 50) * rate)
    while (this.snapshots.length > 1 && this.snapshots[1].time <= this.time) this.previous = this.snapshots.shift()
    const [from, to] = this.snapshots
    const progress = to ? Math.max(0, (this.time - from.time) / (to.time - from.time)) : 0
    return { from, to, progress, holding, previous: this.previous, heldMs: this.heldMs, unstable, bufferTargetMs: this.bufferMs }
  }

  clear() {
    this.snapshots = []
    this.previous = undefined
    this.heldMs = this.excessMs = this.lateMs = 0
    this.lastGap = this.unstableUntil = -Infinity
    this.bufferMs = baseBufferMs
    this.lastArrival = undefined
    this.lastLateArrival = -Infinity
    this.stall = undefined
  }
}
