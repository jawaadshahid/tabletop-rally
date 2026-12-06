import { fixedStep } from './driving.ts'
import type { Controls } from './driving.ts'
import { labRenderer } from './desk-drop-lab-render.ts'
import type { LabDisplayCar } from './desk-drop-lab-render.ts'
import { labCar, labSurface, stepLabCar, waypoints } from './desk-drop-lab-physics.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'
import { joinDeskDropPlaytest, playtestLink } from './desk-drop-playtest-client.ts'
import { playtestRoomPattern } from './desk-drop-playtest-protocol.ts'
import playCanvasLicense from './assets/PLAYCANVAS-LICENSE.txt?url&no-inline'
import './desk-drop-lab.css'

type Trial = 'drive' | 'bend' | 'fall' | 'jump' | 'online'
const messages: Record<Trial, string> = {
  drive: 'Arrows or WASD to drive. R to reset.',
  bend: 'Two Workshop-sized cars through a Workshop-width bend.',
  fall: 'Watch the car lose support, rotate and drop below the ruler.',
  jump: 'Watch for the lift off the book ramp and the landing on the lower desk.',
  online: 'Connecting to the Desk Drop playtest room.',
}
const controlKeys: Record<string, keyof Controls> = {
  ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
}
const trialButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-trial]')]
const canvas = document.querySelector('canvas')!
const status = document.querySelector('#status')!
const invite = document.querySelector<HTMLButtonElement>('#playtest-invite')!
const reset = document.querySelector<HTMLButtonElement>('#playtest-reset')!
const timing = document.querySelector<HTMLDetailsElement>('#timing')!
const report = document.querySelector<HTMLOutputElement>('#timing-report')!
const keys = new Set<string>()
const touches = new Map<number, keyof Controls>()
const bend = waypoints.slice(0, 7)
const segments = bend.slice(1).map(([x, y], i) => {
  const [startX, startY] = bend[i]
  return { x: startX, y: startY, dx: x - startX, dy: y - startY, length: Math.hypot(x - startX, y - startY) }
})
const bendLength = segments.reduce((total, segment) => total + segment.length, 0)
const throttle = { left: false, right: false, gas: true, brake: false }

let trial: Trial = 'drive'
let drivers: LabCar[] = []
let elapsed = 0
let complete = false
let view = { x: 0, y: 0, z: 155 }
let network: ReturnType<typeof joinDeskDropPlaytest> | undefined
let inviteLink: URL | undefined
let lastInput = 0
let onlineReady = false
let onlineReset = -1
let recentFrames: number[] = []
let recentHolds: boolean[] = []
let lastReport = 0

function announce(message: string) {
  if (status.textContent !== message) status.textContent = message
}

function start(next: Trial) {
  trial = next
  const previous = network
  network = undefined
  previous?.close()
  onlineReady = false
  onlineReset = -1
  recentFrames = []
  recentHolds = []
  invite.hidden = reset.hidden = next !== 'online'
  trialButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.trial === next)))
  if (next === 'online') {
    inviteLink = playtestLink()
    history.replaceState(null, '', inviteLink)
    const joining = joinDeskDropPlaytest(inviteLink, message => {
      if (network !== joining) return
      network = undefined
      announce(message)
    })
    network = joining
    announce(messages.online)
    return
  }
  elapsed = 0
  complete = false
  drivers = next === 'bend' ? [labCar(-520, 54), labCar(-520, 128)]
    : next === 'fall' ? [labCar(-24, -37, Math.PI / 2, 255)]
    : next === 'jump' ? [labCar(224, 0, 0, 328)]
    : [labCar(-523, 91)]
  const [car] = drivers
  view = { x: car.x + 85, y: drivers.length === 2 ? 91 : car.y, z: car.z }
  announce(next === 'drive' && matchMedia('(pointer: coarse)').matches ? 'Use the on-screen arrows to drive.' : messages[next])
}

function bendCar(car: LabCar, distance: number, offset: number) {
  const position = Math.min(bendLength - 12, distance)
  let rest = position
  const segment = segments.find(s => {
    if (rest <= s.length) return true
    rest -= s.length
    return false
  })!
  const { x, y, dx, dy, length } = segment
  const heading = Math.atan2(dy, dx)
  const angleDelta = Math.atan2(Math.sin(heading - car.heading), Math.cos(heading - car.heading))
  car.heading += angleDelta * .14
  const normalX = -Math.sin(car.heading), normalY = Math.cos(car.heading)
  car.x = x + dx * rest / length + offset * normalX
  car.y = y + dy * rest / length + offset * normalY
}

function playerControls() {
  const controls: Controls = { left: false, right: false, gas: false, brake: false }
  for (const key of keys) controls[controlKeys[key]] = true
  for (const control of touches.values()) controls[control] = true
  return controls
}

function tick() {
  elapsed += fixedStep
  const [car] = drivers
  if (trial === 'bend') {
    if (complete) return
    const distance = elapsed * 181
    drivers.forEach((driver, i) => bendCar(driver, distance, i === 0 ? -37 : 37))
    if (distance >= bendLength - 12) {
      complete = true
      announce('Both cars cleared the bend. Select Two-car bend to replay.')
    }
    return
  }
  if (complete) return
  stepLabCar(car, trial === 'drive' ? playerControls() : throttle)
  if (car.phase === 'jump') announce('Airborne')
  if (car.phase === 'fall') announce('Off the edge')
  if (trial === 'jump' && car.phase === 'landed') {
    announce('Landed on the lower desk. Select Ramp jump to replay.')
    if (car.x >= 940) complete = true
  }
  if (trial === 'drive' && car.phase === 'landed') announce('Landed on the lower desk')
  if (car.phase === 'crashed') {
    complete = true
    announce(trial === 'drive' ? 'Fell to the floor. Select Drive to reset.' : 'Fell to the floor. Select the trial to replay.')
  }
}

