import type { Controls } from './driving.ts'
import { decodeSnapshot, idleControls, isDriverOut, raceLaps, reconnectGraceMs, roomPath } from './room-protocol.ts'
import type { DriveInput, RaceSetupCommand, RoomTrack, RoomSnapshot, WireSnapshot } from './room-protocol.ts'
import { PlaytestMetrics } from './playtest-metrics.ts'
import { RoomPlayback } from './room-playback.ts'
import type { RoomVoice } from './room-voice.ts'
import type { VoiceMessage, VoiceRequest } from './voice-protocol.ts'

/** How long a connection may be silent before a patient page gives up on it. */
const silentSeconds = 6

export interface RoomUpdate {
  message?: string
  snapshot?: RoomSnapshot
  slot?: number
  canReset?: boolean
  rematch?: boolean
  reconnecting?: boolean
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
  private listening = new AbortController()
  private quiet = 0
  private watch?: ReturnType<typeof setInterval>
  private leaving = false
  private readonly playback = new RoomPlayback()
  private readonly metrics = new URL(location.href).searchParams.get('metrics') === '1'
    ? new PlaytestMetrics() : undefined
  private slot: number | undefined
  private pick?: string
  private round = 0
  private canDrive = false
  private canReset = false
  private lastInput = ''
  private nextInputAt = 0

  private name: string
  private readonly report: (update: RoomUpdate) => void
  private readonly voice?: RoomVoice
  private readonly patient: boolean

  /** A patient page notices a connection that has gone silent, and tries to get back in for as long as it is open. */
  constructor(code: string, name: string, report: (update: RoomUpdate) => void, voice?: RoomVoice, initialTrack?: RoomTrack, patient = false) {
    this.name = name
    this.report = report
    this.voice = voice
    this.patient = patient
    this.report({ message: 'Joining room…' })
    this.url = new URL(roomPath, location.href)
    this.url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    this.url.searchParams.set('room', code)
    if (initialTrack) this.url.searchParams.set('track', initialTrack)
    this.resumeKey = roomResumeKey(code)
    this.connect()
    // A phone that loses its Wi-Fi is not told: the connection stays open and nothing arrives. Even a
    // resting room reports twice a second. Counted in ticks, so a page waking from sleep hears what is waiting first.
    if (patient) this.watch = setInterval(() => {
      // An attempt to get back in that gets no answer was probably made while the Wi-Fi was still away: start another soon.
      const retrying = this.slot !== undefined && this.socket.readyState === WebSocket.CONNECTING
      if (++this.quiet < (retrying ? silentSeconds / 2 : silentSeconds)) return
      this.listening.abort()
      this.socket.close()
      this.onDisconnect(1006)
    }, 1000)
  }

