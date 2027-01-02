// The page behind long-grass.html: the mower chase as a run seen from behind the car, in a corner of the
// Garden. It is the first half of the campaign's finale (?finale=1), which carries on from above once Nine is found. The car drives itself down four stripes of lawn and round the turns between them: the driver steers
// from side to side, boosts and jumps. No menu leads here.
// ?pace=1.1 makes everything a tenth quicker, ?pace=.9 a tenth slower. ?fps=1 shows how many pictures a second this device is drawing.
// ?demo=1 lets the page drive itself the bold way, shaving everything, to see the whole run. ?demo=steady keeps clear of things but
// uses its boost, and ?demo=careful only boosts to cross drops and is caught up. ?demo=still never steers and ?demo=dry never boosts
// or jumps, to see what a catch and a fall look like.
// Messages are short on purpose: on a phone held upright they sit over the road.
import '../style.css'
import '../garage/garage-ui.css'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { finishLoading, startupError } from '../loading-screen.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import { cameraPitch, yaw } from '../isometric.ts'
import { along, drivesOut, finish, nineAt, onLawn, rollsOut } from './finish-place.ts'
import { keepStill, takeStill } from './finish-still.ts'
import { drawOnce } from './warm.ts'
import { lawn, longGrass, runLength, running, stripes, turnRadius, unitsPerMetre, where } from './long-grass.ts'
import { longGrassRenderer } from './long-grass-render.ts'
import type { RunPicture } from './long-grass-render.ts'
import { bold, pilot, steady } from './long-grass-pilot.ts'
import { chaseView, clearOf } from './chase-view.ts'
import { catchScene, catchTimes, watchFor } from './mower-catch.ts'
import { boxBack, boxTop, dangerEdge, roughEngine, wheelbase } from './rough-mower.ts'

const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), status = find('#status')
shell.classList.add('solo-active')
// In portrait the usual place for the message is where the car sits in this view, so it goes under the clock instead.
shell.classList.add('long-grass')
document.head.append(Object.assign(document.createElement('style'), { textContent: '@media (orientation: portrait) { main.long-grass #status { top: 21dvh; bottom: auto } }' }))
find('.game-menu').hidden = false
find('#game-title h1').textContent = 'The long grass'
// There is nothing to accelerate or brake with here, so the pedals make way for Boost and Jump.
find('.pedals').style.display = 'none'
find('#solo-recover').hidden = true
const canvas = document.createElement('canvas')
canvas.className = 'desk-room-canvas'
area.append(canvas)

const lefts = new Set(['ArrowLeft', 'KeyA']), rights = new Set(['ArrowRight', 'KeyD']), boosts = new Set(['ArrowUp', 'KeyW', 'ShiftLeft', 'ShiftRight'])
const keys = new Set<string>(), buttons = bindDrivingButtons()
// The Boost button is its own meter.
for (const meter of document.querySelectorAll<HTMLElement>('.boost-meter')) meter.style.display = 'none'
const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
const smooth = (u: number) => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v) }
const blend = (a: number, b: number, w: number) => a + (b - a) * w

/** A button over the right-hand corner, where the pedals are in a race. */
function cornerButton(label: string, right: number) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  Object.assign(button.style, { position: 'fixed', right: right + 'px', bottom: 'max(22px, env(safe-area-inset-bottom))', zIndex: '6', width: '84px', height: '84px', border: '2px solid #ff9809',
    borderRadius: '14px', background: 'rgba(12,17,28,.72)', color: '#fff', font: 'italic 900 15px/1.1 Archivo, Arial, sans-serif', textTransform: 'uppercase', touchAction: 'none', userSelect: 'none', cursor: 'pointer' })
  button.style.setProperty('-webkit-user-select', 'none')
  document.body.append(button)
  return button
}

