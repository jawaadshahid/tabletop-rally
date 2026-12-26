import type { SteeringTiming } from './steering-timing.ts'
import type { Controls } from './driving.ts'

class Timings {
  count = 0
  total = 0
  max = 0

  add(ms: number) {
    this.count++
    this.total += ms
    this.max = Math.max(this.max, ms)
  }

  reset() {
    this.count = 0
    this.total = 0
    this.max = 0
  }

  summary() {
    if (!this.count) return 'waiting for samples'
    return `${Math.round(this.total / this.count)} avg / ${Math.round(this.max)} max ms (n=${this.count})`
  }
}

export class PlaytestMetrics {
  private readonly panel = document.createElement('pre')
  private readonly arrivalGaps = new Timings()
  private readonly arrivalBuckets = new Uint32Array(2001)
  private readonly renderGaps = new Timings()
  private readonly steeringDelay = new Timings()
  private readonly steeringBuckets = new Uint32Array(2001)
  private readonly touch = new Timings()
  private readonly transport = new Timings()
  private readonly tickWait = new Timings()
  private readonly broadcastWait = new Timings()
  private readonly playback = new Timings()
  private readonly arrivals = new Map<number, number>()
  private pendingPointer?: { direction: number; time: number }
  private lastArrival: number | undefined
  private lastFrame: number | undefined
  private lastProbe = -1
  private steeringState = 0
  private probe: number | undefined
  private stalledFrames = 0
  private coastFrames = 0
  private stallMs = 0
  private currentHoldMs = 0
  private longestHoldMs = 0
  private nextPaint = 0
  private bufferTargetMs?: number
  private finished = false
  finishedReport?: string

  constructor() {
    this.panel.setAttribute('aria-label', 'Multiplayer playtest timings')
    this.panel.className = 'playtest-metrics'
    this.panel.tabIndex = 0
    const game = document.querySelector('main')!
    game.classList.add('with-playtest-metrics')
    const dock = document.createElement('aside')
    dock.className = 'metrics-dock'
    dock.setAttribute('aria-label', 'Playtest metrics')
    const reset = document.createElement('button')
    reset.type = 'button'
    reset.className = 'metrics-reset'
    reset.textContent = 'Reset metrics'
    reset.addEventListener('click', () => this.reset())
    dock.append(this.panel, reset)
    game.append(dock)
  }

  snapshot(now = performance.now(), idle = false) {
    if (idle || this.finished) {
      this.lastArrival = undefined
      return
    }
    if (this.lastArrival !== undefined) {
      const gap = now - this.lastArrival
      this.arrivalGaps.add(gap)
      this.arrivalBuckets[Math.min(2000, Math.ceil(gap))]++
    }
    this.lastArrival = now
  }

  pause() {
    this.lastArrival = undefined
    this.lastFrame = undefined
    this.arrivals.clear()
    this.currentHoldMs = 0
    this.resetSteering()
  }

  setFinished(finished: boolean) {
    if (this.finished === finished) return
    this.finished = finished
    this.pause()
    if (finished) {
      this.finishedReport = this.summary()
      this.panel.textContent = this.finishedReport
    } else {
      this.finishedReport = undefined
    }
  }

  private reset(now = performance.now()) {
    this.arrivalGaps.reset()
    this.arrivalBuckets.fill(0)
    this.renderGaps.reset()
    this.steeringDelay.reset()
    this.steeringBuckets.fill(0)
    this.pendingPointer = undefined
    this.arrivals.clear()
    for (const stage of [this.touch, this.transport, this.tickWait, this.broadcastWait, this.playback]) stage.reset()
    this.lastArrival = undefined
    this.lastFrame = undefined
    this.lastProbe = Math.round(now * 1000)
    this.stalledFrames = 0
    this.coastFrames = 0
    this.stallMs = 0
    this.currentHoldMs = 0
    this.longestHoldMs = 0
    this.nextPaint = 0
    this.bufferTargetMs = undefined
    this.panel.textContent = this.finishedReport ?? 'Waiting for samples…'
  }

  private percentile(percentile: number, buckets = this.arrivalBuckets, samples = this.arrivalGaps.count) {
    const rank = Math.ceil(samples * percentile)
    if (!rank) return '—'
    let count = 0
    for (let ms = 0; ms < buckets.length; ms++) {
      count += buckets[ms]
      if (count >= rank) return ms === 2000 ? '≥2000' : String(ms)
    }
    return '—'
  }

