import type { CarState } from './driving.ts'
import { applyInput, raceLaps, roomPath, spawnForSlot } from './room-protocol.ts'
import type { InputTick, RoomSnapshot } from './room-protocol.ts'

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
  remote: CarState | undefined
  canShowContact = false
  private smoothRearBump = false
  private rearBumpOffset = 0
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
      const { phase, countdown, order, interrupted } = message.race
      this.canReset = phase === 'practice'
      this.canDrive = this.canReset || (phase === 'racing' && local.laps < raceLaps)
      this.car = local.car
      if (this.canDrive) {
        for (const input of this.pending) {
          if (!input.reset || this.canReset) applyInput(this.car, local.slot, input)
        }
      }
      const remote = message.players.find((player) => player.slot !== local.slot)
      this.remote = remote?.car
      this.canShowContact = this.canDrive && !!remote && remote.laps < raceLaps
      this.smoothRearBump = this.canShowContact && message.rearBumpTrailingSlot === local.slot
      if (!this.canShowContact) this.rearBumpOffset = 0
      this.remoteReceivedAt = performance.now()
      this.rearBumpReceivedAt = remote && message.rearBumpTrailingSlot === remote.slot
        ? this.remoteReceivedAt : -Infinity
      if (phase === 'countdown') {
        report(String(countdown))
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
      this.canShowContact = false
      this.rearBumpOffset = 0
      this.smoothRearBump = false
      report(event.code === 4001 ? 'Room is full' : 'Disconnected. Reload to rejoin.')
    })
  }

  easeRearBump(
    target: Pick<CarState, 'x' | 'y'>,
    displayed: Pick<CarState, 'x' | 'y'>,
    heading: number,
    delta: number,
  ) {
    const x = Math.cos(heading)
    const y = Math.sin(heading)
    this.rearBumpOffset *= Math.exp(-delta / 65)
    if (this.smoothRearBump) {
      const backward = (displayed.x - target.x) * x + (displayed.y - target.y) * y
      // Absorb a backward correction on the frame it arrives. Physics already uses the new speed.
      if (backward > 0 && backward <= 60) this.rearBumpOffset = Math.max(this.rearBumpOffset, Math.min(backward, 32))
      this.smoothRearBump = false
    }
    return { x: target.x + x * this.rearBumpOffset, y: target.y + y * this.rearBumpOffset }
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

  startRace() {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify('start'))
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
    if (reset) {
      this.rearBumpOffset = 0
      this.smoothRearBump = false
    }
    applyInput(this.car, this.slot, input)
  }

  flush() {
    if (this.socket.readyState === WebSocket.OPEN && this.outgoing.length) {
      this.socket.send(JSON.stringify(this.outgoing))
      this.outgoing = []
    }
  }
}
