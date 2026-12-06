import { playtestPath, playtestRoomPattern, playtestSnapshotMs } from './desk-drop-playtest-protocol.ts'
import type { BoxCarPose, PlaytestFrame, PropPose } from './desk-drop-playtest-protocol.ts'
import type { Controls } from './driving.ts'

function lerp(a: number, b: number, t: number) { return a + (b - a) * t }

function interpolateCar(before: BoxCarPose | null, after: BoxCarPose, t: number): BoxCarPose {
  if (!before) return after
  return [lerp(before[0], after[0], t), lerp(before[1], after[1], t), lerp(before[2], after[2], t),
    lerp(before[3], after[3], t), lerp(before[4], after[4], t), lerp(before[5], after[5], t), after[6]]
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

export function joinDeskDropPlaytest(link: URL, onDisconnect: (message: string) => void) {
  const url = new URL(playtestPath, link)
  url.protocol = link.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('room', link.searchParams.get('playtest')!)
  const socket = new WebSocket(url)
  let frames: PlaytestFrame[] = []
  let latestAt = 0
  let retained = false
  socket.addEventListener('message', event => {
    const frame = JSON.parse(event.data) as PlaytestFrame
    if (!frames.length || frames.at(-1)!.reset !== frame.reset) {
      frames = []
      retained = false
    }
    frames.push(frame)
    if (frames.length > 9) frames.shift()
    latestAt = performance.now()
    if (frames.length >= 2) retained = true
  })
  socket.addEventListener('close', event => {
    onDisconnect(event.code === 4001 ? 'This playtest room is full.' : 'Disconnected. Select Multiplayer to retry.')
  })
  return {
    close() { socket.close() },
    reset() { if (socket.readyState === WebSocket.OPEN) socket.send('"reset"') },
    send(controls: Controls) {
      const bits = Number(controls.gas) | Number(controls.brake) << 1 | Number(controls.left) << 2 | Number(controls.right) << 3
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 256) socket.send(String(bits))
    },
    sample(now: number) {
      const last = frames.at(-1)
      if (!last || !retained) return
      const desired = Math.min(last.sequence, last.sequence - 2 + (now - latestAt) / playtestSnapshotMs)
      const end = frames.findIndex(frame => frame.sequence >= desired)
      const after = frames[end]
      const before = frames[Math.max(0, end - 1)]
      const t = before === after ? 1 : (desired - before.sequence) / (after.sequence - before.sequence)
      return { ...after, cars: after.cars.map((car, i) => car && interpolateCar(before.cars[i], car, t)),
        book: interpolateBook(before.book, after.book, t) }
    },
  }
}
