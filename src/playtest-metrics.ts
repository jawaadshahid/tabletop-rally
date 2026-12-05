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
  private lastArrival: number | undefined
  private lastFrame: number | undefined
  private lastProbe = -1
  private steeringState = 0
  private probe: number | undefined
  private stalledFrames = 0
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
    this.lastArrival = undefined
    this.lastFrame = undefined
    this.lastProbe = Math.round(now * 1000)
    this.stalledFrames = 0
    this.stallMs = 0
    this.currentHoldMs = 0
    this.longestHoldMs = 0
    this.nextPaint = 0
    this.bufferTargetMs = undefined
    this.panel.textContent = this.finishedReport ?? 'Waiting for samples…'
  }

  private arrivalPercentile(percentile: number) {
    const rank = Math.ceil(this.arrivalGaps.count * percentile)
    if (!rank) return '—'
    let count = 0
    for (let ms = 0; ms < this.arrivalBuckets.length; ms++) {
      count += this.arrivalBuckets[ms]
      if (count >= rank) return ms === 2000 ? '≥2000' : String(ms)
    }
    return '—'
  }

  resetSteering() {
    this.steeringState = 0
    this.probe = undefined
  }

  steering(controls: Controls, now: number) {
    const state = Number(controls.left) + 2 * Number(controls.right)
    if (state !== this.steeringState) {
      this.steeringState = state
      this.probe = Math.round(now * 1000)
    }
    return this.probe
  }

  frame(holding: boolean, bufferTargetMs: number, appliedProbe?: number, now = performance.now()) {
    if (this.finished) return
    this.bufferTargetMs = bufferTargetMs
    if (this.lastFrame !== undefined) {
      const gap = now - this.lastFrame
      this.renderGaps.add(gap)
      if (holding) {
        this.stalledFrames++
        this.stallMs += gap
        this.currentHoldMs += gap
        this.longestHoldMs = Math.max(this.longestHoldMs, this.currentHoldMs)
      }
    }
    if (!holding) this.currentHoldMs = 0
    this.lastFrame = now
    if (appliedProbe !== undefined && appliedProbe > this.lastProbe) {
      this.lastProbe = appliedProbe
      this.steeringDelay.add(now - appliedProbe / 1000)
    }

    if (now < this.nextPaint) return
    this.nextPaint = now + 500
    this.panel.textContent = this.summary()
  }

  private summary() {
    return [
      `Snapshot gaps: ${this.arrivalGaps.summary()}`,
      `Snapshot p95 / p99: ${this.arrivalPercentile(0.95)} / ${this.arrivalPercentile(0.99)} ms`,
      `Frame gaps:    ${this.renderGaps.summary()}`,
      `Playback hold: ~${Math.round(this.stallMs)} ms / ${this.stalledFrames} frames`,
      `Longest hold: ~${Math.round(this.longestHoldMs)} ms`,
      `Buffer target: ${this.bufferTargetMs === undefined ? '—' : `${Math.round(this.bufferTargetMs)} ms`}`,
      `Steering:      ${this.steeringDelay.summary()}`,
    ].join('\n')
  }
}