  private connect() {
    this.quiet = 0
    this.listening = new AbortController()
    const { signal } = this.listening
    const socket = new WebSocket(this.url, this.resumeKey)
    this.socket = socket
    socket.addEventListener('message', (event) => {
      this.quiet = 0
      const wire = JSON.parse(event.data) as WireSnapshot | RoomSnapshot | { slot: number } | VoiceMessage
      if ('voice' in wire) {
        if (this.slot !== undefined) this.voice?.receive(wire, this.slot)
        return
      }
      if ('slot' in wire) {
        this.slot = wire.slot
        if (this.name) this.setName(this.name)
        if (this.pick) this.pickCar(this.pick)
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
      this.playback.push(message, arrival)
      const { phase, countdown, interrupted, mode, camera } = message.race
      const elimination = mode === 'elimination'
      this.canReset = phase === 'practice' || (phase === 'racing' && !!message.garage && (elimination || local.laps < raceLaps))
      this.canDrive = phase === 'practice' || (phase === 'racing' && (elimination ? !isDriverOut(message.race, local.slot) : local.laps < raceLaps))
      const ready = message.players.length >= 2
      let status: string | undefined
      if (phase === 'practice' && !ready) {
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
        if (recovering.includes(local.slot)) status = 'Get back on screen'
        else if (recovering.length === 1) {
          const driver = message.players.find(player => player.slot === recovering[0])
          status = (driver?.name ?? 'Another driver') + ' is off-screen'
        } else if (recovering.length > 1) status = recovering.length + ' drivers are off-screen'
      }
      this.lastUpdate = {
        message: status, snapshot: message, slot: local.slot,
        canReset: this.canReset, rematch: phase === 'finished',
      }
      this.report(this.lastUpdate)
    }, { signal })
    socket.addEventListener('close', (event) => this.onDisconnect(event.code), { signal })
  }

  private onDisconnect(code: number) {
    if (this.leaving) return
    this.quiet = 0
    this.voice?.disconnect(false, 'Race connection lost. Rejoin voice when you reconnect.')
    this.canDrive = false
    this.canReset = false
    this.lastInput = ''
    this.metrics?.pause()
    this.playback.clear()
    if (this.patient && this.resumeKey && code === 4002) {
      // Too late for this race, or away too long: the seat is gone, but there may be one in the next.
      this.slot = undefined
      this.report({ message: 'Race in progress. You’ll join when they’re back in the lobby.' })
      this.retryTimer = setTimeout(() => this.connect(), 3000)
      return
    }
    this.retryUntil ??= this.patient ? Infinity : performance.now() + reconnectGraceMs
    if (this.resumeKey && this.slot !== undefined && ![1008, 4001, 4002, 4003, 4004].includes(code) &&
        performance.now() + this.retryDelay < this.retryUntil) {
      this.report({ ...this.lastUpdate, reconnecting: true, message: 'Reconnecting…' })
      this.retryTimer = setTimeout(() => this.connect(), this.retryDelay)
      this.retryDelay = Math.min(this.retryDelay * 2, 2000)
      return
    }
    clearInterval(this.watch)
    const message = code === 4001 ? 'Room is full' : code === 4002
      ? 'Race in progress. Reload when the drivers return to the lobby.' : code === 4003
        ? 'You joined this room in another tab.' : code === 4004
          ? 'This room is on another track. Ask for its full link.' : 'Disconnected. Reload to rejoin.'
    this.report({ message })
  }

  get metricsReport() {
    return this.metrics?.finishedReport
  }

  leave() {
    this.leaving = true
    this.voice?.disconnect(true)
    clearTimeout(this.retryTimer)
    clearInterval(this.watch)
    if (this.socket.readyState < WebSocket.CLOSING) this.socket.close(1000, 'Left room')
  }

  sendVoice(request: VoiceRequest) {
    if (this.slot === undefined || this.socket.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(request))
    return true
  }

  setName(name: string) {
    this.name = name
    if (this.slot !== undefined && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ name }))
    }
  }

  /** The garage's choice of car. It is sent again after a reconnection. */
  pickCar(pick: string) {
    this.pick = pick
    if (this.slot !== undefined && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ pick }))
    }
  }

  frame(delta: number) {
    if (this.slot === undefined) return
    const frame = this.playback.frame(delta, this.slot)
    if (frame) this.metrics?.frame(frame.holding, frame.bufferTargetMs, frame.appliedSteeringProbe)
    return frame
  }

  updateRaceSetup(revision: number, command: RaceSetupCommand) {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ revision, ...command }))
    }
  }

  sendControls(controls: Controls, reset = false) {
    if (!this.canDrive || this.socket.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 4096) return
    if (reset && this.canReset) this.socket.send(JSON.stringify('reset'))
    const input: DriveInput = { round: this.round, controls }
    const message = JSON.stringify(input)
    const now = performance.now()
    if (message === this.lastInput && now < this.nextInputAt) return
    const probe = this.metrics?.steering(controls, now)
    if (probe !== undefined) input.steeringProbe = probe
    this.socket.send(probe === undefined ? message : JSON.stringify(input))
    this.lastInput = message
    this.nextInputAt = now + 80
  }

  releaseControls() {
    this.sendControls(idleControls)
  }
}
