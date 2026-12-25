// The page behind nursery.html, for work on the Nursery: solo, with ?at= to start part of the way round, and a button that makes a
// room on this track. The page is not part of the build, and nothing in the game leads to it.
import '../style.css'
import '../garage/garage-ui.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { courseMap } from '../garage/course-map.ts'
import { newRoomUrl } from '../launch.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { follow, followerOf } from '../office/office-camera.ts'
import { nursery, nurserySession } from './nursery-course.ts'
import { nurseryRenderer } from './nursery-render.ts'

const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), status = find('#status')
shell.classList.add('solo-active')
find('.game-menu').hidden = false
find('#game-title h1').textContent = 'Nursery'
find('#create-room').addEventListener('click', () => location.assign(newRoomUrl(new URL(location.href), 'nursery')))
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
  // ?at=<0 to 1> starts part of the way round the lap, to look at one place; ?time= sets the hazards' clock, in seconds;
  // ?off= moves the car this many units to the right of the middle; ?seed= gives the baby's day, which is otherwise a new one each time;
  // ?look=4.4,1.4 keeps the camera on one spot, in metres on the plan, and ?slow=.2 runs everything slower.
  const at = Number(new URLSearchParams(location.search).get('at'))
  const look = new URLSearchParams(location.search).get('look')?.split(',').map(Number), pace = Number(new URLSearchParams(location.search).get('slow')) || 1
  const seed = Number(new URLSearchParams(location.search).get('seed')) || 1 + Math.floor(Math.random() * 1e9)
  const session = nurserySession(seed), { car } = session.state, chosen = savedCar()
  if (at > 0 && at < 1) session.startAt(at)
  const off = Number(new URLSearchParams(location.search).get('off'))
  if (off) Object.assign(car, { x: car.x - Math.sin(car.heading) * off, y: car.y + Math.cos(car.heading) * off })
  const from = Number(new URLSearchParams(location.search).get('time'))
  if (from > 0) session.hazards.clock.time = from
  const { draw, setCar } = await nurseryRenderer(canvas, [chosen], session)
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
    if (!menu.open) carry += delta / 1000 * pace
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
    follow(view, look ? { ...shown, x: (look[0] - 4.1) * 545, y: (look[1] - 3.15) * 545, z: 200, vx: 0, vy: 0, phase: 'surface' } : shown, delta)
    const { laps, time, best, last: lap, missed, lost } = session.frame()
    draw(view, [{ ...shown, ride: session.hazards.carried(car) }], session.props)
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
start().catch(error => {
  console.error(error)
  status.textContent = startupError(canvas, nursery.track.name)
  finishLoading()
})
