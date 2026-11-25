import type { Controls } from './driving.ts'
import { idleControls, raceLaps, roomPath } from './room-protocol.ts'
import type { DriveInput, RaceMode, RoomSnapshot } from './room-protocol.ts'
import { PlaytestMetrics } from './playtest-metrics.ts'
import { RoomPlayback } from './room-playback.ts'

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

  constructor(code: string, report: (message: string, canStart?: boolean, canReset?: boolean, rematch?: boolean) => void) {
    report('Joining room…')
    const url = new URL(roomPath, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('room', code)
    this.socket = new WebSocket(url)
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data) as RoomSnapshot | { slot: number }
      if ('slot' in message) {
        this.slot = message.slot
        report('Waiting for a friend')
        return
      }
      const local = message.players.find((player) => player.slot === this.slot)
      if (!local) return
      if (this.round !== message.round) this.metrics?.resetSteering()
      this.round = message.round
      const arrival = performance.now()
      this.metrics?.snapshot(arrival)
      this.playback.push(message, arrival)
      const { phase, countdown, order, interrupted, mode, camera } = message.race
      this.mode = mode
      if (phase === 'racing' && this.countdown > 0) this.greenUntil = performance.now() + 650
      if (phase !== 'racing') this.greenUntil = 0
      this.countdown = phase === 'countdown' ? countdown : 0
      const elimination = mode === 'elimination'
      this.canReset = phase === 'practice'
      this.canDrive = this.canReset || (phase === 'racing' && (elimination || local.laps < raceLaps))
      const remote = message.players.some((player) => player.slot !== local.slot)
      if (phase === 'countdown') {
        report(String(countdown))
      } else if (elimination && phase === 'finished') {
        report(order[0] === local.slot ? 'You win' : 'Eliminated · Player ' + (order[0] + 1) + ' wins',
          true, false, true)
      } else if (elimination && phase === 'racing') {
        const outside = camera?.outsideSlot
        const time = camera?.secondsLeft?.toFixed(1)
        report(outside === undefined ? 'Elimination · Stay in view'
          : outside === local.slot ? `Get back in view · ${time}s` : `Opponent out of view · ${time}s`)
      } else if (phase === 'racing' || phase === 'finished') {
        const position = order.indexOf(local.slot)
        const result = position === 0 ? '1st place' : '2nd place'
        const status = position < 0 ? `Lap ${local.laps + 1} of ${raceLaps}`
          : phase === 'finished'
            ? `${result} · 1st Player ${order[0] + 1} · 2nd Player ${order[1] + 1}`
            : `${result} · Waiting for the other driver`
        report(status, phase === 'finished', false, phase === 'finished')
      } else {
        const status = remote ? '2 players connected' : 'Waiting for a friend'
        report(interrupted ? `Race interrupted · ${status}` : status, !!remote, true)
      }
    })
    this.socket.addEventListener('close', (event) => {
      this.playback.clear()
      this.canDrive = false
      this.canReset = false
      this.countdown = 0
      this.greenUntil = 0
      report(event.code === 4001 ? 'Room is full' : 'Disconnected. Reload to rejoin.')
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
