// The page behind mower-chase.html: the campaign's mower chase in rough shapes, to find out whether being chased is fun before anything
// is modelled. It is the Garden's preview page with a mower behind the car. Not part of the build, and no menu leads here.
// ?pace=1.1 makes the mower a tenth quicker, ?pace=.9 a tenth slower. ?part=.6 starts six tenths of the way to the nest, to try the end.
// Messages are short on purpose: on a phone held upright they sit just under the car.
import '../style.css'
import '../garage/garage-ui.css'
import { BLEND_NORMAL, Color, Entity, StandardMaterial } from 'playcanvas'
import type { Application } from 'playcanvas'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { garden } from '../garden/garden-course.ts'
import { gardenRenderer } from '../garden/garden-render.ts'
import { gardenSound } from '../garden/garden-sound.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { follow, followerOf } from '../office/office-camera.ts'
import { mowerRun } from './mower-run.ts'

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
/** s the car lies where it was caught before the next try. The whole way back to driving stays under two seconds. */
const caughtFor = 1.1
/** units behind its front edge that the mower's middle is, to turn it along the road. */
const wheelbase = 300

/** A mower out of boxes, life size beside toy cars: deck, engine, grass box, wheels and handle. Its front edge is at its own x = 0, and
 *  its shadow lies on the road ahead of that, so the shadow reaches a car first. */
function roughMower(app: Application) {
  const paint = (r: number, g: number, b: number, opacity = 1) => {
    const material = new StandardMaterial()
    material.diffuse = new Color(r, g, b)
    material.useSkybox = false
    material.gloss = .3
    if (opacity < 1) Object.assign(material, { opacity, blendType: BLEND_NORMAL, depthWrite: false })
    material.update()
    return material
  }
  const mower = new Entity('Mower', app)
  const box = (material: StandardMaterial, size: [number, number, number], at: [number, number, number], lean = 0, shadows = true) => {
    const part = new Entity()
    part.addComponent('render', { type: 'box', material, castShadows: shadows })
    part.setLocalScale(...size)
    part.setLocalPosition(...at)
    part.setLocalEulerAngles(0, 0, lean)
    mower.addChild(part)
  }
  const red = paint(.72, .08, .05), dark = paint(.07, .07, .08), green = paint(.1, .3, .12)
  box(red, [.62, .14, .5], [-.31, .11, 0])                    // deck
  box(dark, [.24, .16, .26], [-.3, .26, 0])                   // engine
  box(green, [.3, .26, .44], [-.77, .19, 0])                  // grass box
  box(paint(.95, .75, .05), [.03, .05, .5], [-.015, .03, 0])  // the edge that catches
  for (const along of [-.08, -.54]) for (const across of [-.27, .27]) box(dark, [.16, .16, .05], [along, .08, across])
  for (const across of [-.2, .2]) box(dark, [.7, .025, .025], [-.835, .475, across], 128)
  box(dark, [.025, .025, .42], [-1.05, .75, 0])
  box(paint(0, 0, 0, .3), [1.25, .004, .66], [.02, .006, 0], 0, false)
  app.root.addChild(mower)
  return (x: number, y: number, z: number, heading: number) => {
    mower.setPosition(x * metres, z * metres, y * metres)
    mower.setEulerAngles(0, -heading * 180 / Math.PI, 0)
  }
}

/** Its engine, made here since there is no recording yet: a low two-stroke with a rattle on top, loud enough in the middle of what a
 *  phone's speaker plays. `level` is 0 to 1. Nothing sounds before the first key or touch. */
function roughEngine() {
  let made: { context: AudioContext; out: GainNode; pitch: OscillatorNode[] } | undefined
  const wake = () => {
    if (made) return void made.context.resume()
    const context = new AudioContext(), out = context.createGain(), beat = context.createGain(), putter = context.createOscillator()
    out.gain.value = 0
    out.connect(context.destination)
    beat.connect(out)
    // The engine's firing chops everything: that is what makes it a motor and not a hum.
    putter.frequency.value = 24
    const depth = context.createGain()
    depth.gain.value = .45
    putter.connect(depth).connect(beat.gain)
    beat.gain.value = .55
    const pitch = [[58, 'sawtooth', .5], [116, 'square', .22], [470, 'sawtooth', .13], [940, 'square', .05]].map(([hz, type, level]) => {
      const voice = context.createOscillator(), gain = context.createGain()
      voice.type = type as OscillatorType
      voice.frequency.value = hz as number
      gain.gain.value = level as number
      voice.connect(gain).connect(beat)
      voice.start()
      return voice
    })
    putter.start()
    made = { context, out, pitch }
  }
  addEventListener('keydown', wake)
  addEventListener('pointerdown', wake)
  const base = [58, 116, 470, 940]
  return (level: number, revs: number) => {
    if (!made) return
    const on = document.getElementById('garden-sound')?.getAttribute('aria-pressed') !== 'false'
    made.out.gain.setTargetAtTime(on ? level * .5 : 0, made.context.currentTime, .08)
    made.pitch.forEach((voice, i) => voice.frequency.setTargetAtTime(base[i] * revs, made!.context.currentTime, .15))
  }
}

