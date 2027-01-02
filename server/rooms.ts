import { carriedKinds, hornReach } from '../src/power-ups.ts'
import type { CarriedKind } from '../src/power-ups.ts'
import { pickAiNames } from './ai-names.ts'
import { SteeringClock } from '../src/steering-timing.ts'
import { garageRace } from './garage-race.ts'
import { compareTrackProgress } from './laps.ts'
import type { GridSite } from './laps.ts'
import { courses, defaultCourse, isCourseId } from '../src/courses.ts'
import type { Course } from '../src/courses.ts'
import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { RoomPerformanceMetrics } from './performance-metrics.ts'
import { carCount, isCarIndex } from '../src/car-bounds.ts'
import { fixedStep } from '../src/driving.ts'
import { stickSteering } from '../src/drive-stick.ts'
import { encodeSnapshot, idleControls, isDriverOut, maxDrivers, parseDriverName, reconnectGraceMs, startingLivesFor, raceLaps, roomCodePattern, roomPath } from '../src/room-protocol.ts'
import type { DriveInput, PlayerState, RaceMode, RacePhase, RaceSetup, RoomSnapshot, RoundVictory } from '../src/room-protocol.ts'
import { applyRaceSetup, clearStartingLives, resetReadiness } from './race-setup.ts'
import { stepElimination } from './elimination.ts'
import { negotiateSharedView, parseViewport } from '../src/track-camera.ts'
import type { SharedView } from '../src/track-camera.ts'
import type { EliminationState } from './elimination.ts'
import type { LapProgress } from './laps.ts'
import { bathroomRace } from './bathroom-race.ts'
import { beachRace } from './beach-race.ts'
import { gardenRace } from './garden-race.ts'
import { gamesRace } from './games-race.ts'
import { kitchenRace } from './kitchen-race.ts'
import { livingRace } from './living-race.ts'
import { supermarketRace } from './supermarket-race.ts'
import { Battle } from './battle.ts'
import { nurseryRace } from './nursery-race.ts'
import { bedroomRace } from './bedroom-race.ts'
import { officeRace } from './office-race.ts'
import { parseVoiceSignal } from '../src/voice-protocol.ts'
import type { VoiceMessage } from '../src/voice-protocol.ts'
import { voiceSession } from './voice-ice.ts'
import { aiDriver } from './ai-driver.ts'
import type { AiDriver } from './ai-driver.ts'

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
  /** A computer driver: nobody is connected, and the room works its controls. `mind` is made for the track it last drove. */
  ai?: { seed: number; pace: number; mind?: AiDriver; on?: Room['desk']; use?: CarriedKind; caught?: number }
}

/** How quick each computer driver is, by how many there are: 1 is as fast as one can go without boost. With three there is one to
 *  chase, one to race and one to beat; one alone is the middle of those. Laps come out about 5%, 15% and 28% slower than at 1. */
export const computerPaces: Record<number, number[]> = { 1: [.87], 2: [.95, .78], 3: [.95, .87, .78] }
/** Most computer drivers a room can be opened with: the host has the other place. */
export const maxComputerDrivers = maxDrivers - 1
/** A computer driver has no connection. Whatever the room sends it goes nowhere. */
const nobody = { readyState: WebSocket.CLOSED, bufferedAmount: 0, send() {}, close() {}, terminate() {} } as unknown as WebSocket

/** Seconds a car goes on doing what its driver last asked when nothing more arrives from them. Shorter than the gaps a poor
 *  connection leaves, the gas would let go and catch again by itself. Letting go of a pedal is a message of its own. */
const inputHold = .6

const simulations = { garage: garageRace, desk: officeRace, games: gamesRace, bathroom: bathroomRace, garden: gardenRace, kitchen: kitchenRace, nursery: nurseryRace, bedroom: bedroomRace, living: livingRace, supermarket: supermarketRace, beach: beachRace } satisfies Record<Course['id'], typeof garageRace>

