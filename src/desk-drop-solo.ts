import { fixedStep } from './driving.ts'
import type { Controls, DigitalControl } from './driving.ts'
import { bindDrivingButtons } from './driving-buttons.ts'
import { soloSession, soloSurface } from './desk-drop-solo-physics.ts'
import { labRenderer } from './desk-drop-lab-render.ts'
import { finishLoading } from './loading-screen.ts'
import playCanvasLicense from './assets/PLAYCANVAS-LICENSE.txt?url&no-inline'
import './desk-drop-lab.css'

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
const games = new URLSearchParams(location.search).get('track') === 'games'
if (games) {
  document.title = 'Checkmate Chase · Solo Drive'
  document.querySelector('h1')!.textContent = 'Checkmate Chase'
  document.querySelector('#game-loading span')!.textContent = 'Loading Checkmate Chase.'
  canvas.setAttribute('aria-label','Checkmate Chase circuit')
}
const keys = new Set<string>()
const driveButtons = bindDrivingButtons()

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
  driveButtons.apply(input)
  return input
}

async function boot() {
  const practice = games ? await Promise.all([import('../server/checkmate-race.ts'),import('./checkmate-render.ts')]) : undefined
  const session = soloSession()
  const match = practice?.[0].checkmateRace()
  const driver = match?.join(0)
  const tabletop = practice && await practice[1].checkmateRenderer(canvas,[0xefa74a])
  const draw = games ? undefined : await labRenderer(canvas,'circuit')
  const reset = () => driver ? driver.recover() : session.recover()
  let elapsed=0,lapAt=0,bestTime:number|undefined
  let priorLaps=0
  const currentCar = () => driver?.car ?? session.car
  const license = document.createElement('link')
  license.rel = 'license'
  license.href = playCanvasLicense
  document.head.append(license)
  recover.addEventListener('click',reset)
  addEventListener('keydown', event => {
    if (event.code === 'KeyR' && !event.repeat) reset()
    if (keyMap[event.code]) {
      event.preventDefault()
      keys.add(event.code)
    }
  })
  addEventListener('keyup', event => keys.delete(event.code))
  addEventListener('blur', () => keys.clear())
  let lastFrame = performance.now()
  let firstFrame = true
  let carry = 0
  let followedCar = currentCar()
  let recovery = 0
  const view = { x: followedCar.x, y: followedCar.y, z: followedCar.z }
  function render(now: number) {
    const delta = Math.max(0, Math.min(50, now - lastFrame))
    lastFrame = now
    carry += delta / 1000
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    while (carry >= fixedStep) {
      if (match) {
        elapsed+=fixedStep
        match.step([{slot:0,controls:input}])
        if (driver && driver.laps !== priorLaps) {
          priorLaps=driver.laps
          bestTime=Math.min(bestTime ?? Infinity,elapsed-lapAt)
          lapAt=elapsed
        }
      } else session.tick(input)
      carry -= fixedStep
    }
    const car = currentCar()
    const recovered = recovery !== (driver?.recovery ?? 0)
    recovery = driver?.recovery ?? 0
    if (recovered || car !== followedCar || (car.phase !== 'fall' && car.phase !== 'crashed')) {
      const follow = car === followedCar && !recovered ? 1 - Math.exp(-delta / 130) : 1
      const lookAhead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (car.x + Math.cos(car.heading) * lookAhead - view.x) * follow
      view.y += (car.y + Math.sin(car.heading) * lookAhead - view.y) * follow
      const ground = practice ? practice[0].checkmateSupport(car.x,car.y,car.z+12) : soloSurface(car.x,car.y)?.height
      view.z += ((ground ?? view.z) - view.z) * follow
    }
    followedCar = car
    if (match && tabletop) tabletop.draw(view,[car],match.propChanges())
    else draw?.(view,[car],undefined,session.props)
    if (firstFrame) {
      firstFrame = false
      finishLoading()
    }
    write(lap,'Lap '+((driver?.laps ?? session.laps)+1))
    write(time,clock(driver ? elapsed-lapAt : session.time))
    const fastest = driver ? bestTime : session.best
    if (fastest !== undefined) write(best,'Best '+clock(fastest))
    const missed = driver?.missed ?? session.missed
    write(status, car.phase === 'crashed' ? 'Recovering to the last safe section…'
      : missed ? 'Lap didn’t count. Missed ' + missed + '.'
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
  write(status, (games ? 'Checkmate Chase' : 'Desk Drop') + ' could not load. Check that WebGL 2 is enabled.')
})

