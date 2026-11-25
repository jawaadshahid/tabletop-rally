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

  summary() {
    if (!this.count) return 'waiting for samples'
    return `${Math.round(this.total / this.count)} avg / ${Math.round(this.max)} max ms (n=${this.count})`
  }
}

export class PlaytestMetrics {
  private readonly panel = document.createElement('pre')
  private readonly arrivalGaps = new Timings()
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

  constructor() {
    this.panel.setAttribute('aria-label', 'Multiplayer playtest timings')
    this.panel.style.cssText = 'position:fixed;top:0;left:0;z-index:1000;margin:0;padding:6px;' +
      'color:white;background:#111e;font:10px monospace;pointer-events:none'
    document.body.append(this.panel)
  }

  snapshot(now = performance.now()) {
    if (this.lastArrival !== undefined) this.arrivalGaps.add(now - this.lastArrival)
    this.lastArrival = now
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
    this.panel.textContent = [
      `Snapshot gaps: ${this.arrivalGaps.summary()}`,
      `Frame gaps:    ${this.renderGaps.summary()}`,
      `Playback hold: ~${Math.round(this.stallMs)} ms / ${this.stalledFrames} frames`,
      `Longest hold: ~${Math.round(this.longestHoldMs)} ms`,
      `Buffer target: ${Math.round(bufferTargetMs)} ms`,
      `Steering:      ${this.steeringDelay.summary()}`,
    ].join('\n')
  }
}
