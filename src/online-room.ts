import type { CarState } from './driving.ts'
import { applyInput, raceLaps, roomPath, spawnForSlot } from './room-protocol.ts'
import type { InputTick, RaceMode, RoomSnapshot, SharedCamera } from './room-protocol.ts'

export class OnlineRoom {
  private readonly socket: WebSocket
  private slot: number | undefined
  private sequence = 0
  private pending: InputTick[] = []
  private outgoing: InputTick[] = []
  private canDrive = false
  private canReset = false
  private remoteReceivedAt = 0
  car: CarState | undefined
  private sharedCamera: SharedCamera | undefined
  private renderedCamera: Pick<SharedCamera, 'x' | 'y'> | undefined
  countdown = 0
  private greenUntil = 0
  mode: RaceMode = 'laps'
  remote: CarState | undefined
  canShowContact = false
  private rearBumpReceivedAt = -Infinity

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
        this.car = spawnForSlot(this.slot)
        report('Waiting for a friend')
        return
      }
      const local = message.players.find((player) => player.slot === this.slot)
      if (!local) return
      this.pending = this.pending.filter((input) => input.sequence > local.acknowledged)
      const { phase, countdown, order, interrupted, mode, camera } = message.race
      this.mode = mode
      if (phase === 'racing' && this.countdown > 0) this.greenUntil = performance.now() + 650
      if (phase !== 'racing') this.greenUntil = 0
      this.countdown = phase === 'countdown' ? countdown : 0
      if (!camera || phase === 'countdown') this.renderedCamera = undefined
      this.sharedCamera = camera
      const elimination = mode === 'elimination'
      this.canReset = phase === 'practice'
      this.canDrive = this.canReset || (phase === 'racing' && (elimination || local.laps < raceLaps))
      this.car = local.car
      if (this.canDrive) {
        for (const input of this.pending) {
          if (!input.reset || this.canReset) applyInput(this.car, local.slot, input)
        }
      }
      const remote = message.players.find((player) => player.slot !== local.slot)
      this.remote = remote?.car
      this.canShowContact = this.canDrive && !!remote && (elimination || remote.laps < raceLaps)
      this.remoteReceivedAt = performance.now()
      this.rearBumpReceivedAt = remote && message.rearBumpTrailingSlot === remote.slot
        ? this.remoteReceivedAt : -Infinity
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
      this.remote = undefined
      this.sharedCamera = undefined
      this.renderedCamera = undefined
      this.countdown = 0
      this.greenUntil = 0
      this.canShowContact = false
      report(event.code === 4001 ? 'Room is full' : 'Disconnected. Reload to rejoin.')
    })
  }

  get startLight() {
    return this.countdown || (performance.now() < this.greenUntil ? 4 : 0)
  }

  displaySharedCamera(delta: number) {
    const target = this.sharedCamera
    if (!target) return
    const position = this.renderedCamera ??= { x: target.x, y: target.y }
    // Keep moving through small gaps between network snapshots.
    const blend = 1 - Math.exp(-delta / 55)
    position.x += (target.x - position.x) * blend
    position.y += (target.y - position.y) * blend
    return position
  }

  showRearBump() {
    return this.canShowContact && performance.now() - this.rearBumpReceivedAt < 70
  }

  displayRemote() {
    if (!this.remote) return
    // Cover part of the network delay plus elapsed time since the last snapshot.
    const seconds = Math.min(85, 30 + performance.now() - this.remoteReceivedAt) / 1000
    return {
      x: this.remote.x + this.remote.vx * seconds,
      y: this.remote.y + this.remote.vy * seconds,
      heading: this.remote.heading,
    }
  }

  startRace(mode: RaceMode) {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(mode === 'elimination' ? 'start-elimination' : 'start'))
    }
  }

  tick(controls: InputTick['controls'], reset = false) {
    if (!this.canDrive || (reset && !this.canReset) || this.slot === undefined ||
        !this.car || this.socket.readyState !== WebSocket.OPEN) return
    if (this.pending.length >= 240) {
      this.socket.close(4002, 'Connection fell behind')
      return
    }
    const input = { sequence: ++this.sequence, controls, reset }
    this.pending.push(input)
    this.outgoing.push(input)
    applyInput(this.car, this.slot, input)
  }

  flush() {
    if (this.socket.readyState === WebSocket.OPEN && this.outgoing.length) {
      this.socket.send(JSON.stringify(this.outgoing))
      this.outgoing = []
    }
  }
}
