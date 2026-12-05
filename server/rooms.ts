import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { RoomPerformanceMetrics } from './performance-metrics.ts'
import { fixedStep, stepCar } from '../src/driving.ts'
import { encodeSnapshot, idleControls, isDriverOut, maxDrivers, parseDriverName, reconnectGraceMs, startingLives, raceLaps, roomCodePattern, roomPath, spawnForSlot } from '../src/room-protocol.ts'
import type { DriveInput, PlayerState, RaceMode, RacePhase, RaceSetup, RoomSnapshot } from '../src/room-protocol.ts'
import { advanceLap, compareTrackProgress, restartCar, restartSite } from './laps.ts'
import { resolveCarContact } from './car-contact.ts'
import { applyRaceSetup, resetReadiness } from './race-setup.ts'
import { stepElimination } from './elimination.ts'
import type { EliminationState } from './elimination.ts'
import type { LapProgress } from './laps.ts'

interface Player extends PlayerState, LapProgress {
  socket: WebSocket
  resumeKey?: string
  disconnectTimer?: ReturnType<typeof setTimeout>
  controls: DriveInput['controls']
  steeringProbe?: number
  inputExpires: number
}

interface Room {
  lastSnapshotTick: number
  lastSnapshotIdle?: boolean
  snapshotDirty: boolean
  players: Map<number, Player>
  mode: RaceMode
  elimination?: EliminationState
  lives?: number[]
  roundWinner?: number
  outOfRound?: number[]
  hostKey?: string
  setup: RaceSetup
  phase: RacePhase
  startTick: number
  round: number
  order: number[]
  interrupted: boolean
}

export function handleRoomAction(room: Room, tick: number, slot: number, command: object & { action: unknown }) {
  if (room.phase === 'finished' && command.action === 'lobby' && 'revision' in command && command.revision === room.setup.revision) {
    resetReadiness(room.setup)
    room.setup.returnedBy = slot
    room.phase = 'practice'
    room.interrupted = false
    room.elimination = undefined
    room.roundWinner = undefined
    room.outOfRound = undefined
    room.lives = undefined
    room.order = []
    room.round++
    for (const player of room.players.values()) resetPlayer(player, spawnForSlot(player.slot))
  } else if ((room.phase === 'practice' || room.phase === 'finished') &&
      (room.players.size >= 2 || command.action === 'mode') &&
      ((command.action !== 'start' && command.action !== 'rematch') ||
        [...room.players.values()].every(player => !player.disconnectTimer)) &&
      applyRaceSetup(room.setup, slot, command, room.phase === 'finished', [...room.players.keys()])) {
    startRace(room, tick, room.setup.mode)
  }
}

export function startRace(room: Room, tick: number, mode: RaceMode) {
  room.mode = mode
  room.lives = mode === 'elimination'
    ? Array.from({ length: Math.max(...room.players.keys()) + 1 }, (_, slot) => room.players.has(slot) ? startingLives : 0)
    : undefined
  room.roundWinner = undefined
  room.order = []
  resetReadiness(room.setup)
  beginRound(room, tick)
}

function resetPlayer(player: Player, car: PlayerState['car'], nextGate = 0) {
  player.car = car
  player.laps = 0
  player.nextGate = nextGate
  releasePlayerInput(player)
}

function releasePlayerInput(player: Player) {
  player.controls = idleControls
  player.inputExpires = 0
  player.steeringProbe = undefined
  player.appliedSteeringProbe = undefined
}

function beginRound(room: Room, tick: number, site?: ReturnType<typeof restartSite>) {
  const spawn = spawnForSlot(0)
  room.elimination = room.mode === 'elimination' ? { x: site?.x ?? spawn.x, y: site?.y ?? spawn.y, outsideTicks: [] } : undefined
  room.phase = 'countdown'
  room.round++
  room.startTick = tick + Math.round(3 / fixedStep)
  room.outOfRound = undefined
  room.interrupted = false
  const entrants = [...room.players.values()].filter(({ slot }) => !isDriverOut(room, slot))
    .sort((a, b) => a.slot - b.slot)
  for (const [index, player] of entrants.entries()) {
    const car = site ? restartCar(site, index) : spawnForSlot(room.lives ? index : player.slot)
    resetPlayer(player, car, site?.nextGate)
  }
}