async function start() {
  const asked = new URLSearchParams(location.search), pace = Math.max(.5, Math.min(1.5, Number(asked.get('pace')) || 1))
  const run = mowerRun({ pace, part: Number(asked.get('part')) || 0 }), { session, rules } = run, { chase } = rules, { car } = session.state, chosen = savedCar()
  const hear = gardenSound(session, true), engine = roughEngine()
  const { draw, setCar, app } = await gardenRenderer(canvas, [chosen], session)
  const placeMower = roughMower(app)
  const menu = carMenu(chosen, model => setCar(0, model)), toggle = find<HTMLButtonElement>('#car-toggle')
  toggle.hidden = toggle.disabled = false

  // What the page adds to the Garden's: a red edge to the picture as the mower closes, how far behind it is, and a way to go again.
  const edge = document.createElement('div'), again = document.createElement('button')
  Object.assign(edge.style, { position: 'fixed', inset: '0', zIndex: '4', pointerEvents: 'none', opacity: '0', boxShadow: 'inset 0 0 22vmin 6vmin rgba(214,40,24,.85)' })
  again.type = 'button'
  again.textContent = 'Try again'
  Object.assign(again.style, { position: 'fixed', right: '14px', top: '118px', zIndex: '6', padding: '9px 13px', border: '0', borderRadius: '18px', background: 'rgba(20,24,30,.78)', color: '#fff', font: '600 12px/1 inherit', cursor: 'pointer' })
  document.body.append(edge, again)

  let caughtAt = 0, told = '', setOff = false, rolled = chase.mower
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
    if (event.code === 'Enter' && !event.repeat && chase.phase !== 'caught') goAgain()
  })
  addEventListener('keyup', event => keys.delete(event.code))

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
    if (controls.gas || controls.brake || controls.boost) setOff = true
    if (!menu.open) carry += delta / 1000
    while (carry >= fixedStep) {
      carry -= fixedStep
      if (chase.phase === 'caught') {
        // The car lies where it was caught for a moment, then it is back on the grid.
        if ((caughtAt += fixedStep) >= caughtFor) goAgain()
        continue
      }
      Object.assign(before, car)
      session.tick(controls)
      if (rules.step(run.car(), setOff) === 'caught') caughtAt = 0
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

    const front = run.place(rolled), back = run.place(rolled - wheelbase)
    placeMower(front.x, front.y, front.z, Math.atan2(front.y - back.y, front.x - back.x))
    // As it closes, the picture pulls back towards it, widens and shakes.
    const danger = chase.phase === 'caught' ? 1 : rules.danger(), near = danger * danger, shake = 5 * near * danger
    const looked = {
      x: view.x + (front.x - shown.x) * .3 * near + Math.sin(now * .09) * shake,
      y: view.y + (front.y - shown.y) * .3 * near + Math.cos(now * .11) * shake,
      z: view.z,
    }
    draw(looked, [shown], session.hazards.clock, { effect: { orbit: 0, zoom: chase.phase === 'caught' ? 1.2 : 1 - .1 * near } })
    session.world.hits.length = 0
    hear(session.hazards.clock, car, false)
    const running = chase.phase === 'running' && chase.time > rules.tuning.wake * .4
    engine(chase.phase === 'caught' ? 1 : running ? .12 + .88 * near : chase.phase === 'escaped' ? .1 : 0, .8 + .5 * chase.speed / rules.tuning.fastest)
    edge.style.opacity = String(chase.phase === 'escaped' ? 0 : near)
    buttons.meter(car.charge)

    write(find('#lap-time'), clock(chase.time))
    write(find('#lap-number'), chase.phase === 'escaped' ? 'Safe' : chase.phase === 'waiting' ? 'Try ' + (chase.catches + 1)
      : 'Mower ' + (Math.max(0, chase.gap) / unitsPerMetre).toFixed(1) + ' m behind')
    write(find('#best-lap'), chase.best === undefined ? '' : 'Best ' + clock(chase.best))
    write(status, chase.phase === 'caught' ? 'Caught! Into the grass box…'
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
