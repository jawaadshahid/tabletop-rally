import type { Controls } from './driving.ts'
import { idleControls, raceLaps, roomPath } from './room-protocol.ts'
import type { DriveInput, RaceMode, RoomSnapshot } from './room-protocol.ts'
import { PlaytestMetrics } from './playtest-metrics.ts'
import { RoomPlayback } from './room-playback.ts'

export interface RoomUpdate {
  message?: string
  snapshot?: RoomSnapshot
  slot?: number
  canStart?: boolean
  canReset?: boolean
  rematch?: boolean
}

export class OnlineRoom {
  private readonly socket: WebSocket
  private readonly playback = new RoomPlayback()
  private readonly metrics = new URL(location.href).searchParams.get('metrics') === '1'
    ? new PlaytestMetrics() : undefined
  private slot: number | undefined
  private round = 0
  private canDrive = false
  private canReset = false
  private lastInput = ''
  private nextInputAt = 0
  countdown = 0
  private greenUntil = 0
  mode: RaceMode = 'laps'

  constructor(code: string, name: string, report: (update: RoomUpdate) => void) {
    report({ message: 'Joining room…' })
    const url = new URL(roomPath, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('room', code)
    this.socket = new WebSocket(url)
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data) as RoomSnapshot | { slot: number }
      if ('slot' in message) {
        this.slot = message.slot
        this.socket.send(JSON.stringify({ name }))
        return
      }
      const local = message.players.find((player) => player.slot === this.slot)
      if (!local) return
      if (this.round !== message.round) this.metrics?.resetSteering()
      this.round = message.round
      const arrival = performance.now()
      this.metrics?.snapshot(arrival)
      this.playback.push(message, arrival)
      const { phase, countdown, interrupted, mode, camera } = message.race
      this.mode = mode
      if (phase === 'racing' && this.countdown > 0) this.greenUntil = performance.now() + 650
      if (phase !== 'racing') this.greenUntil = 0
      this.countdown = phase === 'countdown' ? countdown : 0
      const elimination = mode === 'elimination'
      this.canReset = phase === 'practice'
      this.canDrive = this.canReset || (phase === 'racing' && (elimination || local.laps < raceLaps))
      const ready = message.players.length === 2
      let status: string | undefined
      if (phase === 'practice' && !ready) {
        status = interrupted ? 'Race interrupted · Waiting for a friend' : 'Waiting for a friend'
      } else if (phase === 'countdown') {
        status = `Race starts in ${countdown}`
      } else if (elimination && phase === 'racing' && camera?.outsideSlot !== undefined) {
        const warning = camera.outsideSlot === local.slot ? 'Get back in view' : 'Opponent out of view'
        status = `${warning} · ${camera.secondsLeft?.toFixed(1)}s`
      }
      report({
        message: status, snapshot: message, slot: local.slot,
        canStart: ready && (phase === 'practice' || phase === 'finished'),
        canReset: this.canReset, rematch: phase === 'finished',
      })
    })
    this.socket.addEventListener('close', (event) => {
      this.playback.clear()
      this.canDrive = false
      this.canReset = false
      this.countdown = 0
      this.greenUntil = 0
      report({ message: event.code === 4001 ? 'Room is full' : 'Disconnected. Reload to rejoin.' })
    })
  }

  get startLight() {
    return this.countdown || (performance.now() < this.greenUntil ? 4 : 0)
  }

  frame(delta: number) {
    if (this.slot === undefined) return
    const frame = this.playback.frame(delta, this.slot)
    if (frame) this.metrics?.frame(frame.holding, frame.bufferTargetMs, frame.appliedSteeringProbe)
    return frame
  }

  startRace(mode: RaceMode) {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(mode === 'elimination' ? 'start-elimination' : 'start'))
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
