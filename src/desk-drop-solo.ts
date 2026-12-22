import { newRoomUrl, soloTrack } from './launch.ts'
import { soloDrive } from './solo-drive.ts'
import type { Controls, DigitalControl } from './driving.ts'
import { bindDrivingButtons } from './driving-buttons.ts'
import { finishLoading, navigateTo } from './loading-screen.ts'
import './desk-drop-lab.css'
import { startupError } from './loading-screen.ts'

const keyMap: Record<string, DigitalControl> = {
  ArrowUp: 'gas', KeyW: 'gas', ShiftLeft: 'boost', ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
}
const canvas = document.querySelector('canvas')!
const status = document.querySelector('#status')!
const lap = document.querySelector('#lap-number')!
const time = document.querySelector('#lap-time')!
const best = document.querySelector('#best-lap')!
const recover = document.querySelector<HTMLButtonElement>('#solo-recover')!
const keyboardHelp = document.querySelector<HTMLElement>('.solo-keyboard-help')!
const track = soloTrack(new URLSearchParams(location.search).get('track'))
document.querySelector<HTMLAnchorElement>('#choose-track')!.href = './?chooseTrack=1&track=' + track
document.querySelector('#create-room')!.addEventListener('click', () => {
  navigateTo(newRoomUrl(new URL(location.href), track))
})
const games = track === 'games'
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
  const input: Controls = { left: false, right: false, gas: false, brake: false }
  for (const key of keys) input[keyMap[key]] = true
  driveButtons.apply(input)
  return input
}

async function boot() {
  const { reset, frame } = await soloDrive(canvas, track)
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
  function render(now: number) {
    const delta = Math.max(0, Math.min(50, now - lastFrame))
    lastFrame = now
    const input = controls()
    if (input.gas || input.brake) keyboardHelp.classList.add('faded')
    const { car, laps, time: elapsed, best: fastest, missed, hint, last } = frame(input, delta)
    driveButtons.meter(car.charge)
    write(lap, 'Lap ' + (laps + 1))
    write(time, clock(elapsed))
    if (fastest !== undefined) write(best, 'Best ' + clock(fastest))
    write(status, car.phase === 'crashed' ? 'Recovering to the last safe section…'
      : missed ? 'Lap didn’t count. Missed ' + missed + '.'
      : hint ? hint
      : last !== undefined && elapsed < 2.5 ? 'Lap complete · ' + clock(last)
      : '')
    requestAnimationFrame(render)
  }
  requestAnimationFrame(render)
}
void boot().catch(error => {
  finishLoading()
  console.error(error)
  recover.disabled = true
  write(status, startupError(canvas, games ? 'Checkmate Chase' : 'Desk Drop'))
})
