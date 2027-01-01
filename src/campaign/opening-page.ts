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
import { aiDriver } from '../../server/ai-driver.ts'
import { pictureCare } from './care.ts'
import type { DrivingHands } from './hands.ts'
import { finalDay } from './final-day.ts'
import { acts, cutShort, cuts, lastStraight, smooth, straight } from './last-straight.ts'
import type { Stand } from './last-straight.ts'
import { meadow, meadowAt } from './meadow.ts'
import { opening, openingRace } from './opening.ts'
import { mowerEngine, realMower } from './real-mower.ts'
import { dangerEdge, roughEngine } from './rough-mower.ts'

type Hands = { canvas: HTMLCanvasElement; keys: Set<string>; actions: Map<string, DigitalControl>; hands: DrivingHands }
/** In units along the last straight, across it and up. */
type Point = [number, number, number]
type Shot = { eye: Point; look: Point; fov: number }
/** What goes through Nine's mind on the last straight, and then in the last scene, from and to when. What is said after them is not Nine's, and is
 *  over the white. Why Nine stops is not said or shown: the small car that will not start is kept out of every picture. */
const thoughts: [number, number, string][] = [[.2, 1.9, 'The mower! It’s early!'], [2.2, 4.3, 'It’s right behind me!'], [4.8, 6.6, 'Go, go, go!']]
const lastThoughts: [number, number, string][] = [[.15, 1.5, 'There’s the line. I’ve won!'], [cutShort.glance + .1, cutShort.white + .3, 'Wait. In the mirror…']]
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
  const game = openingRace(1 + Math.floor(Math.random() * 1e6)), { run, me } = game, end = lastStraight({ until: cutShort.over }), { little } = straight
  // Nine, Ace and one more, and last the small car that stalls. It is the player's own, before it had any paint.
  const nine = model('classic', 0xc8202a), cars = [nine, model('dome', 0xe0a326), model('hyper', 0x22252c)]
  const { draw, app } = await gardenRenderer(canvas, [...cars, { ...savedCar(), tint: 0xb9bcc2 }], { world: game.world as ReturnType<typeof garageWorld> })
  const metres = 1 / garden.track.unitsPerMetre, mower = await realMower(app, metres), engine = roughEngine(), redden = dangerEdge()
  const own = garageWorld(garden.track), mind = aiDriver(game.race.course, 4, .95)
  finalDay(app, metres, game.race.course, [-1, -1])
  const field = meadow(app, metres)
  // The camera is the shared one until the mower comes. Then it is the film's.
  const camera = app.root.findByName('Camera') as Entity, usual = camera.lookAt.bind(camera), lens = camera.camera!, sky = new Color(.90, .84, .68), seen = lens.clearColor.clone(), eyeAt = new Vec3(), lookAt = new Vec3()
  const spot = (to: Vec3, [x, y, z]: Point) => to.set((meadowAt.x + x) * metres, z * metres, (meadowAt.y + y) * metres)
  let film: Shot | undefined
  camera.lookAt = ((...args: Parameters<typeof usual>) => {
    lens.clearColor = film ? sky : seen
    if (!film) return usual(...args)
    lens.fov = film.fov
    camera.setPosition(spot(eyeAt, film.eye))
    usual(spot(lookAt, film.look))
  }) as typeof camera.lookAt
  const dust = document.createElement('div'), thought = document.createElement('div'), white = document.createElement('div'), main = find('main')
  dust.id = 'film'
  thought.id = 'thought'
  thought.setAttribute('aria-live', 'polite')
  main.append(dust, thought)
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
  const placeMower = (x: number, shake = 0) => mower.place(meadowAt.x + x, meadowAt.y + 18 + shake, Math.abs(shake) * .4, 0, shake * .004)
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
  for (const x of [0, 1800, 3500, little.x - 200]) {
    film = { eye: [x - 130, 0, 66], look: [x + 200, 0, 30], fov: 60 }
    placeMower(x + 500)
    field.draw(camera, x, littleOne, littleOne, { struck: x > 3000 ? .8 : -1, looking: x > 3000 })
    draw(inField({ ...littleOne, x }), [inField({ ...littleOne, x: x + 90 }), inField({ ...littleOne, x: x + 160 }), undefined, inField(littleOne)], still, { mine: 0 })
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
    think('')
    over()
  }

  /** The film's camera on the last straight: back at the mower, then the small car, then behind Nine; and in the last scene from Nine's own
   *  nose, from the small car looking up at Nine, from the side as Nine shoves it clear, and from up the road. */
  function shot(car: Stand, front: number, seconds: number): Shot {
    const { s, phase } = end.run
    if (phase === 'cuts') return { eye: [car.x + 215 - 20 * s, car.y - 22, 62], look: [car.x - 60, car.y, 40], fov: 54 }
    if (phase === 'driving') {
      // The way the car is going, smoothed, so that a twitch of the wheel does not throw the picture about.
      ride += (car.heading - ride) * (1 - Math.exp(-seconds / .22))
      const c = Math.cos(ride), n = Math.sin(ride), shake = 1.6 * near
      return { eye: [car.x - c * 128 + Math.sin(performance.now() * .09) * shake, car.y - n * 128 + Math.cos(performance.now() * .11) * shake, 64], look: [car.x + c * 120, car.y + n * 120, 16], fov: 66 }
    }
    const { nine: at, little: small } = end.now()!, jolt = 7 * Math.max(0, 1 - Math.abs(s - acts.thrown) * 2.2)
    if (s < acts.eyes) {
      // Out of Nine's windscreen. The line first, and then a look down and back to where its wing mirror is.
      const c = Math.cos(at.heading), n = Math.sin(at.heading), glance = smooth((s - cutShort.glance) / .8), bob = .5 * Math.sin(s * 23) * (1 - s / acts.eyes)
      return { eye: [at.x + c * 6, at.y + n * 6, 25 + bob], look: mixed([straight.finish + 60, 0, 62], [at.x + c * 40 + n * 70, at.y + n * 40 - c * 70, 18], glance), fov: 62 - 12 * glance }
    }
    if (s < acts.shove) {
      // Out of the small car's own window, up at Nine, with the mower coming behind.
      const k = smooth((s - acts.eyes - .5) / 1.7)
      return { eye: [little.x - 6, little.y + 3, 21], look: mixed([at.x - 120, at.y - 40, 40], [at.x - 6, at.y - 3, 23], k), fov: 60 - 22 * k }
    }
    if (s < acts.thrown + .12) {
      // Both of them, with the mower behind, until Nine hits it; and then after the small car, off the grass and onto the patio.
      const k = smooth((s - acts.hit - .1) / .7)
      return { eye: [little.x + 430, 58 + jolt * Math.sin(s * 90), 74 + jolt * Math.cos(s * 77)], look: mixed([(at.x + small.x) / 2, (at.y + small.y) / 2, 34], [small.x, small.y, 16], k), fov: 44 + 6 * k }
    }
    if (s > acts.safe) {
      // Over the small car's roof, safe on its patio: the mower standing dead, and the grass where Nine went in.
      const k = smooth((s - acts.safe) / (acts.over - acts.safe)), c = Math.cos(small.heading), n = Math.sin(small.heading), back = 172 - 26 * k
      return { eye: [small.x - c * back + 14, small.y - n * back, 74 - 10 * k], look: [small.x + c * 300, small.y + n * 300, 44], fov: 58 - 6 * k }
    }
    // From up the road, as Nine skids off it, and then slowly in on the place where the grass has closed.
    const lift = smooth((s - acts.thrown - 2) / 3.2)
    return { eye: [little.x + 850 - 110 * lift, 4 + 40 * lift, 104 - 34 * lift + jolt * Math.sin(s * 80)], look: mixed([at.x, Math.min(at.y, 230), 26], [little.x + 510, 200, 40], smooth((s - acts.thrown - 1.7) / 1.4)), fov: 62 - 12 * lift }
  }

  /** s the last straight took. */
  let took = 0
  /** The last straight: one picture of it. */
  function finish(controls: Controls, seconds: number, now: number) {
    end.step(seconds, controls)
    const { run: tale, car } = end, { s, phase } = tale
    if (phase === 'done') { white.style.opacity = '1'; return stop() }
    const now_ = end.now(), at: Stand = now_?.nine ?? { x: car.x, y: car.y, z: car.z, heading: car.heading, roll: car.roll, pitch: car.pitch }
    const small: Stand = now_?.little ?? littleOne
    const gap = at.x - tale.mower, struck = now_?.struck ?? -1
    near += (Math.max(.3, Math.min(1, 1 - (gap - 120) / 620)) - near) * Math.min(1, seconds * 2)
    placeMower(tale.mower, struck > 0 && struck < 1.6 ? 6 * Math.sin(now * .08) * (1 - struck / 1.6) : 0)
    film = shot(at, tale.mower, seconds)
    field.draw(camera, now / 1000, small, at, { struck, broken: now_?.broken, looking: now_?.looking, ace: tale.ace, engine: tale.mower - mowerEngine })
    // Seen from inside it, Nine is not there to be seen.
    const inside = phase === 'scene' && s < acts.eyes, gone = struck > 2.9
    draw(inField({ ...at, x: at.x + 100 }), [inside || gone ? undefined : inField(at), tale.ace < straight.finish + 1500 ? inField({ x: tale.ace, y: 26, z: 0, heading: 0 }) : undefined, undefined, undefined], { ...still, time: now / 1000 % 60 }, { mine: 0 })
    const scene = phase === 'scene'
    think((scene ? lastThoughts : thoughts).find(([from, to]) => s >= from && s < to)?.[2] ?? '')
    main.classList.add('telling-it')
    main.classList.toggle('no-hands', phase !== 'driving')
    if (scene) stopDriving()
    else driveAudio(end.world, car, nine.engine, controls, seconds * 1000)
    // It chokes, and dies.
    const loud = (struck > .3 ? Math.max(0, 1 - (struck - .3) / 1.5) : 1) * (scene ? 1 - smooth((s - cutShort.white) / .9) : 1)
    engine.run((.25 + .75 * near * near) * loud, (.85 + .4 * near) * (.45 + .55 * loud) + (struck > .3 && loud ? .12 * Math.sin(now * .06) : 0))
    redden(scene ? 0 : Math.max(0, near * near - .25))
    for (const moment of tale.moments.splice(0)) moment === 'strike' ? (engine.note(150, 42, .5, 'square', .7), engine.note(520, 70, .35, 'sawtooth', .35)) : engine.note(300, 60, .5, 'sawtooth', .5)
    white.style.opacity = String(scene ? smooth((s - cutShort.white) / .6) : 0)
    asks.style.opacity = scene && s > cutShort.white + .9 && s < cutShort.over - .5 ? '1' : '0'
    hands.meter(car.charge)
    write(find('#lap-number'), phase === 'driving' ? 'Get to the line!' : '')
    write(find('#lap-time'), watch(run.time + (scene ? took : took = s)))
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
      }
      // Seen from behind the car, a push up the screen is straight on.
      hands.apply(controls, end.car, true)
      if (demo) controls = { left: false, right: false, gas: true, brake: false, steering: Math.max(-1, Math.min(1, -end.car.y * .012 - end.car.heading * 2.2)) }
      finish(controls, delta / 1000, now)
      care(took, true)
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
    draw(view, poses, gardenBetween(wasClock, packGarden(game.hazards.clock), part), { mine: 0 })
    care(took)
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
