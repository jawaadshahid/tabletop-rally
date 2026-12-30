// Plays the campaign's opening (opening.ts) on campaign.html: the Garden as it is raced, seen as every race is seen, with Nine to drive.
import { Color, Vec3 } from 'playcanvas'
import type { Entity } from 'playcanvas'
import { countdownAudio, driveAudio, setMap, setMix, setScene, stopDriving } from '../audio.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { savedCar } from '../garage/car-menu.ts'
import { garageCars } from '../garage/cars.ts'
import { courseMap } from '../garage/course-map.ts'
import { garageWorld } from '../garage/garage-physics.ts'
import { garden } from '../garden/garden-course.ts'
import { gardenBetween, packGarden } from '../garden/garden-motion.ts'
import { gardenRenderer } from '../garden/garden-render.ts'
import type { GardenPose } from '../garden/garden-render.ts'
import { officeFollower } from '../office/office-camera.ts'
import { mix } from '../profile.ts'
import { aiDriver } from '../../server/ai-driver.ts'
import { pictureCare } from './care.ts'
import type { DrivingHands } from './hands.ts'
import { opening, openingRace } from './opening.ts'
import { finalDay } from './final-day.ts'
import { dangerEdge, roughEngine, roughMower, wheelbase } from './rough-mower.ts'

type Hands = { canvas: HTMLCanvasElement; keys: Set<string>; actions: Map<string, DigitalControl>; hands: DrivingHands }
type Shot = { eye: [number, number, number]; look: [number, number, number]; fov: number; /** What the Garden draws its detail round. */ focus: { x: number; y: number; z: number } }
/** s from the moment the mower comes: when the picture cuts to the little car, and when Nine may drive again. Until then time crawls. */
const scenes = { look: 2.1, run: 4.4, slow: .2 }
/** What goes through Nine's mind, from and to when. */
const thoughts: [number, number, string][] = [[.2, 1.9, 'The mower! Now?'], [2.2, 4.3, 'Oh no. The little one won’t start!'], [4.7, 7.2, 'I have to save them.']]
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!
const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
const model = (id: string, tint: number) => ({ ...garageCars.find(car => car.id === id)!, tint })
const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }

/** `ready` is called once the Garden can be shown, and `over` once the picture is black. `skip` is how many seconds in to start, driven by
 *  the game, and `demo` has the game drive it all. */
