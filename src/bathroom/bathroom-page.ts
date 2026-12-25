// The page behind bathroom.html, for work on the Bathroom: solo. ?at= starts part of the way round, ?clock= starts the hazards
// that many seconds in, ?speed shows how fast the page draws, and ?water=off leaves the water and hazards undrawn to compare.
// It is not part of the build; the game itself has the track in solo-drive.ts and bathroom-room-render.ts.
import '../style.css'
import '../garage/garage-ui.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { courseMap } from '../garage/course-map.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { follow, followerOf } from '../office/office-camera.ts'
import { bathroom, bathroomSession } from './bathroom-course.ts'
import { bathroomRenderer } from './bathroom-render.ts'
import { cycle } from './hazards.ts'

const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), status = find('#status')
shell.classList.add('solo-active')
find('.game-menu').hidden = false
find('#game-title h1').textContent = 'Bathroom'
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

/** Frames a second, the slowest frame and the time spent drawing, over the last two seconds. */
function speedometer() {
  const shown = document.createElement('output'), frames: [number, number][] = []
  shown.id = 'speed'
  shown.style.cssText = 'position:absolute;left:12px;top:220px;font:600 13px system-ui;color:#fff;background:#0009;padding:4px 8px;border-radius:6px;white-space:nowrap'
  area.append(shown)
  return (now: number, spent: number) => {
    frames.push([now, spent])
    if (now - frames[0][0] < 2000) return
    const gaps = frames.slice(1).map(([t], i) => t - frames[i][0])
    shown.textContent = `${Math.round(1000 * gaps.length / (now - frames[0][0]))} fps · slowest ${Math.max(...gaps).toFixed(0)} ms · drawing ${(frames.reduce((sum, f) => sum + f[1], 0) / frames.length).toFixed(1)} ms`
    frames.length = 0
  }
}

async function start() {
  // ?at=<0 to 1> starts part of the way round the lap, to look at one place.
  const asked = new URLSearchParams(location.search), at = Number(asked.get('at')), rate = asked.has('speed') ? speedometer() : undefined
  const session = bathroomSession(), { car } = session.state, chosen = savedCar()
  if (at > 0 && at < 1) session.startAt(at)
  session.hazards.clock.time = Math.max(0, Number(asked.get('clock')) || 0) % cycle
  const { draw, setCar } = await bathroomRenderer(canvas, [chosen], session, asked.get('water') !== 'off')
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
  // For looking closely while working on the room: lab.goto(.5), lab.paused, lab.look = { x, y, z }, lab.effect.zoom and .orbit.
  const lab = { session, bathroom, paused: false, look: undefined as { x: number; y: number; z: number } | undefined, effect: { orbit: Number(asked.get('orbit')) || 0, zoom: Number(asked.get('zoom')) || 1 },
    see(p: { x: number; y: number; z: number }, time: number, zoom = 1.5, orbit = 0) { lab.paused = true; lab.effect = { zoom, orbit }; lab.look = { x: p.x, y: p.y, z: p.z }; session.hazards.clock.time = time },
    puddle(n: number) { const s = bathroom.shapes.filter(s => s.n === 'Puddle')[n] as { p: number[][] }, xs = s.p.map(p => p[0]), ys = s.p.map(p => p[1]); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, z: 0 } },
    goto(part: number) { session.startAt(part); Object.assign(before, car); Object.assign(view, followerOf(car)) } }
  Object.assign(window, { lab })
  function frame(now: number) {
    requestAnimationFrame(frame)
    const delta = Math.min(50, now - last)
    last = now
    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    if (controls.gas || controls.brake) shell.classList.add('keyboard-help-faded')
    if (!menu.open && !lab.paused) carry += delta / 1000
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
    const drawn = performance.now()
    draw(lab.look ?? view, [shown], session.props, { effect: lab.effect })
    rate?.(now, performance.now() - drawn)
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
  status.textContent = startupError(canvas, bathroom.track.name)
  finishLoading()
})
