// The page behind campaign.html: the campaign in rough, with one room of nine to play. The house map, the comic as sketches, the
// Nursery's race, task and boss, stars, and the next door opening. No menu leads here.
// ?event=race, task or boss goes straight to one. ?demo=1 has the game drive it and ?demo=careless has it driven without looking.
// ?fps=1 shows how many pictures a second this device draws, and ?fresh=1 forgets the stars on this device first.
import '../style.css'
import '../garage/garage-ui.css'
import './campaign.css'
import bedroomPicture from '../assets/brand/room-bedroom.webp'
import nurseryPicture from '../assets/brand/room-nursery.webp'
import kitchenPicture from '../assets/brand/kitchen.webp'
import livingPicture from '../assets/brand/living.webp'
import roomsPicture from '../assets/brand/rooms.webp'
import gardenPicture from '../assets/garden/garden-card.webp'
import { countdownAudio, driveAudio, enableAudio, setMap, setScene, stopDriving } from '../audio.ts'
import { bindDrivingButtons } from '../driving-buttons.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { garageCars } from '../garage/cars.ts'
import { courseMap } from '../garage/course-map.ts'
import { garageWorld } from '../garage/garage-physics.ts'
import { finishLoading } from '../loading-screen.ts'
import { nursery } from '../nursery/nursery-course.ts'
import { officeFollower } from '../office/office-camera.ts'
import { mix } from '../profile.ts'
import type { CourseId } from '../route.ts'
import { eventIds, helped, helpAfter, hourNow, keepProgress, nothingYet, openRooms, record, rooms, savedProgress, starsIn } from './house.ts'
import type { EventId, Room } from './house.ts'
import { bubbleView } from './bubble-view.ts'
import { nurseryEvent, rules } from './nursery-events.ts'
import type { NurseryEvent } from './nursery-events.ts'
import { nurseryPilot } from './nursery-pilot.ts'
import { strip } from './strips.ts'
import type { StripId } from './strips.ts'

const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), screen = find('#campaign'), status = find('#status')
const asked = new URLSearchParams(location.search), demo = asked.get('demo'), showRate = asked.get('fps') === '1'
const clock = (seconds: number) => { const tenths = Math.floor(Math.max(0, seconds) * 10); return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10 }
const hourText = (hour: number) => (hour + 11) % 12 + 1 + (hour < 12 ? ' am' : ' pm')
const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
const hex = (tint: number) => '#' + tint.toString(16).padStart(6, '0')

const progress = asked.get('fresh') === '1' ? nothingYet() : savedProgress()
if (asked.get('fresh') === '1') keepProgress(progress)

/** What each event is called and what it asks, on the Nursery's card. */
const events: Record<EventId, { kind: string; name: string; what: string; tip: string }> = {
  race: { kind: 'Race', name: 'Wake-up call', what: `${rules.laps} laps against Wobble, Ace and Pip. One star for finishing, one for beating Wobble, one for beating Ace.`, tip: 'Beat Wobble. Ace is quicker still.' },
  task: { kind: 'Task', name: 'Bubble trouble', what: `Pop ${rules.stars[0]} bubbles in ${rules.clock} seconds. There are ${rules.bubbles} round the lap, and each one gives you some boost.`, tip: 'Drive through the bubbles!' },
  boss: { kind: 'Boss', name: 'Nap time', what: `The baby is awake and wants a toy car. Get through ${rules.laps} laps with no more than ${rules.grabs} grabs. The moon button sends it to sleep for a while.`, tip: 'Keep to the far side of the crib.' },
}
const stars = (won: number) => `<span class="stars" role="img" aria-label="${won} of 3 stars">${[1, 2, 3].map(i => `<svg viewBox="0 0 24 24" class="${i <= won ? 'won' : ''}" aria-hidden="true"><path d="M12 1.500l3.200 6.900 7.500.900-5.600 5.100 1.500 7.400L12 18.100l-6.600 3.700 1.500-7.400L1.300 9.300l7.500-.900z"/></svg>`).join('')}</span>`

// ---------------------------------------------------------------- the screens
function show(html: string, over = false) {
  screen.innerHTML = html
  screen.hidden = false
  screen.classList.toggle('over', over)
  screen.scrollTop = 0
  if (!over) shell.classList.remove('in-event')
}
const on = (selector: string, act: () => void) => screen.querySelector<HTMLElement>(selector)?.addEventListener('click', act)

