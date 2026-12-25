// Simulated drivers for a room on Home Office: they hold a lane of the road, wander a little, brake for bends, back out when they
// are stopped and look which side of the cradle is open. Not a test by itself.
import { startRace, stepRoom } from '../server/rooms.ts'
import { office } from '../src/office/office-course.ts'
import { cradleAt } from '../src/office/hazards.ts'
import { garageCourse } from '../src/garage/garage-physics.ts'
import { idleControls } from '../src/room-protocol.ts'

export const officeRoute = garageCourse(office.track)
const { cradle } = office.hazards
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle))

export function officeRoom(size, mode, { seed = 1, lives, rough = 25, top = 435 } = {}) {
  let r = seed * 7919 + 13
  const rnd = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
    players: new Map(Array.from({ length: size }, (_, slot) => [slot, { slot, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }])) }
  const minds = Array.from({ length: size }, () => ({ off: 0, wish: 0, back: 0, slow: 0, steer: 0, top: top * (.9 + .1 * rnd()), sample: undefined }))
  let tick = 0
  startRace(room, tick, mode)
  function step() {
    tick++
    for (const [slot, player] of room.players) {
      const mind = minds[slot], car = room.desk.driver(slot)?.car
      if (!car) continue
      player.inputExpires = tick + 9
      if (room.phase !== 'racing') { mind.back = mind.slow = 0; continue }
      const { sample } = room.desk.driver(slot), speed = Math.hypot(car.vx, car.vy)
      if (tick % 60 === 0) mind.wish = (rnd() * 2 - 1) * rough
      mind.off += (mind.wish - mind.off) * .02
      if (mind.back > 0) {
        mind.back--
        player.controls = { ...idleControls, brake: true, steering: mind.steer }
        continue
      }
      mind.slow = speed < 25 && car.phase !== 'crashed' ? mind.slow + 1 : 0
      if (mind.slow > 150) Object.assign(mind, { slow: 0, back: 40 + rnd() * 70, steer: rnd() * 2 - 1 })
      const p = officeRoute.pose(sample + (70 + speed * .16) / 21.8)
      let turn = turned(Math.atan2(p.y + Math.cos(p.heading) * mind.off - car.y, p.x - Math.sin(p.heading) * mind.off - car.x) - car.heading)
      const left = car.y - cradle.y
      if (Math.abs(car.z - cradle.z) < 20 && Math.abs(car.x - cradle.x) < 200 && left < 270 && left > -45) {
        const then = cradleAt(cradle, room.desk.garageState().office[0] + Math.max(0, left) / Math.max(120, speed)), side = then.at(-1).angle ? -1 : 1
        turn = turned(Math.atan2(left > 60 ? cradle.y + 40 - car.y : -60, cradle.x + side * 70 - car.x) - car.heading)
      }
      const sharp = Math.abs(turned(officeRoute.pose(sample + (120 + speed * .45) / 21.8).heading - car.heading))
      const most = Math.min(mind.top, sharp > 1.5 ? 260 : sharp > 1 ? 330 : mind.top)
      player.controls = { ...idleControls, steering: Math.max(-1, Math.min(1, turn * 2.6)), gas: speed < most, brake: speed > most + 60 }
    }
    stepRoom(room, tick)
  }
  return { room, step, get seconds() { return tick / 120 } }
}
