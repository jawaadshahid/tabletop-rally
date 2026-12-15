import { deskCrashed, deskGrounded, deskSurface } from '../src/desk-drop.ts'
import { courses, defaultCourse, isPastRoad, projectedPosition } from '../src/courses.ts'
import type { Course } from '../src/courses.ts'
import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { RoomPerformanceMetrics } from './performance-metrics.ts'
import { fixedStep, stepCar } from '../src/driving.ts'
import { encodeSnapshot, idleControls, isDriverOut, maxDrivers, parseDriverName, reconnectGraceMs, startingLives, raceLaps, roomCodePattern, roomPath, spawnForSlot } from '../src/room-protocol.ts'
import type { DriveInput, PlayerState, RaceMode, RacePhase, RaceSetup, RoomSnapshot, RoundVictory } from '../src/room-protocol.ts'
import { advanceLap, compareTrackProgress, restartCar, restartSite, safeSample, portalGate } from './laps.ts'
import { resolveCarContact } from './car-contact.ts'
import { applyRaceSetup, resetReadiness } from './race-setup.ts'
import { stepElimination } from './elimination.ts'
import type { EliminationState } from './elimination.ts'
import type { LapProgress } from './laps.ts'
import { circuit } from '../src/desk-drop-solo-physics.ts'
import { deskRace } from './desk-drop-race.ts'
import { checkmateLocation, checkmateRace } from './checkmate-race.ts'
import { parseVoiceSignal } from '../src/voice-protocol.ts'
import type { VoiceMessage } from '../src/voice-protocol.ts'
import { roomIceServers } from './voice-ice.ts'

interface Player extends PlayerState, LapProgress {
  voice?: boolean
  socket: WebSocket
  resumeKey?: string
  disconnectTimer?: ReturnType<typeof setTimeout>
  controls: DriveInput['controls']
  steeringProbe?: number
  inputExpires: number
  lastSafe?: number
  boostAt?: number
  routeBranch?: boolean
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
  roundVictory?: RoundVictory
  outOfRound?: number[]
  hostKey?: string
  setup: RaceSetup
  phase: RacePhase
  startTick: number
  round: number
  order: number[]
  interrupted: boolean
  desk?: ReturnType<typeof deskRace> | ReturnType<typeof checkmateRace>
  portal?: { queue: number[]; releaseAt?: number; released: number }
}

function createSpatialRace(track: RaceSetup['track']) {
  if (track === 'desk') return deskRace()
  if (track === 'games') return checkmateRace()
}