export function stepRoom(room: Room, tick: number) {
  if (room.phase === 'countdown' && tick >= room.startTick) room.phase = 'racing'
  const racing = room.phase === 'racing'
  const openRunoff = racing && room.elimination !== undefined
  const active = room.phase === 'practice' || racing
  const drivers = active ? [...room.players.values()].filter((player) => (!racing || (room.elimination ? !isDriverOut(room, player.slot) : player.laps < raceLaps))) : []
  const previous = racing ? drivers.map(({ car }) => ({ x: car.x, y: car.y })) : []

  for (const player of drivers) {
    const inputActive = tick < player.inputExpires
    stepCar(player.car, inputActive ? player.controls : idleControls, openRunoff)
    if (inputActive) player.appliedSteeringProbe = player.steeringProbe
  }

  for (let a = 0; a < drivers.length; a++) {
    for (let b = a + 1; b < drivers.length; b++) resolveCarContact(drivers[a].car, drivers[b].car, openRunoff)
  }
  if (!racing) return

  const finishers: Array<{ slot: number; fraction: number }> = []
  for (const [index, player] of drivers.entries()) {
    const fraction = advanceLap(player, previous[index], player.car, openRunoff)
    if (room.mode === 'laps' && fraction !== undefined && player.laps === raceLaps) {
      player.car.vx = 0
      player.car.vy = 0
      finishers.push({ slot: player.slot, fraction })
    }
  }
  if (room.elimination && room.lives) {
    const result = stepElimination(room.elimination, drivers)
    if (!result) return
    const { winner, losers } = result
    room.outOfRound ??= []
    for (const slot of losers) {
      room.outOfRound.push(slot)
      if (--room.lives[slot] === 0) room.order.unshift(slot)
      const driver = room.players.get(slot)!
      driver.car.vx = driver.car.vy = 0
      releasePlayerInput(driver)
    }
    if (drivers.length - losers.length > 1) return

    room.roundWinner = winner.slot
    const remaining = room.players.size - room.order.length
    if (remaining > 1) {
      beginRound(room, tick, restartSite(winner.car, remaining))
    } else {
      room.order.unshift(winner.slot)
      room.phase = 'finished'
      winner.car.vx = winner.car.vy = 0
    }
    return
  }
  finishers.sort((a, b) => a.fraction - b.fraction || a.slot - b.slot)
  for (const { slot } of finishers) room.order.push(slot)
  if (room.order.length >= 2 && room.order.length === room.players.size) room.phase = 'finished'
}

