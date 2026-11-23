import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { fixedStep } from '../src/driving.ts'
import { applyInput, raceLaps, roomCodePattern, roomPath, spawnForSlot } from '../src/room-protocol.ts'
import type { InputTick, PlayerState, RaceMode, RacePhase, RoomSnapshot } from '../src/room-protocol.ts'
import { advanceLap } from './laps.ts'
import { resolveCarContact } from './car-contact.ts'
import { stepElimination } from './elimination.ts'
import type { EliminationState } from './elimination.ts'
import type { LapProgress } from './laps.ts'

interface Player extends PlayerState, LapProgress {
  socket: WebSocket
  queue: InputTick[]
  received: number
}

interface Room {
  players: Map<number, Player>
  mode: RaceMode
  elimination?: EliminationState
  phase: RacePhase
  startTick: number
  rearBump?: { trailingSlot: number; tick: number }
  order: number[]
  interrupted: boolean
}

function startRace(room: Room, tick: number, mode: RaceMode) {
  room.mode = mode
  const spawn = spawnForSlot(0)
  room.elimination = mode === 'elimination' ? { x: spawn.x, y: spawn.y, outsideTicks: 0 } : undefined
  room.phase = 'countdown'
  room.rearBump = undefined
  room.startTick = tick + Math.round(3 / fixedStep)
  room.order = []
  room.interrupted = false
  for (const player of room.players.values()) {
    player.car = spawnForSlot(player.slot)
    player.laps = 0
    player.nextGate = 0
    player.queue.length = 0
    player.acknowledged = player.received
  }
}

function stepRoom(room: Room, tick: number) {
  if (room.phase === 'countdown' && tick >= room.startTick) room.phase = 'racing'
  const racing = room.phase === 'racing'
  const active = room.phase === 'practice' || racing
  const drivers = active ? [...room.players.values()].filter((player) => (room.mode === 'elimination' || player.laps < raceLaps)) : []
  const previous = racing ? drivers.map(({ car }) => ({ x: car.x, y: car.y })) : []

  for (const player of room.players.values()) {
    const input = player.queue.shift()
    if (!input) continue
    player.acknowledged = input.sequence
    if (room.phase === 'practice' || (racing && (room.mode === 'elimination' || player.laps < raceLaps) && !input.reset)) {
      applyInput(player.car, player.slot, input)
    }
  }

  if (drivers.length === 2) {
    const index = resolveCarContact(drivers[0].car, drivers[1].car)
    if (index !== undefined) room.rearBump = { trailingSlot: drivers[index].slot, tick }
  }
  if (!racing) return

  const finishers: Array<{ slot: number; fraction: number }> = []
  for (const [index, player] of drivers.entries()) {
    const fraction = advanceLap(player, previous[index], player.car)
    if (room.mode === 'laps' && fraction !== undefined && player.laps === raceLaps) {
      player.car.vx = 0
      player.car.vy = 0
      finishers.push({ slot: player.slot, fraction })
    }
  }
  if (room.elimination && drivers.length === 2) {
    const result = stepElimination(room.elimination, drivers[0], drivers[1])
    if (result) {
      room.order = result
      room.phase = 'finished'
      for (const { car } of drivers) car.vx = car.vy = 0
    }
    return
  }
  finishers.sort((a, b) => a.fraction - b.fraction || a.slot - b.slot)
  for (const { slot } of finishers) room.order.push(slot)
  if (room.order.length === 2) room.phase = 'finished'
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
  const awaitingPong = new Set<WebSocket>()
  let closed = false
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
    if (!rooms.has(code) && rooms.size >= 100) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(request, socket, head, (peer) => {
      peer.on('error', () => peer.terminate())
      peer.on('pong', () => awaitingPong.delete(peer))
      peer.on('close', () => awaitingPong.delete(peer))
      const room: Room = rooms.get(code) ?? {
        players: new Map(), mode: 'laps', phase: 'practice', startTick: 0, order: [], interrupted: false,
      }
      rooms.set(code, room)
      const players = room.players
      if (players.size === 2) {
        peer.close(4001, 'Room is full')
        return
      }
      const slot = players.has(0) ? 1 : 0
      const player: Player = { socket: peer, slot, car: spawnForSlot(slot), acknowledged: 0, received: 0, queue: [], laps: 0, nextGate: 0 }
      players.set(slot, player)
      peer.on('close', () => {
        players.delete(slot)
        room.rearBump = undefined
        if (!players.size) rooms.delete(code)
        else if (room.phase !== 'practice') {
          room.interrupted = room.phase !== 'finished'
          room.phase = 'practice'
          room.elimination = undefined
          room.order = []
          for (const remaining of players.values()) {
            remaining.laps = 0
            remaining.nextGate = 0
            remaining.queue.length = 0
            remaining.acknowledged = remaining.received
          }
        }
      })
      peer.on('message', (data, isBinary) => {
        let inputs: unknown
        try {
          if (!isBinary) inputs = JSON.parse(data.toString())
        } catch {
          peer.close(1008, 'Invalid inputs')
          return
        }
        if (inputs === 'start' || inputs === 'start-elimination') {
          if (players.size === 2 && (room.phase === 'practice' || room.phase === 'finished')) {
            startRace(room, tick, inputs === 'start-elimination' ? 'elimination' : 'laps')
          }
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
      for (const room of rooms.values()) stepRoom(room, tick)
    }
    if (!snapshotDue) return
    for (const room of rooms.values()) {
      const { players, phase, order, interrupted } = room
      const snapshot: RoomSnapshot = {
        rearBumpTrailingSlot: room.rearBump && tick - room.rearBump.tick < 12
          ? room.rearBump.trailingSlot : undefined,
        players: Array.from(players.values(), ({ slot, car, acknowledged, laps }) => ({ slot, car, acknowledged, laps })),
        race: { mode: room.mode, camera: room.elimination, phase, countdown: phase === 'countdown' ? Math.ceil((room.startTick - tick) * fixedStep) : 0,
          order, interrupted },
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

  const heartbeat = setInterval(() => {
    for (const peer of wss.clients) {
      if (peer.readyState !== WebSocket.OPEN) continue
      if (awaitingPong.has(peer)) {
        peer.terminate()
      } else {
        awaitingPong.add(peer)
        peer.ping()
      }
    }
  }, 15_000)
  heartbeat.unref()

  function close() {
    if (closed) return
    closed = true
    clearInterval(timer)
    clearInterval(heartbeat)
    for (const peer of wss.clients) peer.terminate()
    wss.close()
  }
  server.once('close', close)
  return close
}
