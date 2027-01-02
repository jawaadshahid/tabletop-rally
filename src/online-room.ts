import { savedCar } from './garage/car-menu.ts'
import { garageCars } from './garage/cars.ts'
import type { CourseId } from './courses.ts'
import type { Controls } from './driving.ts'
import { parseViewport } from './track-camera.ts'
import type { SharedView } from './track-camera.ts'
import { heldArmedWords, heldInRoom, heldWords, skippedWords, decodeSnapshot, idleControls, isDriverOut, raceLaps, reconnectGraceMs, roomPath , powerUpWords } from './room-protocol.ts'
import type { DriveInput, RaceSetupCommand, RoomSnapshot, WireSnapshot } from './room-protocol.ts'
import { afterTransit, inboundTransit } from './solo-network.ts'
import { PlaytestMetrics } from './playtest-metrics.ts'
import type { LoftPractice } from './loft/practice.ts'
import { RoomPlayback } from './room-playback.ts'
import type { RoomVoice } from './room-voice.ts'
import type { VoiceMessage, VoiceRequest } from './voice-protocol.ts'

export interface RoomUpdate {
  message?: string
  snapshot?: RoomSnapshot
  slot?: number
  canReset?: boolean
  rematch?: boolean
  reconnecting?: boolean
  /** The connection has gone for good. */
  closed?: boolean
}

function roomResumeKey(code: string) {
  try {
    const key = `rally-room:${code}`
    const saved = sessionStorage.getItem(key)
    if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    const token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    sessionStorage.setItem(key, token)
    return token
  } catch {
    return undefined
  }
}

export class OnlineRoom {
  private socket!: WebSocket
  private readonly url: URL
  private readonly resumeKey: string | undefined
  private lastUpdate: RoomUpdate = {}
  private retryTimer?: ReturnType<typeof setTimeout>
  private retryUntil?: number
  private retryDelay = 250
  private leaving = false
  private readonly playback = new RoomPlayback()
  private pickNote?: { words: string; until: number }
  private readonly metrics = new URL(location.href).searchParams.get('metrics') === '1'
    ? new PlaytestMetrics() : undefined
  private slot: number | undefined
  private round = 0
  private canDrive = false
  private canReset = false
  private lastInput = ''
  private nextInputAt = 0
  private lastViewport?: string

  constructor(code: string, private name: string, private readonly report: (update: RoomUpdate) => void,
    private readonly voice?: RoomVoice, initialTrack?: CourseId, private readonly viewport?: () => SharedView,
    private readonly practiceRtt = 0, private readonly jitter = 0, computers = 0, preview?: 'loft', loftPractice?: LoftPractice) {
    this.report({ message: 'Joining room…' })
    this.url = new URL(roomPath, location.href)
    this.url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    this.url.searchParams.set('room', code)
    if (initialTrack) this.url.searchParams.set('track', initialTrack)
    // Like the track, only the server's first sight of a room heeds this: computer drivers to open it with.
    if (computers) this.url.searchParams.set('cpu', String(computers))
    if (preview) this.url.searchParams.set('preview',preview)
    if (preview === 'loft' && loftPractice) {
      this.url.searchParams.set('loftPractice','1')
      this.url.searchParams.set('seed',String(loftPractice.seed))
      if (loftPractice.section) this.url.searchParams.set('section',loftPractice.section)
    }
    this.resumeKey = roomResumeKey(preview ? preview + ':' + code : code)
    this.connect()
  }

