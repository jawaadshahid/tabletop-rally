// Garage Shed preview page, alone or with friends (?room=). Kept separate from the main game, whose
// launch, track list and lobby do not know about it while the new pipeline grows.
import { bindDrivingButtons } from '../driving-buttons.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import './garage-ui.css'
import trackData from '../assets/garage/garage-track.json' with { type: 'json' }
import { carMenu, savedCar } from './car-menu.ts'
import { garageCars } from './cars.ts'
import { garageSession } from './garage-physics.ts'
import type { GarageCar, GarageTrack, GarageWorld } from './garage-physics.ts'
import { garageRenderer } from './garage-render.ts'
import type { GarageQuality } from './garage-render.ts'
import { courseMap } from './course-map.ts'
import { garageRoom } from './garage-room.ts'
import { roomMenu } from './room-menu.ts'
import { garageSound } from './sound.ts'
import { maxDrivers, roomCodePattern } from '../room-protocol.ts'
import { fixedStep } from '../driving.ts'

const track = trackData as unknown as GarageTrack
const keyMap: Record<string, DigitalControl> = {
  ArrowUp: 'gas', KeyW: 'gas', ShiftLeft: 'boost', KeyB: 'boost', ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
}
const canvas = document.querySelector('canvas')!
const status = document.querySelector('#status')!
const lap = document.querySelector('#lap-number')!
const time = document.querySelector('#lap-time')!
const best = document.querySelector('#best-lap')!
const recover = document.querySelector<HTMLButtonElement>('#solo-recover')!
const keyboardHelp = document.querySelector<HTMLElement>('.solo-keyboard-help')!
const params = new URLSearchParams(location.search)
const quality: GarageQuality = params.get('quality') === 'low' || params.get('quality') === 'high'
  ? params.get('quality') as GarageQuality
  : matchMedia('(pointer: coarse)').matches ? 'low' : 'high'
const keys = new Set<string>()
const driveButtons = bindDrivingButtons()
// Here the brake pedal, which also reverses, is an R under one arrow. Its size and place stay the shared ones.
const brake = document.querySelector('.pedals .brake')!
brake.querySelector('g')!.innerHTML = '<path stroke-width="4" d="M-9 -7L0 2L9 -7"/>'
brake.querySelector('text')!.textContent = 'R'

