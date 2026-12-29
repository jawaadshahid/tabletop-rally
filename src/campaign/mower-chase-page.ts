// The page behind mower-chase.html: the campaign's mower chase in rough shapes, to find out whether being chased is fun before anything
// is modelled. It is the Garden's preview page with a mower behind the car. No menu leads here.
// ?pace=1.1 makes the mower a tenth quicker, ?pace=.9 a tenth slower. ?part=.6 starts six tenths of the way to the nest, to try the end.
// ?fps=1 shows how many pictures a second this device is drawing, and the slowest of them.
// Messages are short on purpose: on a phone held upright they sit just under the car.
import '../style.css'
import '../garage/garage-ui.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { garden } from '../garden/garden-course.ts'
import { gardenRenderer } from '../garden/garden-render.ts'
import type { GardenPose } from '../garden/garden-render.ts'
import { gardenSound } from '../garden/garden-sound.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { follow, followerOf } from '../office/office-camera.ts'
import { catchScene, catchTimes, watchFor } from './mower-catch.ts'
import { mowerRun } from './mower-run.ts'
import { boxBack, boxTop, dangerEdge, roughEngine, roughMower, wheelbase } from './rough-mower.ts'

const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), status = find('#status')
shell.classList.add('solo-active')
find('.game-menu').hidden = false
find('#game-title h1').textContent = 'Mower chase'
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