  private connect() {
    const socket = new WebSocket(this.url, this.resumeKey)
    this.socket = socket
    this.lastViewport = undefined
    const receive = inboundTransit(socket, this.practiceRtt, this.jitter)
    socket.addEventListener('message', event => {
      const wire = JSON.parse(event.data) as Incoming
      receive('s' in wire, () => processMessage(wire))
    })
    type Incoming = WireSnapshot | RoomSnapshot | { slot: number } | VoiceMessage
    const processMessage = (wire: Incoming) => {
      if ('voice' in wire) {
        if (this.slot !== undefined) this.voice?.receive(wire, this.slot)
        return
      }
      if ('slot' in wire) {
        this.slot = wire.slot
        this.reportViewport()
        if (this.name) this.setName(this.name)
        this.setModel(garageCars.indexOf(savedCar()))
        return
      }
      const message = 's' in wire ? decodeSnapshot(wire) : wire
      const local = message.players.find((player) => player.slot === this.slot)
      if (!local) return
      this.retryUntil = undefined
      this.retryDelay = 250
      if (this.round !== message.round) this.metrics?.resetSteering()
      this.round = message.round
      const arrival = performance.now()
      this.metrics?.setFinished(message.race.phase === 'finished')
      this.metrics?.snapshot(arrival, message.idle)
      if (this.metrics && 's' in wire) {
        this.metrics.received(local.appliedSteeringProbe, wire.timings?.[local.slot], arrival)
      }
      this.playback.push(message, arrival)
      const { phase, countdown, interrupted, mode, camera } = message.race
      const elimination = mode === 'elimination'
      this.canReset = phase === 'practice'
      this.canDrive = this.canReset || (phase === 'racing' && (elimination ? !isDriverOut(message.race, local.slot) : local.laps < raceLaps))
      const ready = message.players.length >= 2
      let status: string | undefined
      const skipped = this.canDrive && message.garage?.skipped?.[local.slot]
      if (skipped) {
        status = skippedWords(skipped)
      } else if (this.canDrive && heldInRoom(message.garage, local.slot)) {
        status = message.garage?.pick?.held?.[local.slot]?.[1] ? heldArmedWords : heldWords
      } else if (phase === 'practice' && !ready) {
        status = interrupted ? 'Race interrupted · Waiting for a friend' : 'Waiting for a friend'
      } else if (message.deskProps && !elimination && phase === 'countdown') {
        status = 'Race starts in ' + countdown
      } else if (message.deskProps && !elimination && phase === 'racing' && local.desk?.missed) {
        status = 'Lap didn’t count. Missed ' + local.desk.missed + '.'
      } else if (elimination && (phase === 'racing' || phase === 'countdown') &&
          isDriverOut(message.race, local.slot)) {
        status = message.race.lives?.[local.slot] === 0 ? 'You’re out. Watch the race finish.' : 'Life lost. Back next round.'
      } else if (phase === 'countdown' && message.race.roundWinner !== undefined) {
        const winner = message.players.find(player => player.slot === message.race.roundWinner)
        const loser = message.players.find(player => player.slot !== winner?.slot)
        const roundResult = winner?.slot === local.slot
          ? message.players.length === 2 ? (loser?.name ?? 'Opponent') + ' lost a life' : 'You won the round'
          : message.players.length === 2 ? 'You lost a life' : `${winner?.name ?? 'Another driver'} won the round`
        status = roundResult + ' · Next round in ' + countdown
      } else if (elimination && phase === 'finished') {
        const winner = message.players.find(player => player.slot === message.race.order[0])
        status = winner?.slot === local.slot ? 'You won the match' : `${winner?.name ?? 'Opponent'} won the match`
      } else if (elimination && message.deskProps && phase === 'countdown') {
        status = 'Race starts in ' + countdown
      } else if (elimination && phase === 'racing') {
        const recovering = camera?.recoveries?.map(([slot]) => slot) ??
          (camera?.outsideSlot === undefined ? [] : [camera.outsideSlot])
        if (recovering.includes(local.slot)) status = 'Get back inside the race boundary'
        else if (recovering.length === 1) {
          const driver = message.players.find(player => player.slot === recovering[0])
          status = (driver?.name ?? 'Another driver') + ' is outside the race boundary'
        } else if (recovering.length > 1) status = recovering.length + ' drivers are outside the race boundary'
      }
      // A power-up taken, or met, is told for a few seconds. What the driver goes on carrying is the ring under the car. Anything above
      // comes first.
      const pick = message.garage?.pick
      const happened = pick?.events?.filter(([slot]) => slot === local.slot).pop()
      if (happened) this.pickNote = { words: powerUpWords[happened[1]], until: arrival + 2600 }
      if (!status && phase === 'racing' && pick) {
        if (this.pickNote && arrival < this.pickNote.until) status = this.pickNote.words
      }
      this.lastUpdate = {
        message: status, snapshot: message, slot: local.slot,
        canReset: this.canReset, rematch: phase === 'finished',
      }
      this.report(this.lastUpdate)
    }
    socket.addEventListener('close', (event) => this.onDisconnect(event))
  }

