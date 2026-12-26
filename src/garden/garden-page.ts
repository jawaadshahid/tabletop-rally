// The page behind garden.html, for work on the Garden: solo, with ?at= to start part of the way round, or against
// computer drivers with ?race=laps or ?race=elimination. It is not
// part of the build; the game itself has the track in solo-drive.ts and garden-room-render.ts.
import '../style.css'
import '../garage/garage-ui.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { courseMap } from '../garage/course-map.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { follow, followerOf } from '../office/office-camera.ts'
import { garden, gardenSession } from './garden-course.ts'
import { gardenRenderer } from './garden-render.ts'
import { gardenSound } from './garden-sound.ts'

const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), status = find('#status')
shell.classList.add('solo-active')
find('.game-menu').hidden = false
find('#game-title h1').textContent = 'Garden'
const canvas = document.createElement('canvas')
canvas.className = 'desk-room-canvas'
area.append(canvas)

const actions = new Map<string, DigitalControl>([
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
  ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ShiftLeft', 'boost'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
])
const keys = new Set<string>(), buttons = bindDrivingButtons()
const release = () => { keys.clear(); buttons.clear() }
addEventListener('blur', release)
document.addEventListener('visibilitychange', () => { if (document.hidden) release() })

const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }

async function start() {
  // ?at=<0 to 1> starts part of the way round the lap, to look at one place; ?clock=<0 to 24> starts the hazards at that second,
  // ?mole=<now,before> says which of its spots the mole is at,
  // and ?hold keeps everything still there. ?look=<x,y> stands the camera over that spot of the plan, in metres, and ?zoom=<.2 to 4> goes
  // closer or further off.
  const asked = new URLSearchParams(location.search), at = Number(asked.get('at')), hold = asked.has('hold')
  const spot = asked.get('look')?.split(',').map(Number), zoom = Number(asked.get('zoom')) || 1, { unitsPerMetre } = garden.track
  const looked = spot && { x: (spot[0] - 8.75 / 2) * unitsPerMetre, y: (spot[1] - 6.77 / 2) * unitsPerMetre, z: (spot[2] ?? 0) * unitsPerMetre }
  const session = gardenSession(), { car } = session.state, chosen = savedCar()
  if (at > 0 && at < 1) session.startAt(at)
  session.hazards.clock.time = Number(asked.get('clock')) % 24 || 0
  const dug = asked.get('mole')?.split(',').map(Number)
  if (dug) session.hazards.clock.moles = [dug[0], dug[1] ?? -1]
  const hear = gardenSound(session, true)
  const { draw, setCar } = await gardenRenderer(canvas, [chosen], session)
  const menu = carMenu(chosen, model => setCar(0, model)), toggle = find<HTMLButtonElement>('#car-toggle')
  toggle.hidden = toggle.disabled = false
  find('#solo-recover').addEventListener('click', () => session.recover())
  addEventListener('keydown', event => {
    if (actions.has(event.code)) {
      event.preventDefault()
      if (!event.repeat) keys.add(event.code)
    }
    if (event.code === 'KeyR' && !event.repeat) session.recover()
  })
  addEventListener('keyup', event => keys.delete(event.code))

  const showPlace = courseMap(session.course.points)
  const view = followerOf(car), before = { ...car }, shown = { ...car }
  let carry = 0, last = performance.now()
  function frame(now: number) {
    requestAnimationFrame(frame)
    const delta = Math.min(50, now - last)
    last = now
    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    if (controls.gas || controls.brake) shell.classList.add('keyboard-help-faded')
    if (!menu.open && !hold) carry += delta / 1000
    while (carry >= fixedStep) {
      Object.assign(before, car)
      session.tick(controls)
      carry -= fixedStep
    }
    // Drawn part of the way through the last step, or fast screens judder. A recovery is a jump, not a drive.
    const part = carry / fixedStep
    Object.assign(shown, car)
    if (Math.hypot(car.x - before.x, car.y - before.y) < 20) {
      shown.x = before.x + (car.x - before.x) * part
      shown.y = before.y + (car.y - before.y) * part
      shown.z = before.z + (car.z - before.z) * part
      shown.heading = before.heading + (car.heading - before.heading) * part
    }
    follow(view, shown, delta)
    const { laps, time, best, last: lap, missed, lost } = session.frame()
    draw(looked ?? view, [shown], session.hazards.clock, zoom === 1 ? {} : { effect: { orbit: 0, zoom } })
    session.world.hits.length = 0
    hear(session.hazards.clock, car, hold)
    showPlace([car], 0)
    buttons.meter(car.charge)
    write(find('#lap-number'), 'Lap ' + (laps + 1))
    write(find('#lap-time'), clock(time))
    write(find('#best-lap'), best === undefined ? '' : 'Best ' + clock(best))
    write(status, car.phase === 'crashed' ? 'Recovering to the last safe section…'
      : session.skipped.missed ? 'You skipped ' + session.skipped.missed + ', so you’re back where you left the road.'
      : missed ? 'Lap didn’t count. Missed ' + missed + '.'
      : lost ? 'Off the course. Use Recover to get back on.' : lap !== undefined && time < 2.5 ? 'Lap complete · ' + clock(lap) : '')
  }
  frame(last)
  finishLoading()
}
const asked = new URLSearchParams(location.search).get('race')
;(asked ? import('./garden-race-page.ts').then(page => page.race(canvas, asked === 'elimination' ? 'elimination' : 'laps', keys, buttons, actions)) : start()).catch(error => {
  console.error(error)
  status.textContent = startupError(canvas, garden.track.name)
  finishLoading()
})
