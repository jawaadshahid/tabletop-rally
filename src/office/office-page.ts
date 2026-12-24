// The page behind home-office.html: a solo preview of the home office layout. It is not one of the game's courses, so
// it never shows in the launch, the track picker or rooms.
import '../style.css'
import '../garage/garage-ui.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { courseMap } from '../garage/course-map.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { catSpots } from './cat.ts'
import { office, officeSession } from './office-course.ts'
import { officeRenderer } from './office-render.ts'

const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), status = find('#status')
shell.classList.add('solo-active')
find('.game-menu').hidden = false
find('#game-title h1').textContent = 'Home Office'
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
  // ?at=<0 to 1> starts part of the way round the lap, to look at one place; ?cat=<1 to 3> keeps the cat in one of its spots.
  const asked = new URLSearchParams(location.search), at = Number(asked.get('at')), spot = Number(asked.get('cat'))
  const session = officeSession(catSpots[spot - 1] && spot - 1), { car } = session.state, chosen = savedCar()
  if (at > 0 && at < 1) session.startAt(at)
  const { draw, setCar } = await officeRenderer(canvas, chosen, session)
  const menu = carMenu(chosen, model => setCar(model)), toggle = find<HTMLButtonElement>('#car-toggle')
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
  const view = { x: car.x, y: car.y, z: car.z }, before = { ...car }, shown = { ...car }
  let carry = 0, last = performance.now()
  function frame(now: number) {
    requestAnimationFrame(frame)
    const delta = Math.min(50, now - last)
    last = now
    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    if (controls.gas || controls.brake) shell.classList.add('keyboard-help-faded')
    if (!menu.open) carry += delta / 1000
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
    if (car.phase !== 'fall' && car.phase !== 'crashed') {
      const follow = 1 - Math.exp(-delta / 130), ahead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (shown.x + Math.cos(shown.heading) * ahead - view.x) * follow
      view.y += (shown.y + Math.sin(shown.heading) * ahead - view.y) * follow
      view.z += ((session.world.support(shown.x, shown.y, shown.z)?.height ?? view.z) - view.z) * follow
    }
    draw(view, shown, session.props)
    const { laps, time, best, last: lap, missed, lost } = session.frame()
    showPlace([car], 0)
    buttons.meter(car.charge)
    write(find('#lap-number'), 'Lap ' + (laps + 1))
    write(find('#lap-time'), clock(time))
    write(find('#best-lap'), best === undefined ? '' : 'Best ' + clock(best))
    write(status, car.phase === 'crashed' ? 'Recovering to the last safe section…'
      : missed ? 'Lap didn’t count. Missed ' + missed + '.'
      : lost ? 'Off the course. Use Recover to get back on.' : lap !== undefined && time < 2.5 ? 'Lap complete · ' + clock(lap) : '')
  }
  frame(last)
  finishLoading()
}
start().catch(error => {
  console.error(error)
  status.textContent = startupError(canvas, office.track.name)
  finishLoading()
})
