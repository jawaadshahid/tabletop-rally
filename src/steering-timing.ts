// Server durations use one monotonic clock. Never subtract a client timestamp
// from a server timestamp. The probe is just a correlation ID on the server.
export type SteeringTiming = [probe: number, inputWaitMs: number, snapshotWaitMs: number]

export class SteeringClock {
  private probe?: number
  private received = 0
  private applied?: number
  private reported = false

  receive(probe: number, now: number) {
    if (probe === this.probe) return
    this.probe = probe
    this.received = now
    this.applied = undefined
    this.reported = false
  }

  apply(now: number) {
    this.applied ??= now
  }

  sample(now: number): SteeringTiming | undefined {
    if (this.reported || this.probe === undefined || this.applied === undefined) return
    this.reported = true
    return [this.probe, this.applied - this.received, now - this.applied]
  }
}