const { unitsPerMetre } = garden.track, metres = 1 / unitsPerMetre
async function start() {
  const asked = new URLSearchParams(location.search), pace = Math.max(.5, Math.min(1.5, Number(asked.get('pace')) || 1))
  const run = mowerRun({ pace, part: Number(asked.get('part')) || 0 }), { session, rules } = run, { chase } = rules, { car } = session.state, chosen = savedCar()
  const hear = gardenSound(session, true), engine = roughEngine()
  const { draw, setCar, app } = await gardenRenderer(canvas, [chosen], session)
  const mower = roughMower(app, metres)
  const menu = carMenu(chosen, model => setCar(0, model)), toggle = find<HTMLButtonElement>('#car-toggle')
  toggle.hidden = toggle.disabled = false

  // What the page adds to the Garden's: a red edge to the picture as the mower closes, how far behind it is, and a way to go again.
  const redden = dangerEdge(), again = document.createElement('button')
  again.type = 'button'
  again.textContent = 'Try again'
  Object.assign(again.style, { position: 'fixed', right: '14px', top: '118px', zIndex: '6', padding: '9px 13px', border: '0', borderRadius: '18px', background: 'rgba(20,24,30,.78)', color: '#fff', font: '600 12px/1 inherit', cursor: 'pointer' })
  document.body.append(again)

  /** `watched` once the catch has been seen through: after that, letting go of the gas and pressing it again cuts it short. */
  let caughtAt = 0, told = '', setOff = false, rolled = chase.mower, watched = false, letGo = false, showing = ''
  const timeText = find('#lap-time'), gapText = find('#lap-number'), bestText = find('#best-lap')
  const showRate = asked.has('fps')
  let frames = 0, slowest = 0, since = performance.now(), rate = ''
  function goAgain() {
    run.again()
    setOff = false
    rolled = chase.mower
    Object.assign(view, followerOf(car))
    told = chase.eased ? 'The mower is slower this time.' : ''
  }
  again.addEventListener('click', () => { goAgain(); again.blur() })
  find('#solo-recover').addEventListener('click', () => session.recover())
  addEventListener('keydown', event => {
    if (actions.has(event.code)) {
      event.preventDefault()
      if (!event.repeat) keys.add(event.code)
    }
    if (event.code === 'KeyR' && !event.repeat) session.recover()
    if (event.code === 'Enter' && !event.repeat && (chase.phase !== 'caught' || watched && caughtAt > watchFor)) goAgain()
  })
  addEventListener('keyup', event => keys.delete(event.code))

  const view = followerOf(car), before = { ...car }, shown = { ...car }
  let carry = 0, last = performance.now()
  function frame(now: number) {
    requestAnimationFrame(frame)
    frames++
    slowest = Math.max(slowest, now - last)
    if (now - since >= 1000) {
      rate = Math.round(frames * 1000 / (now - since)) + ' a second, slowest ' + Math.round(slowest) + ' ms'
      frames = slowest = 0
      since = now
    }
    const delta = Math.min(50, now - last)
    last = now
    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    if (controls.gas || controls.brake) shell.classList.add('keyboard-help-faded')
    if (controls.gas || controls.brake || controls.boost) setOff = true
    if (!menu.open) carry += delta / 1000
    while (carry >= fixedStep) {
      carry -= fixedStep
      if (chase.phase === 'caught') {
        // The mower has the car: the scene plays, and then it is back on the grid.
        caughtAt += fixedStep
        const eager = controls.gas || !!controls.boost
        if (!eager) letGo = true
        if (caughtAt >= catchTimes.end || watched && letGo && eager && caughtAt > watchFor) {
          watched = true
          goAgain()
        }
        continue
      }
      Object.assign(before, car)
      session.tick(controls)
      if (rules.step(run.car(), setOff) === 'caught') {
        caughtAt = 0
        letGo = false
        showing = ''
        engine.note(110, 38, .22, 'sine', .8)
      }
      // Once the car is safe the mower rolls up to the mouth of the nest and stops there.
      rolled = chase.phase === 'escaped' ? Math.min(rules.length - 330, rolled + Math.max(120, chase.speed) * fixedStep) : chase.mower
    }
    const part = carry / fixedStep
    Object.assign(shown, car)
    if (Math.hypot(car.x - before.x, car.y - before.y) < 20) {
      shown.x = before.x + (car.x - before.x) * part
      shown.y = before.y + (car.y - before.y) * part
      shown.z = before.z + (car.z - before.z) * part
      shown.heading = before.heading + (car.heading - before.heading) * part
    }
    follow(view, shown, delta)

    const scene = chase.phase === 'caught' ? catchScene(caughtAt) : undefined, at = rolled + (scene?.roll ?? 0)
    const front = run.place(at), back = run.place(at - wheelbase), heading = Math.atan2(front.y - back.y, front.x - back.x)
    const judder = 7 * (scene?.shudder ?? 0)
    mower.place(front.x + Math.sin(now * .071) * judder, front.y + Math.cos(now * .093) * judder, front.z, heading)
    mower.caught(scene && caughtAt, scene?.lid)
    // Where the grass box is: the car comes up out of it, and the picture turns to it.
    const box = { x: front.x - Math.cos(heading) * boxBack * unitsPerMetre, y: front.y - Math.sin(heading) * boxBack * unitsPerMetre }
    let pose: GardenPose | undefined = shown
    if (scene?.car === 'hit') pose = { ...shown, heading: shown.heading + scene.spin, roll: scene.spin * .3 }
    else if (scene?.car === 'thrown') {
      pose = { ...shown, ...box, z: front.z + boxTop * unitsPerMetre + scene.height, lift: 0, heading: heading + scene.spin, pitch: scene.spin * .7, roll: scene.spin * .45 }
    } else if (scene) pose = undefined
    if (scene && scene.car !== showing) {
      if (scene.car === 'thrown') engine.note(200, 720, .3, 'sine', .6)
      if (scene.car === 'boxed') engine.note(190, 70, .09, 'square', .5)
      showing = scene.car
    }
    // As it closes, the picture pulls back towards it, widens and shakes. Once it has the car, the picture turns to the grass box.
    const danger = scene ? 1 : rules.danger(), near = danger * danger, shake = scene ? 0 : 5 * near * danger
    const turn = scene ? Math.min(1, caughtAt / catchTimes.over) * .85 : 0
    const looked = {
      x: view.x + (scene ? (box.x - shown.x) * turn : (front.x - shown.x) * .3 * near) + Math.sin(now * .09) * shake,
      y: view.y + (scene ? (box.y - shown.y) * turn : (front.y - shown.y) * .3 * near) + Math.cos(now * .11) * shake,
      z: view.z + 170 * turn,
    }
    // The picture draws back for the scene, far enough to hold the whole mower and the car above it, on a phone held upright too.
    draw(looked, [pose], session.hazards.clock, { effect: { orbit: 0, zoom: scene ? .9 - .35 * turn : 1 - .1 * near } })
    session.world.hits.length = 0
    hear(session.hazards.clock, car, false)
    const running = chase.phase === 'running' && chase.time > rules.tuning.wake * .4, revs = .8 + .5 * chase.speed / rules.tuning.fastest
    if (scene) engine.run(caughtAt < catchTimes.pop ? .9 : .25, revs * scene.revs)
    else engine.run(running ? .12 + .88 * near : chase.phase === 'escaped' ? .1 : 0, revs)
    // The red edge: gone by the time the car comes out of the grass box.
    redden(chase.phase === 'escaped' ? 0 : scene ? Math.max(0, 1 - caughtAt / catchTimes.pop) : near < .03 ? 0 : near)
    buttons.meter(car.charge)

    write(timeText, clock(chase.time))
    write(gapText, chase.phase === 'escaped' ? 'Safe' : chase.phase === 'waiting' ? 'Try ' + (chase.catches + 1)
      : 'Mower ' + (Math.max(0, chase.gap) / unitsPerMetre).toFixed(1) + ' m behind')
    write(bestText, [chase.best === undefined ? '' : 'Best ' + clock(chase.best), showRate ? rate : ''].filter(Boolean).join(' · '))
    // The first time, nothing is written over the scene until the car is back in the box.
    write(status, chase.phase === 'caught' ? watched ? 'Caught! Press gas to go again.' : caughtAt < catchTimes.land ? '' : 'Caught! Into the grass box…'
      : chase.phase === 'escaped' ? 'Safe in the ants’ nest!'
      : chase.phase === 'waiting' ? told || 'Outrun the mower to the ants’ nest.'
      : car.phase === 'crashed' ? 'Recovering…' : danger > .75 ? 'It’s right behind you!' : '')
  }
  frame(last)
  finishLoading()
}
start().catch(error => {
  console.error(error)
  status.textContent = startupError(canvas, 'The mower chase')
  finishLoading()
})
