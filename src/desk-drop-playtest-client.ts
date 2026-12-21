import { playtestPath, playtestRoomPattern, playtestSnapshotMs } from './desk-drop-playtest-protocol.ts'
import type { BoxCarPose, PlaytestFrame, PropPose } from './desk-drop-playtest-protocol.ts'
import type { Controls } from './driving.ts'
import { SnapshotTimeline } from './snapshot-timeline.ts'

function lerp(a: number, b: number, t: number) { return a + (b - a) * t }

function interpolateCar(before: BoxCarPose | null, after: BoxCarPose, t: number): BoxCarPose {
  if (!before) return after
  return [lerp(before[0], after[0], t), lerp(before[1], after[1], t), lerp(before[2], after[2], t),
    lerp(before[3], after[3], t), lerp(before[4], after[4], t), lerp(before[5], after[5], t), after[6], after[7], after[8]]
}

function interpolateBook(before: PropPose, after: PropPose, t: number): PropPose {
  const dot = before[3] * after[3] + before[4] * after[4] + before[5] * after[5] + before[6] * after[6]
  const sign = Math.sign(dot) || 1
  const q = after.slice(3).map((n, i) => lerp(before[i + 3], n * sign, t))
  const length = Math.hypot(...q) || 1
  return [lerp(before[0], after[0], t), lerp(before[1], after[1], t), lerp(before[2], after[2], t),
    q[0] / length, q[1] / length, q[2] / length, q[3] / length]
}

export function playtestLink() {
  const url = new URL(location.href)
  if (!playtestRoomPattern.test(url.searchParams.get('playtest') ?? '')) {
    const bytes = crypto.getRandomValues(new Uint8Array(8))
    url.searchParams.set('playtest', [...bytes].map(n => n.toString(16).padStart(2, '0')).join(''))
  }
  return url
}

export class DeskDropPlayback {
  private timeline = new SnapshotTimeline<PlaytestFrame & { time: number; round: number }>()

  push(frame: PlaytestFrame, arrival = performance.now()) {
    this.timeline.push({ ...frame, time: frame.sequence * playtestSnapshotMs, round: frame.reset }, arrival)
  }

  sample(delta: number) {
    const frame = this.timeline.frame(delta)
    if (!frame) return
    const { from, to, progress, holding, bufferTargetMs } = frame
    return { reset: from.reset, slot: from.slot, holding, bufferTargetMs,
      cars: from.cars.map((car, i) => {
        const next = to?.cars[i]
        return car && next ? interpolateCar(car, next, progress) : car
      }),
      book: to ? interpolateBook(from.book, to.book, progress) : from.book }
  }
}

export function joinDeskDropPlaytest(link: URL, onDisconnect: (message: string) => void) {
  const url = new URL(playtestPath, link)
  url.protocol = link.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('room', link.searchParams.get('playtest')!)
  const socket = new WebSocket(url)
  const playback = new DeskDropPlayback()
  const arrivalGaps: number[] = []
  let lastArrival = 0
  socket.addEventListener('message', event => {
    const frame = JSON.parse(event.data) as PlaytestFrame
    const arrival = performance.now()
    if (lastArrival) {
      arrivalGaps.push(arrival - lastArrival)
      if (arrivalGaps.length > 180) arrivalGaps.shift()
    }
    lastArrival = arrival
    playback.push(frame, arrival)
  })
  socket.addEventListener('close', event => {
    onDisconnect(event.code === 4001 ? 'This playtest room is full.' : 'Disconnected. Select Multiplayer to retry.')
  })
  return {
    close() { socket.close() },
    reset() { if (socket.readyState === WebSocket.OPEN) socket.send('"reset"') },
    send(controls: Controls) {
      const bits = Number(controls.gas) | Number(controls.brake) << 1 | Number(controls.left) << 2 | Number(controls.right) << 3 | Number(!!controls.boost) << 4
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 256) {
        socket.send(controls.pedal !== undefined ? JSON.stringify([bits, controls.steering ?? null, controls.pedal])
          : controls.steering === undefined ? String(bits) : JSON.stringify([bits, controls.steering]))
      }
    },
    sample: (delta: number) => playback.sample(delta),
    arrivalGaps,
  }
}