interface Room {
  battleAvailable?: boolean
  battle?: Battle
  fastBattle?: boolean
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

/** Puts `count` computer drivers in the room's free places after the host's. They take the grid like anyone else.
 *  `seed` sets the line each one holds, a little different from the next: the same seed drives the same race. */
export function addComputerDrivers(room: Room, count: number, seed = 1 + Math.floor(Math.random() * 1e6)) {
  // No more of them than there are places free.
  count = Math.min(count, maxDrivers - room.players.size)
  if (count > 0) room.setup.computers = count
  const names = pickAiNames(count, [...room.players.values()].map(player => player.name))
  for (let slot = 1, added = 0; slot < maxDrivers && added < count; slot++) {
    if (room.players.has(slot)) continue
    added++
    room.players.set(slot, {
      slot, socket: nobody, name: names[added - 1], model: (slot * 4 + 1) % carCount,
      ai: { seed: seed + slot, pace: computerPaces[count]?.[added - 1] ?? 1 },
      car: room.desk.join(slot).car, controls: idleControls, inputExpires: 0, laps: 0, nextGate: 0,
    })
  }
  readyComputers(room)
}

/** The host changes how many computer drivers there are: none to three, as far as there are places. They are seated afresh, so
 *  that their paces suit their number. Only in the lobby. */
export function setComputerDrivers(room: Room, count: number) {
  for (const { ai, slot } of [...room.players.values()]) {
    if (!ai) continue
    room.players.delete(slot)
    clearStartingLives(room.setup, slot)
    room.desk.leave(slot)
  }
  delete room.setup.computers
  addComputerDrivers(room, count)
}

/** A computer driver is always ready. */
function readyComputers(room: Room, ready = true) {
  for (const { ai, slot } of room.players.values()) {
    if (!ai) continue
    room.setup.ready = room.setup.ready.filter(other => other !== slot)
    if (ready) room.setup.ready.push(slot)
  }
}

/** Is `other` well inside the reach of `car`'s horn, and still on its wheels? */
const inEarshot = (car: Player['car'], other: Player['car']) =>
  Math.hypot(other.x - car.x, other.y - car.y) < .75 * hornReach && Math.abs((other.z ?? 0) - (car.z ?? 0)) < 20

/** Is `other` on the road close behind `car`, near enough that oil poured now is met? */
function followed(car: Player['car'], other: Player['car']) {
  const dx = other.x - car.x, dy = other.y - car.y, back = -(dx * Math.cos(car.heading) + dy * Math.sin(car.heading))
  return back > 60 && back < 400 && Math.abs(dy * Math.cos(car.heading) - dx * Math.sin(car.heading)) < 70 && Math.abs((other.z ?? 0) - (car.z ?? 0)) < 20
}

/** Steps, at 120 a second, before the quickest computer driver boosts out of something's hold. */
const caughtOn = 84

/** What a computer driver does with its controls this step: it drives in a race, and sits on the grid in the lobby. */
function computerControls(room: Room, player: Player, racing: boolean, others: Array<Player['car']>) {
  const ai = player.ai!
  if (ai.on !== room.desk) {
    // A new grid, perhaps on another track.
    ai.on = room.desk
    ai.mind = aiDriver(room.desk.course, ai.seed, ai.pace)
  }
  if (racing) {
    // The button is let go between presses.
    const controls = ai.mind!.drive(room.desk.driver(player.slot), others), carried = room.desk.carries(player.slot)
    // It keeps oil for somebody close behind it, the horn for somebody beside it, and the jets for where they would bring it down on the road.
    const suits = { jets: () => Math.abs(controls.steering ?? 0) < .12 && room.desk.leapsWell(player.slot),
      horn: () => others.some(car => car !== player.car && inEarshot(player.car, car)),
      slick: () => others.some(car => car !== player.car && followed(player.car, car)) }
    ai.use = ai.use ? undefined : carried.find(kind => suits[kind]())
    // A supercharged boost is for the straights.
    const { car } = room.desk.driver(player.slot)
    // Something has hold of it: the Beach's jellyfish. It boosts out of that, as a person would, once it has seen what is up.
    ai.caught = car.caught ? (ai.caught ?? 0) + 1 : 0
    if (ai.caught > caughtOn / ai.pace) {
      // With no boost left, whatever it carries does as well.
      ai.use = ai.use || (car.charge ?? 1) > .02 ? undefined : carried[0]
      return { ...controls, gas: true, brake: false, boost: true, ...(ai.use && { use: ai.use }) }
    }
    const boost = !!car.supercharge && controls.gas && Math.abs(controls.steering ?? 0) < .1
    return { ...controls, ...(ai.use && { use: ai.use }), ...(boost && { boost }) }
  }
  ai.mind!.rest()
  return idleControls
}

export function handleRoomAction(room: Room, tick: number, slot: number, command: object & { action: unknown }) {
  if (command.action === 'mode' && 'mode' in command && command.mode === 'battle' &&
      (!room.battleAvailable || room.setup.computers || [...room.players.values()].some(p => p.ai))) return
  if (room.setup.mode === 'battle' && (command.action === 'computers' || command.action === 'track' || command.action === 'powerUps')) return
  if (command.action === 'fire') {
    if (room.phase === 'racing' && 'round' in command && command.round === room.round && 'seq' in command)
      room.battle?.action(slot, command.seq, 'target' in command ? command.target : undefined)
    return
  }
  const trackBefore = room.setup.track
  if (command.action === 'computers') {
    if (slot === 0 && room.phase === 'practice' && 'revision' in command && command.revision === room.setup.revision && 'count' in command &&
        typeof command.count === 'number' && Number.isInteger(command.count) && command.count >= 0 && command.count <= maxComputerDrivers &&
        command.count !== (room.setup.computers ?? 0)) {
      setComputerDrivers(room, command.count)
      resetReadiness(room.setup)
      readyComputers(room)
    }
    return
  }
  // After a race only a person asks for a rematch: a computer driver agrees to one, and is not shown wanting it.
  readyComputers(room)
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
      (room.players.size >= 2 || command.action === 'mode' || command.action === 'track' || command.action === 'lives' || command.action === 'powerUps') &&
      ((command.action !== 'start' && command.action !== 'rematch') ||
        [...room.players.values()].every(player => !player.disconnectTimer)) &&
      applyRaceSetup(room.setup, slot, command, room.phase === 'finished', [...room.players.keys()])) {
    startRace(room, tick, room.setup.mode)
  }
  if (trackBefore !== room.setup.track) {
    room.round++
    resetGrid(room)
  }
  readyComputers(room, room.phase === 'practice')
}

