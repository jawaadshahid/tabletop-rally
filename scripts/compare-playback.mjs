// Fixed 60 fps, steering change every half second, 30 relative server phases.
// Timings start after ten seconds of warm-up. Delivery stays ordered.
import { SnapshotTimeline } from '../src/snapshot-timeline.ts'
import { settingsFor } from '../src/blind-drive.ts'

export function replay(variant, rtt, spike) {
  const { hz, responsive } = settingsFor(variant)
  const delays = []
  let holds = 0, variation = 0, frames = 0
  for (let phase = 0; phase < 30; phase++) {
    const timeline = new SnapshotTimeline(responsive)
    let count = 0, arrival = 0, last = -1, rate = 1
    for (let frame = 0; frame < 3600; frame++) {
      const now = frame * 1000 / 60
      while (true) {
        const time = (count + phase / 30) * 1000 / hz
        arrival = Math.max(arrival, time + rtt / 2 + ((count + 1) % hz === 0 ? spike : 0))
        if (arrival > now) break
        const probe = Math.floor((time - rtt / 2 - .001) / 500)
        timeline.push({ time, round: 1, probe }, arrival)
        count++
      }
      const step = timeline.frame(1000 / 60)
      if (!step || now < 10000) continue
      frames++
      variation += Math.abs(step.rate - rate)
      rate = step.rate
      if (step.holding) holds++
      const probe = step.from.probe
      if (probe !== last && probe >= 21) delays.push(now - probe * 500)
      last = probe
    }
  }
  delays.sort((a, b) => a - b)
  return { variant, rtt, spike, samples: delays.length,
    meanMs: Math.round(delays.reduce((a, b) => a + b, 0) / delays.length),
    p95Ms: Math.round(delays[Math.ceil(delays.length * .95) - 1]),
    holdMsPerRun: Math.round(holds * 1000 / 60 / 30),
    meanRateChangePctPoints: +(100 * variation / frames).toFixed(3) }
}

for (const [rtt, spike] of [[0, 0], [80, 0], [80, 30], [80, 95], [80, 175]]) {
  console.table(['baseline', 'rate', 'buffer', 'combined'].map(v => replay(v, rtt, spike)))
}
