// Garage Shed preview page, alone or with friends (?room=). Kept separate from the main game, whose
// launch, track list and lobby do not know about it while the new pipeline grows.
import { bindDrivingButtons } from '../driving-buttons.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import './garage-ui.css'
import trackData from '../assets/garage/garage-track.json' with { type: 'json' }
import { carMenu, savedCar } from './car-menu.ts'
import { garageCars } from './cars.ts'
import type { GarageCarModel } from './cars.ts'
import { garageSession } from './garage-physics.ts'
import type { GarageCar, GarageTrack, GarageWorld } from './garage-physics.ts'
import { garageRenderer } from './garage-render.ts'
import type { GarageQuality } from './garage-render.ts'
import { courseMap } from './course-map.ts'
import { garageRoom } from './garage-room.ts'
import { nameTags } from './name-tags.ts'
import { lapClock, places, racePanel, savedName } from './race-panel.ts'
import { roomMenu } from './room-menu.ts'
import { garageSound } from './sound.ts'
import { maxDrivers, raceLaps, roomCodePattern } from '../room-protocol.ts'
import type { RoomSnapshot } from '../room-protocol.ts'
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
  const chosen = savedCar() ?? garageCars[0]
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
    write(time, lapClock(s.time))
    if (s.best !== undefined) write(best, 'Best ' + lapClock(s.best))
    write(status, car.phase === 'crashed' ? 'Crashed! Back in a moment…'
      : s.missed ? 'Lap didn’t count. Missed ' + s.missed + '.'
      : s.lost ? 'Off the course. Press R to get back on.'
      : s.last !== undefined && s.time < 2.5 ? 'Lap complete · ' + lapClock(s.last) : '')
  })
}

