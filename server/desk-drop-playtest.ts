import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { fixedStep } from '../src/driving.ts'
import type { Controls } from '../src/driving.ts'
import { labCar, stepLabCar } from '../src/desk-drop-lab-physics.ts'
import { playtestPath, playtestRoomPattern } from '../src/desk-drop-playtest-protocol.ts'
import type { BoxCarPose, PlaytestFrame } from '../src/desk-drop-playtest-protocol.ts'
import { idleControls } from '../src/room-protocol.ts'
import { resolveCarContact } from './car-contact.ts'
import { createPropWorld } from './desk-drop-props.ts'

type Driver = {
  socket: WebSocket
  car: ReturnType<typeof labCar>
  controls: Controls
  expires: number
}
type PlaytestRoom = {
  players: [Driver?, Driver?]
  world: ReturnType<typeof createPropWorld>
  reset: number
  lastReset: number
}

function spawn(slot: number) {
  return labCar(65, slot ? 37 : -37)
}

export function attachDeskDropPlaytest(server: HttpServer) {
  const ws = new WebSocketServer({ noServer: true, maxPayload: 256 })
  const rooms = new Map<string, PlaytestRoom>()
  const awaitingPong = new Set<WebSocket>()
  let sequence = 0
  let tick = 0
  let clock = performance.now()
  let carry = 0
  let closed = false
  function onUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    const url = URL.parse(request.url ?? '/', 'http://localhost')
    if (url?.pathname !== playtestPath) return
    const code = url.searchParams.get('room') ?? ''
    const origin = request.headers.origin
    if (!playtestRoomPattern.test(code) || (origin && origin !== 'http://' + request.headers.host && origin !== 'https://' + request.headers.host)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    if (rooms.size >= 6 && !rooms.has(code)) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
      return
    }
    ws.handleUpgrade(request, socket, head, peer => {
      peer.on('error', () => peer.terminate())
      peer.on('pong', () => awaitingPong.delete(peer))
      const room = rooms.get(code) ?? { players: [], world: createPropWorld(), reset: 0, lastReset: 0 } satisfies PlaytestRoom
      const slot = room.players[0] ? 1 : 0
      if (room.players[slot]) {
        peer.close(4001, 'Playtest room is full')
        return
      }
      const player = { socket: peer, car: spawn(slot), controls: idleControls, expires: 0 }
      room.players[slot] = player
      rooms.set(code, room)
      peer.on('message', raw => {
        let input: unknown
        try { input = JSON.parse(raw.toString()) } catch { return }
        if (input === 'reset' && performance.now() - room.lastReset > 1000) {
          room.lastReset = performance.now()
          room.reset++
          room.players.forEach((other, index) => {
            if (!other) return
            other.car = spawn(index)
            other.controls = idleControls
            other.expires = 0
          })
          room.world.reset()
          return
        }
        const [mask, steer, pedal] = Array.isArray(input) ? input : [input]
        const steering = steer ?? undefined
        if (typeof mask !== 'number' || !Number.isInteger(mask) || mask < 0 || mask > 31 ||
            (steering !== undefined && (typeof steering !== 'number' || !Number.isFinite(steering) || Math.abs(steering) > 1)) ||
            (pedal !== undefined && (typeof pedal !== 'number' || !Number.isFinite(pedal) || pedal <= 0 || pedal > 1))) return
        player.controls = { boost: !!(mask & 16), gas: !!(mask & 1), brake: !!(mask & 2), left: !!(mask & 4), right: !!(mask & 8), steering, pedal }
        player.expires = performance.now() + 500
      })
      peer.on('close', () => {
        awaitingPong.delete(peer)
        if (closed) return
        delete room.players[slot]
        if (!room.players.some(Boolean)) {
          rooms.delete(code)
          room.world.destroy()
        }
      })
    })
  }
  server.on('upgrade', onUpgrade)
  const heartbeat = setInterval(() => {
    for (const peer of ws.clients) {
      if (awaitingPong.has(peer)) peer.terminate()
      else {
        awaitingPong.add(peer)
        peer.ping()
      }
    }
  }, 15000)
  heartbeat.unref()
  const timer = setInterval(() => {
    const now = performance.now()
    carry = rooms.size ? Math.min(carry + (now - clock) / 1000, fixedStep * 8) : 0
    clock = now
    while (carry >= fixedStep) {
      carry -= fixedStep
      tick++
      const send = tick % 4 === 0
      if (send) sequence++
      for (const { players, world, reset } of rooms.values()) {
        players.forEach(player => {
          if (player) stepLabCar(player.car, player.expires > now ? player.controls : idleControls)
        })
        const [a, b] = players
        if (a && b && a.car.phase !== 'crashed' && b.car.phase !== 'crashed') resolveCarContact(a.car, b.car)
        world.step([a?.car, b?.car])
        if (!send) continue
        const carPose = (player: Driver | undefined): BoxCarPose | null => player
          ? [player.car.x, player.car.y, player.car.z, player.car.heading, player.car.pitch, player.car.roll, player.car.phase, player.car.charge ?? 1, player.car.slide ?? 0]
          : null
        const cars: PlaytestFrame['cars'] = [carPose(a), carPose(b)]
        const book = world.pose()
        players.forEach((player, slot) => {
          if (!player) return
          const { socket } = player
          if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 8192) {
            const frame: PlaytestFrame = { sequence, reset, slot, cars, book }
            socket.send(JSON.stringify(frame))
          }
        })
      }
    }
  }, 8)
  timer.unref()
  return () => {
    closed = true
    clearInterval(timer)
    clearInterval(heartbeat)
    server.off('upgrade', onUpgrade)
    ws.clients.forEach(peer => peer.terminate())
    ws.close()
    for (const { world } of rooms.values()) world.destroy()
    rooms.clear()
  }
}
