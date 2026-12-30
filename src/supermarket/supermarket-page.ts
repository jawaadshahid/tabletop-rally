// The page behind supermarket.html, for work on the Supermarket: solo, with ?at= to start part of the way round. It is not
// part of the build; the game itself has the track in solo-drive.ts and supermarket-room-render.ts.
import '../style.css'
import '../garage/garage-ui.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { courseMap } from '../garage/course-map.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { follow, followerOf } from '../office/office-camera.ts'
import { supermarket, supermarketSession } from './supermarket-course.ts'
import { supermarketDriver } from './supermarket-drivers.ts'
import { supermarketRenderer } from './supermarket-render.ts'

const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), status = find('#status')
shell.classList.add('solo-active')
find('.game-menu').hidden = false
find('#game-title h1').textContent = 'Supermarket'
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
  // ?at=<0 to 1> starts part of the way round the lap, to look at one place, ?off= that many units to a driver's right. ?time= sets the hazards' clock, in seconds,
  // ?hold stops everything there, and ?speed measures how long pictures take in a few places instead of driving.
  const asked = new URLSearchParams(location.search), at = Number(asked.get('at'))
  // ?look=<x,y> stands the camera over that spot of the plan, in metres (a third number is how high), ?zoom=<.2 to 4> goes closer or
  // further off, ?far=<1 to 4> stands the camera that many times further away, and ?bare takes the lap clock and the buttons out of the picture.
  const spot = asked.get('look')?.split(',').map(Number), zoom = Number(asked.get('zoom')) || 1, { unitsPerMetre } = supermarket.track
  const looked = spot && { x: (spot[0] - 4.6) * unitsPerMetre, y: (spot[1] - 3.5) * unitsPerMetre, z: (spot[2] ?? 0) * unitsPerMetre }
  if (asked.has('bare')) for (const part of document.querySelectorAll<HTMLElement>('header, footer, .course-map')) part.style.display = 'none'
  const session = supermarketSession(), { car } = session.state, chosen = savedCar()
  if (at > 0 && at < 1) session.startAt(at)
  if (asked.has('off')) {
    car.x -= Math.sin(car.heading) * Number(asked.get('off'))
    car.y += Math.cos(car.heading) * Number(asked.get('off'))
  }
  session.hazards.clock.time = Number(asked.get('time')) || 0
  const { draw, setCar, measure } = await supermarketRenderer(canvas, [chosen], session)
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

  if (asked.has('speed')) {
    const lines = [], { clock } = session.hazards
    for (const [name, part, time] of [['straight', .02, 0], ['fruit', .26, 6.5], ['freezers', .42, 0], ['dairy', .5, 0], ['shelves', .64, 0], ['lids', .8, 2], ['checkout', .88, 0]] as const) {
      session.startAt(part)
      clock.time = time
      const { x, y, z } = car
      lines.push(name + ' ' + measure({ x, y, z }, car, session.props).toFixed(1) + ' ms')
    }
    finishLoading()
    write(status, lines.join(' · '))
    return
  }

  // ?auto lets a computer driver take the wheel, to watch a lap being driven.
  const robot = asked.has('auto') ? supermarketDriver(Number(asked.get('auto')) || 3) : undefined
  const showPlace = courseMap(session.course.points)
  const view = followerOf(car), before = { ...car }, shown = { ...car }
  let carry = 0, last = performance.now()
  function frame(now: number) {
    requestAnimationFrame(frame)
    const delta = Math.min(50, now - last)
    last = now
    let controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    if (robot) controls = robot(car, session.state.sample, true)
    if (controls.gas || controls.brake) shell.classList.add('keyboard-help-faded')
    if (!menu.open && !asked.has('hold')) carry += delta / 1000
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
    draw(looked ?? view, [shown], session.props, { ...(zoom === 1 ? {} : { effect: { orbit: 0, zoom } }), far: Number(asked.get('far')) || 1 })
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
  // ?run=<seconds> lets the hazards go on for that long first, half a second to a picture, so that what is left behind by them can be seen held.
  for (let i = 0; i < Number(asked.get('run')) * 2; i++) {
    for (let k = 0; k < .5 / fixedStep; k++) session.tick({ left: false, right: false, gas: false, brake: false })
    draw(looked ?? view, [car], session.props)
  }
  frame(last)
  finishLoading()
}
start().catch(error => {
  console.error(error)
  status.textContent = startupError(canvas, supermarket.track.name)
  finishLoading()
})