export function startRace(room: Room, tick: number, mode: RaceMode) {
  if (mode === 'battle' && (!room.battleAvailable || room.players.size < 2 || [...room.players.values()].some(p => p.ai))) return
  room.mode = mode
  room.lives = mode !== 'laps'
    ? Array.from({ length: Math.max(...room.players.keys()) + 1 }, (_, slot) => room.players.has(slot) ? startingLivesFor(room.setup, slot) : 0)
    : undefined
  room.roundWinner = undefined
  room.roundVictory = undefined
  room.order = []
  room.desk = simulations[room.setup.track ?? defaultCourse]()
  if (room.setup.powerUps) room.desk.usePowerUps()
  resetReadiness(room.setup)
  beginRound(room, tick)
  if (mode === 'battle') {
    room.battle = new Battle([...room.players.keys()].sort(), room.lives!)
    if (room.fastBattle) room.battle.tick = 175 * 120
    for (const d of room.battle.drivers) resetPlayer(room.players.get(d.slot)!, d.car)
  }
}

function resetPlayer(player: Player, car: PlayerState['car'], nextGate = 0) {
  player.car = car
  player.laps = 0
  player.nextGate = nextGate
  player.sample = undefined
  releasePlayerInput(player)
}

function resetGrid(room: Room) {
  room.battle = undefined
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
    // The camera is shared by the people watching it.
    boundary: negotiateSharedView(entrants.filter(player => !player.ai).map(player => player.viewport)),
  } : undefined
}

