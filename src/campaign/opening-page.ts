// Plays the campaign's opening on campaign.html, as an old film: the Garden as it is raced (opening.ts), seen as every race is seen, with Nine to
// drive, and from when the mower comes the last straight (last-straight.ts), on a road through tall grass, with the film's own camera.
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
import { trackFov } from '../track-camera.ts'
import { aiDriver } from '../../server/ai-driver.ts'
import { pictureCare } from './care.ts'
import { comesDown, comesOn, down, onStraight, rollsIn } from './last-corner.ts'
import { lastCorner } from './last-corner-view.ts'
import type { DrivingHands } from './hands.ts'
import { finalDay } from './final-day.ts'
import { acts, lastScene, lastStraight, smooth, straight } from './last-straight.ts'
import type { Stand } from './last-straight.ts'
import { meadow, meadowAt } from './meadow.ts'
import { opening, openingRace } from './opening.ts'
import { realMower } from './real-mower.ts'
import { dangerEdge, roughEngine } from './rough-mower.ts'

type Hands = { canvas: HTMLCanvasElement; keys: Set<string>; actions: Map<string, DigitalControl>; hands: DrivingHands }
/** In units along the last straight, across it and up. */
type Point = [number, number, number]
type Shot = { eye: Point; look: Point; fov: number }
/** What goes through Nine's mind on the last straight, and then in the last scene, from and to when. What is said after them is not Nine's, and is
 *  over the white. The last of them is what the player says to Nine a year on ('garden/found' in captions.ts). */
const thoughts: [number, number, string][] = [[.2, 1.9, 'The mower! It’s early!'], [2.2, 4.3, 'It’s right behind me!'], [4.8, 6.6, 'Go, go, go!']]
const lastThoughts: [number, number, string][] = [[.1, acts.mirror, 'There’s the line. I’ve won!'], [acts.mirror + .1, acts.turns, 'Wait. In the mirror…'], [acts.turns + .15, acts.white, 'Hold on, little one!']]
/** Said over the white, by somebody else, a year on. */
const called = '…Nine?'
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!
const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
const model = (id: string, tint: number) => ({ ...garageCars.find(car => car.id === id)!, tint })
const mixed = (a: Point, b: Point, k: number) => a.map((v, i) => v + (b[i] - v) * k) as Point
const watch = (seconds: number) => { const tenths = Math.floor(seconds * 10); return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10 }

/** `ready` is called once it can be shown, and `over` once the picture is white. `skip` is how many seconds in to start, driven by the game, and
 *  `demo` has the game drive it all. */