export async function playOpening({ canvas, keys, actions, hands }: Hands, ready: () => void, over: () => void, { demo = false, skip = 0, showRate = false, paused = () => false }: { demo?: boolean; showRate?: boolean; skip?: number; paused?: () => boolean } = {}) {
  const game = openingRace(1 + Math.floor(Math.random() * 1e6)), { run, me, rules, place } = game, { chase } = rules
  // Nine, Ace and the other two, and last the small car that has stalled: it is the player's own.
  const nine = model('classic', 0xc8202a), cars = [nine, model('dome', 0xe0a326), model('hyper', 0x22252c)]
  const { draw, app } = await gardenRenderer(canvas, [...cars, { ...savedCar(), tint: 0xb9bcc2 }], { world: game.world as ReturnType<typeof garageWorld> })
  const metres = 1 / garden.track.unitsPerMetre, mower = roughMower(app, metres), engine = roughEngine(), redden = dangerEdge()
  const own = garageWorld(garden.track), mind = aiDriver(game.race.course, 4, .95)
  // It has a flat shadow of its own, and the sun's costs a second drawing of it.
  for (const part of (app.root.findByName('Mower') as Entity).findComponents('render')) (part as { castShadows: boolean }).castShadows = false
  // None where the film's first shot is taken from.
  finalDay(app, metres, game.race.course, [opening.mower - 16, opening.mower + 24])
  // The camera is the shared one until the mower comes. Then it is the film's: these are where it is and what it looks at.
  const camera = app.root.findByName('Camera') as Entity, usual = camera.lookAt.bind(camera), lens = camera.camera!, sky = new Color(.93, .86, .7), eyeAt = new Vec3(), lookAt = new Vec3()
  let film: Shot | undefined
  const seen = lens.clearColor.clone()
  camera.lookAt = ((...args: Parameters<typeof usual>) => {
    lens.clearColor = film ? sky : seen
    if (!film) return usual(...args)
    lens.fov = film.fov
    camera.setPosition(eyeAt.set(film.eye[0] * metres, film.eye[2] * metres, film.eye[1] * metres))
    usual(lookAt.set(film.look[0] * metres, film.look[2] * metres, film.look[1] * metres))
  }) as typeof camera.lookAt
  const dust = document.createElement('div'), thought = document.createElement('div')
  dust.id = 'film'
  thought.id = 'thought'
  thought.setAttribute('aria-live', 'polite')
  find('main').append(dust, thought)
  const think = (text: string) => { if (text && thought.textContent !== text) thought.textContent = text; thought.classList.toggle('shown', !!text) }
  const black = document.createElement('div')
  Object.assign(black.style, { position: 'fixed', inset: '0', zIndex: '7', background: '#fff3d2', opacity: '0', pointerEvents: 'none' })
  document.body.append(black)
  // Everything is drawn once before anyone is racing, the mower above all: the first sight of a thing is what holds a phone up.
  const care = pictureCare(canvas, app.graphicsDevice), still = packGarden(game.hazards.clock)
  for (const units of [-9000, -4000, 0, 900, 1800, rules.length]) {
    const spot = place(units), back = place(units - wheelbase)
    mower.place(spot.x, spot.y, spot.z, Math.atan2(spot.y - back.y, spot.x - back.x))
    draw({ x: spot.x, y: spot.y, z: spot.z }, [...cars.map((_, i): GardenPose => ({ ...spot, x: spot.x + 60 * i, pitch: 0, roll: 0, phase: 'surface' })), { ...game.stalled, pitch: 0, roll: 0, phase: 'surface' }], gardenBetween(still), { mine: 0 })
    care(0)
    await new Promise(next => setTimeout(next))
  }
  mower.place(0, 0, -5000, 0)
  ready()
  const showPlace = courseMap(game.race.course.points, ['#ff5a4a', '#e0a326', '#4a4f5a'])
  write(find('#game-title h1'), 'Last summer')
  write(find('#best-lap'), '')
  // On a phone held upright the usual place for a message is over the car.
  find('main').classList.add('last-summer')
  setMap('garden')
  setScene('race')
  for (let k = skip / fixedStep; k > 0 && run.phase !== 'ending'; k--) game.step(mind.drive(me))
  run.moments.length = 0

  const follow = officeFollower(), view = { x: me.car.x, y: me.car.y, z: me.car.z }
  const small: GardenPose = { ...game.stalled, pitch: 0, roll: 0, phase: 'surface' }
  let was = game.cars().map(car => car && { ...car }), wasClock = packGarden(game.hazards.clock), recoveries = me.recovery, first = true, carry = 0, last = performance.now()
  let scene = 0, told = 'Last lap. Beat Ace to the line!', toldFor = opening.countdown + 2.5, near = 0, looping = 0, done = false, rolled = 0, pictures = 0, since = last
  let quiet = false
  /** Where the film's camera is. First it looks back at the mower, then at the little car, and then it rides behind Nine. */
  function shot(car: GardenPose, front: number): Shot {
    if (scene < scenes.look) {
      const at = place(front), k = scene / scenes.look
      // On the line from the mower through Nine, so that both are in the picture on a phone held upright.
      const dx = car.x - at.x, dy = car.y - at.y, far = Math.hypot(dx, dy) || 1, ahead = 215 - 40 * k
      return { eye: [car.x + dx / far * ahead - dy / far * 22, car.y + dy / far * ahead + dx / far * 22, car.z + 62], look: [car.x - dx / far * 60, car.y - dy / far * 60, car.z + 40], fov: 54, focus: car }
    }
    if (scene < scenes.run) {
      const { x, y, z } = game.stalled, before = place(rules.length + opening.short - 170 + 34 * (scene - scenes.look))
      return { eye: [before.x, before.y, z + 46], look: [x, y, z + 14], fov: 46, focus: { x, y, z } }
    }
    // The way the car is going, smoothed, so that a twitch of the wheel does not throw the picture about.
    const ease = scene - turnedAt > .5 ? 1 : 1 - Math.exp(-(scene - turnedAt) / .22), turn = Math.atan2(Math.sin(car.heading - ride), Math.cos(car.heading - ride))
    ride += turn * ease
    turnedAt = scene
    const c = Math.cos(ride), s = Math.sin(ride), k = run.phase === 'ending' ? smooth(run.ended / opening.ending) : 0, shake = 1.4 * near
    return { eye: [car.x - c * (128 - 30 * k) + Math.sin(performance.now() * .09) * shake, car.y - s * (128 - 30 * k) + Math.cos(performance.now() * .11) * shake, car.z + 66 - 14 * k], look: [car.x + c * 120 + (game.stalled.x - car.x - c * 120) * k * .75, car.y + s * 120 + (game.stalled.y - car.y - s * 120) * k * .75, car.z + 14], fov: 66, focus: { x: car.x + c * 130, y: car.y + s * 130, z: car.z } }
  }
  let ride = 0, turnedAt = -9
  function silence() {
    if (quiet) return
    quiet = true
    stopDriving()
    engine.run(0, 1)
  }
  function stop() {
    if (done) return
    done = true
    cancelAnimationFrame(looping)
    stopDriving()
    engine.run(0, 1)
    dust.remove()
    think('')
    over()
  }
  function frame(now: number) {
    if (done) return
    looping = requestAnimationFrame(frame)
    const took = now - last, delta = Math.min(50, took)
    last = now
    if (paused()) { silence(); return }
    quiet = false
    if (showRate && (pictures++, now - since >= 1000)) { write(find('#best-lap'), Math.round(pictures * 1000 / (now - since)) + ' fps'); pictures = 0; since = now }
    let controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    const chasing = run.phase === 'chased' || run.phase === 'ending', cut = chasing && scene < scenes.run
    if (chasing) scene += delta / 1000
    hands.apply(controls, me.car, chasing)
    // The last moment is drawn out.
    carry += delta / 1000 * (run.phase === 'ending' ? opening.slow : cut ? scenes.slow : 1)
    while (carry >= fixedStep && run.phase !== 'done') {
      // Only the last step's start is needed, to draw between it and its end.
      if (carry < fixedStep * 2) {
        was = game.cars().map(car => car && { ...car })
        wasClock = packGarden(game.hazards.clock)
      }
      if (demo || cut) controls = mind.drive(me)
      game.step(controls)
      if (run.phase === 'ending') rolled += chase.speed * fixedStep
      carry -= fixedStep
      toldFor -= fixedStep
    }
    if (run.phase === 'done') { black.style.opacity = '1'; return stop() }
    const part = carry / fixedStep, poses = game.cars().map((car, slot): GardenPose | undefined => {
      const from = was[slot]
      if (!car || !from || Math.hypot(car.x - from.x, car.y - from.y) > 20) return car && { ...car }
      const turn = Math.atan2(Math.sin(car.heading - from.heading), Math.cos(car.heading - from.heading))
      return { ...car, x: from.x + (car.x - from.x) * part, y: from.y + (car.y - from.y) * part, z: from.z + (car.z - from.z) * part, heading: from.heading + turn * part }
    })
    const shown = poses[0]!, chased = run.phase === 'chased' || run.phase === 'ending'
    follow(view, shown as Parameters<typeof follow>[1], delta, first || me.recovery !== recoveries)
    first = false
    recoveries = me.recovery
    const looked = { ...view }, danger = chased ? Math.max(.35, rules.danger()) : 0
    near += (danger - near) * Math.min(1, delta / 500)
    if (chased) {
      const at = chase.mower + rolled, front = place(at), back = place(at - wheelbase)
      mower.place(front.x, front.y, Math.max(0, front.z), Math.atan2(front.y - back.y, front.x - back.x))
    }
    film = chased ? shot(shown, chase.mower + rolled) : undefined
    if (film) Object.assign(looked, { x: film.focus.x, y: film.focus.y, z: film.focus.z })
    // It will not start.
    const cough = chased && scene > scenes.look && scene < scenes.run ? .035 * Math.sin(now * .05) * Math.max(0, Math.sin(now * .006)) : 0
    draw(looked, [...poses, { ...small, heading: small.heading + cough, roll: cough }], gardenBetween(wasClock, packGarden(game.hazards.clock), part), { mine: 0, effect: { orbit: 0, zoom: 1 } })
    care(took)
    showPlace(game.cars().map(car => car ?? { x: 1e5, y: 1e5 }), 0)
    const heard = run.heard.splice(0)
    driveAudio(own, me.car, nine.engine, controls, delta, game.cars().flatMap((car, slot) => slot && car ? [{ slot, car, engine: cars[slot].engine }] : []),
      heard.flatMap(([slot, material, speed]) => { const car = game.cars()[slot]; return car ? [{ material, speed, x: car.x, y: car.y }] : [] }))
    find('main').classList.toggle('telling-it', chased)
    think(run.phase === 'ending' ? '' : chased ? thoughts.find(([from, to]) => scene >= from && scene < to)?.[2] ?? '' : '')
    engine.run(chased ? .25 + .75 * near * near : 0, .85 + .4 * near)
    redden(chased ? Math.max(0, near * near - .1) : 0)
    black.style.opacity = String(run.phase === 'ending' ? smooth((run.ended / opening.ending - .45) / .5) : 0)
    for (const moment of run.moments.splice(0)) {
      if (moment === 'beep' || moment === 'go') countdownAudio(moment === 'go')
      // The music stops dead.
      if (moment === 'mower') { setMix({ ...mix, music: 0 }); engine.note(70, 130, .8, 'sawtooth', .5); told = '' }
    }
    hands.meter(me.car.charge)
    const ahead = game.rivals.filter(({ slot, gone }) => !gone && game.along(game.race.driver(slot).sample) > game.along(me.sample)).length
    write(find('#lap-number'), chased ? 'Get to the little car!' : 'Last lap · ' + (run.phase === 'countdown' ? '1st' : ['1st', '2nd', '3rd'][ahead]))
    write(find('#lap-time'), (tenths => Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10)(Math.floor(run.time * 10)))
    write(find('#status'), run.phase === 'countdown' ? Math.ceil(run.left) + ' · You are Nine, in the red car' : me.car.phase === 'crashed' ? 'Back on the road in a moment…' : toldFor > 0 && run.phase !== 'ending' ? told : '')
  }
  looping = requestAnimationFrame(frame)
  return { stop, recover: () => me.recover() }
}