  pointer(direction: number, time: number) {
    this.pendingPointer = { direction, time }
  }

  received(probe: number | undefined, timing: SteeringTiming | undefined, now: number) {
    if (this.finished || probe === undefined || probe <= this.lastProbe || this.arrivals.has(probe)) return
    this.arrivals.set(probe, now)
    if (this.arrivals.size > 64) this.arrivals.delete(this.arrivals.keys().next().value!)
    if (!timing || timing[0] !== probe) return
    const [, tick, broadcast] = timing
    this.tickWait.add(tick)
    this.broadcastWait.add(broadcast)
    // Includes browser/socket queues, emulated delay and encoding. No clock sync needed.
    this.transport.add(Math.max(0, now - probe / 1000 - tick - broadcast))
  }

  resetSteering() {
    this.pendingPointer = undefined
    this.steeringState = 0
    this.probe = undefined
  }

  steering(controls: Controls, now: number) {
    // The stick sends an aim rather than a side. Each eighth of a turn counts as a change.
    const state = Number(controls.left) + 2 * Number(controls.right) +
      (controls.aim === undefined ? 0 : 8 + Math.round(controls.aim * 4 / Math.PI))
    if (state !== this.steeringState) {
      const pointer = this.pendingPointer
      const direction = Number(controls.right) - Number(controls.left)
      if (pointer && pointer.direction === direction && pointer.time <= now &&
          (controls.steering !== undefined || direction === 0)) this.touch.add(now - pointer.time)
      this.pendingPointer = undefined
      this.steeringState = state
      this.probe = Math.round(now * 1000)
    }
    return this.probe
  }

  frame(holding: boolean, bufferTargetMs: number, appliedProbe?: number, now = performance.now(), coasting = false) {
    if (this.finished) return
    this.bufferTargetMs = bufferTargetMs
    if (this.lastFrame !== undefined) {
      const gap = now - this.lastFrame
      this.renderGaps.add(gap)
      if (holding) {
        this.stalledFrames++
        if (coasting) this.coastFrames++
        this.stallMs += gap
        this.currentHoldMs += gap
        this.longestHoldMs = Math.max(this.longestHoldMs, this.currentHoldMs)
      }
    }
    if (!holding) this.currentHoldMs = 0
    this.lastFrame = now
    if (appliedProbe !== undefined && appliedProbe > this.lastProbe) {
      this.lastProbe = appliedProbe
      const delay = Math.max(0, now - appliedProbe / 1000)
      this.steeringDelay.add(delay)
      this.steeringBuckets[Math.min(2000, Math.ceil(delay))]++
      const arrival = this.arrivals.get(appliedProbe)
      if (arrival !== undefined) this.playback.add(now - arrival)
      for (const key of this.arrivals.keys()) if (key <= appliedProbe) this.arrivals.delete(key)
    }

    if (now < this.nextPaint) return
    this.nextPaint = now + 500
    this.panel.textContent = this.summary()
  }

  private summary() {
    const steering = (p: number) => this.percentile(p, this.steeringBuckets, this.steeringDelay.count)
    return [
      `Snapshot gaps: ${this.arrivalGaps.summary()}`,
      `Snapshot p95 / p99: ${this.percentile(0.95)} / ${this.percentile(0.99)} ms`,
      `Frame gaps:    ${this.renderGaps.summary()}`,
      `Playback hold: ~${Math.round(this.stallMs)} ms / ${this.stalledFrames} frames`,
      `Coasting:      ${this.coastFrames} of ${this.stalledFrames} frames`,
      `Longest hold: ~${Math.round(this.longestHoldMs)} ms`,
      `Buffer target: ${this.bufferTargetMs === undefined ? '—' : `${Math.round(this.bufferTargetMs)} ms`}`,
      `Steering:      ${this.steeringDelay.summary()}`,
      `Steer p95 / p99: ${steering(.95)} / ${steering(.99)} ms`,
      `Touch → send:  ${this.touch.summary()}`,
      `Est. RTT:      ${this.transport.summary()}`,
      `Input → tick:  ${this.tickWait.summary()}`,
      `Tick → send:   ${this.broadcastWait.summary()}`,
      `Arrival → frame: ${this.playback.summary()}`,
    ].join('\n')
  }
}