  private onDisconnect({ code }: CloseEvent) {
    if (this.leaving) return
    this.voice?.disconnect(false, 'Race connection lost. Rejoin voice when you reconnect.')
    this.canDrive = false
    this.canReset = false
    this.lastInput = ''
    this.metrics?.pause()
    this.playback.clear()
    this.retryUntil ??= performance.now() + reconnectGraceMs
    if (this.resumeKey && this.slot !== undefined && ![1008, 4001, 4002, 4003].includes(code) &&
        performance.now() + this.retryDelay < this.retryUntil) {
      this.report({ ...this.lastUpdate, reconnecting: true, message: 'Reconnecting…' })
      this.retryTimer = setTimeout(() => this.connect(), this.retryDelay)
      this.retryDelay = Math.min(this.retryDelay * 2, 2000)
      return
    }
    const message = code === 4001 ? 'Room is full' : code === 4002
      ? 'Race in progress. Reload when the drivers return to the lobby.' : code === 4003
        ? 'You joined this room in another tab.' : 'Disconnected. Reload to rejoin.'
    this.report({ message, closed: true })
  }

  steeringPointer(direction: number, time: number) {
    if (this.canDrive) this.metrics?.pointer(direction, time)
  }

  get metricsReport() {
    return this.metrics?.finishedReport
  }

  leave() {
    this.leaving = true
    this.voice?.disconnect(true)
    clearTimeout(this.retryTimer)
    if (this.socket.readyState < WebSocket.CLOSING) this.socket.close(1000, 'Left room')
  }

  sendVoice(request: VoiceRequest) {
    if (this.slot === undefined || this.socket.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(request))
    return true
  }

  setModel(model: number) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ model }))
  }

  setName(name: string) {
    this.name = name
    if (this.slot !== undefined && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ name }))
    }
  }

  frame(delta: number) {
    if (this.slot === undefined) return
    const now = performance.now()
    const frame = this.playback.frame(delta, this.slot, now)
    if (frame) this.metrics?.frame(frame.holding, frame.bufferTargetMs, frame.appliedSteeringProbe, now, frame.coasting)
    return frame
  }

  reportViewport() {
    const view = parseViewport(this.viewport?.())
    if (!view || this.slot === undefined || this.socket.readyState !== WebSocket.OPEN) return
    const message = JSON.stringify({ viewport: view })
    if (message === this.lastViewport) return
    this.socket.send(message)
    this.lastViewport = message
  }

  updateRaceSetup(revision: number, command: RaceSetupCommand) {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.reportViewport()
      this.socket.send(JSON.stringify({ revision, ...command }))
    }
  }

  sendControls(controls: Controls, reset = false) {
    if (!this.canDrive || this.socket.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 4096) return
    const socket = this.socket
    if (reset && this.canReset) afterTransit(socket, this.practiceRtt, () => socket.send(JSON.stringify('reset')))
    const input: DriveInput = { round: this.round, controls }
    const message = JSON.stringify(input)
    const now = performance.now()
    if (message === this.lastInput && now < this.nextInputAt) return
    const probe = this.metrics?.steering(controls, now)
    if (probe !== undefined) input.steeringProbe = probe
    const payload = probe === undefined ? message : JSON.stringify(input)
    afterTransit(socket, this.practiceRtt, () => socket.send(payload))
    this.lastInput = message
    this.nextInputAt = now + 80
  }

  releaseControls() {
    this.sendControls(idleControls)
  }
}