async function boot() {
  const paint = await labRenderer(canvas)
  const licenseLink = document.createElement('link')
  licenseLink.rel = 'license'
  licenseLink.href = playCanvasLicense
  document.head.append(licenseLink)
  trialButtons.forEach(button => button.addEventListener('click', () => start(button.dataset.trial as Trial)))
  addEventListener('keydown', event => {
    if (event.code === 'KeyR') {
      if (trial === 'online') network?.reset()
      else start(trial)
    }
    if (controlKeys[event.code]) {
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
  invite.addEventListener('click', async () => {
    if (!inviteLink) return
    try {
      await navigator.clipboard.writeText(inviteLink.href)
      invite.textContent = 'Invite copied'
      setTimeout(() => { invite.textContent = 'Copy invite' }, 1500)
    } catch {
      announce('Copy the playtest link from the address bar.')
    }
  })
  reset.addEventListener('click', () => network?.reset())
  const initialRoom = new URL(location.href).searchParams.get('playtest') ?? ''
  start(playtestRoomPattern.test(initialRoom) ? 'online' : 'drive')
  let last = performance.now()
  let carry = 0
  function render(time: number) {
    const delta = Math.max(0, time - last)
    last = time
    const followAmount = 1 - Math.exp(-Math.min(delta, 50) / 130)
    let holding = false
    let targetMs = 0
    if (trial === 'online') {
      if (time - lastInput >= 33) {
        network?.send(playerControls())
        lastInput = time
      }
      const frame = network?.sample(delta)
      if (frame) {
        holding = frame.holding
        targetMs = frame.bufferTargetMs
        const onlineCars = frame.cars.map(car => car && ({
          x: car[0], y: car[1], z: car[2], heading: car[3], pitch: car[4], roll: car[5], phase: car[6],
        }))
        const local = onlineCars[frame.slot]
        if (local) {
          if (!onlineReady || onlineReset !== frame.reset) {
            onlineReady = true
            onlineReset = frame.reset
            view = { x: local.x + 65, y: local.y, z: local.z }
          }
          follow(local, followAmount)
          paint(view, onlineCars.map(car => car ?? undefined), frame.book)
          const count = onlineCars.filter(Boolean).length
          announce(local.phase === 'crashed' ? 'Fell to the floor. Reset the room to drive again.'
            : count === 2 ? '2 drivers connected. Bump the book, then try the ramp.'
            : '1 driver connected. Copy the invite to bring in a second driver.')
        }
      } else if (!onlineReady) {
        paint({ x: 130, y: 0, z: 155 }, [])
      }
      recordTiming(delta, time, holding, targetMs)
      requestAnimationFrame(render)
      return
    }
    carry += Math.min(.06, delta / 1000)
    while (carry >= fixedStep) {
      tick()
      carry -= fixedStep
    }
    const [car, second] = drivers
    const belowDesk = car.phase === 'fall' || car.phase === 'crashed'
    const surface = labSurface(car.x, car.y)
    if (!belowDesk) {
      view.x += ((second ? (car.x + second.x) / 2 + 64 : car.x + 65 * Math.cos(car.heading)) - view.x) * followAmount
      view.y += ((second ? (car.y + second.y) / 2 : car.y + 65 * Math.sin(car.heading)) - view.y) * followAmount
      view.z += ((surface?.height ?? view.z) - view.z) * followAmount
    }
    paint(view, drivers)
    recordTiming(delta, time, holding, targetMs)
    requestAnimationFrame(render)
  }
  function follow(car: LabDisplayCar, amount: number) {
    if (car.phase === 'fall' || car.phase === 'crashed') return
    const surface = labSurface(car.x, car.y)
    view.x += (car.x + 65 * Math.cos(car.heading) - view.x) * amount
    view.y += (car.y + 65 * Math.sin(car.heading) - view.y) * amount
    view.z += ((surface?.height ?? view.z) - view.z) * amount
  }
  function recordTiming(delta: number, time: number, holding: boolean, targetMs: number) {
    if (document.hidden || delta <= 0 || delta >= 1000) return
    recentFrames.push(delta)
    recentHolds.push(holding)
    if (recentFrames.length > 180) {
      recentFrames.shift()
      recentHolds.shift()
    }
    if (!timing.open || time - lastReport < 500) return
    lastReport = time
    const p95 = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b)
      return Math.round(sorted[Math.max(0, Math.ceil(sorted.length * .95) - 1)] ?? 0)
    }
    const longFrames = recentFrames.filter(ms => ms > 33.5).length
    const net = network && targetMs && network.arrivalGaps.length > 0
      ? ' · Packet gap p95 ' + p95(network.arrivalGaps) + ' ms · Buffer target ' + Math.round(targetMs)
        + ' ms · Playback holds ' + recentHolds.filter(Boolean).length
      : ''
    report.textContent = 'Frame gap p95 ' + p95(recentFrames) + ' ms · Frames over 33 ms ' + longFrames + net
  }
  requestAnimationFrame(render)
}

void boot().catch(error => {
  console.error(error)
  trialButtons.forEach(button => { button.disabled = true })
  announce('The 3D prototype needs a browser with WebGL 2 enabled.')
})