/** A driver on the steering stick sends an aim. Steering it here, by the car as it is now, keeps delay from making it weave. */
function steered({ controls, car }: Player) {
  return controls.aim === undefined ? controls : { ...controls, steering: stickSteering(controls.aim, car) }
}

function settleBattle(room: Room) {
  const survivors = room.battle!.alive()
  if (survivors.length > 1 || room.phase === 'finished') return
  room.phase = 'finished'
  room.order = survivors.length ? [survivors[0].slot, ...[...room.players.keys()].filter(s => s !== survivors[0].slot)] : []
  resetReadiness(room.setup)
}

export function stepRoom(room: Room, tick: number) {
  if (room.phase === 'countdown' && tick >= room.startTick) room.phase = 'racing'
  if (room.battle) {
    if (room.phase === 'racing') {
      room.battle.step(slot => {
        const p = room.players.get(slot)!
        if (tick >= p.inputExpires) return idleControls
        if (p.appliedSteeringProbe !== p.steeringProbe) p.steeringClock?.apply(performance.now())
        p.appliedSteeringProbe = p.steeringProbe
        return steered(p)
      })
      settleBattle(room)
    }
    return
  }
  const course = courses[room.setup.track ?? defaultCourse]
  const racing = room.phase === 'racing'
  const active = room.phase === 'practice' || racing
  const drivers = active ? [...room.players.values()].filter((player) => (!racing || (room.elimination ? !isDriverOut(room, player.slot) : player.laps < raceLaps))) : []
  if (!active) return
  // What a computer driver looks out for: every car still on the road, its own apart.
  const cars = drivers.some(player => player.ai) ? [...room.players.values()].map(player => player.car) : []
  const finishers = room.desk.step(drivers.map(player => {
    const inputActive = tick < player.inputExpires
    if (inputActive && player.appliedSteeringProbe !== player.steeringProbe) {
      player.appliedSteeringProbe = player.steeringProbe
      player.steeringClock?.apply(performance.now())
    }
    return { slot: player.slot, computer: !!player.ai, controls: player.ai ? computerControls(room, player, racing, cars) : inputActive ? steered(player) : idleControls }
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
  else if (racing) {
    recordFinishers(room, finishers.filter(({ slot }) => room.players.get(slot)?.laps === raceLaps))
    classifyComputers(room, course)
  }
}

/** A Lap Race is over when every person has finished. Computer drivers still out on the road are placed as they run, and nobody
 *  waits for one to come home. */
function classifyComputers(room: Room, course: Course) {
  const waiting = [...room.players.values()].filter(player => !room.order.includes(player.slot))
  if (!waiting.length || waiting.some(player => !player.ai) || waiting.length === room.players.size) return
  for (const player of waiting.sort((a, b) => compareTrackProgress(a, b, course))) {
    player.car.vx = player.car.vy = 0
    room.order.push(player.slot)
  }
  if (room.order.length >= 2) room.phase = 'finished'
}

/** A round with only computer drivers left in it, settled at once: the one furthest round wins, as if it had outrun the rest. */
function leaderWins(camera: EliminationState, drivers: Player[], course: Course) {
  const ranked = [...drivers].sort((a, b) => compareTrackProgress(a, b, course) || a.slot - b.slot)
  const winner = drivers.find(player => player.slot === camera.leaderSlot) ?? ranked[0]
  // As in a round that is driven out, the car furthest back goes out first.
  return { winner, losers: ranked.filter(player => player !== winner).reverse().map(player => player.slot) }
}

function finishEliminationStep(room: Room, tick: number, drivers: Player[], course: Course) {
  if (!room.elimination || !room.lives) return
  // Computer drivers keep much the same pace, and left to themselves can circle together for minutes. Once no person is in the
  // round, whoever leads it has won it.
  const unwatched = drivers.length > 1 && drivers.every(player => player.ai)
  const result = unwatched ? leaderWins(room.elimination, drivers, course) : stepElimination(room.elimination, drivers, course)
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
  const alive = [...room.players.values()].filter(player => !room.order.includes(player.slot))
  if (alive.length > 1 && alive.every(player => player.ai)) {
    // Every person is out of lives. The computer drivers do not race on for nobody: they are placed by the lives they have left,
    // and the winner of this round comes first among equals.
    alive.sort((a, b) => room.lives![b.slot] - room.lives![a.slot] || Number(b === winner) - Number(a === winner) || a.slot - b.slot)
    room.order.unshift(...alive.map(player => player.slot))
    room.phase = 'finished'
    for (const { car } of alive) car.vx = car.vy = 0
    return
  }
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
    (controls.use === undefined || typeof controls.use === 'boolean' || (carriedKinds as readonly unknown[]).includes(controls.use)) &&
    (controls.steering === undefined ||
      (Number.isFinite(controls.steering) && Math.abs(controls.steering) <= 1)) &&
    (controls.aim === undefined || (Number.isFinite(controls.aim) && Math.abs(controls.aim) <= 4)) &&
    (controls.pedal === undefined ||
      (Number.isFinite(controls.pedal) && controls.pedal > 0 && controls.pedal <= 1))
}

export function attachRooms(server: HttpServer, development = false) {
  const battleAvailable = process.env.LEDGE_BATTLE === '1' || (development && process.env.LEDGE_BATTLE !== '0')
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
      // Likewise only whoever opens the room can ask for computer drivers in it.
      const computers = rooms.has(code) ? 0 : Number(url.searchParams.get('cpu'))
      const room: Room = rooms.get(code) ?? {
        battleAvailable: battleAvailable && !url.searchParams.has('cpu'), fastBattle: development && process.env.BATTLE_FAST === '1',
        desk: simulations[track](), players: new Map(), lastSnapshotTick: 0, snapshotDirty: true, mode: 'laps', phase: 'practice', setup: { mode: 'laps', track, revision: 0, ready: [], powerUps: true }, startTick: 0, round: 0, order: [], interrupted: false,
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
      if (Number.isInteger(computers) && computers >= 1 && computers <= maxComputerDrivers) addComputerDrivers(room, computers)
      room.snapshotDirty = true
      resetReadiness(room.setup)
      readyComputers(room)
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
        readyComputers(room)
        // Computer drivers do not keep a room open once the people have gone.
        if (![...players.values()].some(driver => !driver.ai)) rooms.delete(code)
        else if (room.battle) {
          room.battle.lives[player.slot] = 0
          room.battle.shots = room.battle.shots.filter(m => m.owner !== player.slot)
          settleBattle(room)
        } else if (room.phase !== 'practice') {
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
        readyComputers(room)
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
        player.inputExpires = tick + Math.round(inputHold / fixedStep)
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
        battleAvailable: room.battleAvailable, battle: room.battle?.view(),
        idle,
        time: tick * stepMs,
        round: room.round,
        players: field.map(({ slot, model, name, car, laps, appliedSteeringProbe, disconnectTimer, ai }) => {
          const driver = room.desk.driver(slot)
          const desk = driver && { pitch: driver.car.pitch, roll: driver.car.roll, phase: driver.car.phase,
            recovery: driver.recovery, missed: driver.missed, slide: driver.car.slide }
          return { slot, model, name, car, laps, appliedSteeringProbe, reconnecting: !!disconnectTimer, ...(ai && { computer: true }), desk }
        }),
        deskProps: room.battle ? undefined : room.desk.propChanges(),
        ...(!room.battle && 'garageState' in room.desk && { garage: room.desk.garageState() }),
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