function isInput(value: unknown): value is DriveInput {
  if (!value || typeof value !== 'object') return false
  const input = value as Partial<DriveInput>
  const controls = input.controls
  return Number.isSafeInteger(input.round) &&
    (input.steeringProbe === undefined || (Number.isSafeInteger(input.steeringProbe) && input.steeringProbe >= 0)) &&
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
        players: new Map(), lastSnapshotTick: 0, snapshotDirty: true, mode: 'laps', phase: 'practice', setup: { mode: 'laps', revision: 0, ready: [] }, startTick: 0, round: 0, order: [], interrupted: false,
      }
      rooms.set(code, room)
      const players = room.players
      const resumeKey = /^[a-f0-9]{32}$/.test(peer.protocol) ? peer.protocol : undefined
      const previous = resumeKey && [...players.values()].find(player => player.resumeKey === resumeKey)
      if (!previous && room.phase !== 'practice') {
        peer.close(4002, 'Race in progress')
        return
      }
      const hostReserved = !!room.hostKey && room.hostKey !== resumeKey && !players.has(0)
      const occupied = players.size + Number(hostReserved)
      const available = occupied < maxDrivers
        ? Array.from({ length: maxDrivers }, (_, slot) => slot)
          .find(slot => !players.has(slot) && (slot > 0 || !hostReserved))
        : undefined
      const slot = previous ? previous.slot : available
      if (slot === undefined) {
        peer.close(4001, 'Room is full')
        return
      }
      if (slot === 0 && resumeKey) room.hostKey = resumeKey
      const player: Player = previous || {
        slot, resumeKey, socket: peer, car: spawnForSlot(slot), controls: idleControls, inputExpires: 0, laps: 0, nextGate: 0,
      }
      const replacedSocket = previous ? previous.socket : undefined
      player.socket = peer
      players.set(slot, player)
      room.snapshotDirty = true
      resetReadiness(room.setup)
      if (previous) {
        clearTimeout(player.disconnectTimer)
        player.disconnectTimer = undefined
        releasePlayerInput(player)
        // Install the new connection before closing the old socket.
        replacedSocket?.close(4003, 'Driver connected elsewhere')
      }
      function removePlayer() {
        players.delete(player.slot)
        room.snapshotDirty = true
        resetReadiness(room.setup)
        if (!players.size) rooms.delete(code)
        else if (room.phase !== 'practice') {
          room.interrupted = room.phase !== 'finished'
          room.phase = 'practice'
          room.round++
          room.elimination = undefined
          room.lives = undefined
          room.roundWinner = undefined
          room.outOfRound = undefined
          room.order = []
          for (const remaining of players.values()) resetPlayer(remaining, remaining.car)
        }
      }
      peer.on('close', (status, reason) => {
        if (closed || player.socket !== peer) return
        if (!player.resumeKey || status === 1008 || (status === 1000 && reason.toString() === 'Left room')) {
          removePlayer()
          return
        }
        releasePlayerInput(player)
        resetReadiness(room.setup)
        room.snapshotDirty = true
        player.disconnectTimer = setTimeout(removePlayer, reconnectGraceMs)
        player.disconnectTimer.unref()
      })
      peer.on('message', (data, isBinary) => {
        if (player.socket !== peer) return
        let inputs: unknown
        try {
          if (!isBinary) inputs = JSON.parse(data.toString())
        } catch {
          peer.close(1008, 'Invalid inputs')
          return
        }
        if (inputs && typeof inputs === 'object' && 'name' in inputs) {
          const name = parseDriverName(inputs.name)
          if (name && name !== player.name) {
            player.name = name
            room.snapshotDirty = true
          }
          return
        }
        if (inputs && typeof inputs === 'object' && 'action' in inputs) {
          room.snapshotDirty = true
          handleRoomAction(room, tick, slot, inputs)
          return
        }
        if (inputs === 'start' || inputs === 'start-elimination') return
        if (inputs === 'reset') {
          if (room.phase === 'practice') {
            player.car = spawnForSlot(slot)
            room.snapshotDirty = true
          }
          return
        }
        if (!isInput(inputs)) {
          peer.close(1008, 'Invalid driving input')
          return
        }
        if (inputs.round !== room.round || (room.phase !== 'practice' && room.phase !== 'racing')) return
        if (isDriverOut(room, slot)) return
        player.controls = inputs.controls
        player.steeringProbe = inputs.steeringProbe
        player.inputExpires = tick + Math.round(0.25 / fixedStep)
      })
      peer.send(JSON.stringify({ slot }))
    })
  })

  const metrics = process.env.RALLY_PERF_LOG === '1' ? new RoomPerformanceMetrics() : undefined
  const metricsTimer = metrics && setInterval(() => {
    let drivers = 0
    for (const room of rooms.values()) drivers += room.players.size
    metrics.log(rooms.size, drivers)
  }, 10_000)
  metricsTimer?.unref()

  const timer = setInterval(() => {
    const now = performance.now()
    const elapsed = now - lastTick
    accumulated += Math.min(elapsed, 100)
    lastTick = now
    let snapshotsDue = 0
    const previousTick = tick
    while (accumulated >= stepMs) {
      accumulated -= stepMs
      tick++
      if (tick % 6 === 0) snapshotsDue++
      for (const room of rooms.values()) stepRoom(room, tick)
    }
    if (metrics && rooms.size) metrics.simulation(tick - previousTick, performance.now() - now, Math.max(0, elapsed - 100))
    if (!snapshotsDue) return
    if (!rooms.size) {
      metrics?.idle()
      return
    }
    let activeBroadcast = false
    for (const room of rooms.values()) {
      const { players, phase, order, interrupted } = room
      const idle = phase === 'finished' || (phase === 'practice' &&
        [...players.values()].every(({ car, controls, inputExpires }) =>
          Math.hypot(car.vx, car.vy) < 1 && (tick >= inputExpires || !controls.gas && !controls.brake)))
      // Keep motion and race clocks at 20 Hz. Idle rooms still send status changes on the next broadcast.
      if (idle && room.lastSnapshotIdle && !room.snapshotDirty &&
          tick - room.lastSnapshotTick < Math.round(0.5 / fixedStep)) continue
      if (!idle && !activeBroadcast) {
        activeBroadcast = true
        if (metrics) metrics.broadcast(performance.now(), snapshotsDue)
      }
      room.lastSnapshotIdle = idle
      room.lastSnapshotTick = tick
      room.snapshotDirty = false
      const field = [...players.values()]
      if (room.mode === 'laps' && phase === 'racing') {
        const finishRank = (slot: number) => {
          const index = order.indexOf(slot)
          return index < 0 ? players.size : index
        }
        field.sort((a, b) => finishRank(a.slot) - finishRank(b.slot) || compareTrackProgress(a, b))
      }
      const snapshot: RoomSnapshot = {
        idle,
        time: tick * stepMs,
        round: room.round,
        players: field.map(({ slot, name, car, laps, appliedSteeringProbe, disconnectTimer }) =>
          ({ slot, name, car, laps, appliedSteeringProbe, reconnecting: !!disconnectTimer })),
        race: { mode: room.mode, setup: room.setup, camera: room.elimination, phase, countdown: phase === 'countdown' ? Math.ceil((room.startTick - tick) * fixedStep) : 0,
          order, interrupted, lives: room.lives, roundWinner: room.roundWinner, outOfRound: room.outOfRound },
      }
      const message = JSON.stringify(encodeSnapshot(snapshot))
      const payloadBytes = metrics ? Buffer.byteLength(message) : 0
      for (const { socket } of players.values()) {
        if (socket.readyState === WebSocket.OPEN) {
          const backlog = socket.bufferedAmount
          if (backlog > 64 * 1024) {
            metrics?.socket(backlog)
            socket.terminate()
          } else {
            metrics?.socket(backlog, payloadBytes)
            socket.send(message)
          }
        }
      }
    }
    if (!activeBroadcast) metrics?.idle()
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
    clearInterval(metricsTimer)
    metrics?.close()
    for (const room of rooms.values()) {
      for (const player of room.players.values()) clearTimeout(player.disconnectTimer)
    }
    for (const peer of wss.clients) peer.terminate()
    wss.close()
  }
  server.once('close', close)
  return close
}
