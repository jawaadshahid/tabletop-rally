// Garage Shed solo preview page. Kept separate from the main game so the
// existing tracks, rooms and server are untouched while the new pipeline grows.
import { bindDrivingButtons } from '../driving-buttons.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import './garage-ui.css'
import trackData from '../assets/garage/garage-track.json' with { type: 'json' }
import { carMenu, savedCar } from './car-menu.ts'
import { garageSession } from './garage-physics.ts'
import type { GarageTrack } from './garage-physics.ts'
import { garageRenderer } from './garage-render.ts'
import type { GarageQuality } from './garage-render.ts'
import { courseMap } from './course-map.ts'
import { garageSound } from './sound.ts'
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

async function boot() {
  const session = garageSession(track)
  const chosen = savedCar()
  const { draw, setCar } = await garageRenderer(canvas, track, [chosen], quality, session.world.support)
  const sound = garageSound(chosen.engine, session.world)
  const menu = carMenu(chosen, async model => {
    await setCar(0, model)
    sound.setEngine(model.engine)
  })
  // ?debug exposes the session for poking at in the browser console.
  if (params.has('debug')) Object.assign(window, { garage: session, garageSound: sound })
  recover.addEventListener('click', session.recover)
  addEventListener('keydown', event => {
    if (event.code === 'KeyR' && !event.repeat) session.recover()
    if (keyMap[event.code]) { event.preventDefault(); keys.add(event.code) }
  })
  addEventListener('keyup', event => keys.delete(event.code))
  addEventListener('blur', () => keys.clear())

  const { car } = session.state
  const showPlace = courseMap(track.points)
  // Follow the car the way Desk Drop's solo page does, including its height.
  const view = { x: car.x, y: car.y, z: car.z }
  let carry = 0, last = performance.now(), first = true
  function render(now: number) {
    const delta = Math.max(0, Math.min(50, now - last))
    last = now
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
    const follow = first ? 1 : 1 - Math.exp(-delta / 130)
    if (car.phase !== 'fall') {
      const lead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (car.x + Math.cos(car.heading) * lead - view.x) * follow
      view.y += (car.y + Math.sin(car.heading) * lead - view.y) * follow
      view.z += ((session.world.support(car.x, car.y, car.z)?.height ?? view.z) - view.z) * follow
    }
    const below = session.world.support(car.x, car.y, car.z, .5)
    draw(view, [{ ...car, ground: below && { height: below.height } }],
      session.props, s, paused ? 0 : delta)
    if (first) { first = false; finishLoading() }
    write(lap, 'Lap ' + (s.laps + 1))
    write(time, clock(s.time))
    if (s.best !== undefined) write(best, 'Best ' + clock(s.best))
    write(status, car.phase === 'crashed' ? 'Crashed! Back in a moment…'
      : s.missed ? 'Lap didn’t count. Missed ' + s.missed + '.'
      : s.lost ? 'Off the course. Press R to get back on.'
      : s.last !== undefined && s.time < 2.5 ? 'Lap complete · ' + clock(s.last) : '')
    requestAnimationFrame(render)
  }
  requestAnimationFrame(render)
}

void boot().catch(error => {
  finishLoading()
  console.error(error)
  recover.disabled = true
  write(status, startupError(canvas, 'Garage Shed'))
})