const write = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text }
function clock(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
function controls(): Controls {
  const input: Controls = { left: false, right: false, gas: false, brake: false }
  for (const key of keys) input[keyMap[key]] = true
  driveButtons.apply(input)
  return input
}

const roomCode = params.get('room')
const inRoom = roomCode !== null && roomCodePattern.test(roomCode)

/** Watch the keys; `back` is asked for with R or the button. */
function listen(back: () => void) {
  recover.addEventListener('click', back)
  addEventListener('keydown', event => {
    if (event.target instanceof HTMLInputElement) return
    if (event.code === 'KeyR' && !event.repeat && !event.metaKey && !event.ctrlKey) back()
    if (keyMap[event.code]) { event.preventDefault(); keys.add(event.code) }
  })
  addEventListener('keyup', event => keys.delete(event.code))
  addEventListener('blur', () => keys.clear())
}

/** Follow a car the way Desk Drop's solo page does, including its height. */
function chase(support: GarageWorld['support']) {
  const view = { x: track.start.x, y: track.start.y, z: 0 }
  let first = true
  return (car: { x: number; y: number; z: number; vx: number; vy: number; heading: number; phase: GarageCar['phase'] }, delta: number) => {
    const follow = first ? 1 : 1 - Math.exp(-delta / 130)
    first = false
    if (car.phase !== 'fall') {
      const lead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (car.x + Math.cos(car.heading) * lead - view.x) * follow
      view.y += (car.y + Math.sin(car.heading) * lead - view.y) * follow
      view.z += ((support(car.x, car.y, car.z)?.height ?? view.z) - view.z) * follow
    }
    return view
  }
}

/** Call `draw` for every frame with the milliseconds since the last. */
function everyFrame(draw: (delta: number) => void) {
  let last = performance.now()
  requestAnimationFrame(function next(now) {
    draw(Math.max(0, Math.min(50, now - last)))
    last = now
    requestAnimationFrame(next)
  })
}

const standing = <Car extends { x: number; y: number; z: number }>(support: GarageWorld['support'], car: Car) => {
  const below = support(car.x, car.y, car.z, .5)
  return { ...car, ground: below && { height: below.height } }
}

async function driveAlone() {
  const session = garageSession(track)
  const { car } = session.state, { support } = session.world
  const chosen = savedCar()
  const { draw, setCar } = await garageRenderer(canvas, track, [chosen], quality, support)
  const sound = garageSound(chosen.engine, session.world)
  const menu = carMenu(chosen, async model => {
    await setCar(0, model)
    sound.setEngine(model.engine)
  })
  roomMenu(null, () => {})
  // ?debug exposes the session for poking at in the browser console.
  if (params.has('debug')) Object.assign(window, { garage: session, garageSound: sound })
  listen(session.recover)
  const showPlace = courseMap(track.points), follow = chase(support)
  let carry = 0
  everyFrame(delta => {
    // The race waits while the car menu or the playlist is open.
    const paused = menu.open || sound.menuOpen
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    if (!paused) carry += delta / 1000
    while (carry >= fixedStep) { session.tick(input); carry -= fixedStep }
    const s = session.frame()
    sound.follow(car, input.gas || !!input.boost, input.brake, paused, delta / 1000)
    driveButtons.meter(car.charge)
    showPlace(car)
    draw(follow(car, delta), [standing(support, car)], session.props, s, paused ? 0 : delta)
    finishLoading()
    write(lap, 'Lap ' + (s.laps + 1))
    write(time, clock(s.time))
    if (s.best !== undefined) write(best, 'Best ' + clock(s.best))
    write(status, car.phase === 'crashed' ? 'Crashed! Back in a moment…'
      : s.missed ? 'Lap didn’t count. Missed ' + s.missed + '.'
      : s.lost ? 'Off the course. Press R to get back on.'
      : s.last !== undefined && s.time < 2.5 ? 'Lap complete · ' + clock(s.last) : '')
  })
}

async function driveTogether(code: string) {
  // Until drivers can pick, everyone's car goes by the place they joined in, so all four differ.
  const carOf = (slot: number) => garageCars[slot % garageCars.length]
  document.querySelector<HTMLElement>('#car-toggle')!.hidden = true
  let trouble = ''
  const room = garageRoom(track, code, ({ message, snapshot, reconnecting }) => {
    // With no race to wait for yet, being alone is not worth a message. Losing the connection is.
    trouble = !snapshot || reconnecting ? message ?? '' : ''
    if (snapshot) friends.drivers(snapshot.players.length)
  })
  const friends = roomMenu(code, room.leave)
  const { world } = room, { support } = world
  const { draw, setCar } = await garageRenderer(canvas, track, Array.from({ length: maxDrivers }, () => carOf(0)), quality, support)
  const sound = garageSound(carOf(0).engine, world)
  const dressed = new Set([0])
  let mine: number | undefined, back = false
  listen(() => { back = true })
  if (params.has('debug')) Object.assign(window, { garageRoom: room, garageSound: sound })
  const showPlace = courseMap(track.points), follow = chase(support)
  everyFrame(delta => {
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    room.drive(input, back)
    back = false
    const now = room.frame(delta)
    if (params.has('debug')) Object.assign(window, { garageFrame: now })
    write(status, trouble || (now?.local.phase === 'crashed' ? 'Crashed! Back in a moment…'
      : now?.missed ? 'Lap didn’t count. Missed ' + now.missed + '.' : ''))
    if (!now) {
      if (trouble && !trouble.startsWith('Joining')) finishLoading()
      return
    }
    if (mine !== now.slot) {
      mine = now.slot
      sound.setEngine(carOf(mine).engine)
    }
    now.cars.forEach((car, slot) => {
      if (!car || dressed.has(slot)) return
      dressed.add(slot)
      setCar(slot, carOf(slot)).catch(error => { console.error(error); dressed.delete(slot) })
    })
    sound.follow(now.local, input.gas || !!input.boost, input.brake, false, delta / 1000)
    driveButtons.meter(now.charge)
    showPlace(now.local)
    draw(follow(now.local, delta), now.cars.map(car => car && standing(support, car)), now.props, now.scene, delta)
    finishLoading()
    write(lap, 'Drivers here')
    write(time, now.cars.filter(Boolean).length + '/' + maxDrivers)
  })
}

void (inRoom ? driveTogether(roomCode) : driveAlone()).catch(error => {
  finishLoading()
  console.error(error)
  recover.disabled = true
  write(status, startupError(canvas, 'Garage Shed'))
})