const pictures: Record<CourseId, string> = {
  nursery: `url(${nurseryPicture})`, bedroom: `url(${bedroomPicture})`, kitchen: `url(${kitchenPicture})`, living: `url(${livingPicture})`, garden: `url(${gardenPicture})`,
  desk: `url(${roomsPicture}) 0 12% / 200% auto`, games: `url(${roomsPicture}) 100% 12% / 200% auto`, garage: `url(${roomsPicture}) 0 88% / 200% auto`, bathroom: `url(${roomsPicture}) 100% 88% / 200% auto`,
}
let justOpened: CourseId | undefined
function house() {
  stop()
  setScene('menu')
  const open = new Set(openRooms(progress).map(room => room.id)), hour = hourNow(progress), turn = hour % 12 * 30
  show(`<div class="column"><div class="house-top"><div><h2>Find Nine</h2><p class="soft">The lawn is mown at four.</p></div>
    <div class="hall-clock"><span><b>${hourText(hour)}</b><br><span class="soft">Saturday</span></span><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#fff8eb" stroke="#8a5a34" stroke-width="4"/><path d="M24 24V9" stroke="#14181f" stroke-width="2.500"/><path d="M24 24V13" stroke="#14181f" stroke-width="4" transform="rotate(${turn} 24 24)"/><circle cx="24" cy="24" r="2.500" fill="#c9302c"/><path d="M34 41l3 5" stroke="#c9302c" stroke-width="0"/></svg></div></div>
    <div><div class="roof"></div><div class="house">${rooms.map(room => `<button type="button" data-room="${room.id}" class="${open.has(room.id) ? 'open' : ''} ${room.id === justOpened ? 'just-opened' : ''}" aria-label="${room.name}, ${open.has(room.id) ? 'open, ' + starsIn(progress, room.id) + ' stars' : 'locked'}">
      <span class="picture"></span><span class="label"><span>${room.name}</span>${open.has(room.id) ? room.built ? `<span>${starsIn(progress, room.id)} / 9 ★</span>` : '<span>Open</span>' : '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'}</span></button>`).join('')}</div></div>
    <p class="soft">A rough test of the campaign. Only the Nursery can be played.</p></div>`)
  for (const button of screen.querySelectorAll<HTMLElement>('[data-room]')) {
    const room = rooms.find(({ id }) => id === button.dataset.room)!, picture = button.querySelector<HTMLElement>('.picture')!
    const position = pictures[room.id]
    if (position.includes(' ')) picture.style.background = position
    else picture.style.backgroundImage = position
    button.addEventListener('click', () => enter(room, open.has(room.id)))
  }
  justOpened = undefined
}
function enter(room: Room, open: boolean) {
  if (room.built) return comic('nursery/open', nurseryCard)
  const before = rooms[rooms.indexOf(room) - 1]
  show(`<div class="column"><h2>${room.name}, ${hourText(room.hour)}</h2><p>${open ? 'The door is open. This room’s part of the campaign is still to be built.' : `This door is shut. Win stars in the ${openRooms(progress).at(-1)!.name}${before && !openRooms(progress).includes(before) ? ' and the rooms after it' : ''} to get this far.`}</p>
    <p>Rival: ${room.rival}<br>Boss: ${room.boss}</p><div class="row"><button type="button" class="go" id="back">Back to the house</button></div>${open ? `<a class="plain" href="./?track=${room.id}">Drive this room in Solo</a>` : ''}</div>`)
  on('#back', house)
}
function nurseryCard() {
  stop()
  setScene('menu')
  void stage()                                    // The room downloads while the card is read.
  show(`<div class="column"><div class="house-top"><div><h2>Nursery</h2><p class="soft">7 am · Rise and shine</p></div>${stars(0).replace(/<svg.*<\/svg>/s, `<b>${starsIn(progress, 'nursery')} / 9 ★</b>`)}</div>
    <div class="room-events">${eventIds.map(id => { const { kind, name, what } = events[id]; return `<button type="button" data-event="${id}"><span class="kind">${kind}</span>${stars(progress.stars['nursery/' + id] ?? 0)}<span class="name">${name}</span><span class="what">${what}${helped(progress, 'nursery', id) ? ` <b>You have lost ${helpAfter} times running, so ${id === 'boss' ? rules.eased + ' grabs are allowed' : 'this is easier'} for now, for two stars at most.</b>` : ''}</span></button>` }).join('')}</div>
    <div class="row"><button type="button" class="plain" id="back">House</button><button type="button" class="plain" id="story">Story again</button></div>
    <p class="soft">Three stars, won in any of these, open the Bedroom door.</p></div>`)
  for (const button of screen.querySelectorAll<HTMLElement>('[data-event]')) button.addEventListener('click', () => begin(button.dataset.event as EventId))
  on('#back', house)
  on('#story', () => comic('nursery/open', nurseryCard, true))
}
/** A strip of the comic, once, unless it is asked for `again`. A tap brings the next panel, and after the last one goes on. */
function comic(id: StripId, then: () => void, again = false) {
  if (!again && progress.seen.includes(id)) return then()
  void stage()
  const panels = strip(id, hex(savedCar().tint))
  show(`<div class="column"><div class="comic ${panels.length < 3 ? 'few' : ''}">${panels.map(({ alt, art }) => `<svg viewBox="0 0 320 200" role="img" aria-label="${alt}">${art}</svg>`).join('')}</div><div class="row"><button type="button" class="plain" id="skip">Skip</button><button type="button" class="go" id="next">Next</button></div><p class="soft">Placeholder sketches.</p></div>`)
  const drawn = [...screen.querySelectorAll('.comic svg')]
  let at = 0, timer = 0
  const done = () => {
    clearTimeout(timer)
    if (!progress.seen.includes(id)) { progress.seen.push(id); keepProgress(progress) }
    then()
  }
  const next = () => {
    clearTimeout(timer)
    if (at >= drawn.length) return done()
    drawn[at++].classList.add('shown')
    if (at < drawn.length) timer = window.setTimeout(next, 2600)
    else write(find('#next'), 'Go')
  }
  on('#next', next)
  on('.comic', next)
  on('#skip', done)
  next()
}

