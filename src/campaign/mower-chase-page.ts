// The page behind mower-chase.html: the campaign's mower chase in rough shapes, to find out whether being chased is fun before anything
// is modelled. It is the Garden's preview page with a mower behind the car. No menu leads here.
// ?pace=1.1 makes the mower a tenth quicker, ?pace=.9 a tenth slower. ?part=.6 starts six tenths of the way to the nest, to try the end.
// ?fps=1 shows how many pictures a second this device is drawing, and the slowest of them.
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
import type { GardenPose } from '../garden/garden-render.ts'
import { gardenSound } from '../garden/garden-sound.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { follow, followerOf } from '../office/office-camera.ts'
import { catchScene, catchTimes, watchFor } from './mower-catch.ts'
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
/** units behind its front edge that the mower's middle is, to turn it along the road. */
const wheelbase = 300
/** m: the middle of the grass box behind the mower's front edge, and its top above the ground. */
const boxBack = .77, boxTop = .33
/** A number from 0 to 1 that is always the same for the same two numbers: where each grass clipping goes. */
const chance = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }

/** A mower out of boxes, life size beside toy cars: deck, engine, grass box with a lid, wheels and handle. Its front edge is at its own
 *  x = 0, and its shadow lies on the road ahead of that, so the shadow reaches a car first. */
