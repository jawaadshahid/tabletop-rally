import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { fixedStep } from '../src/driving.ts'
import { applyInput, roomCodePattern, roomPath, spawnForSlot } from '../src/room-protocol.ts'
import type { InputTick, PlayerState, RoomSnapshot } from '../src/room-protocol.ts'

interface Player extends PlayerState {
  socket: WebSocket
  queue: InputTick[]
  received: number
}

interface Room {
  players: Map<number, Player>
}

function isInput(value: unknown): value is InputTick {
  if (!value || typeof value !== 'object') return false
  const input = value as Partial<InputTick>
  const controls = input.controls
  return Number.isSafeInteger(input.sequence) && typeof input.reset === 'boolean' &&
    !!controls && typeof controls.left === 'boolean' && typeof controls.right === 'boolean' &&
    typeof controls.gas === 'boolean' && typeof controls.brake === 'boolean'
}

export function attachRooms(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const rooms = new Map<string, Room>()
  const stepMs = fixedStep * 1000
  let lastTick = performance.now()
  let accumulated = 0
  let tick = 0

  server.on('upgrade', (request, socket, head) => {
    const url = URL.parse(request.url ?? '/', 'http://localhost')
    if (url?.pathname !== roomPath) return
    const code = url.searchParams.get('room') ?? ''
    if (!roomCodePattern.test(code) || (request.headers.origin &&
        !['http://' + request.headers.host, 'https://' + request.headers.host].includes(request.headers.origin))) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(request, socket, head, (peer) => {
      peer.on('error', () => peer.terminate())
      let room = rooms.get(code)
      if (!room) {
        room = { players: new Map() }
        rooms.set(code, room)
      }
      const players = room.players
      if (players.size === 2) {
        peer.close(4001, 'Room is full')
        return
      }
      const slot = players.has(0) ? 1 : 0
      const player: Player = { socket: peer, slot, car: spawnForSlot(slot), acknowledged: 0, received: 0, queue: [] }
      players.set(slot, player)
      peer.on('close', () => {
        players.delete(slot)
        if (!players.size) rooms.delete(code)
      })
      peer.on('message', (data, isBinary) => {
        let inputs: unknown
        try {
          if (!isBinary) inputs = JSON.parse(data.toString())
        } catch {
          peer.close(1008, 'Invalid inputs')
          return
        }
        if (!Array.isArray(inputs) || !inputs.length || inputs.length > 16 ||
            player.queue.length + inputs.length > 120 ||
            !inputs.every((input, index) => isInput(input) && input.sequence === player.received + index + 1)) {
          peer.close(1008, 'Invalid input sequence')
          return
        }
        player.queue.push(...inputs)
        player.received += inputs.length
      })
      peer.send(JSON.stringify({ slot }))
    })
  })

  const timer = setInterval(() => {
    const now = performance.now()
    accumulated += Math.min(now - lastTick, 100)
    lastTick = now
    let snapshotDue = false
    while (accumulated >= stepMs) {
      accumulated -= stepMs
      tick++
      snapshotDue ||= tick % 6 === 0
      for (const { players } of rooms.values()) {
        for (const player of players.values()) {
          const input = player.queue.shift()
          if (!input) continue
          applyInput(player.car, player.slot, input)
          player.acknowledged = input.sequence
        }
      }
    }
    if (!snapshotDue) return
    for (const { players } of rooms.values()) {
      const snapshot: RoomSnapshot = {
        players: Array.from(players.values(), ({ slot, car, acknowledged }) => ({ slot, car, acknowledged })),
      }
      const message = JSON.stringify(snapshot)
      for (const { socket } of players.values()) {
        if (socket.readyState === WebSocket.OPEN) {
          if (socket.bufferedAmount > 64 * 1024) socket.terminate()
          else socket.send(message)
        }
      }
    }
  }, stepMs)
  timer.unref()

  function close() {
    clearInterval(timer)
    for (const peer of wss.clients) peer.terminate()
    wss.close()
  }
  server.once('close', close)
  return close
}
