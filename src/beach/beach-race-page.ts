// The Beach preview's races: you against three computer drivers. The server's own race runs here, 120 steps a second, and tells the
// picture what it would tell a room, 20 times a second. The rounds are kept as server/rooms.ts keeps them.
import { stepElimination } from '../../server/elimination.ts'
import type { EliminationState } from '../../server/elimination.ts'
import { beachRace } from '../../server/beach-race.ts'
import type { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { garageCars } from '../garage/cars.ts'
import { savedCar } from '../garage/car-menu.ts'
import { courseMap } from '../garage/course-map.ts'
import { finishLoading } from '../loading-screen.ts'
import { RoomPlayback } from '../room-playback.ts'
import { decodeSnapshot, encodeSnapshot, idleControls, isDriverOut, raceLaps, startingLives } from '../room-protocol.ts'
import type { RaceMode, RacePhase, RaceSetup, RoomSnapshot } from '../room-protocol.ts'
import { fitSharedView, negotiateSharedView } from '../track-camera.ts'
import { beachDriver } from './beach-drivers.ts'
import { beachRoomCourse as course } from './beach-room-course.ts'
import { beachRoomRenderer } from './beach-room-render.ts'

const tints = [0xffa914, 0x3b9ee8, 0xe8506a, 0x6cc24a], names = ['You', 'Blue', 'Red', 'Green'], n = course.points.length

export async function race(canvas: HTMLCanvasElement, mode: RaceMode, keys: Set<string>, buttons: ReturnType<typeof bindDrivingButtons>, actions: Map<string, DigitalControl>) {
  const status = document.querySelector<HTMLElement>('#status')!, lap = document.querySelector<HTMLElement>('#lap-number')!, time = document.querySelector<HTMLElement>('#lap-time')!
  const edge = document.querySelector<HTMLElement>('#elimination-frame')!
  document.querySelector<HTMLElement>('.game-menu')!.hidden = true          // no Recover in a race: a car is put back by itself
  const render = await beachRoomRenderer(canvas, tints), showPlace = courseMap(course.points, tints.map(t => '#' + t.toString(16).padStart(6, '0'))), playback = new RoomPlayback()
  const setup: RaceSetup = { mode, revision: 0, ready: [] }, model = Math.max(0, garageCars.findIndex(car => car.id === savedCar().id))
  let phase: RacePhase, round = 0, tick = 0, startTick = 0, desk: ReturnType<typeof beachRace>, minds: ReturnType<typeof beachDriver>[], camera: EliminationState | undefined
  let lives: number[] | undefined, outOfRound: number[] | undefined, order: number[], roundWinner: number | undefined, endedAt = 0, seed = 1

  const slots = () => names.map((_, slot) => slot).filter(slot => !lives || lives[slot] > 0)
  function beginRound(site?: Parameters<typeof desk.join>[1]) {
    phase = 'countdown'
    round++
    startTick = tick + Math.round(3 / fixedStep)
    outOfRound = undefined
    const drivers = slots().map((slot, i) => desk.join(slot, site, lives ? i : slot))
    camera = lives && { x: site?.x ?? course.start.x, y: site?.y ?? course.start.y, z: drivers[0].car.z, outsideTicks: [],
      boundary: negotiateSharedView([{ width: canvas.clientWidth, height: canvas.clientHeight }]) }
  }
  function begin() {
    desk = beachRace()
    minds = names.map((_, slot) => beachDriver(seed * 10 + slot, { top: 420 }))
    seed++
    lives = mode === 'elimination' ? names.map(() => startingLives) : undefined
    order = []
    roundWinner = undefined
    beginRound()
  }
  function step(controls: Controls) {
    tick++
    if (phase === 'countdown' && tick >= startTick) phase = 'racing'
    if (phase === 'finished' && tick - endedAt > 8 / fixedStep) return begin()
    if (phase !== 'racing') return
    const racing = slots().filter(slot => lives ? !isDriverOut({ lives, outOfRound }, slot) : desk.driver(slot).laps < raceLaps)
    const done = desk.step(racing.map(slot => ({ slot, controls: slot ? minds[slot](desk.driver(slot).car, desk.driver(slot).sample) : controls })), !lives, true)
    if (!lives || !camera) {
      for (const { slot } of done.sort((a, b) => a.fraction - b.fraction)) if (desk.driver(slot).laps === raceLaps) {
        Object.assign(desk.driver(slot).car, { vx: 0, vy: 0 })
        order.push(slot)
      }
      if (order.length === names.length) { phase = 'finished'; endedAt = tick }
      return
    }
    const result = stepElimination(camera, racing.map(slot => {
      const { car, laps, gate, sample, leadSample, blockedBranch } = desk.driver(slot)
      return { slot, car, laps, nextGate: gate, sample, leadSample, blockedBranch }
    }), course)
    if (!result) return
    outOfRound ??= []
    for (const slot of result.losers) {
      outOfRound.push(slot)
      if (--lives[slot] === 0) order.unshift(slot)
      Object.assign(desk.driver(slot).car, { vx: 0, vy: 0 })
    }
    if (racing.length - result.losers.length > 1) return
    const winner = result.winner.slot, left = names.length - order.length
    roundWinner = winner
    if (left > 1) return beginRound(desk.restartNear((camera.garageProgress![winner] % n + n) % n, left))
    order.unshift(winner)
    phase = 'finished'
    endedAt = tick
  }
  function report(now: number) {
    const snapshot: RoomSnapshot = {
      time: tick * fixedStep * 1000, round, deskProps: desk.propChanges(), garage: desk.garageState(),
      players: names.map((name, slot) => {
        const { car, laps, recovery, missed } = desk.driver(slot)
        return { slot, name, laps, car, model: slot ? (model + slot * 2) % garageCars.length : model, desk: { pitch: car.pitch, roll: car.roll, phase: car.phase, recovery, missed, slide: car.slide } }
      }),
      race: { mode, setup, phase, countdown: phase === 'countdown' ? Math.ceil((startTick - tick) * fixedStep) : 0, order, interrupted: false, lives, outOfRound, roundWinner, camera },
    }
    playback.push(decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot)))), now)
  }
  const place = (at: number) => ['first', 'second', 'third', 'last'][at]
  const words = () => phase === 'finished' ? `You came ${place(order.indexOf(0))}. Another race in a moment.`
    : phase === 'countdown' ? (roundWinner !== undefined ? `${names[roundWinner]} won the round. ` : '') + 'Starting in ' + Math.ceil((startTick - tick) * fixedStep)
    : lives && isDriverOut({ lives, outOfRound }, 0) ? 'You are out of this round.' : desk.garageState().skipped?.[0] ? 'You skipped ' + desk.garageState().skipped![0] + ', so you’re back where you left the road.' : ''

  begin()
  let carry = 0, last = performance.now(), told = -Infinity
  function frame(now: number) {
    requestAnimationFrame(frame)
    // A frame can be stamped before the clock was read.
    const delta = Math.max(0, Math.min(50, now - last)), controls: Controls = { ...idleControls }
    last = now
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    carry += delta / 1000
    while (carry >= fixedStep) {
      step(controls)
      carry -= fixedStep
      if (tick - told >= 6 || told > tick) { told = tick; report(now) }
    }
    const shown = playback.frame(delta, 0)
    if (shown) {
      render(shown, 0, delta, phase === 'countdown')
      showPlace(shown.cars, 0, !!lives)
    }
    const boundary = camera?.boundary
    edge.hidden = !boundary
    if (boundary) {
      const { width, height } = fitSharedView(canvas.clientWidth, canvas.clientHeight, boundary)
      Object.assign(edge.style, { left: (canvas.clientWidth - width) / 2 + 'px', top: (canvas.clientHeight - height) / 2 + 'px', width: width + 'px', height: height + 'px' })
    }
    buttons.meter(desk.driver(0).car.charge)
    lap.textContent = lives ? 'Lives: ' + names.map((name, slot) => name + ' ' + lives![slot]).join(' · ') : `Lap ${Math.min(raceLaps, desk.driver(0).laps + 1)} of ${raceLaps}`
    time.textContent = phase === 'racing' ? ((tick - startTick) * fixedStep).toFixed(1) : '0.0'
    status.textContent = words()
  }
  frame(last)
  finishLoading()
}