async function driveTogether(code: string) {
  // A driver who has never picked a car gets one by the place they joined in, in colours easy to tell apart.
  const known = (id: string | undefined) => garageCars.find(car => car.id === id)
  const field = ['coupe', 'hyper', 'classic', 'speedster'].map(id => known(id)!)
  let picked = savedCar(), mine: number | undefined
  const carOf = (slot: number) => (slot === mine ? picked : known(race?.players.find(player => player.slot === slot)?.pick)) ?? field[slot]
  let trouble = '', race: RoomSnapshot | undefined, startedAt = -Infinity
  let lobby: ReturnType<typeof racePanel> | undefined
  const countdown = document.querySelector<HTMLElement>('#countdown')!
  const page = document.querySelector('main')!
  const room = garageRoom(track, code, savedName(), picked?.id, update => {
    const { message, snapshot, reconnecting } = update
    mine = update.slot ?? mine
    // The lobby card says who is being waited for. Losing the connection is another matter.
    trouble = !snapshot || reconnecting ? message ?? '' : ''
    if (snapshot) {
      if (race?.race.phase === 'countdown' && snapshot.race.phase === 'racing') startedAt = performance.now()
      race = snapshot
      friends.drivers(snapshot.players.length)
    }
    lobby?.(update)
  })
  const friends = roomMenu(code, room.leave)
  lobby = racePanel(carOf, { send: room.race, rename: room.rename, invite: friends.open })
  const { world } = room, { support } = world
  const standIn = picked ?? field[0]
  const { draw, setCar, onPage } = await garageRenderer(canvas, track, Array.from({ length: maxDrivers }, () => standIn), quality, support)
  const sound = garageSound(standIn.engine, world)
  // The car each driver is shown in, or is being fetched.
  const worn: (string | undefined)[] = Array.from({ length: maxDrivers }, () => standIn.id)
  const labels = nameTags(), colourOf = (car: GarageCarModel) => '#' + car.tint.toString(16).padStart(6, '0')
  let menu: ReturnType<typeof carMenu> | undefined, seated: number | undefined, called = '', back = false
  listen(() => { back = true })
  if (params.has('debug')) Object.assign(window, { garageRoom: room, garageSound: sound, garageTrack: track })
  const showPlace = courseMap(track.points)
  let follow = chase(support), round: number | undefined, last: Parameters<typeof sound.follow>[0] | undefined
  everyFrame(delta => {
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    room.drive(input, back)
    back = false
    const now = room.frame(delta)
    if (params.has('debug')) Object.assign(window, { garageFrame: now })
    // Playback runs a moment behind: a friend who has left goes at once, before their name and car are forgotten.
    const cars = Array.from({ length: maxDrivers }, (_, slot) => race?.players.some(player => player.slot === slot) ? now?.cars[slot] : undefined)
    const phase = race?.race.phase, place = mine === undefined ? -1 : race?.race.order.indexOf(mine) ?? -1
    const go = phase === 'racing' && performance.now() - startedAt < 900
    const call = trouble ? '' : phase === 'countdown' ? String(race!.race.countdown) : go ? 'Go!' : ''
    if (call !== called) {
      called = call
      write(countdown, call)
      if (call) sound.beep(go)
    }
    countdown.classList.toggle('go', go)
    write(status, trouble || (phase === 'finished' ? ''
      : phase === 'racing' && place >= 0 ? 'You finished ' + places[place] + '. Waiting for the others.'
      : now?.local.phase === 'crashed' ? 'Crashed! Back in a moment…'
      : now?.missed ? 'Lap didn’t count. Missed ' + now.missed + '.'
      : now?.lost ? 'Off the course. Press R to get back on.' : ''))
    if (!now) {
      if (trouble && !trouble.startsWith('Joining')) finishLoading()
      // The connection is lost: the picture stands still, so the engine must not drone on.
      if (last) sound.follow(last, false, false, true, delta / 1000)
      return
    }
    last = now.local
    const me = now.slot
    if (seated !== me) {
      seated = me
      sound.setEngine(carOf(me).engine)
    }
    menu ??= carMenu(carOf(me), async model => {
      const seat = mine ?? me
      await setCar(seat, model)
      picked = model
      worn[seat] = model.id
      sound.setEngine(model.engine)
      room.pick(model.id)
    })
    if (round !== now.round) {   // on the grid: look there at once
      round = now.round
      follow = chase(support)
    }
    cars.forEach((car, slot) => {
      const model = carOf(slot)
      if (!car || worn[slot] === model.id) return
      worn[slot] = model.id
      setCar(slot, model).catch(error => {
        console.error(error)
        setTimeout(() => { if (worn[slot] === model.id) worn[slot] = undefined }, 4000)   // then try again
      })
    })
    const rivals = cars.flatMap((car, slot) => car && slot !== me ? [{ slot, car, model: carOf(slot) }] : [])
    const parked = phase === 'finished' || place >= 0
    sound.follow(now.local, !parked && (input.gas || !!input.boost), !parked && input.brake, false, delta / 1000,
      rivals.map(({ slot, car, model }) => ({ slot, car, engine: model.engine })), now.knocks)
    driveButtons.meter(now.charge)
    page.classList.toggle('moving', Math.hypot(now.local.vx, now.local.vy) > 30)
    showPlace(now.local, rivals.map(({ car, model }) => ({ x: car.x, y: car.y, colour: colourOf(model) })))
    draw(follow(now.local, delta), cars.map(car => car && standing(support, car)), now.props, now.scene, delta)
    labels(cars.map((car, slot) => {
      if (!car || slot === me) return
      // Just clear of the roof: up the screen is towards the back of the garage.
      const beside = Math.hypot(car.x - now.local.x, car.y - now.local.y) < 75   // there the label can lie over one's own car
      const { x, y } = onPage(car.x - 19, car.y - 19, car.z + (car.lift ?? 0))
      return { x, y, name: race?.players.find(player => player.slot === slot)?.name ?? 'Driver ' + (slot + 1), colour: colourOf(carOf(slot)), fade: (car.wreck?.fade ?? 1) * (beside ? .55 : 1) }
    }))
    finishLoading()
    const racing = phase === 'racing' || phase === 'countdown'
    // The server lists the drivers in race order.
    write(time, racing ? places[race!.players.findIndex(player => player.slot === mine)] ?? '' : cars.filter(Boolean).length + '/' + maxDrivers)
    write(lap, racing ? 'Lap ' + Math.min(now.laps + 1, raceLaps) + '/' + raceLaps : 'Drivers here')
    write(best, phase === 'racing' ? lapClock(race!.garage?.times.find(([slot]) => slot === mine)?.[1] ?? now.clock) : '')
  })
}

void (inRoom ? driveTogether(roomCode) : driveAlone()).catch(error => {
  finishLoading()
  console.error(error)
  recover.disabled = true
  write(status, startupError(canvas, 'Garage Shed'))
})
