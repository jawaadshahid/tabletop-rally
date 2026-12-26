import { SteeringClock } from '../src/steering-timing.ts'
import { garageRace } from './garage-race.ts'
import { compareTrackProgress } from './laps.ts'
import type { GridSite } from './laps.ts'
import { courses, defaultCourse, isCourseId } from '../src/courses.ts'
import type { Course } from '../src/courses.ts'
import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { RoomPerformanceMetrics } from './performance-metrics.ts'
import { isCarIndex } from '../src/car-bounds.ts'
import { fixedStep } from '../src/driving.ts'
import { encodeSnapshot, idleControls, isDriverOut, maxDrivers, parseDriverName, reconnectGraceMs, startingLivesFor, raceLaps, roomCodePattern, roomPath } from '../src/room-protocol.ts'
import type { DriveInput, PlayerState, RaceMode, RacePhase, RaceSetup, RoomSnapshot, RoundVictory } from '../src/room-protocol.ts'
import { applyRaceSetup, clearStartingLives, resetReadiness } from './race-setup.ts'
import { stepElimination } from './elimination.ts'
import { negotiateSharedView, parseViewport } from '../src/track-camera.ts'
import type { SharedView } from '../src/track-camera.ts'
import type { EliminationState } from './elimination.ts'
import type { LapProgress } from './laps.ts'
import { bathroomRace } from './bathroom-race.ts'
import { gardenRace } from './garden-race.ts'
import { gamesRace } from './games-race.ts'
import { kitchenRace } from './kitchen-race.ts'
import { nurseryRace } from './nursery-race.ts'
import { officeRace } from './office-race.ts'
import { parseVoiceSignal } from '../src/voice-protocol.ts'
import type { VoiceMessage } from '../src/voice-protocol.ts'
import { voiceSession } from './voice-ice.ts'

interface Player extends PlayerState, LapProgress {
  leadSample?: number
  blockedBranch?: boolean
  voice?: RTCIceServer[]
  viewport?: SharedView
  socket: WebSocket
  resumeKey?: string
  disconnectTimer?: ReturnType<typeof setTimeout>
  controls: DriveInput['controls']
  steeringClock?: SteeringClock
  steeringProbe?: number
  inputExpires: number
}

const simulations = { garage: garageRace, desk: officeRace, games: gamesRace, bathroom: bathroomRace, garden: gardenRace, kitchen: kitchenRace, nursery: nurseryRace } satisfies Record<Course['id'], typeof garageRace>

interface Room {
  delivery?: { peak: number }
  lastSnapshotTick: number
  lastSnapshotIdle?: boolean
  snapshotDirty: boolean
  players: Map<number, Player>
  mode: RaceMode
  elimination?: EliminationState
  lives?: number[]
  roundWinner?: number
  roundVictory?: RoundVictory
  outOfRound?: number[]
  hostKey?: string
  setup: RaceSetup
  phase: RacePhase
  startTick: number
  round: number
  order: number[]
  interrupted: boolean
  desk: ReturnType<typeof simulations[keyof typeof simulations]>
}

export function handleRoomAction(room: Room, tick: number, slot: number, command: object & { action: unknown }) {
  const trackBefore = room.setup.track
  if (room.phase !== 'practice' && command.action === 'lobby' && 'revision' in command && command.revision === room.setup.revision) {
    resetReadiness(room.setup)
    room.setup.returnedBy = slot
    room.phase = 'practice'
    room.interrupted = false
    room.elimination = undefined
    room.roundWinner = undefined
    room.roundVictory = undefined
    room.outOfRound = undefined
    room.lives = undefined
    room.order = []
    room.round++
    resetGrid(room)
  } else if ((room.phase === 'practice' || room.phase === 'finished') &&
      (room.players.size >= 2 || command.action === 'mode' || command.action === 'track' || command.action === 'lives') &&
      ((command.action !== 'start' && command.action !== 'rematch') ||
        [...room.players.values()].every(player => !player.disconnectTimer)) &&
      applyRaceSetup(room.setup, slot, command, room.phase === 'finished', [...room.players.keys()])) {
    startRace(room, tick, room.setup.mode)
  }
  if (trackBefore !== room.setup.track) {
    room.round++
    resetGrid(room)
  }
}