// ---------------------------------------------------------------- the stage: one Nursery, drawn once and used for every try
const canvas = document.createElement('canvas')
canvas.className = 'desk-room-canvas'
area.append(canvas)
const model = (id: string, tint: number) => ({ ...garageCars.find(car => car.id === id)!, tint })
/** Wobble, Ace and Pip. Ace is a repaint of High Roller, as the plan suggests. */
const rivalCars = [model('speedster', 0x5fc3a4), model('dome', 0xe0a326), model('truck', 0x8f98a8)]
const fallback = nurseryEvent('task')
let playing: NurseryEvent | undefined
async function build() {
  const { nurseryRenderer } = await import('../nursery/nursery-render.ts')
  const world = garageWorld(nursery.track)
  // The renderer keeps hold of these, so they stand for whichever try is on.
  const hazards = { clock: { ...fallback.hazards.clock }, baby: () => (playing ?? fallback).hazards.baby() }
  const { draw, setCar, app } = await nurseryRenderer(canvas, [savedCar(), ...rivalCars], { world, hazards })
  const drawBubbles = bubbleView(app, 1 / nursery.track.unitsPerMetre)
  carMenu(savedCar(), car => setCar(0, car))
  return { world, hazards, draw, drawBubbles }
}
let built: ReturnType<typeof build> | undefined
const stage = () => built ??= build().catch(error => { built = undefined; throw error })
stage.failed = (error: unknown) => { console.error(error); show('<div class="column result"><h2>The Nursery didn’t load</h2><p>Check your connection and try again.</p><button type="button" class="go" id="retry">Try again</button></div>'); on('#retry', nurseryCard) }

