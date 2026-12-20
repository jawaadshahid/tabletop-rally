// Garage Shed solo preview page. Kept separate from the main game so the
// existing tracks, rooms and server are untouched while the new pipeline grows.
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import '../desk-drop-lab.css'
import trackData from '../assets/garage/garage-track.json' with { type: 'json' }
import { garageSession } from './garage-physics.ts'
import type { GarageTrack } from './garage-physics.ts'
import { garageRenderer } from './garage-render.ts'
import type { GarageQuality } from './garage-render.ts'

const track = trackData as GarageTrack
const keyMap: Record<string, DigitalControl> = {
  ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake',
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

const write = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text }
function clock(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
function controls(): Controls {
  const input = { left: false, right: false, gas: false, brake: false }
  for (const key of keys) input[keyMap[key]] = true
  driveButtons.apply(input)
  return input
}

async function boot() {
  const session = garageSession(track)
  const draw = await garageRenderer(canvas, track, [0xefa74a], quality)
  recover.addEventListener('click', session.recover)
  addEventListener('keydown', event => {
    if (event.code === 'KeyR' && !event.repeat) session.recover()
    if (keyMap[event.code]) { event.preventDefault(); keys.add(event.code) }
  })
  addEventListener('keyup', event => keys.delete(event.code))
  addEventListener('blur', () => keys.clear())

  const { car } = session.state
  const view = { x: car.x, y: car.y, z: 0 }
  let carry = 0, last = performance.now(), first = true
  function render(now: number) {
    const delta = Math.max(0, Math.min(50, now - last))
    last = now
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    carry += delta / 1000
    while (carry >= fixedStep) { session.tick(input); carry -= fixedStep }
    const follow = 1 - Math.exp(-delta / 130)
    const lead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
    view.x += (car.x + Math.cos(car.heading) * lead - view.x) * (first ? 1 : follow)
    view.y += (car.y + Math.sin(car.heading) * lead - view.y) * (first ? 1 : follow)
    draw(view, [car])
    if (first) { first = false; finishLoading() }
    const s = session.state
    write(lap, 'Lap ' + (s.laps + 1))
    write(time, clock(s.time))
    if (s.best !== undefined) write(best, 'Best ' + clock(s.best))
    write(status, s.missed ? 'Lap didn’t count. Missed ' + s.missed + '.'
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
