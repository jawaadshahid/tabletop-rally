// Local timestamps are relative to the start of sampling. Only differences
// between successive server timestamps are compared with client intervals.
export type DeliveryStamp = [sentMs: number, peakLoopGapMs: number, queuedBytes: number]
type Sample = {
  at: number
  sendGap: number
  rawGap: number
  playbackGap: number
  loopPeak: number
  queuedBytes: number
  parse: number
  timer: number
  processing: number
}
type Incident = { at: number; kind: 'frame' | 'hold' | 'timer' | 'outboundOverrun'; ms: number }
type Point = { sent: number; raw: number; delivered: number }

const round = (n: number) => Math.round(n * 10) / 10
function stats(values: number[]) {
  if (!values.length) return null
  values.sort((a, b) => a - b)
  const quantile = (q: number) => round(values[Math.ceil(values.length * q) - 1])
  return { n: values.length, mean: round(values.reduce((a, b) => a + b, 0) / values.length),
    p95: quantile(.95), p99: quantile(.99), max: quantile(1) }
}

export class DeliveryTrace {
  private start?: number
  private previous?: Point
  private lastFrame?: number
  private hold = 0
  private samples: Sample[] = []
  private incidents: Incident[] = []
  private outgoing: number[] = []
  private scheduler: number[] = []
  private frameGaps: number[] = []
  private holds: number[] = []
  private idle = 0
  private rtt: number

  constructor(rtt: number) { this.rtt = rtt }

  begin(now: number) { this.start = now }

  // Stamp before JSON.parse, immediately before scheduling, on callback entry,
  // and at the existing playback arrival measurement, respectively.
  snapshot(stamp: DeliveryStamp, idle: boolean, raw: number, queued: number, fired: number, delivered: number) {
    if (this.start === undefined || raw < this.start) return
    if (idle) {
      this.previous = undefined
      this.idle++
      return
    }
    const [sent, peak, bytes] = stamp
    const prev = this.previous
    this.previous = { sent, raw, delivered }
    if (!prev) return
    this.samples.push({
      at: round(raw - this.start), sendGap: round(sent - prev.sent), rawGap: round(raw - prev.raw),
      playbackGap: round(delivered - prev.delivered), loopPeak: round(peak), queuedBytes: bytes,
      parse: round(queued - raw), timer: round(fired - queued), processing: round(delivered - fired),
    })
  }

  input(queued: number, sent: number) {
    if (this.start === undefined || queued < this.start) return
    this.outgoing.push(round(sent - queued))
    const late = sent - queued - this.rtt / 2
    if (late >= 25) this.incidents.push({ at: round(sent - this.start), kind: 'outboundOverrun', ms: round(late) })
  }

  timer(due: number, now: number) {
    if (this.start === undefined || due < this.start) return
    const late = Math.max(0, now - due)
    this.scheduler.push(round(late))
    if (late >= 25) this.incidents.push({ kind: 'timer', at: round(now - this.start), ms: round(late) })
  }

  frame(now: number, holding: boolean) {
    if (this.start === undefined) return
    const gap = now - (this.lastFrame ?? now)
    this.lastFrame = now
    this.frameGaps.push(round(gap))
    if (gap >= 50) this.incidents.push({ kind: 'frame', at: round(now - this.start), ms: round(gap) })
    if (holding) this.hold += gap
    else this.endHold(now - gap)
  }

  private endHold(end: number) {
    if (!this.hold || this.start === undefined) return
    this.incidents.push({ kind: 'hold', at: round(end - this.start - this.hold), ms: round(this.hold) })
    this.holds.push(this.hold)
    this.hold = 0
  }

  finish(now: number) {
    this.endHold(this.lastFrame ?? now)
    const rows = this.samples
    const distribution = (key: keyof Sample) => stats(rows.map(row => row[key]))
    // Short dispatch intervals following a long one suggest a queue draining.
    // They cannot establish where packets waited or how TCP segmented them.
    const bursts = rows.flatMap((row, i) => {
      if (row.rawGap < 100) return []
      let count = 1
      while (rows[i + count]?.rawGap <= 5) count++
      return count > 1 ? [{ at: row.at, count }] : []
    })
    const gaps = rows.filter(row => row.rawGap >= 100)
    return {
      addedRttMs: this.rtt, requestedLegMs: this.rtt / 2, durationMs: round(now - (this.start ?? now)),
      activeIntervals: rows.length, idleSnapshots: this.idle,
      serverSend: distribution('sendGap'), serverLoopPeak: distribution('loopPeak'),
      queuedBytes: distribution('queuedBytes'), rawDispatch: distribution('rawGap'),
      playbackArrival: distribution('playbackGap'), parse: distribution('parse'),
      inboundDelay: distribution('timer'), outboundDelay: stats(this.outgoing),
      callbackToPlayback: distribution('processing'), timerLateness: stats(this.scheduler),
      frames: stats(this.frameGaps), holdDurations: stats([...this.holds]),
      totalHoldMs: round(this.holds.reduce((a, b) => a + b, 0)),
      rawGapsAtLeast100: gaps.length, coincidentLongSends: gaps.filter(row => row.sendGap >= 100).length,
      lateOnlyAfterEmulation: rows.filter(row => row.rawGap < 100 && row.playbackGap >= 100).length,
      bursts, incidents: this.incidents, samples: rows,
    }
  }
}