export async function playOpening({ canvas, keys, actions, hands }: Hands, ready: () => void, over: () => void, { demo = false, skip = 0, showRate = false, paused = () => false }: { demo?: boolean; showRate?: boolean; skip?: number; paused?: () => boolean } = {}) {
  const game = openingRace(1 + Math.floor(Math.random() * 1e6)), { run, me } = game, end = lastStraight(), { little } = straight
  // Nine, Ace and one more, and last the small car that stalls. It is the player's own, as it is painted now, for that is who it is.
  const nine = model('classic', 0xc8202a), cars = [nine, model('dome', 0xe0a326), model('hyper', 0x22252c)]
  const { draw, app } = await gardenRenderer(canvas, [...cars, savedCar()], { world: game.world as ReturnType<typeof garageWorld> })
  const metres = 1 / garden.track.unitsPerMetre, mower = await realMower(app, metres), engine = roughEngine(), redden = dangerEdge()
  const own = garageWorld(garden.track), mind = aiDriver(game.race.course, 4, .95)
  finalDay(app, metres, game.race.course, [-1, -1])
  const field = meadow(app, metres), place = lastCorner(app, metres, field.root)
  // The camera is the shared one until the mower comes. Then it is the film's.
  const camera = app.root.findByName('Camera') as Entity, usual = camera.lookAt.bind(camera), lens = camera.camera!, sky = new Color(.90, .84, .68), seen = lens.clearColor.clone(), eyeAt = new Vec3(), lookAt = new Vec3()
  const spot = (to: Vec3, [x, y, z]: Point) => to.set((meadowAt.x + x) * metres, z * metres, (meadowAt.y + y) * metres)
  let film: Shot | undefined
  // From when the mower comes until it is down, the camera is on its way from where the race was seen to where the film sees it from. `centre` is where
  // the middle of the race's last picture was, from Nine.
  let comes = false, centre = { x: 0, y: 0 }
  const lands = (to: Shot, s: number) => comesDown({ x: end.car.x + centre.x, y: end.car.y + centre.y }, s, trackFov(innerWidth, innerHeight, false), to)
  camera.lookAt = ((...args: Parameters<typeof usual>) => {
    lens.clearColor = film ? sky : seen
    if (!film) return usual(...args)
    const { eye, look, fov } = comes ? lands(film, end.run.s) : film
    lens.fov = fov
    camera.setPosition(spot(eyeAt, eye))
    usual(spot(lookAt, look))
  }) as typeof camera.lookAt
  const dust = document.createElement('div'), thought = document.createElement('div'), mirror = document.createElement('div'), white = document.createElement('div'), main = find('main')
  dust.id = 'film'
  thought.id = 'thought'
  thought.setAttribute('aria-live', 'polite')
  // Nine's wing mirror, round the picture while it looks in it.
  mirror.id = 'wing-mirror'
  main.append(dust, mirror, thought)
  const think = (text: string) => { if (text && thought.textContent !== text) thought.textContent = text; thought.classList.toggle('shown', !!text) }
  Object.assign(white.style, { position: 'fixed', inset: '0', zIndex: '7', background: '#fff3d2', opacity: '0', pointerEvents: 'none' })
  // The white is over everything, so what is said over it is written on it.
  const asks = document.createElement('div')
  asks.textContent = called
  Object.assign(white.style, { display: 'grid', placeItems: 'center' })
  // In the hand of Nine's thoughts, whose lettering is not known out here on the body.
  const hand = getComputedStyle(thought)
  Object.assign(asks.style, { fontFamily: hand.fontFamily, fontWeight: hand.fontWeight, fontStyle: hand.fontStyle, fontStretch: hand.fontStretch, fontSize: 'clamp(23px, 6.6vw, 34px)', color: '#7a5a2c', opacity: '0', transition: 'opacity .5s' })
  white.append(asks)
  document.body.append(white)

  const inField = ({ x, y, z, heading, roll = 0, pitch = 0 }: Stand): GardenPose => ({ x: meadowAt.x + x, y: meadowAt.y + y, z, heading, roll, pitch, phase: 'surface' })
  const placeMower = (x: number, shake = 0) => mower.place(meadowAt.x + x - (comes ? rollsIn(end.run.s) : 0), meadowAt.y + 18 + shake, Math.abs(shake) * .4, 0, shake * .004)
  const littleOne: Stand = { ...little, z: 0 }
  // Everything is drawn once before anyone is racing, the mower and the grass above all: the first sight of a thing is what holds a phone up.
  const care = pictureCare(canvas, app.graphicsDevice), still = gardenBetween(packGarden(game.hazards.clock)), { course } = game.race
  for (const sample of [opening.from, 650, 850]) {
    const at = course.pose(sample)
    draw(at, cars.map((_, i): GardenPose => ({ ...at, x: at.x + 60 * i, pitch: 0, roll: 0, phase: 'surface' })), still, { mine: 0 })
    care(0)
    await new Promise(next => setTimeout(next))
  }
  field.root.enabled = true
  const entry = { nine: { x: straight.scene, y: 0, z: 0, heading: 0 }, ace: { x: straight.scene - 120, y: straight.beside, z: 0, heading: 0 }, mower: straight.scene - straight.keep }
  for (const [x, s] of [[0], [1800], [straight.scene, .5], [straight.scene, 2.4], [straight.scene, 4.2]]) {
    const now = s ? lastScene(entry, s) : { nine: { ...littleOne, x, y: 0 }, ace: { ...littleOne, x: x - 100, y: straight.beside }, mower: x - 300 }
    film = s ? scene(now.nine, s) : { eye: [x + 215, -22, 62], look: [x - 60, 0, 40], fov: 54 }
    placeMower(now.mower)
    field.draw(camera, x, littleOne, now.nine, now.ace)
    draw(inField({ ...now.nine, x: now.nine.x + 100 }), [inField(now.nine), inField(now.ace), undefined, inField(littleOne)], still, { mine: 0 })
    care(0, true)
    await new Promise(next => setTimeout(next))
  }
  // And the corner that it starts from, from above and then looking back.
  for (const s of [0, down.to]) {
    place.roadOn(!s)
    film = lands({ eye: [215, -22, 62], look: [-60, 0, 40], fov: 54 }, s)
    placeMower(-520)
    draw(inField({ ...littleOne, x: 100 }), [inField({ ...littleOne, x: 0 }), undefined, undefined, undefined], still, { mine: 0 })
    care(0, true)
    await new Promise(next => setTimeout(next))
  }
  film = undefined
  field.root.enabled = false
  mower.place(0, 0, -5000, 0)
  ready()
  const showPlace = courseMap(course.points, ['#ff5a4a', '#e0a326', '#4a4f5a'])
  write(find('#game-title h1'), 'Last summer')
  write(find('#best-lap'), '')
  // On a phone held upright the usual place for a message is over the car.
  main.classList.add('last-summer')
  setMap('garden')
  setScene('race')
  for (let k = skip / fixedStep; k > 0 && run.phase !== 'done'; k--) game.step(mind.drive(me))
  if (run.phase === 'done') run.moments.splice(0, run.moments.length, 'mower')
  else run.moments.length = 0

  const follow = officeFollower(), view = { x: me.car.x, y: me.car.y, z: me.car.z }
  let was = game.cars().map(car => ({ ...car })), wasClock = packGarden(game.hazards.clock), recoveries = me.recovery, first = true, carry = 0, last = performance.now()
  const told = 'Last lap. Beat Ace to the line!'
  let toldFor = opening.countdown + 2.5, near = 0, looping = 0, done = false, pictures = 0, since = last, ride = 0, quiet = false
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
    mirror.remove()
    think('')
    over()
  }

  /** The film's camera in the last scene: from Nine's own nose at the line, then back in its mirror, which makes things large, and then from beyond the line. */
  function scene(at: Stand, s: number): Shot {
    if (s < acts.mirror) return { eye: [at.x + 6, at.y, 25 + .5 * Math.sin(s * 23)], look: [straight.finish + 60, 0, 62], fov: 60 - 8 * smooth(s / acts.mirror) }
    if (s < acts.turns) {
      // What is in the mirror is this much of the picture, top to bottom: the same as in campaign.css.
      const k = smooth((s - acts.mirror) / (acts.turns - acts.mirror)), share = Math.min(.92 * innerWidth, 1.05 * innerHeight) / 1.5 / innerHeight
      return { eye: [little.x + 205 + 50 * k, little.y + 34, 36], look: [little.x, little.y + 14 - 8 * k, 24], fov: 2 * Math.atan(Math.tan((12.5 - 2.5 * k) * Math.PI / 180) / share) * 180 / Math.PI }
    }
    return { eye: [straight.finish + 135, -52, 66], look: [straight.stops + 20, -8, 20], fov: innerWidth > innerHeight ? 38 : 46 }
  }
  /** And all along the last straight: back at the mower, and then behind Nine. */
  function shot(car: Stand, seconds: number): Shot {
    const { s, phase } = end.run
    if (phase === 'cuts') return { eye: [car.x + 215 - 20 * s, car.y - 22, 62], look: [car.x - 60, car.y, 40], fov: 54 }
    if (phase === 'driving') {
      // The way the car is going, smoothed, so that a twitch of the wheel does not throw the picture about.
      ride += (car.heading - ride) * (1 - Math.exp(-seconds / .22))
      const c = Math.cos(ride), n = Math.sin(ride), shake = 1.6 * near
      return { eye: [car.x - c * 128 + Math.sin(performance.now() * .09) * shake, car.y - n * 128 + Math.cos(performance.now() * .11) * shake, 64], look: [car.x + c * 120, car.y + n * 120, 16], fov: 66 }
    }
    return scene(car, s)
  }

  /** s the last straight took. */
  let took = 0
  /** The last straight: one picture of it. */
  function finish(controls: Controls, seconds: number, now: number) {
    end.step(seconds, controls)
    const { run: tale, car } = end, { s, phase } = tale
    if (phase === 'done') { white.style.opacity = '1'; return stop() }
    const told = phase === 'scene', at: Stand = end.now() ?? { x: car.x, y: car.y, z: car.z, heading: car.heading, roll: car.roll, pitch: car.pitch }, inMirror = told && s >= acts.mirror && s < acts.turns
    // The small car is in the picture from when Nine has seen it.
    // Ace is not in this scene at all: where he was is for the Games Room's television to show.
    const ace = told ? undefined : tale.ace, small = told && s >= acts.mirror ? littleOne : undefined, gap = at.x - tale.mower
    near += (Math.max(.3, Math.min(1, 1 - (gap - 120) / 620)) - near) * Math.min(1, seconds * 2)
    placeMower(tale.mower)
    film = shot(at, seconds)
    mirror.classList.toggle('shown', inMirror)
    field.draw(camera, now / 1000, small, at, ace)
    // Seen from inside it, Nine is not there to be seen.
    draw(inField({ ...at, x: at.x + 100 }), [told && s < acts.turns ? undefined : inField(at), ace && inField(ace), undefined, small && inField(small)], { ...still, time: now / 1000 % 60 }, { mine: 0 })
    think((told ? lastThoughts : thoughts).find(([from, to]) => s >= from && s < to)?.[2] ?? '')
    main.classList.add('telling-it')
    main.classList.toggle('no-hands', phase !== 'driving')
    if (told) stopDriving()
    else driveAudio(end.world, car, nine.engine, controls, seconds * 1000)
    const loud = told ? 1 - smooth((s - acts.white) / .9) : 1
    engine.run((.25 + .75 * near * near) * loud, (.85 + .4 * near) * (.45 + .55 * loud))
    redden(told ? 0 : Math.max(0, near * near - .25))
    // Nine's tyres.
    if (tale.moments.splice(0).length) engine.note(760, 420, .55, 'sawtooth', .16)
    white.style.opacity = String(told ? smooth((s - acts.white) / .6) : 0)
    asks.style.opacity = told && s > acts.white + .8 && s < acts.over - .5 ? '1' : '0'
    hands.meter(car.charge)
    write(find('#lap-number'), phase === 'driving' ? 'Get to the line!' : '')
    write(find('#lap-time'), watch(run.time + (told ? took : took = s)))
    write(find('#status'), '')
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
    if (run.phase === 'done') {
      for (const moment of run.moments.splice(0)) if (moment === 'mower') {
        // The music stops dead.
        setMix({ ...mix, music: 0 })
        engine.note(70, 130, .8, 'sawtooth', .5)
        field.root.enabled = true
        // Nine goes on from where it is, and so does the picture.
        place.roadOn(comes = true)
        Object.assign(end.car, comesOn(me.car, end.car.vx))
        const middle = onStraight({ ...view, heading: 0 })
        centre = { x: middle.x - end.car.x, y: middle.y - end.car.y }
      }
      // Seen from behind the car, a push up the screen is straight on.
      hands.apply(controls, end.car, true)
      if (demo) controls = { left: false, right: false, gas: true, brake: false, steering: Math.max(-1, Math.min(1, -end.car.y * .012 - end.car.heading * 2.2)) }
      care(took, true)
      // The camera looks back by now, and what is ahead of Nine is not in the picture: it changes from the Garden's road to the long grass, with Ace on it.
      if (comes && end.run.s >= down.past) place.low()
      if (comes && end.run.s >= down.to) place.roadOn(comes = false)
      finish(controls, delta / 1000, now)
      return
    }
    hands.apply(controls, me.car)
    carry += delta / 1000
    while (carry >= fixedStep && run.phase !== 'done' as string) {
      // Only the last step's start is needed, to draw between it and its end.
      if (carry < fixedStep * 2) {
        was = game.cars().map(car => ({ ...car }))
        wasClock = packGarden(game.hazards.clock)
      }
      if (demo) controls = mind.drive(me)
      game.step(controls)
      carry -= fixedStep
      toldFor -= fixedStep
    }
    const part = carry / fixedStep, poses = game.cars().map((car, slot): GardenPose => {
      const from = was[slot]
      if (Math.hypot(car.x - from.x, car.y - from.y) > 20) return { ...car }
      const turn = Math.atan2(Math.sin(car.heading - from.heading), Math.cos(car.heading - from.heading))
      return { ...car, x: from.x + (car.x - from.x) * part, y: from.y + (car.y - from.y) * part, z: from.z + (car.z - from.z) * part, heading: from.heading + turn * part }
    })
    follow(view, poses[0] as Parameters<typeof follow>[1], delta, first || me.recovery !== recoveries)
    first = false
    recoveries = me.recovery
    care(took)
    draw(view, poses, gardenBetween(wasClock, packGarden(game.hazards.clock), part), { mine: 0 })
    showPlace(game.cars(), 0)
    const heard = run.heard.splice(0), all = game.cars()
    driveAudio(own, me.car, nine.engine, controls, delta, all.flatMap((car, slot) => slot ? [{ slot, car, engine: cars[slot].engine }] : []),
      heard.flatMap(([slot, material, speed]) => all[slot] ? [{ material, speed, x: all[slot].x, y: all[slot].y }] : []))
    if (run.phase !== 'done' as string) for (const moment of run.moments.splice(0)) if (moment !== 'mower') countdownAudio(moment === 'go')
    hands.meter(me.car.charge)
    const ahead = game.rivals.filter(({ slot }) => game.along(game.race.driver(slot).sample) > game.along(me.sample)).length
    write(find('#lap-number'), 'Last lap · ' + (run.phase === 'countdown' ? '1st' : ['1st', '2nd', '3rd'][ahead]))
    write(find('#lap-time'), watch(run.time))
    write(find('#status'), run.phase === 'countdown' ? Math.ceil(run.left) + ' · You are Nine, in the red car' : me.car.phase === 'crashed' ? 'Back on the road in a moment…' : toldFor > 0 ? told : '')
  }
  looping = requestAnimationFrame(frame)
  return { stop, recover: () => { if (run.phase !== 'done') me.recover() } }
}
