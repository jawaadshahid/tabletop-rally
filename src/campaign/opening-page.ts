// Plays the campaign's opening (opening.ts) on campaign.html: the Garden as it is raced, seen as every race is seen, with Nine to drive.
import type { Entity } from 'playcanvas'
import { countdownAudio, driveAudio, setMap, setMix, setScene, stopDriving } from '../audio.ts'
import type { bindDrivingButtons } from '../driving-buttons.ts'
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
import { opening, openingRace } from './opening.ts'
import { dangerEdge, roughEngine, roughMower, wheelbase } from './rough-mower.ts'

type Hands = { canvas: HTMLCanvasElement; keys: Set<string>; actions: Map<string, DigitalControl>; buttons: ReturnType<typeof bindDrivingButtons> }
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!
const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
const model = (id: string, tint: number) => ({ ...garageCars.find(car => car.id === id)!, tint })
const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }

/** `ready` is called once the Garden can be shown, and `over` once the picture is black. `skip` is how many seconds in to start, driven by
 *  the game, and `demo` has the game drive it all. */
export async function playOpening({ canvas, keys, actions, buttons }: Hands, ready: () => void, over: () => void, { demo = false, skip = 0, showRate = false, paused = () => false }: { demo?: boolean; showRate?: boolean; skip?: number; paused?: () => boolean } = {}) {
  const game = openingRace(1 + Math.floor(Math.random() * 1e6)), { run, me, rules, place } = game, { chase } = rules
  // Nine, Ace and the other two, and last the small car that has stalled: it is the player's own.
  const nine = model('classic', 0xc8202a), cars = [nine, model('dome', 0xe0a326), model('hyper', 0x22252c)]
  const { draw, app } = await gardenRenderer(canvas, [...cars, savedCar()], { world: game.world as ReturnType<typeof garageWorld> })
  const metres = 1 / garden.track.unitsPerMetre, mower = roughMower(app, metres), engine = roughEngine(), redden = dangerEdge()
  const own = garageWorld(garden.track), mind = aiDriver(game.race.course, 4, .95)
  // It has a flat shadow of its own, and the sun's costs a second drawing of it.
  for (const part of (app.root.findByName('Mower') as Entity).findComponents('render')) (part as { castShadows: boolean }).castShadows = false
  const black = document.createElement('div')
  Object.assign(black.style, { position: 'fixed', inset: '0', zIndex: '7', background: '#07090d', opacity: '0', pointerEvents: 'none' })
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
  let told = 'Last lap. Beat Ace to the line!', toldFor = opening.countdown + 2.5, near = 0, looping = 0, done = false, rolled = 0, pictures = 0, since = last
  let quiet = false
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
    buttons.apply(controls, true)
    // The last moment is drawn out.
    carry += delta / 1000 * (run.phase === 'ending' ? opening.slow : 1)
    while (carry >= fixedStep && run.phase !== 'done') {
      // Only the last step's start is needed, to draw between it and its end.
      if (carry < fixedStep * 2) {
        was = game.cars().map(car => car && { ...car })
        wasClock = packGarden(game.hazards.clock)
      }
      if (demo) controls = mind.drive(me)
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
      const at = chase.mower + rolled, front = place(at), back = place(at - wheelbase), shake = 5 * near * near
      mower.place(front.x, front.y, Math.max(0, front.z), Math.atan2(front.y - back.y, front.x - back.x))
      // The picture leans back towards it, so that it is seen coming, and at the end across to the car it is coming for.
      const lean = Math.min(230, .42 * Math.hypot(front.x - shown.x, front.y - shown.y)) * smooth(near * 1.6), far = Math.hypot(front.x - shown.x, front.y - shown.y) || 1
      looked.x += (front.x - shown.x) / far * lean + Math.sin(now * .09) * shake
      looked.y += (front.y - shown.y) / far * lean + Math.cos(now * .11) * shake
      if (run.phase === 'ending') {
        const k = smooth(run.ended / opening.ending * 1.6) * .7
        looked.x += (game.stalled.x - looked.x) * k
        looked.y += (game.stalled.y - looked.y) * k
      }
    }
    draw(looked, [...poses, small], gardenBetween(wasClock, packGarden(game.hazards.clock), part), { mine: 0, effect: { orbit: 0, zoom: 1 - .22 * smooth(near * 1.4) } })
    care(took)
    showPlace(game.cars().map(car => car ?? { x: 1e5, y: 1e5 }), 0)
    const heard = run.heard.splice(0)
    driveAudio(own, me.car, nine.engine, controls, delta, game.cars().flatMap((car, slot) => slot && car ? [{ slot, car, engine: cars[slot].engine }] : []),
      heard.flatMap(([slot, material, speed]) => { const car = game.cars()[slot]; return car ? [{ material, speed, x: car.x, y: car.y }] : [] }))
    engine.run(chased ? .25 + .75 * near * near : 0, .85 + .4 * near)
    redden(chased ? Math.max(0, near * near - .1) : 0)
    black.style.opacity = String(run.phase === 'ending' ? smooth((run.ended / opening.ending - .45) / .5) : 0)
    for (const moment of run.moments.splice(0)) {
      if (moment === 'beep' || moment === 'go') countdownAudio(moment === 'go')
      // The music stops dead.
      if (moment === 'mower') { setMix({ ...mix, music: 0 }); engine.note(70, 130, .8, 'sawtooth', .5); told = 'The mower!'; toldFor = 2 }
    }
    buttons.meter(me.car.charge)
    const ahead = game.rivals.filter(({ slot, gone }) => !gone && game.along(game.race.driver(slot).sample) > game.along(me.sample)).length
    write(find('#lap-number'), chased ? 'Get to the line!' : 'Last lap · ' + (run.phase === 'countdown' ? '1st' : ['1st', '2nd', '3rd'][ahead]))
    write(find('#lap-time'), (tenths => Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10)(Math.floor(run.time * 10)))
    write(find('#status'), run.phase === 'countdown' ? Math.ceil(run.left) + ' · You are Nine, in the red car' : me.car.phase === 'crashed' ? 'Back on the road in a moment…' : toldFor > 0 && run.phase !== 'ending' ? told : '')
  }
  looping = requestAnimationFrame(frame)
  return { stop, recover: () => me.recover() }
}
