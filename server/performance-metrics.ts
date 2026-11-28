import { createHistogram, monitorEventLoopDelay, performance } from 'node:perf_hooks'

function distribution(histogram: ReturnType<typeof createHistogram>) {
  if (!histogram.count) return null
  return {
    samples: histogram.count,
    p95Ms: histogram.percentile(95) / 1000,
    p99Ms: histogram.percentile(99) / 1000,
    maxMs: histogram.max / 1000,
  }
}

export class RoomPerformanceMetrics {
  private readonly simulationTime = createHistogram()
  private readonly sendGaps = createHistogram()
  private readonly eventLoopDelay = monitorEventLoopDelay({ resolution: 10 })
  private eventLoop = performance.eventLoopUtilization()
  private windowStart = performance.now()
  private lastSend: number | undefined
  private catchUpSteps = 0
  private coalescedSnapshots = 0
  private discardedMs = 0
  private payloadBytes = 0
  private sends = 0
  private maxSocketBacklogBytes = 0
  private backlogDisconnects = 0

  constructor() {
    this.eventLoopDelay.enable()
  }

  simulation(steps: number, durationMs: number, discardedMs: number) {
    if (steps) this.simulationTime.record(Math.max(1, Math.round(durationMs * 1000)))
    this.catchUpSteps += Math.max(0, steps - 1)
    this.discardedMs += discardedMs
  }

  broadcast(now: number, due: number) {
    if (this.lastSend !== undefined) this.sendGaps.record(Math.max(1, Math.round((now - this.lastSend) * 1000)))
    this.lastSend = now
    this.coalescedSnapshots += due - 1
  }

  socket(backlogBytes: number, payloadBytes?: number) {
    this.maxSocketBacklogBytes = Math.max(this.maxSocketBacklogBytes, backlogBytes)
    if (payloadBytes === undefined) this.backlogDisconnects++
    else {
      this.payloadBytes += payloadBytes
      this.sends++
    }
  }

  log(rooms: number, drivers: number) {
    const now = performance.now()
    const eventLoop = performance.eventLoopUtilization()
    console.info(JSON.stringify({
      type: 'rally-performance',
      timestamp: new Date().toISOString(),
      windowMs: Math.round(now - this.windowStart),
      rooms, drivers,
      simulationBatch: distribution(this.simulationTime),
      snapshotSendGap: distribution(this.sendGaps),
      catchUpSteps: this.catchUpSteps,
      coalescedSnapshotIntervals: this.coalescedSnapshots,
      discardedSimulationMs: Math.round(this.discardedMs),
      websocketPayloadBytes: this.payloadBytes,
      websocketSends: this.sends,
      maxSocketBacklogBytes: this.maxSocketBacklogBytes,
      backlogDisconnects: this.backlogDisconnects,
      eventLoopUtilization: performance.eventLoopUtilization(eventLoop, this.eventLoop).utilization,
      eventLoopDelayP99Ms: this.eventLoopDelay.count ? this.eventLoopDelay.percentile(99) / 1e6 : null,
    }))

    this.windowStart = now
    this.eventLoop = eventLoop
    this.simulationTime.reset()
    this.sendGaps.reset()
    this.eventLoopDelay.reset()
    this.catchUpSteps = 0
    this.coalescedSnapshots = 0
    this.discardedMs = 0
    this.payloadBytes = 0
    this.sends = 0
    this.maxSocketBacklogBytes = 0
    this.backlogDisconnects = 0
  }

  idle() {
    this.lastSend = undefined
  }

  close() {
    this.eventLoopDelay.disable()
  }
}
