// Run each mode in its own process. Accelerate only the wall clock.
import { startRace, stepRoom } from '../server/rooms.ts'
import { encodeSnapshot } from '../src/room-protocol.ts'
import { switches } from '../src/arena.ts'
const mode = process.argv[2]
if (!['battle', 'laps'].includes(mode)) throw Error('Pass battle or laps')
const players = new Map([0, 1, 2, 3].map((slot) => [slot, { slot, name: 'Player ' + slot, model: slot }]))
const setup = { track: 'nursery', mode, ready: [], powerUps: true, revision: 0 }
const room = { players, setup, battleAvailable: true, round: 0 }
startRace(room, 0, mode)
const times = []
let bytes = 0
for (let i = 0; i < 36000; i++) {
  for (const p of players.values()) {
    p.controls = {
      gas: true,
      left: false,
      right: false,
      steering: 0.35 * Math.sin(i / 90 + p.slot),
      boost: i % 600 < 90,
      brake: false,
    }
    p.inputExpires = Infinity
  }
  const b = room.battle
  if (b) {
    for (const d of b.drivers) {
      b.lives[d.slot] = 3
      if (i % 2400 === 0) Object.assign(d.car, switches[d.slot])
      if (i % 36 === 0) {
        d.item = i % 360 === 0 ? 'mine' : 'triple'
        d.ammo = d.item === 'mine' ? 1 : 3
        b.action(d.slot, d.ack + 1)
      }
    }
  }
  const t = performance.now()
  stepRoom(room, i + 360)
  times.push(performance.now() - t)
  if (i % 6) continue
  const field = [...players.values()].map((p) => {
    const d = room.desk.driver(p.slot)
    return {
      ...p,
      desk: {
        pitch: d.car.pitch,
        roll: d.car.roll,
        phase: d.car.phase,
        recovery: d.recovery,
        missed: d.missed,
        slide: d.car.slide,
      },
    }
  })
  const wire = encodeSnapshot({
    time: ((i + 360) * 1000) / 120,
    round: 1,
    players: field,
    battle: b?.view(),
    battleAvailable: true,
    deskProps: b ? undefined : room.desk.propChanges(),
    garage: b ? undefined : room.desk.garageState(),
    race: { mode, setup, phase: room.phase, order: room.order, countdown: 0, interrupted: false, lives: room.lives },
  })
  bytes += Buffer.byteLength(JSON.stringify(wire))
}
times.sort((a, b) => a - b)
console.log({
  mode,
  bytesPerPlayerHour: bytes * 12,
  p95ms: times[34200],
  p99ms: times[35640],
  peakKiB: process.resourceUsage().maxRSS,
})
