import type { CarState } from './driving.ts'
import { applyInput, roomPath, spawnForSlot } from './room-protocol.ts'
import type { InputTick, RoomSnapshot } from './room-protocol.ts'

export class OnlineRoom {
  private readonly socket: WebSocket
  private slot: number | undefined
  private sequence = 0
  private pending: InputTick[] = []
  private outgoing: InputTick[] = []
  car: CarState | undefined
  remote: CarState | undefined

  constructor(code: string, report: (message: string) => void) {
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
      this.car = local.car
      for (const input of this.pending) applyInput(this.car, local.slot, input)
      const remote = message.players.find((player) => player.slot !== local.slot)
      this.remote = remote?.car
      report(remote ? '2 players connected' : 'Waiting for a friend')
    })
    this.socket.addEventListener('close', (event) => {
      this.remote = undefined
      report(event.code === 4001 ? 'Room is full' : 'Disconnected. Reload to rejoin.')
    })
  }

  tick(controls: InputTick['controls'], reset = false) {
    if (this.slot === undefined || !this.car || this.socket.readyState !== WebSocket.OPEN) return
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
