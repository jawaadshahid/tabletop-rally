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
import { garageRenderer, sharedHalfHeight } from './garage-render.ts'
import type { GarageQuality } from './garage-render.ts'
import { courseMap } from './course-map.ts'
import { garageRoom } from './garage-room.ts'
import { nameTags } from './name-tags.ts'
import { lapClock, places, racePanel, savedName } from './race-panel.ts'
import { roomMenu } from './room-menu.ts'
import { spectator, watchBar } from './watching.ts'
import { garageSound } from './sound.ts'
import { isDriverOut, maxDrivers, raceLaps, roomCodePattern } from '../room-protocol.ts'
import type { RoomSnapshot } from '../room-protocol.ts'
import { fixedStep } from '../driving.ts'
import { deskSharedView } from '../desk-drop-camera.ts'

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

/** The edge of elimination's shared view. */
function sharedFrame() {
  const node = document.querySelector<HTMLElement>('#shared-frame')!
  let size = ''
  return (shown: boolean, warning = false) => {
    if (node.hidden === shown) {
      node.hidden = !shown
      node.parentElement!.classList.toggle('sharing', shown)
    }
    if (!shown) return
    const { clientWidth, clientHeight } = canvas, scale = clientHeight / 2 / sharedHalfHeight(clientWidth, clientHeight)
    const next = Math.floor(deskSharedView.width * scale) + 'px ' + Math.floor(deskSharedView.height * scale) + 'px'
    if (size !== next) [node.style.width, node.style.height] = (size = next).split(' ')
    node.classList.toggle('warning', warning)
  }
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
    sound.follow(car, { gas: input.gas || !!input.boost, brake: input.brake }, paused, delta / 1000)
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
  const nameOf = (slot: number) => race?.players.find(player => player.slot === slot)?.name ?? 'Driver ' + (slot + 1)
  // Their place and lap. The server lists the drivers in race order.
  const watchedDetail = (slot: number) => {
    const at = race!.players.findIndex(player => player.slot === slot), home = race!.race.order.includes(slot)
    return places[at] + ' · ' + (home ? 'Finished' : 'Lap ' + ((race!.players[at]?.laps ?? 0) + 1) + '/' + raceLaps)
  }
  let trouble = '', news = '', race: RoomSnapshot | undefined, startedAt = -Infinity
  let lobby: ReturnType<typeof racePanel> | undefined
  const countdown = document.querySelector<HTMLElement>('#countdown')!
  const page = document.querySelector('main')!
  const room = garageRoom(track, code, savedName(), picked?.id, update => {
    const { message, snapshot, reconnecting } = update
    mine = update.slot ?? mine
    // The lobby card says who is being waited for. Losing the connection is another matter.
    trouble = !snapshot || reconnecting ? message ?? '' : ''
    // The big numbers count down already.
    news = message?.replace(/^Race starts.*| · Next round in \d+$/, '') ?? ''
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
  let menu: ReturnType<typeof carMenu> | undefined, heardIn = standIn.engine, called = '', back = false
  listen(() => { back = true })
  if (params.has('debug')) Object.assign(window, { garageRoom: room, garageSound: sound, garageTrack: track })
  const showPlace = courseMap(track.points)
  // Whom to look at once home, the arrow just pressed for another, and the way the wheel was last held.
  const whom = spectator(), watching = watchBar(way => { step = way })
  let eyes: number | undefined, step = 0, held = 0
  // Elimination: the winner of the last round is shown for a moment before the next.
  const edge = sharedFrame()
  let toast = { round: -1, until: 0 }
  let follow = chase(support), round: number | undefined, last: Parameters<typeof sound.follow>[0] | undefined
  everyFrame(delta => {
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    room.drive(input, back)
    back = false
    // Steering left or right looks at another driver too, but not with the wheel still held over from crossing the line.
    const wheel = Number(input.right) - Number(input.left)
    if (wheel !== held) step ||= wheel
    held = wheel
    const before = eyes
    const phase = race?.race.phase, elimination = race?.race.mode === 'elimination' && phase !== 'practice'
    if (elimination && race) {
      whom(undefined, [], [], 0, 0)
      // Everyone has the same view. Whoever is out hears it from the car nearest the middle, for as long as that one lasts.
      const { players, race: { camera } } = race, still = players.filter(({ slot }) => !isDriverOut(race!.race, slot))
      const far = ({ car }: (typeof players)[number]) => camera ? Math.hypot(car.x - camera.x, car.y - camera.y) : 0
      if (mine === undefined || still.some(({ slot }) => slot === mine)) eyes = undefined
      else if (!still.some(({ slot }) => slot === eyes)) eyes = [...still].sort((a, b) => far(a) - far(b))[0]?.slot
    } else eyes = whom(mine, race?.players.map(player => player.slot) ?? [], race?.race.order ?? [], step, performance.now())
    step = 0
    const now = room.frame(delta, eyes)
    if (params.has('debug')) Object.assign(window, { garageFrame: now })
    // Playback runs a moment behind: a friend who has left goes at once, before their name and car are forgotten.
    const cars = Array.from({ length: maxDrivers }, (_, slot) => race?.players.some(player => player.slot === slot) ? now?.cars[slot] : undefined)
    const place = mine === undefined ? -1 : race?.race.order.indexOf(mine) ?? -1
    const go = phase === 'racing' && performance.now() - startedAt < 900
    const call = trouble ? '' : phase === 'countdown' ? String(race!.race.countdown) : go ? 'Go!' : ''
    if (call !== called) {
      called = call
      write(countdown, call)
      if (call) sound.beep(go)
    }
    countdown.classList.toggle('go', go)
    const mineOut = elimination && mine !== undefined && isDriverOut(race!.race, mine)
    write(status, trouble || (phase === 'finished' ? ''
      : elimination && (mineOut || now?.local.phase !== 'crashed') ? news || (now?.lost && !mineOut && phase === 'racing' ? 'Off the course. Press R to get back on.' : '')
      : elimination ? 'Crashed! That costs a life.'
      : phase === 'racing' && place >= 0 ? eyes === undefined ? 'You finished ' + places[place] + '!' : ''
      : now?.local.phase === 'crashed' ? 'Crashed! Back in a moment…'
      : now?.missed ? 'Lap didn’t count. Missed ' + now.missed + '.'
      : now?.lost ? 'Off the course. Press R to get back on.' : ''))
    const looking = (mineOut || eyes !== undefined) && phase === 'racing' && !trouble
    if (page.classList.contains('spectating') !== looking) {
      page.classList.toggle('spectating', looking)
      driveButtons.clear()
    }
    if (!now) {
      watching(undefined)
      edge(false)
      if (trouble && !trouble.startsWith('Joining')) finishLoading()
      // The connection is lost: the picture stands still, so the engine must not drone on.
      if (last) sound.follow(last, { gas: false, brake: false }, true, delta / 1000)
      return
    }
    // The car in view: one's own, or the one being watched.
    const { inView, seat, slot: me } = now, { engine } = carOf(seat)
    last = inView
    if (heardIn !== engine) sound.setEngine(heardIn = engine)
    menu ??= carMenu(carOf(me), async model => {
      const own = mine ?? me
      await setCar(own, model)
      picked = model
      worn[own] = model.id
      room.pick(model.id)
    })
    if (round !== now.round || before !== eyes) {   // on the grid, or at another driver: look there at once
      round = now.round
      follow = chase(support)
    }
    const shared = elimination && now.camera?.z !== undefined, { roundVictory, roundWinner } = race!.race
    let field = cars, view = shared ? { ...now.camera!, z: now.camera!.z! } : follow(inView, delta)
    if (shared && now.round === race!.round && phase === 'countdown' && roundVictory && roundWinner !== undefined) {
      if (toast.round !== now.round) toast = { round: now.round, until: performance.now() + 1300 }
      const { car, camera, desk } = roundVictory, before = cars[roundWinner]
      if (performance.now() < toast.until && before && car.z !== undefined && camera.z !== undefined) {
        view = { x: camera.x, y: camera.y, z: camera.z }
        field = field.map((_, slot) => slot === roundWinner ? { ...before, ...car, z: car.z!, pitch: desk?.pitch ?? 0, roll: desk?.roll ?? 0 } : undefined)
      }
    }
    const inTrouble = mine !== undefined && !!race!.race.camera?.recoveries?.some(([slot]) => slot === mine)
    edge(shared && phase !== 'finished', inTrouble)
    cars.forEach((car, slot) => {
      const model = carOf(slot)
      if (!car || worn[slot] === model.id) return
      worn[slot] = model.id
      setCar(slot, model).catch(error => {
        console.error(error)
        setTimeout(() => { if (worn[slot] === model.id) worn[slot] = undefined }, 4000)   // then try again
      })
    })
    const rivals = field.flatMap((car, slot) => car && slot !== seat ? [{ slot, car, model: carOf(slot) }] : [])
    const parked = phase === 'finished' || place >= 0 || mineOut
    sound.follow(inView, seat === me ? { gas: !parked && (input.gas || !!input.boost), brake: !parked && input.brake } : undefined, false, delta / 1000,
      rivals.map(({ slot, car, model }) => ({ slot, car, engine: model.engine })), now.knocks)
    driveButtons.meter(now.charge)
    page.classList.toggle('moving', Math.hypot(now.local.vx, now.local.vy) > 30)
    showPlace(cars[me], field.flatMap((car, slot) => car && slot !== me ? [{ x: car.x, y: car.y, colour: colourOf(carOf(slot)), big: slot === seat }] : []))
    draw(view, field.map(car => car && standing(support, car)), now.props, now.scene, delta, shared)
    labels(field.map((car, slot) => {
      if (!car || (slot === seat && !shared)) return
      // Just clear of the roof: up the screen is towards the back of the garage.
      const beside = !shared && Math.hypot(car.x - inView.x, car.y - inView.y) < 75   // there the label can lie over the car in view
      const { x, y } = onPage(car.x - 19, car.y - 19, car.z + (car.lift ?? 0))
      return { x, y, name: slot === me ? 'You' : nameOf(slot), colour: colourOf(carOf(slot)), fade: (car.wreck?.fade ?? 1) * (beside ? .55 : 1),
        ...(shared && { lives: race!.race.lives?.[slot] }) }
    }))
    const running = race!.players.filter(player => player.laps < raceLaps)
    watching(looking && !elimination && seat !== me ? { name: nameOf(seat), colour: colourOf(carOf(seat)), choice: running.length > 1, detail: watchedDetail(seat) } : undefined)
    finishLoading()
    const racing = phase === 'racing' || phase === 'countdown'
    // The server lists the drivers in race order.
    const lives = race!.race.lives?.[mine ?? me] ?? 0
    write(time, racing && elimination ? lives ? lives + (lives === 1 ? ' life' : ' lives') : 'Out' : racing ? places[race!.players.findIndex(player => player.slot === mine)] ?? '' : race!.players.length + '/' + maxDrivers)
    write(lap, racing && elimination ? 'Elimination' : racing ? 'Lap ' + Math.min(now.laps + 1, raceLaps) + '/' + raceLaps : 'Drivers here')
    write(best, phase === 'racing' && !elimination ? lapClock(race!.garage?.times.find(([slot]) => slot === mine)?.[1] ?? now.clock) : '')
  })
}

void (inRoom ? driveTogether(roomCode) : driveAlone()).catch(error => {
  finishLoading()
  console.error(error)
  recover.disabled = true
  write(status, startupError(canvas, 'Garage Shed'))
})
