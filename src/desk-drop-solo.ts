import { fixedStep } from './driving.ts'
import type { Controls } from './driving.ts'
import { circuit, soloSession, soloSurface } from './desk-drop-solo-physics.ts'
import { labRenderer } from './desk-drop-lab-render.ts'
import { finishLoading } from './loading-screen.ts'
import playCanvasLicense from './assets/PLAYCANVAS-LICENSE.txt?url&no-inline'
import './desk-drop-lab.css'

const keyMap: Record<string, keyof Controls> = {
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
const session = soloSession()
const keys = new Set<string>()
const touches = new Map<number, keyof Controls>()

function write(node: Element, text: string) {
  if (node.textContent !== text) node.textContent = text
}

function clock(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}

function controls(): Controls {
  const input = { left: false, right: false, gas: false, brake: false }
  for (const key of keys) input[keyMap[key]] = true
  for (const touch of touches.values()) input[touch] = true
  return input
}

async function boot() {
  const draw = await labRenderer(canvas, 'circuit')
  const license = document.createElement('link')
  license.rel = 'license'
  license.href = playCanvasLicense
  document.head.append(license)
  recover.addEventListener('click', () => session.recover())
  addEventListener('keydown', event => {
    if (event.code === 'KeyR' && !event.repeat) session.recover()
    if (keyMap[event.code]) {
      event.preventDefault()
      keys.add(event.code)
    }
  })
  addEventListener('keyup', event => keys.delete(event.code))
  addEventListener('blur', () => { keys.clear(); touches.clear() })
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-control]')) {
    button.addEventListener('pointerdown', event => {
      button.setPointerCapture(event.pointerId)
      touches.set(event.pointerId, button.dataset.control as keyof Controls)
    })
    button.addEventListener('lostpointercapture', event => touches.delete(event.pointerId))
  }
  let lastFrame = performance.now()
  let firstFrame = true
  let carry = 0
  let followedCar = session.car
  const view = { x: circuit.start.x, y: circuit.start.y - 55, z: session.car.z }
  function render(now: number) {
    const delta = Math.max(0, Math.min(50, now - lastFrame))
    lastFrame = now
    carry += delta / 1000
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    while (carry >= fixedStep) {
      session.tick(input)
      carry -= fixedStep
    }
    const car = session.car
    if (car !== followedCar || (car.phase !== 'fall' && car.phase !== 'crashed')) {
      const follow = car === followedCar ? 1 - Math.exp(-delta / 130) : 1
      const lookAhead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (car.x + Math.cos(car.heading) * lookAhead - view.x) * follow
      view.y += (car.y + Math.sin(car.heading) * lookAhead - view.y) * follow
      view.z += ((soloSurface(car.x, car.y)?.height ?? view.z) - view.z) * follow
    }
    followedCar = car
    draw(view, [car], undefined, session.props)
    if (firstFrame) {
      firstFrame = false
      finishLoading()
    }
    write(lap, 'Lap ' + (session.laps + 1))
    write(time, clock(session.time))
    if (session.best !== undefined) write(best, 'Best ' + clock(session.best))
    write(status, car.phase === 'crashed' ? 'Recovering to the last safe section…'
      : session.missed ? 'Lap didn’t count. Missed ' + session.missed + '.'
      : session.last !== undefined && session.time < 2.5 ? 'Lap complete · ' + clock(session.last)
      : '')
    requestAnimationFrame(render)
  }
  requestAnimationFrame(render)
}
void boot().catch(error => {
  finishLoading()
  console.error(error)
  recover.disabled = true
  write(status, 'Desk Drop needs a browser with WebGL 2 enabled.')
})