function roughMower(app: Application) {
  const paint = (r: number, g: number, b: number, { opacity = 1, lit = true } = {}) => {
    const material = new StandardMaterial()
    material.diffuse = new Color(r, g, b)
    material.useSkybox = false
    material.gloss = .3
    // What is small or see-through is drawn flat: lighting it costs more than it shows.
    if (!lit) Object.assign(material, { useLighting: false, emissive: new Color(r, g, b) })
    if (opacity < 1) Object.assign(material, { opacity, blendType: BLEND_NORMAL, depthWrite: false })
    material.update()
    return material
  }
  const mower = new Entity('Mower', app), hinge = new Entity()
  const box = (material: StandardMaterial, size: [number, number, number], at: [number, number, number], { lean = 0, shadows = false, on = mower } = {}) => {
    const part = new Entity()
    part.addComponent('render', { type: 'box', material, castShadows: shadows })
    part.setLocalScale(...size)
    part.setLocalPosition(...at)
    part.setLocalEulerAngles(0, 0, lean)
    on.addChild(part)
    return part
  }
  const red = paint(.72, .08, .05), dark = paint(.07, .07, .08), green = paint(.1, .3, .12)
  // Only the three big boxes throw a shadow: each part that does is drawn a second time for the sun.
  box(red, [.62, .14, .5], [-.31, .11, 0], { shadows: true })      // deck
  box(dark, [.24, .16, .26], [-.3, .26, 0], { shadows: true })     // engine
  box(green, [.3, .26, .44], [-boxBack, .19, 0], { shadows: true }) // grass box
  box(paint(.95, .75, .05), [.03, .05, .5], [-.015, .03, 0])       // the edge that catches
  for (const along of [-.08, -.54]) for (const across of [-.27, .27]) box(dark, [.16, .16, .05], [along, .08, across])
  for (const across of [-.2, .2]) box(dark, [.7, .025, .025], [-.835, .475, across], { lean: 128 })
  box(dark, [.025, .025, .42], [-1.05, .75, 0])
  box(paint(0, 0, 0, { opacity: .3, lit: false }), [1.25, .004, .66], [.02, .006, 0])
  // The lid of the grass box, hinged along its back edge.
  hinge.setLocalPosition(-boxBack - .15, boxTop, 0)
  mower.addChild(hinge)
  box(paint(.14, .4, .16), [.3, .02, .44], [.15, 0, 0], { on: hinge })
  // Grass clippings, for when it has caught a car: the first out of the side of the deck as it chokes, then a puff from the grass
  // box as the car is thrown out and another as the lid shuts on it.
  const grass = [paint(.3, .62, .16, { lit: false }), paint(.5, .76, .24, { lit: false })], { over, pop, land } = catchTimes
  const bits = Array.from({ length: 34 }, (_, i) => {
    const bit = box(grass[i % 2], [.05, .016, .03], [0, 0, 0])
    bit.enabled = false
    const side = i < 18, born = side ? over * .5 + i / 18 * (pop - over * .5) : (i < 26 ? pop : land) + chance(i, 0) * .05
    // Out of both sides of the deck, and high enough to be seen over it.
    const out = i % 2 ? 1 : -1
    return { bit, born, from: side ? [-.3, .1, .26 * out] : [-boxBack, boxTop, 0],
      speed: side ? [chance(i, 1) - .5, 1.5 + chance(i, 2) * 1.2, (.9 + chance(i, 3) * 1.3) * out] : [chance(i, 1) * 1.4 - .7, 1.4 + chance(i, 2) * 1.3, chance(i, 3) * 1.6 - .8] }
  })
  let busy = false
  app.root.addChild(mower)
  return {
    place(x: number, y: number, z: number, heading: number) {
      mower.setPosition(x * metres, z * metres, y * metres)
      mower.setEulerAngles(0, -heading * 180 / Math.PI, 0)
    },
    /** `t` is how long ago it caught the car, and `lid` how far open the grass box is. With neither, everything is put away. */
    caught(t?: number, lid = 0) {
      if (t === undefined && !busy) return
      busy = t !== undefined
      hinge.setLocalEulerAngles(0, 0, lid * 105)
      for (const { bit, born, from, speed } of bits) {
        const age = (t ?? -1) - born
        bit.enabled = age > 0 && age < .6
        if (!bit.enabled) continue
        bit.setLocalPosition(from[0] + speed[0] * age, Math.max(.008, from[1] + speed[1] * age - 3.2 * age * age), from[2] + speed[2] * age)
        bit.setLocalEulerAngles(age * 700, age * 900, 0)
      }
    },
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
  const on = () => document.getElementById('garden-sound')?.getAttribute('aria-pressed') !== 'false'
  return {
    run(level: number, revs: number) {
      if (!made) return
      made.out.gain.setTargetAtTime(on() ? level * .5 : 0, made.context.currentTime, .08)
      made.pitch.forEach((voice, i) => voice.frequency.setTargetAtTime(base[i] * revs, made!.context.currentTime, .15))
    },
    /** One short note that slides from one pitch to another: the thump of the catch, the car coming out, the lid shutting. */
    note(from: number, to: number, seconds: number, type: OscillatorType = 'sine', level = .5) {
      if (!made || !on()) return
      const { context } = made, voice = context.createOscillator(), gain = context.createGain(), now = context.currentTime
      voice.type = type
      voice.frequency.setValueAtTime(from, now)
      voice.frequency.exponentialRampToValueAtTime(to, now + seconds)
      gain.gain.setValueAtTime(level, now)
      gain.gain.exponentialRampToValueAtTime(.001, now + seconds)
      voice.connect(gain).connect(context.destination)
      voice.start(now)
      voice.stop(now + seconds)
    },
  }
}

async function start() {
  const asked = new URLSearchParams(location.search), pace = Math.max(.5, Math.min(1.5, Number(asked.get('pace')) || 1))
  const run = mowerRun({ pace, part: Number(asked.get('part')) || 0 }), { session, rules } = run, { chase } = rules, { car } = session.state, chosen = savedCar()
  const hear = gardenSound(session, true), engine = roughEngine()
  const { draw, setCar, app } = await gardenRenderer(canvas, [chosen], session)
  const mower = roughMower(app)
  const menu = carMenu(chosen, model => setCar(0, model)), toggle = find<HTMLButtonElement>('#car-toggle')
  toggle.hidden = toggle.disabled = false

  // What the page adds to the Garden's: a red edge to the picture as the mower closes, how far behind it is, and a way to go again.
  // The red is four strips and not one sheet over the whole picture, so a phone has less to blend over the game, and it is taken
  // away altogether while the mower is far off.
  const edge = document.createElement('div'), again = document.createElement('button')
  Object.assign(edge.style, { position: 'fixed', inset: '0', zIndex: '4', pointerEvents: 'none', display: 'none', willChange: 'opacity' })
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const strip = document.createElement('div'), flat = side === 'top' || side === 'bottom'
    Object.assign(strip.style, { position: 'absolute', [side]: '0', [flat ? 'left' : 'top']: '0', [flat ? 'width' : 'height']: '100%', [flat ? 'height' : 'width']: '11vmin',
      background: `linear-gradient(to ${ { top: 'bottom', right: 'left', bottom: 'top', left: 'right' }[side] }, rgba(214,40,24,.8), rgba(214,40,24,0))` })
    edge.append(strip)
  }
  let reddened = 0
  again.type = 'button'
  again.textContent = 'Try again'
  Object.assign(again.style, { position: 'fixed', right: '14px', top: '118px', zIndex: '6', padding: '9px 13px', border: '0', borderRadius: '18px', background: 'rgba(20,24,30,.78)', color: '#fff', font: '600 12px/1 inherit', cursor: 'pointer' })
  document.body.append(edge, again)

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
    // The red edge: gone by the time the car comes out of the grass box. It is only touched when it has changed enough to see.
    const red = chase.phase === 'escaped' ? 0 : scene ? Math.max(0, 1 - caughtAt / catchTimes.pop) : near < .03 ? 0 : near
    if (Math.abs(red - reddened) > .03 || !red !== !reddened) {
      reddened = red
      edge.style.display = red ? '' : 'none'
      edge.style.opacity = red.toFixed(2)
    }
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