async function start() {
  const asked = new URLSearchParams(location.search), pace = Math.max(.5, Math.min(1.5, Number(asked.get('pace')) || 1))
  const finale = asked.get('finale') === '1', game = longGrass({ pace }), { run } = game, chosen = savedCar(), engine = roughEngine(), redden = dangerEdge()
  const { app, draw, setCar, mower } = await longGrassRenderer(canvas, chosen, game.things)
  const menu = carMenu(chosen, setCar), toggle = find<HTMLButtonElement>('#car-toggle')
  toggle.hidden = toggle.disabled = false

  const boost = cornerButton('Boost', 14), jump = cornerButton('Jump', 108), again = document.createElement('button')
  again.type = 'button'
  again.textContent = 'Start again'
  Object.assign(again.style, { position: 'fixed', right: '14px', top: '118px', zIndex: '6', padding: '9px 13px', border: '0', borderRadius: '18px', background: 'rgba(20,24,30,.78)', color: '#fff', font: '600 12px/1 inherit', cursor: 'pointer' })
  document.body.append(again)

  let boostHeld = false, jumpDown = false
  const hold = (event: PointerEvent) => { event.preventDefault(); boostHeld = true; boost.setPointerCapture(event.pointerId) }
  const letUp = () => { boostHeld = false }
  boost.addEventListener('pointerdown', hold)
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) boost.addEventListener(type, letUp)
  jump.addEventListener('pointerdown', event => { event.preventDefault(); jumpDown = true })
  const release = () => { keys.clear(); buttons.clear(); boostHeld = false }
  addEventListener('blur', release)
  document.addEventListener('visibilitychange', () => { if (document.hidden) release() })

  /** `watched` once the catch has been seen through: after that, letting go and pressing Boost again cuts it short. */
  let caughtAt = 0, watched = false, letGo = false, showing = '', told = '', toldUntil = 0, tipped = new Set<string>()
  const say = (text: string, seconds = 1.8) => { told = text; toldUntil = performance.now() + seconds * 1000 }
  const shaveTip = 'Close shave! That fills your boost.'
  /** Says something once only, however many tries it takes. */
  const tip = (text: string, seconds = 2.6) => { if (!tipped.has(text)) { tipped.add(text); say(text, seconds) } }
  /** What the escape earned, and the time to beat for the next medal up. */
  function safe() {
    if (finale) return home < finish.climbs ? 'There you are.' : 'Hold on, Nine. This time I’ve got you.'
    const medal = game.medal(), gold = clock(running.gold / pace), silver = clock(running.silver / pace)
    return medal === 'gold' ? 'Gold! ' + clock(run.time) : medal === 'silver' ? 'Silver! ' + clock(run.time) + ' · gold is ' + gold : 'Safe! ' + clock(run.time) + ' · silver is ' + silver
  }
  function startAgain() {
    game.restart()
    told = ''
    near = 0, fell = 0, home = 0
  }
  again.addEventListener('click', () => { startAgain(); again.blur() })
  addEventListener('keydown', event => {
    if (lefts.has(event.code) || rights.has(event.code) || boosts.has(event.code) || event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) keys.add(event.code)
      if (event.code === 'Space' && !event.repeat) jumpDown = true
    }
    if (event.code === 'Enter' && !event.repeat && (run.phase !== 'caught' || watched && caughtAt > watchFor)) startAgain()
  })
  addEventListener('keyup', event => keys.delete(event.code))

  const demo = { '1': bold, steady, careful: pilot, still: () => ({ steer: .001, boost: false, jump: false }), dry: (each: typeof game) => ({ ...pilot(each), boost: false, jump: false }) }[asked.get('demo') ?? '']
  const timeText = find('#lap-time'), legText = find('#lap-number'), bestText = find('#best-lap'), showRate = asked.has('fps')
  const picture: RunPicture = { eye: [0, 0, 0], look: [0, 0, 0], fov: 62, mown: 0, knocked: 0, roped: false, steams: 1, boosting: false, jetting: false, clock: 0 }
  let frames = 0, slowest = 0, since = performance.now(), rate = ''
  /** How close the mower is, as the picture shows it: it follows the rules a moment behind, so that nothing snaps. */
  let near = 0, fell = 0, quick = 0, home = 0, carry = 0, last = performance.now(), jetsShown = -1, chargeShown = -1

  /** What there is to do once all of it has been seen, right after the last picture is drawn. */
  let arrived: (() => void) | undefined
  function frame(now: number) {
    requestAnimationFrame(frame)
    frames++
    slowest = Math.max(slowest, now - last)
    if (now - since >= 1000) {
      rate = Math.round(frames * 1000 / (now - since)) + ' a second, slowest ' + Math.round(slowest) + ' ms'
      frames = slowest = 0
      since = now
    }
    const delta = Math.max(0, Math.min(50, now - last))
    last = now
    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) {
      if (lefts.has(key)) controls.left = true
      if (rights.has(key)) controls.right = true
    }
    buttons.apply(controls, true)
    const steer = controls.steering ?? (controls.right ? 1 : 0) - (controls.left ? 1 : 0)
    const boosting = boostHeld || [...keys].some(key => boosts.has(key))
    if (steer || boosting || jumpDown) shell.classList.add('keyboard-help-faded')

    if (!menu.open) carry += delta / 1000
    while (carry >= fixedStep) {
      carry -= fixedStep
      if (run.phase === 'caught') {
        // The mower has the car: the scene plays, and then the car is back at the start of the stripe it was on.
        caughtAt += fixedStep
        if (!boosting) letGo = true
        if (caughtAt >= catchTimes.end || watched && letGo && boosting && caughtAt > watchFor) {
          watched = true
          game.again()
          near = 0, fell = 0
          say(run.eased ? 'A little slower this time.' : 'Stripe ' + (run.leg + 1) + ' again.')
        }
        continue
      }
      const before = { hits: run.hits, shaves: run.shaves, jets: run.jets, leg: run.leg, phase: run.phase }
      const phase = game.step(demo ? demo(game) : { steer, boost: boosting, jump: jumpDown })
      jumpDown = false
      if (run.hits > before.hits) {
        engine.note(110, 38, .22, 'sine', .8)
      }
      if (run.shaves > before.shaves) {
        engine.note(880, 1320, .09, 'sine', .3)
        if (!tipped.has(shaveTip)) tip(shaveTip, 3)
      }
      if (phase === 'running' && game.danger() > .4 && run.turn === undefined) tip('It’s gaining! Boost to pull away.', 3)
      if (run.jets > before.jets) {
        engine.note(520, 940, .12, 'sine', .4)
        tip('Jet pack! Press Jump to use it.')
      }
      if (run.jets < before.jets) engine.note(260, 620, .28, 'sine', .35)
      if (phase === 'fallen' && before.phase === 'running') engine.note(420, 70, .5, 'sine', .5)
      if (run.leg > before.leg) run.leg === 1 ? tip('Boost or jump across the drops.', 3.2) : say('Stripe ' + (run.leg + 1) + ' of ' + stripes.length)
      if (phase === 'caught') {
        caughtAt = 0
        letGo = false
        showing = ''
        told = ''
      }
    }

    // ---------------------------------------------------------------- where everything is
    const scene = run.phase === 'caught' ? catchScene(caughtAt) : undefined, turn = where(run.s).turn
    // Once it is out, the car goes on round the bend by itself, past Nine, and pulls up in front of him; and the mower comes on as far as where
    // it stands when the rest begins (finish-place.ts).
    home = run.phase === 'safe' ? home + delta / 1000 : 0
    const out = home ? drivesOut(home, run.side) : undefined, on = out ? runLength + out.d : run.s, side = out?.side ?? run.side, at = along(on, side)
    const lean = Math.atan2(run.drift, Math.max(120, run.speed)) * (1 - smooth(home / .3)) + (out?.turned ?? 0) / .7
    const frontAt = (home ? runLength + rollsOut(home, run.gap) : game.mower()) + (scene?.roll ?? 0), front = along(frontAt), back = along(frontAt - wheelbase), mowerHeading = Math.atan2(front.y - back.y, front.x - back.x)
    const judder = 7 * (scene?.shudder ?? 0)
    mower.place(front.x + Math.sin(now * .071) * judder, front.y + Math.cos(now * .093) * judder, 0, mowerHeading)
    mower.caught(scene && caughtAt)
    const box = { x: front.x - Math.cos(mowerHeading) * boxBack * unitsPerMetre, y: front.y - Math.sin(mowerHeading) * boxBack * unitsPerMetre }
    picture.car = { x: at.x, y: at.y, z: run.up, heading: at.heading + lean * .7, roll: lean * .35, pitch: run.phase === 'fallen' ? -.5 : 0 }
    if (scene?.car === 'hit') Object.assign(picture.car, { heading: at.heading + scene.spin, roll: scene.spin * .3 })
    else if (scene?.car === 'thrown') picture.car = { ...box, z: boxTop * unitsPerMetre + scene.height, heading: mowerHeading + scene.spin, pitch: scene.spin * .7, roll: scene.spin * .45 }
    else if (scene) picture.car = undefined
    if (scene && scene.car !== showing) {
      if (scene.car === 'thrown') engine.note(200, 720, .3, 'sine', .6)
      if (scene.car === 'boxed') engine.note(190, 70, .09, 'square', .5)
      showing = scene.car
    }

    // ---------------------------------------------------------------- the camera
    // Just behind the car and a little above it. As the mower closes it rises and draws back, until the front of the mower's deck is
    // along the bottom of the picture. Nearer than that it cannot draw back: it rides over the front of the deck, higher and wider (chase-view.ts).
    const danger = scene || run.phase === 'fallen' ? 1 : run.phase === 'ready' ? 0 : home ? Math.max(0, Math.min(1, 1 - (on - frontAt - running.near) / (running.warn - running.near))) : game.danger()
    near += (danger - near) * Math.min(1, delta / 260)
    // After a fall the view lifts up and out to one side, so the mower is seen arriving instead of driving through the camera.
    fell += ((run.phase === 'fallen' ? 1 : 0) - fell) * Math.min(1, delta / 180)
    quick += ((run.boosting ? 1 : 0) - quick) * Math.min(1, delta / 200)
    // A mower that was right behind when the car got out is not to be in front of the view while the two of them part.
    const view = chaseView(near, on - (frontAt - (scene?.roll ?? 0))), from = on - view.back, clear = home ? Math.max(0, frontAt + 20 - from) * smooth(home / .25) : 0
    const behind = along(from + clear + 60 * fell, side * .75 + 300 * fell), ahead = along(on + 120 - 20 * near, side * .9), rise = Math.max(0, run.up)
    const shake = scene ? 0 : 4 * near * near * near
    let eye: [number, number, number] = [behind.x + Math.sin(now * .09) * shake, behind.y + Math.cos(now * .11) * shake, view.high + 260 * fell + rise * .5]
    let look: [number, number, number] = [blend(ahead.x, at.x, fell), blend(ahead.y, at.y, fell), rise * .5]
    let fov = 62 + 7 * quick + view.wider
    const mix = (a: [number, number, number], b: [number, number, number], w: number): [number, number, number] => [blend(a[0], b[0], w), blend(a[1], b[1], w), blend(a[2], b[2], w)]
    if (turn !== undefined) {
      // The turn is taken for the driver, and shown from outside the bend: the one time the mower is seen whole, coming.
      const { leg } = where(run.s), out = leg % 2 ? -1 : 1, centre = { x: out > 0 ? lawn.legLength : 0, y: leg * lawn.stripe + turnRadius }
      const w = smooth(turn / .22) * (1 - smooth((turn - .74) / .26))
      eye = mix(eye, [centre.x + out * 470, centre.y - lawn.stripe * .15, 300], w)
      look = mix(look, [(at.x + front.x) / 2, (at.y + front.y) / 2, 40], w)
    }
    // Coming out of a turn the mower stands askew behind the car. Wherever that is, the picture is from over it.
    const dx = eye[0] - front.x, dy = eye[1] - front.y, cm = Math.cos(mowerHeading), sm = Math.sin(mowerHeading)
    eye[2] = Math.max(eye[2], clearOf(-dx * cm - dy * sm, dy * cm - dx * sm))
    if (home) {
      // Out. First a good look at Nine, from low down on the side where he has lost a wheel, as the car goes by behind him. Then the view climbs to
      // the very place that the rest is seen from (garden-render.ts): what comes next starts with this picture.
      const nine = onLawn(nineAt()), close = smooth((home - finish.looks) / 1), w = smooth((home - finish.climbs) / 1.4), c = Math.cos(nine.heading), s = Math.sin(nine.heading)
      eye = mix(eye, [nine.x - c * 62 - s * 62, nine.y - s * 62 + c * 62, 46], close)
      look = mix(look, [nine.x - c * 2, nine.y - s * 2, 9], close)
      const turned = yaw + Math.PI, away = Math.cos(cameraPitch) * deskCameraDistance, wide = innerWidth / Math.max(1, innerHeight), high = trackFov(innerWidth, innerHeight, false)
      eye = mix(eye, [at.x + Math.cos(turned) * away, at.y + Math.sin(turned) * away, Math.sin(cameraPitch) * deskCameraDistance], w)
      look = mix(look, [at.x, at.y, 0], w)
      // This page's is measured across the narrower way of the screen.
      fov = blend(blend(fov, 50, close), wide < 1 ? 2 * Math.atan(Math.tan(high * Math.PI / 360) * wide) * 180 / Math.PI : high, w)
    }
    if (scene) {
      // Caught: from beside the mower, far enough off to hold all of it and the car above its grass box.
      const w = smooth(caughtAt / catchTimes.over), side = { x: -Math.sin(mowerHeading), y: Math.cos(mowerHeading) }
      eye = mix(eye, [box.x + side.x * 900 + Math.cos(mowerHeading) * 560, box.y + side.y * 900 + Math.sin(mowerHeading) * 560, 640], w)
      look = mix(look, [box.x + Math.cos(mowerHeading) * 120, box.y + Math.sin(mowerHeading) * 120, 270], w)
      fov = blend(fov, 58, w)
    }
    Object.assign(picture, { eye, look, fov, mown: frontAt - 40, knocked: smooth((frontAt - runLength + 8) / 60), roped: home > finish.out + .2, steams: 1 - smooth((home - finish.climbs) / 1.2), boosting: run.boosting && run.phase !== 'safe', jetting: game.inAir() && run.up > running.hopHeight + 1, clock: now / 1000 })
    draw(picture)
    if (home >= finish.leaves) arrived?.()

    const running_ = run.phase === 'running' || run.phase === 'fallen'
    if (scene) engine.run(caughtAt < catchTimes.pop ? .9 : .25, scene.revs)
    else engine.run(running_ ? .1 + .9 * near * near : run.phase === 'safe' ? .08 : 0, .85 + .25 * near)
    redden(run.phase === 'safe' ? 0 : scene ? Math.max(0, 1 - caughtAt / catchTimes.pop) : near < .05 ? 0 : near * near)

    // ---------------------------------------------------------------- what is written
    if (run.jets !== jetsShown) {
      jetsShown = run.jets
      jump.textContent = run.jets ? 'Jump ×' + run.jets : 'Jump'
      jump.style.opacity = run.jets ? '1' : '.4'
    }
    const charge = Math.round(run.charge * 20) / 20
    if (charge !== chargeShown) {
      chargeShown = charge
      boost.style.background = `linear-gradient(to top, rgba(255,152,9,.75) ${ charge * 100 }%, rgba(12,17,28,.72) ${ charge * 100 }%)`
    }
    buttons.meter(run.charge)
    write(timeText, clock(run.time))
    write(legText, run.phase === 'safe' ? 'Safe' : 'Stripe ' + (run.leg + 1) + ' of ' + stripes.length + (run.phase === 'ready' ? '' : ' · Mower ' + (Math.max(0, run.gap) / unitsPerMetre).toFixed(1) + ' m') + (run.shaves ? ' · ' + run.shaves + ' close' : ''))
    write(bestText, [run.best === undefined ? '' : 'Best ' + clock(run.best), showRate ? rate : ''].filter(Boolean).join(' · '))
    write(status, run.phase === 'caught' ? watched ? 'Caught! Press Boost to go again.' : caughtAt < catchTimes.land ? '' : run.how === 'fell' ? 'Fell in, and caught!' : run.how === 'slow' ? 'Too slow, and caught!' : 'Caught!'
      : run.phase === 'safe' ? safe()
      : run.phase === 'ready' ? 'Steer left and right. The car drives itself.'
      : run.phase === 'fallen' ? 'Fell in!' : now < toldUntil ? told : '')
  }
  frame(last)
  // The far end of it too, before anyone drives: its gravel and its rope are not to be seen for the first time at speed.
  drawOnce(app)
  last = performance.now()
  finishLoading()
  // As the first part of the campaign's finale it goes back there for the rest. Nobody is held up by it.
  if (finale) {
    find('#game-title h1').textContent = 'The mower'
    const veil = document.createElement('div')
    Object.assign(veil.style, { position: 'fixed', inset: '0', zIndex: '9', background: '#0c111c', opacity: '0', transition: 'opacity .45s', pointerEvents: 'none' })
    document.body.append(veil)
    // The next page starts with the picture that this one ends with, and has a still of it to load behind.
    const rest = './campaign.html?room=garden&event=boss', goOn = () => { arrived = undefined; keepStill(canvas); location.href = rest }
    arrived = goOn
    // Back from the next page, it starts over.
    addEventListener('pageshow', event => { veil.style.opacity = '0'; if (event.persisted) { startAgain(); arrived = goOn } })
    const onward = () => { arrived = undefined; takeStill(); veil.style.opacity = '1'; setTimeout(() => { location.href = rest }, 480) }, skip = document.createElement('button')
    Object.assign(skip, { type: 'button', className: 'plain', textContent: 'Skip this part' })
    Object.assign(skip.style, { position: 'fixed', zIndex: '6', left: '50%', top: 'calc(max(12px, env(safe-area-inset-top)) + 74px)', transform: 'translateX(-50%)', padding: '9px 14px', fontSize: '13px' })
    skip.addEventListener('click', onward)
    document.body.append(skip)
  }
}
start().catch(error => {
  console.error(error)
  status.textContent = startupError(canvas, 'The long grass')
  finishLoading()
})