export function startRace(room: Room, tick: number, mode: RaceMode) {
  room.mode = mode
  room.lives = mode === 'elimination'
    ? Array.from({ length: Math.max(...room.players.keys()) + 1 }, (_, slot) => room.players.has(slot) ? startingLivesFor(room.setup, slot) : 0)
    : undefined
  room.roundWinner = undefined
  room.roundVictory = undefined
  room.order = []
  room.desk = simulations[room.setup.track ?? defaultCourse]()
  resetReadiness(room.setup)
  beginRound(room, tick)
}

function resetPlayer(player: Player, car: PlayerState['car'], nextGate = 0) {
  player.car = car
  player.laps = 0
  player.nextGate = nextGate
  player.sample = undefined
  releasePlayerInput(player)
}

function resetGrid(room: Room) {
  room.desk = simulations[room.setup.track ?? defaultCourse]()
  for (const player of room.players.values()) {
    resetPlayer(player, room.desk.join(player.slot).car)
  }
}

function releasePlayerInput(player: Player) {
  player.controls = idleControls
  player.inputExpires = 0
  player.steeringClock = undefined
  player.steeringProbe = undefined
  player.appliedSteeringProbe = undefined
}

function beginRound(room: Room, tick: number, site?: GridSite) {
  const course = courses[room.setup.track ?? defaultCourse]
  room.phase = 'countdown'
  room.round++
  room.startTick = tick + Math.round(3 / fixedStep)
  room.outOfRound = undefined
  room.interrupted = false
  const entrants = [...room.players.values()].filter(({ slot }) => !isDriverOut(room, slot))
    .sort((a, b) => a.slot - b.slot)
  for (const [index, player] of entrants.entries()) {
    resetPlayer(player, room.desk.join(player.slot, site, room.lives ? index : player.slot).car, site?.nextGate)
  }
  const leader = entrants[0]?.car
  room.elimination = room.mode === 'elimination' && leader ? {
    x: site?.x ?? course.start.x, y: site?.y ?? course.start.y, z: leader.z, outsideTicks: [],
    boundary: negotiateSharedView(entrants.map(player => player.viewport)),
  } : undefined
}

export function stepRoom(room: Room, tick: number) {
  if (room.phase === 'countdown' && tick >= room.startTick) room.phase = 'racing'
  const course = courses[room.setup.track ?? defaultCourse]
  const racing = room.phase === 'racing'
  const active = room.phase === 'practice' || racing
  const drivers = active ? [...room.players.values()].filter((player) => (!racing || (room.elimination ? !isDriverOut(room, player.slot) : player.laps < raceLaps))) : []
  if (!active) return
  const finishers = room.desk.step(drivers.map(player => {
    const inputActive = tick < player.inputExpires
    if (inputActive && player.appliedSteeringProbe !== player.steeringProbe) {
      player.appliedSteeringProbe = player.steeringProbe
      player.steeringClock?.apply(performance.now())
    }
    return { slot: player.slot, controls: inputActive ? player.controls : idleControls }
  }), !racing || !room.elimination, racing)
  for (const player of drivers) {
    const driver = room.desk.driver(player.slot)
    player.car = driver.car
    if (racing) {
      player.laps = driver.laps
      player.nextGate = driver.gate
      player.sample = 'sample' in driver ? driver.sample : undefined
      player.leadSample = 'leadSample' in driver ? driver.leadSample : undefined
      player.blockedBranch = 'blockedBranch' in driver ? driver.blockedBranch : undefined
    }
  }
  if (racing && room.elimination) finishEliminationStep(room, tick, drivers, course)
  else if (racing) recordFinishers(room, finishers.filter(({ slot }) => room.players.get(slot)?.laps === raceLaps))
}

function finishEliminationStep(room: Room, tick: number, drivers: Player[], course: Course) {
  if (!room.elimination || !room.lives) return
  const result = stepElimination(room.elimination, drivers, course)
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
    const { x, y, z } = room.elimination
    const motion = room.desk.driver(winner.slot)?.car
    room.roundVictory = {
      car: { x: winner.car.x, y: winner.car.y, z: winner.car.z, heading: winner.car.heading, vx: 0, vy: 0 },
      camera: { x, y, z },
      ...(motion && { desk: { pitch: motion.pitch, roll: motion.roll, phase: motion.phase } }),
    }
    const unwrapped = course.levels ? room.elimination.garageProgress?.[winner.slot] : undefined
    const n = course.points.length
    const progress = unwrapped === undefined ? course.locate(winner.car.x, winner.car.y, winner.car.z).sample : ((unwrapped % n) + n) % n
    const site = progress!==undefined ? room.desk.restartNear(progress, remaining)
      : undefined
    beginRound(room, tick, site)
  } else {
    room.order.unshift(winner.slot)
    room.phase = 'finished'
    winner.car.vx = winner.car.vy = 0
  }
}