export function handleRoomAction(room: Room, tick: number, slot: number, command: object & { action: unknown }) {
  const trackBefore = room.setup.track
  if (room.phase === 'finished' && command.action === 'lobby' && 'revision' in command && command.revision === room.setup.revision) {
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
      (room.players.size >= 2 || command.action === 'mode' || command.action === 'track') &&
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
    ? Array.from({ length: Math.max(...room.players.keys()) + 1 }, (_, slot) => room.players.has(slot) ? startingLives : 0)
    : undefined
  room.roundWinner = undefined
  room.roundVictory = undefined
  room.order = []
  disposeSpatialRace(room)
  room.desk = createSpatialRace(room.setup.track)
  resetReadiness(room.setup)
  beginRound(room, tick)
}

function resetPlayer(player: Player, car: PlayerState['car'], nextGate = 0) {
  player.car = car
  player.laps = 0
  player.nextGate = nextGate
  player.lastSafe = undefined
  player.routeBranch = undefined
  player.boostAt = undefined
  player.inPortal = undefined
  releasePlayerInput(player)
}

function disposeSpatialRace(room: Room) {
  if (room.desk && 'dispose' in room.desk) room.desk.dispose()
}

function resetGrid(room: Room) {
  disposeSpatialRace(room)
  room.desk = createSpatialRace(room.setup.track)
  for (const player of room.players.values()) {
    resetPlayer(player, room.desk?.join(player.slot).car ?? spawnForSlot(player.slot, room.setup.track))
  }
}

function releasePlayerInput(player: Player) {
  player.controls = idleControls
  player.inputExpires = 0
  player.steeringProbe = undefined
  player.appliedSteeringProbe = undefined
}

function beginRound(room: Room, tick: number, site?: ReturnType<typeof restartSite>) {
  const course = courses[room.setup.track ?? defaultCourse]
  const spawn = site ?? spawnForSlot(0,course.id)
  room.portal = undefined
  room.elimination = room.mode === 'elimination' ? { ...projectedPosition(course,spawn.x,spawn.y), outsideTicks: [] } : undefined
  room.phase = 'countdown'
  room.round++
  room.startTick = tick + Math.round(3 / fixedStep)
  room.outOfRound = undefined
  room.interrupted = false
  const entrants = [...room.players.values()].filter(({ slot }) => !isDriverOut(room, slot))
    .sort((a, b) => a.slot - b.slot)
  if (room.desk) {
    for (const [index, player] of entrants.entries()) {
      resetPlayer(player, room.desk.join(player.slot, site, room.lives ? index : player.slot).car, site?.nextGate)
    }
    const leader = entrants[0]?.car
    if (room.elimination && leader) {
      const start = site ?? (course.id === 'desk' ? circuit.start : course.start)
      room.elimination = { x: start.x, y: start.y,
        z: leader.z, outsideTicks: [] }
    }
    return
  }
  for (const [index, player] of entrants.entries()) {
    const car = site ? restartCar(site, index) : spawnForSlot(room.lives ? index : player.slot,course.id)
    resetPlayer(player, car, site?.nextGate)
    if (course.id === 'desk') player.car.z=deskSurface(car.x,car.y)?.height
    if (course.open) player.lastSafe = course.locate(car.x,car.y).sample
  }
}

function placeOnCourse(player:Player,course:Course,sample:number,lateral=0) {
  player.car = { ...course.pose(sample,lateral),vx:0,vy:0 }
  if (course.id === 'desk') player.car.z=deskSurface(player.car.x,player.car.y)?.height
  player.lastSafe = sample
  releasePlayerInput(player)
}

function updatePortal(room:Room,drivers:Player[],course:Course,tick:number) {
  const portal = course.portal
  if (!portal) return
  const entrance = course.pose(portal.entrance)
  const exit = course.pose(portal.exit+1.5)
  const gate = portalGate(course)
  for (const player of drivers) {
    if (player.inPortal || player.nextGate !== gate ||
        Math.hypot(player.car.x-entrance.x,player.car.y-entrance.y)>32) continue
    if (!room.elimination) {
      placeOnCourse(player,course,portal.exit+1.5,(player.slot-1.5)*22)
    } else if (!room.portal?.releaseAt) {
      room.portal ??= { queue:[],released:0 }
      room.portal.queue.push(player.slot)
      player.inPortal = true
      releasePlayerInput(player)
    }
  }
  const batch = room.portal
  if (!batch) return
  if (!batch.releaseAt && drivers.every(driver=>driver.inPortal)) batch.releaseAt = tick+Math.round(.42/fixedStep)
  if (batch.releaseAt !== undefined && tick >= batch.releaseAt) {
    const slot = batch.queue[batch.released]
    const player = drivers.find(driver=>driver.slot===slot)
    if (player) {
      placeOnCourse(player,course,portal.exit+1.5,(1.5-batch.released)*25)
      player.inPortal = undefined
    }
    batch.released++
    batch.releaseAt += Math.round(.14/fixedStep)
    if (batch.released === batch.queue.length) room.portal = undefined
  }
  const anchor = batch.releaseAt === undefined ? entrance : exit
  return projectedPosition(course,anchor.x,anchor.y)
}

export function stepRoom(room: Room, tick: number) {
  if (room.phase === 'countdown' && tick >= room.startTick) room.phase = 'racing'
  const course = courses[room.setup.track ?? defaultCourse]
  const racing = room.phase === 'racing'
  const active = room.phase === 'practice' || racing
  const drivers = active ? [...room.players.values()].filter((player) => (!racing || (room.elimination ? !isDriverOut(room, player.slot) : player.laps < raceLaps))) : []
  if (room.desk) {
    if (!active) return
    const finishers = room.desk.step(drivers.map(player => {
      const inputActive = tick < player.inputExpires
      if (inputActive) player.appliedSteeringProbe = player.steeringProbe
      return { slot: player.slot, controls: inputActive ? player.controls : idleControls }
    }), !racing || !room.elimination)
    for (const player of drivers) {
      const driver = room.desk.driver(player.slot)
      player.car = driver.car
      player.routeBranch = 'branch' in driver && driver.branch === true
      if (racing) {
        player.laps = driver.laps
        player.nextGate = driver.gate
      }
    }
    if (racing && room.elimination) finishEliminationStep(room, tick, drivers, course.id === 'desk' ? circuit : course)
    else if (racing) recordFinishers(room, finishers.filter(({ slot }) => room.players.get(slot)?.laps === raceLaps))
    return
  }
  const previous = racing ? drivers.map(({ car }) => ({ x: car.x, y: car.y })) : []

  for (const player of drivers) {
    if (player.inPortal) continue
    const inputActive = tick < player.inputExpires
    stepCar(player.car, inputActive ? player.controls : idleControls,course)
    const boost = course.boost
    if (boost && tick >= (player.boostAt ?? 0) &&
        Math.hypot(player.car.x-boost.x,player.car.y-boost.y)<boost.radius) {
      player.car.vx += Math.cos(player.car.heading)*165
      player.car.vy += Math.sin(player.car.heading)*165
      player.boostAt = tick + Math.round(3/fixedStep)
    }
    if (inputActive) player.appliedSteeringProbe = player.steeringProbe
  }

  const physical = drivers.filter(player=>!player.inPortal)
  for (let a = 0; a < physical.length; a++) {
    for (let b = a + 1; b < physical.length; b++) resolveCarContact(physical[a].car,physical[b].car,course)
  }
  if (!racing) {
    if (course.id === 'desk') {
      for (const player of drivers) {
        if (deskCrashed(player.car)) resetPlayer(player,spawnForSlot(player.slot,course.id))
      }
    }
    return
  }

  const anchor = updatePortal(room,drivers,course,tick)
  const finishers: Array<{ slot: number; fraction: number }> = []
  for (const [index, player] of drivers.entries()) {
    if (player.inPortal || Math.hypot(player.car.x-previous[index].x,player.car.y-previous[index].y)>75) continue
    if (course.id === 'desk' && !deskGrounded(player.car)) {
      if (!room.elimination && deskCrashed(player.car)) placeOnCourse(player,course,player.lastSafe ?? 0)
      continue
    }
    const fraction = advanceLap(player, previous[index], player.car,course)
    if (course.id === 'desk') {
      const location=course.locate(player.car.x,player.car.y)
      if (deskGrounded(player.car,true) && location.distance<16 && safeSample(course,player.nextGate,location.sample)) {
        player.lastSafe=location.sample
      }
    } else if (course.open) {
      const location = course.locate(player.car.x,player.car.y)
      if (location.distance < course.widthAt(location.sample)-10 && !isPastRoad(course,location) && safeSample(course,player.nextGate,location.sample)) {
        player.lastSafe = location.sample
      } else if (!room.elimination && isPastRoad(course,location,112)) {
        placeOnCourse(player,course,player.lastSafe ?? 12,(player.slot-1.5)*22)
      }
    }
    if (room.mode === 'laps' && fraction !== undefined && player.laps === raceLaps) {
      player.car.vx = 0
      player.car.vy = 0
      finishers.push({ slot: player.slot, fraction })
    }
  }
  if (room.elimination && room.lives) {
    if (room.portal?.releaseAt !== undefined) {
      room.elimination.x += ((anchor?.x ?? room.elimination.x)-room.elimination.x)*.065
      room.elimination.y += ((anchor?.y ?? room.elimination.y)-room.elimination.y)*.065
      return
    }
    finishEliminationStep(room, tick, drivers, course, anchor)
    return
  }
  recordFinishers(room, finishers)
}

function finishEliminationStep(room: Room, tick: number, drivers: Player[], course: Course,
  anchor?: ReturnType<typeof updatePortal>) {
  if (!room.elimination || !room.lives) return
  const result = stepElimination(room.elimination, drivers, course, anchor)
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
    const motion = room.desk?.driver(winner.slot)?.car
    room.roundVictory = {
      car: { x: winner.car.x, y: winner.car.y, z: winner.car.z, heading: winner.car.heading, vx: 0, vy: 0 },
      camera: { x, y, z },
      ...(motion && { desk: { pitch: motion.pitch, roll: motion.roll, phase: motion.phase } }),
    }
    const progress = room.elimination.deskProgress?.[winner.slot]
    const site = room.desk && progress ? room.desk.restartNear(progress.distance, remaining)
      : room.desk && course.id === 'games'
        ? room.desk.restartNear(checkmateLocation(winner.car.x,winner.car.y,!!winner.routeBranch).sample,remaining)
        : restartSite(winner.car, remaining, course)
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
    (controls.steering === undefined ||
      (Number.isFinite(controls.steering) && Math.abs(controls.steering) <= 1)) &&
    (controls.pedal === undefined ||
      (Number.isFinite(controls.pedal) && controls.pedal > 0 && controls.pedal <= 1))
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
        slot, resumeKey, socket: peer, car: room.desk?.join(slot).car ?? spawnForSlot(slot,room.setup.track),
        controls: idleControls, inputExpires: 0, laps: 0, nextGate: 0,
      }
      const replacedSocket = previous ? previous.socket : undefined
      const hadVoice = player.voice
      player.voice = false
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
          sendVoice(driver, { voice: 'roster', slots, iceServers: roomIceServers(code, driver.slot) })
        }
      }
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
        room.desk?.leave(player.slot)
        room.snapshotDirty = true
        resetReadiness(room.setup)
        if (!players.size) {
          disposeSpatialRace(room)
          rooms.delete(code)
        }
        else if (room.phase !== 'practice') {
          room.interrupted = room.phase !== 'finished'
          room.phase = 'practice'
          room.round++
          room.elimination = undefined
          room.portal = undefined
          room.lives = undefined
          room.roundWinner = undefined
          room.outOfRound = undefined
          room.order = []
          if (room.desk) resetGrid(room)
          else for (const remaining of players.values()) resetPlayer(remaining, remaining.car)
        }
      }
      peer.on('close', (status, reason) => {
        if (closed || player.socket !== peer) return
        if (player.voice) {
          player.voice = false
          updateVoiceRoster()
        }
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
            const joining = inputs.voice === 'join'
            if (joining !== player.voice) {
              player.voice = joining
              updateVoiceRoster()
            }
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
            const driver = room.desk?.driver(slot)
            driver?.recover()
            player.car = driver?.car ?? spawnForSlot(slot,room.setup.track)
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
      const idle = phase === 'finished' || (phase === 'practice' && !room.desk?.moving &&
        [...players.values()].every(({ car, controls, inputExpires }) =>
          Math.hypot(car.vx, car.vy, car.vz ?? 0) < 1 && (tick >= inputExpires || !controls.gas && !controls.brake)))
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
        const course = room.setup.track === 'desk' ? circuit : courses[room.setup.track ?? defaultCourse]
        field.sort((a, b) => finishRank(a.slot) - finishRank(b.slot) || compareTrackProgress(a, b, course))
      }
      const snapshot: RoomSnapshot = {
        idle,
        time: tick * stepMs,
        round: room.round,
        players: field.map(({ slot, name, car, laps, appliedSteeringProbe, disconnectTimer, inPortal }) => {
          const driver = room.desk?.driver(slot)
          const desk = driver && { pitch: driver.car.pitch, roll: driver.car.roll, phase: driver.car.phase,
            recovery: driver.recovery, missed: driver.missed }
          return { slot, name, car, laps, appliedSteeringProbe, reconnecting: !!disconnectTimer, inPortal, desk }
        }),
        deskProps: room.desk?.propChanges(),
        race: { mode: room.mode, setup: room.setup, camera: room.elimination, phase, countdown: phase === 'countdown' ? Math.ceil((room.startTick - tick) * fixedStep) : 0,
          order, interrupted, lives: room.lives, roundWinner: room.roundWinner, outOfRound: room.outOfRound,
          roundVictory: phase === 'countdown' && room.roundWinner !== undefined ? room.roundVictory : undefined },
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
      disposeSpatialRace(room)
      for (const player of room.players.values()) clearTimeout(player.disconnectTimer)
    }
    for (const peer of wss.clients) peer.terminate()
    wss.close()
  }
  server.once('close', close)
  return close
}
