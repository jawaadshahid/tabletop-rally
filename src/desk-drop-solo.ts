import { fixedStep } from './driving.ts'
import type { Controls, DigitalControl } from './driving.ts'
import { bindDrivingButtons } from './driving-buttons.ts'
import { circuit, soloSession, soloSurface } from './desk-drop-solo-physics.ts'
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
const games = new URLSearchParams(location.search).get('track')==='games'
const session = soloSession()
if(games){
  document.title='Checkmate Chase · Solo Drive'
  document.querySelector('h1')!.textContent='Checkmate Chase'
  document.querySelector('#game-loading span')!.textContent='Loading Checkmate Chase.'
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
  const match=games?(await import('./checkmate-race.ts')).checkmateRace():undefined
  const driver=match?.join(0)
  const drawGames=games?await (await import('./checkmate-render.ts')).checkmateRenderer(canvas,[0xefa74a]):undefined
  const draw=games?undefined:await labRenderer(canvas,'circuit')
  const ground=games?(await import('./checkmate-course.ts')).checkmateSurface:soloSurface
  const reset=()=>driver?driver.recover():session.recover()
  let raceTime=0, lapAt=0, bestLap:number|undefined
  const license = document.createElement('link')
  license.rel = 'license'
  license.href = playCanvasLicense
  document.head.append(license)
  recover.addEventListener('click', reset)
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
  let followedCar = driver?.car ?? session.car
  const view = { x: driver?.car.x ?? circuit.start.x, y: driver?.car.y ?? circuit.start.y - 55, z: followedCar.z }
  function render(now: number) {
    const delta = Math.max(0, Math.min(50, now - lastFrame))
    lastFrame = now
    carry += delta / 1000
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    while (carry >= fixedStep) {
      if(match&&driver){
        raceTime+=fixedStep
        const finish=match.step([{slot:0,controls:input}])[0]
        if(finish){
          const at=raceTime-fixedStep*(1-finish.fraction)
          const duration=at-lapAt
          bestLap=Math.min(bestLap??duration,duration)
          lapAt=at
        }
      } else session.tick(input)
      carry -= fixedStep
    }
    const car = driver?.car ?? session.car
    if (car !== followedCar || (car.phase !== 'fall' && car.phase !== 'crashed')) {
      const follow = car === followedCar ? 1 - Math.exp(-delta / 130) : 1
      const lookAhead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (car.x + Math.cos(car.heading) * lookAhead - view.x) * follow
      view.y += (car.y + Math.sin(car.heading) * lookAhead - view.y) * follow
      view.z += ((ground(car.x, car.y)?.height ?? view.z) - view.z) * follow
    }
    followedCar = car
    if(match&&drawGames)drawGames(view,[car],match.propChanges())
    else draw?.(view,[car],undefined,session.props)
    if (firstFrame) {
      firstFrame = false
      finishLoading()
    }
    write(lap, 'Lap ' + ((driver?.laps ?? session.laps) + 1))
    write(time, clock(driver ? raceTime-lapAt : session.time))
    const fastest=driver?bestLap:session.best
    if (fastest !== undefined) write(best, 'Best ' + clock(fastest))
    write(status, car.phase === 'crashed' ? 'Recovering to the last safe section…'
      : (driver?.missed ?? session.missed) ? 'Lap didn’t count. Missed ' + (driver?.missed ?? session.missed) + '.'
      : driver?.hint ? driver.hint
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
  write(status, (games?'Checkmate Chase':'Desk Drop') + ' needs a browser with WebGL 2 enabled.')
})