function recordFinishers(room: Room, finishers: Array<{ slot: number; fraction: number }>) {
  finishers.sort((a, b) => a.fraction - b.fraction || a.slot - b.slot)
  for (const { slot } of finishers) {
    const { car } = room.players.get(slot)!
    car.vx = car.vy = 0
    room.order.push(slot)
  }
  if (room.order.length >= 2 && room.order.length === room.players.size) room.phase = 'finished'
}

function isInput(value: unknown): value is DriveInput {
  if (!value || typeof value !== 'object') return false
  const input = value as Partial<DriveInput>
  const controls = input.controls
  return Number.isSafeInteger(input.round) &&
    (input.steeringProbe === undefined || (Number.isSafeInteger(input.steeringProbe) && input.steeringProbe >= 0)) &&
    !!controls && typeof controls.left === 'boolean' && typeof controls.right === 'boolean' &&
    typeof controls.gas === 'boolean' && typeof controls.brake === 'boolean' &&
    (controls.boost === undefined || typeof controls.boost === 'boolean') &&
    (controls.steering === undefined ||
      (Number.isFinite(controls.steering) && Math.abs(controls.steering) <= 1)) &&
    (controls.pedal === undefined ||
      (Number.isFinite(controls.pedal) && controls.pedal > 0 && controls.pedal <= 1))
}