// ---------------------------------------------------------------- playing an event
const actions = new Map<string, DigitalControl>([['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'], ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ShiftLeft', 'boost'], ['ArrowDown', 'brake'], ['KeyS', 'brake']])
const keys = new Set<string>(), buttons = bindDrivingButtons()
const release = () => { keys.clear(); buttons.clear() }
addEventListener('blur', release)
document.addEventListener('visibilitychange', () => { if (document.hidden) release() })
addEventListener('keydown', event => {
  if (!playing || !screen.hidden) return
  if (actions.has(event.code)) { event.preventDefault(); if (!event.repeat) keys.add(event.code) }
  if (event.code === 'KeyR' && !event.repeat) playing.me.recover()
})
addEventListener('keyup', event => keys.delete(event.code))
find('#solo-recover').addEventListener('click', () => playing?.me.recover())
const leave = document.createElement('button')
Object.assign(leave, { type: 'button', className: 'round', id: 'campaign-leave', title: 'Leave this event', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v9H4z"/></svg>' })
leave.setAttribute('aria-label', 'Leave this event')
leave.addEventListener('click', () => nurseryCard())
find('.game-menu').prepend(leave)

/** A soft blip for a bubble, a low one for a grab. The rest of the sound is the game's own. */
let ears: AudioContext | undefined
function blip(from: number, to: number, seconds: number) {
  if (!mix.effects) return
  ears ??= new AudioContext()
  const tone = ears.createOscillator(), level = ears.createGain(), now = ears.currentTime
  tone.frequency.setValueAtTime(from, now)
  tone.frequency.exponentialRampToValueAtTime(to, now + seconds)
  level.gain.setValueAtTime(.16 * mix.effects / 100, now)
  level.gain.exponentialRampToValueAtTime(.001, now + seconds)
  tone.connect(level).connect(ears.destination)
  tone.start(now)
  tone.stop(now + seconds)
}

/** The event that starts as soon as the room is ready, unless the player goes elsewhere first. */
let waiting: symbol | undefined
let looping = 0
function stop() {
  cancelAnimationFrame(looping)
  looping = 0
  playing = undefined
  waiting = undefined
  release()
  stopDriving()
}
function begin(event: EventId) {
  if (event === 'boss') return comic('nursery/boss', () => play(event))
  play(event)
}
async function play(event: EventId) {
  stop()
  show('<div class="column result"><h2>' + events[event].name + '</h2><p class="soft">Getting the Nursery ready…</p></div>')
  const mine = Symbol(event)
  waiting = mine
  let ready: Awaited<ReturnType<typeof build>>
  try { ready = await stage() } catch (error) { return stage.failed(error) }
  if (waiting !== mine || playing) return
  const { world, hazards, draw, drawBubbles } = ready, help = helped(progress, 'nursery', event)
  const game = playing = nurseryEvent(event, { seed: 1 + Math.floor(Math.random() * 1e6), help }), { run, me } = game
  const drive = demo ? nurseryPilot(game, { careless: demo === 'careless' }) : undefined
  screen.hidden = true
  shell.classList.add('solo-active', 'in-event')
  find('.game-menu').hidden = false
  find<HTMLButtonElement>('#car-toggle').hidden = false
  write(find('#game-title h1'), events[event].name)
  const showPlace = courseMap(game.race.course.points, ['#ff9809', ...rivalCars.map(car => hex(car.tint))])
  setMap('nursery')
  setScene('race')

  const follow = officeFollower(), view = { x: me.car.x, y: me.car.y, z: me.car.z }
  let was = game.cars().map(car => car && { ...car }), wasTime = 0, recoveries = me.recovery, first = true, carry = 0, last = performance.now(), told = events[event].tip, toldFor = 5, pictures = 0, since = last, rate = '', ended = 0
  const nextRow = (at: number) => ['1st', '2nd', '3rd', '4th'][at - 1]
  function frame(now: number) {
    looping = requestAnimationFrame(frame)
    const delta = Math.min(50, now - last), menuOpen = !find('#car-menu').hidden
    last = now
    if (showRate && (pictures++, now - since >= 1000)) { rate = Math.round(pictures * 1000 / (now - since)) + ' fps'; pictures = 0; since = now }
    let controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    if (!menuOpen) carry += delta / 1000
    while (carry >= fixedStep && run.phase !== 'done') {
      was = game.cars().map(car => car && { ...car })
      wasTime = game.hazards.clock.time
      if (drive) controls = drive()
      game.step(controls)
      carry -= fixedStep
      toldFor -= fixedStep
    }
    if (run.phase === 'done') carry = 0
    const heard = game.race.garageState().hits ?? []
    const part = carry / fixedStep, cars = game.cars()
    const poses = cars.map((car, slot) => {
      if (!car) return
      const from = was[slot], pose = { ...car, ride: game.hazards.carried(car) }
      if (!from || Math.hypot(car.x - from.x, car.y - from.y) > 20) return pose
      const turn = Math.atan2(Math.sin(car.heading - from.heading), Math.cos(car.heading - from.heading))
      return { ...pose, x: from.x + (car.x - from.x) * part, y: from.y + (car.y - from.y) * part, z: from.z + (car.z - from.z) * part, heading: from.heading + turn * part }
    })
    follow(view, poses[0]!, delta, first || me.recovery !== recoveries)
    first = false
    recoveries = me.recovery
    const now_ = game.hazards.clock
    Object.assign(hazards.clock, now_, { time: wasTime + (now_.time - wasTime) * part })
    drawBubbles(game.bubbles, now / 1000)
    draw(view, poses, game.props, { mine: 0 })
    showPlace(cars.map(car => car ?? { x: 1e5, y: 1e5 }), 0)
    driveAudio(world, me.car, savedCar().engine, controls, delta, game.rivals.flatMap(({ slot }) => cars[slot] ? [{ slot, car: cars[slot], engine: rivalCars[slot - 1].engine }] : []),
      heard.flatMap(([slot, material, speed]) => cars[slot] ? [{ material, speed, x: cars[slot].x, y: cars[slot].y }] : []))

    for (const moment of run.moments.splice(0)) {
      if (moment === 'beep' || moment === 'go') countdownAudio(moment === 'go')
      if (moment === 'pop') { blip(620, 1240, .12); if (run.popped === rules.stars[0]) { told = 'That’s enough! Get the rest for more stars.'; toldFor = 3 } }
      if (moment === 'grab') {
        blip(300, 90, .4)
        if (event === 'boss') { const left = run.allowed - run.grabs; told = left > 0 ? 'Got you! ' + left + (left === 1 ? ' grab' : ' grabs') + ' left.' : left === 0 ? 'Last chance. Not one more!' : ''; toldFor = 2.5 }
      }
      if (moment === 'lap' && run.phase === 'running' && event !== 'task') { told = 'Last lap!'; toldFor = 2 }
    }
    buttons.meter(me.car.charge)
    const lap = 'Lap ' + Math.min(rules.laps, me.laps + 1) + ' of ' + rules.laps
    write(find('#lap-number'), event === 'race' ? lap + ' · ' + nextRow(game.position()) : event === 'task' ? run.popped + ' of ' + rules.stars[0] + ' bubbles' : lap + ' · ' + Math.max(0, run.allowed - run.grabs) + ' grabs left')
    write(find('#lap-time'), clock(event === 'task' ? rules.clock - run.time : run.time))
    write(find('#best-lap'), rate)
    const skipped = me.route.told.missed
    write(status, run.phase === 'countdown' ? String(Math.ceil(run.left)) + ' · ' + events[event].tip : skipped ? 'You skipped ' + skipped + ', so you’re back where you left the road.' : me.car.phase === 'crashed' ? 'Back on the road in a moment…' : toldFor > 0 ? told : '')
    // A breath to see how it ended, then the result.
    if (run.phase === 'done' && (ended += delta) > 900) results(event, run.result!)
  }
  looping = requestAnimationFrame(frame)
}

function results(event: EventId, { stars: won, line }: { stars: number; line: string }) {
  cancelAnimationFrame(looping)
  stopDriving()
  release()
  setScene('results')
  const firstBoss = event === 'boss' && won > 0 && !progress.seen.includes('nursery/end')
  const opened = record(progress, 'nursery', event, won)
  keepProgress(progress)
  if (opened) justOpened = openRooms(progress).at(-1)!.id
  const best = progress.stars['nursery/' + event] ?? 0, following = eventIds.find(id => !progress.stars['nursery/' + id])
  const onward = firstBoss ? 'Go on' : opened ? 'See the house' : following && won ? 'Next: ' + events[following].name : won ? 'House' : 'Try again'
  show(`<div class="column result"><h2>${won ? events[event].name : 'So close'}</h2>${stars(won)}<p>${line}</p>${best > won && won ? `<p class="soft">Your best here is ${best} stars.</p>` : ''}
    ${opened ? '<p><b>A door has opened upstairs: the Bedroom.</b></p>' : ''}${!won && helped(progress, 'nursery', event) && event === 'boss' ? `<p class="soft">Next time you may be grabbed ${rules.eased} times, for two stars at most.</p>` : ''}
    <button type="button" class="go" id="on">${onward}</button><div class="row">${won ? '<button type="button" class="plain" id="again">Again</button>' : ''}<button type="button" class="plain" id="card">Nursery</button></div></div>`, true)
  on('#on', () => firstBoss ? (justOpened ??= 'bedroom', comic('nursery/end', house)) : opened ? house() : !won ? play(event) : following ? begin(following) : house())
  on('#again', () => play(event))
  on('#card', nurseryCard)
}

enableAudio(mix)
const straight = asked.get('event') as EventId | null
if (straight && eventIds.includes(straight)) void play(straight)
else house()
finishLoading()