export function attachRooms(server: HttpServer, { delivery = false } = {}) {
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
      // The host's solo choice only seeds a new room. Guests and reconnects cannot change it.
      const requested = url.searchParams.get('track')
      const track = isCourseId(requested) ? requested : defaultCourse
      const diagnostic = delivery && url.searchParams.get('delivery') === '1' && track === 'desk'
      // Traces run in a fresh one-driver room. Never instrument an existing room.
      const existing = rooms.get(code)
      if (existing && (diagnostic || existing.delivery)) {
        peer.close(4001, 'Private practice')
        return
      }
      const room: Room = existing ?? {
        delivery: diagnostic ? { peak: 0 } : undefined,
        desk: simulations[track](), players: new Map(), lastSnapshotTick: 0, snapshotDirty: true, mode: 'laps', phase: 'practice', setup: { mode: 'laps', track, revision: 0, ready: [] }, startTick: 0, round: 0, order: [], interrupted: false,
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
        slot, resumeKey, socket: peer, car: room.desk.join(slot).car,
        controls: idleControls, inputExpires: 0, laps: 0, nextGate: 0,
      }
      const replacedSocket = previous ? previous.socket : undefined
      const hadVoice = player.voice
      player.voice = undefined
      player.socket = peer
      players.set(slot, player)
      room.snapshotDirty = true
      resetReadiness(room.setup)
      function sendVoice(target: Player, message: VoiceMessage) {
        if (target.socket.readyState === WebSocket.OPEN && target.socket.bufferedAmount < 4096) {
          target.socket.send(JSON.stringify(message))
        }
      }
      function updateVoiceRoster() {
        const joined = [...players.values()].filter(driver => driver.voice)
        const slots = joined.map(driver => driver.slot)
        for (const driver of joined) {
          sendVoice(driver, { voice: 'roster', slots, iceServers: driver.voice! })
        }
      }
      const setVoice = voiceSession(code, slot, servers => {
        if (closed || player.socket !== peer) return
        const wasJoined = !!player.voice
        player.voice = servers
        if (wasJoined !== !!servers) updateVoiceRoster()
        else if (servers) {
          const slots = [...players.values()].filter(p => p.voice).map(p => p.slot)
          sendVoice(player, { voice: 'roster', slots, iceServers: servers })
        }
      })
      if (hadVoice) updateVoiceRoster()
      let voiceWindow = 0, voiceCount = 0
      if (previous) {
        clearTimeout(player.disconnectTimer)
        player.disconnectTimer = undefined
        releasePlayerInput(player)
        // Install the new connection before closing the old socket.
        replacedSocket?.close(4003, 'Driver connected elsewhere')
      }
      function removePlayer() {
        players.delete(player.slot)
        clearStartingLives(room.setup, player.slot)
        room.desk.leave(player.slot)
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
          resetGrid(room)
        }
      }
      peer.on('close', (status, reason) => {
        setVoice(false)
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
        if (inputs && typeof inputs === 'object' && 'voice' in inputs) {
          const now = performance.now()
          if (now - voiceWindow >= 1000) { voiceWindow = now; voiceCount = 0 }
          if (++voiceCount > 120) return
          if (inputs.voice === 'join' || inputs.voice === 'leave') {
            setVoice(inputs.voice === 'join')
          } else if (player.voice && inputs.voice === 'signal' && 'to' in inputs &&
              typeof inputs.to === 'number' && 'signal' in inputs) {
            const target = players.get(inputs.to)
            const signal = parseVoiceSignal(inputs.signal)
            if (target?.voice && target !== player && signal) {
              sendVoice(target, { voice: 'signal', from: slot, signal })
            }
          }
          return
        }
        if (inputs && typeof inputs === 'object' && 'viewport' in inputs) {
          const viewport = parseViewport(inputs.viewport)
          // The latest valid report is considered at the next round only.
          if (viewport) player.viewport = viewport
          return
        }
        if (inputs && typeof inputs === 'object' && 'model' in inputs) {
          const index = inputs.model
          if (room.phase === 'practice' && isCarIndex(index)) {
            player.model = index
            room.snapshotDirty = true
          }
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
            const driver = room.desk.driver(slot)
            driver.recover()
            player.car = driver.car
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
        if (inputs.steeringProbe === undefined) player.steeringClock = undefined
        else if (inputs.steeringProbe !== player.steeringProbe) {
          player.steeringClock ??= new SteeringClock()
          player.steeringClock.receive(inputs.steeringProbe, performance.now())
        }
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
      for (const room of rooms.values()) {
        if (room.delivery) room.delivery.peak = Math.max(room.delivery.peak, elapsed)
        stepRoom(room, tick)
      }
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
      const idle = phase === 'finished' || (phase === 'practice' && !room.desk.moving &&
        [...players.values()].every(({ car, controls, inputExpires }) =>
          Math.hypot(car.vx, car.vy, car.vz ?? 0) < 1 && (tick >= inputExpires || !controls.gas && !controls.brake && !controls.boost)))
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
        const course = courses[room.setup.track ?? defaultCourse]
        field.sort((a, b) => finishRank(a.slot) - finishRank(b.slot) || compareTrackProgress(a, b, course))
      }
      const snapshot: RoomSnapshot = {
        idle,
        time: tick * stepMs,
        round: room.round,
        players: field.map(({ slot, model, name, car, laps, appliedSteeringProbe, disconnectTimer }) => {
          const driver = room.desk.driver(slot)
          const desk = driver && { pitch: driver.car.pitch, roll: driver.car.roll, phase: driver.car.phase,
            recovery: driver.recovery, missed: driver.missed, slide: driver.car.slide }
          return { slot, model, name, car, laps, appliedSteeringProbe, reconnecting: !!disconnectTimer, desk }
        }),
        deskProps: room.desk.propChanges(),
        ...('garageState' in room.desk && { garage: room.desk.garageState() }),
        race: { mode: room.mode, setup: room.setup, camera: room.elimination, phase, countdown: phase === 'countdown' ? Math.ceil((room.startTick - tick) * fixedStep) : 0,
          order, interrupted, lives: room.lives, roundWinner: room.roundWinner, outOfRound: room.outOfRound,
          roundVictory: phase === 'countdown' && room.roundWinner !== undefined ? room.roundVictory : undefined },
      }
      const wire = encodeSnapshot(snapshot)
      for (const player of field) {
        const timing = player.steeringClock?.sample(performance.now())
        if (timing) {
          wire.timings ??= {}
          wire.timings[player.slot] = timing
        }
      }
      if (room.delivery) {
        wire.delivery = [performance.now(), room.delivery.peak, field[0]?.socket.bufferedAmount ?? 0]
        room.delivery.peak = 0
      }
      const message = JSON.stringify(wire)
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
