// The page behind campaign.html: the campaign in rough, with two rooms of nine to play. It opens on last summer's final
// (opening-page.ts), then the house map, the comic as sketches, and a race, a task and a boss in the Bedroom and the Nursery. Stars are
// kept on this device and open the next door. No menu leads here.
// ?room=bedroom or nursery opens on that room's card, and ?event=race, task or boss with it goes straight to one. ?demo=1 has the game drive it and ?demo=careless has it driven without looking.
// With ?demo, ?skip=60 starts a minute in. ?fps=1 shows how many pictures a second this device draws, and ?fresh=1 forgets the stars on this device first.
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
import { bedroom } from '../bedroom/bedroom-course.ts'
import { bedroomBetween, packBedroom } from '../bedroom/bedroom-motion.ts'
import { bedroomHazards } from '../bedroom/hazards.ts'
import { nursery } from '../nursery/nursery-course.ts'
import { officeFollower } from '../office/office-camera.ts'
import { mix } from '../profile.ts'
import type { CourseId } from '../route.ts'
import { cutOff, nowPlaying, pauseSheet, pictureCare } from './care.ts'
import { bossFaced, eventIds, helped, helpAfter, hourNow, keepProgress, nothingYet, openRooms, record, rooms, savedProgress, starsIn, starsToOpen } from './house.ts'
import type { EventId, Room } from './house.ts'
import { campaignEvent, rules } from './events.ts'
import type { BuiltRoom, CampaignEvent } from './events.ts'
import { pickupView } from './pickup-view.ts'
import { campaignPilot } from './pilot.ts'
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

/** What each event is called and what it asks, on its room's card. */
type Words = { name: string; what: string; tip: string }
const kinds: Record<EventId, string> = { race: 'Race', task: 'Task', boss: 'Boss' }
const raceWords = (room: BuiltRoom) => { const [{ name }] = rules.rivals[room]; return `${rules.laps} laps against ${name}, Ace and Pip. One star for finishing, one for beating ${name}, one for beating Ace.` }
const events: Record<BuiltRoom, Record<EventId, Words>> = {
  bedroom: {
    race: { name: 'Off the shelf', what: raceWords('bedroom'), tip: 'Beat Button. Ace is quicker still.' },
    task: { name: 'Glow run', what: `Follow the glow stars before your time runs out. Each one gives you ${rules.glow.each} more seconds and some boost. Reach ${rules.glow.stars[0]} of ${rules.glow.count}.`, tip: 'Follow the glow stars!' },
    boss: { name: 'The sleeping giant', what: `${rules.laps} laps without waking them. Bumps are loud, and so is speed on the bed. On the last lap the alarm goes off: get to the phone and stop it.`, tip: 'Quiet! Slow down on the bed.' },
  },
  nursery: {
    race: { name: 'Wake-up call', what: raceWords('nursery'), tip: 'Beat Wobble. Ace is quicker still.' },
    task: { name: 'Bubble trouble', what: `Pop ${rules.bubbles.stars[0]} bubbles in ${rules.bubbles.clock} seconds. There are ${rules.bubbles.count} round the lap, and each one gives you some boost.`, tip: 'Drive through the bubbles!' },
    boss: { name: 'Nap time', what: `The baby is awake and wants a toy car. Get through ${rules.laps} laps with no more than ${rules.baby.grabs} grabs. The moon button sends it to sleep for a while.`, tip: 'Keep to the far side of the crib.' },
  },
}
const easier: Record<BuiltRoom, string> = { bedroom: 'everything is a little quieter', nursery: rules.baby.eased + ' grabs are allowed' }
const chapters: Record<BuiltRoom, string> = { bedroom: 'Do not disturb', nursery: 'Rise and shine' }
/** The room this page is for. Another one is another page, so that a phone never holds two rooms at once. */
let here: BuiltRoom | undefined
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
    <div class="row"><button type="button" class="plain" id="opening">Play the opening again</button></div><p class="soft">A rough test of the campaign. The Bedroom and the Nursery can be played.</p></div>`)
  on('#opening', () => { location.href = './campaign.html?opening=1' })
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
  if (room.built && open) return into(room.id as BuiltRoom)
  const before = rooms[rooms.indexOf(room) - 1]
  show(`<div class="column"><h2>${room.name}, ${hourText(room.hour)}</h2><p>${open ? 'The door is open. This room’s part of the campaign is still to be built.' : `This door is shut. Win stars in the ${openRooms(progress).at(-1)!.name}${before && !openRooms(progress).includes(before) ? ' and the rooms after it' : ''} to get this far.`}</p>
    <p>Rival: ${room.rival}<br>Boss: ${room.boss}</p><div class="row"><button type="button" class="go" id="back">Back to the house</button></div>${open ? `<a class="plain" href="./?track=${room.id}">Drive this room in Solo</a>` : ''}</div>`)
  on('#back', house)
}
/** To a room that can be played: here if this page has not drawn another one, or by way of a new page. */
function into(id: BuiltRoom) {
  if (here && here !== id) { location.href = './campaign.html?room=' + id; return }
  here = id
  comic(`${id}/open`, card)
}
function card() {
  const id = here!, room = rooms.find(room => room.id === id)!, after = rooms[rooms.indexOf(room) + 1], shut = !openRooms(progress).includes(after)
  stop()
  setScene('menu')
  void stage()                                    // The room downloads while the card is read.
  show(`<div class="column"><div class="house-top"><div><h2>${room.name}</h2><p class="soft">${hourText(room.hour)} · ${chapters[id]}</p></div><b>${starsIn(progress, id)} / 9 ★</b></div>
    <div class="room-events">${eventIds.map(event => { const { name, what } = events[id][event]; return `<button type="button" data-event="${event}"><span class="kind">${kinds[event]}</span>${stars(progress.stars[id + '/' + event] ?? 0)}<span class="name">${name}</span><span class="what">${what}${event === 'boss' && helped(progress, id, event) ? ` <b>You have lost ${helpAfter} times running, so ${easier[id]} for now, for two stars at most.</b>` : ''}</span></button>` }).join('')}</div>
    <div class="row"><button type="button" class="plain" id="back">House</button><button type="button" class="plain" id="story">Story again</button></div>
    <p class="soft">${shut ? bossFaced(progress, id) || starsIn(progress, id) < starsToOpen ? `Three stars for each room so far open the ${after.name} door, once you have faced the boss.` : `You have the stars. Face the boss, win or lose, to open the ${after.name} door.` : `The ${after.name} door is open.`}</p></div>`)
  for (const button of screen.querySelectorAll<HTMLElement>('[data-event]')) button.addEventListener('click', () => begin(button.dataset.event as EventId))
  on('#back', house)
  on('#story', () => comic(`${id}/open`, card, true))
}
/** A strip of the comic, once, unless it is asked for `again`. A tap brings the next panel, and after the last one goes on. */
function comic(id: StripId, then: () => void, again = false) {
  if (!again && progress.seen.includes(id)) return then()
  if (here) void stage()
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
/** Each room's rival, Ace and Pip. Ace is a repaint of High Roller, as the plan suggests. */
const rivalCars = () => [here === 'bedroom' ? model('hyper', 0x5f8fd6) : model('speedster', 0x5fc3a4), model('dome', 0xe0a326), model('truck', 0x8f98a8)]
let playing: CampaignEvent | undefined
async function build() {
  const chosen = [savedCar(), ...rivalCars()], quiet = campaignEvent(here!, 'task')
  // The renderer keeps hold of its world and hazards, so these stand for whichever try is on. `tell` gives them the hazards of a step
  // and the one before, and how far to be between the two.
  if (here === 'nursery') {
    const { nurseryRenderer } = await import('../nursery/nursery-render.ts'), world = garageWorld(nursery.track)
    const hazards = { clock: { ...quiet.hazards.nursery!.clock }, baby: () => (playing ?? quiet).hazards.nursery!.baby() }
    const { draw, setCar, app } = await nurseryRenderer(canvas, chosen, { world, hazards })
    let was = 0
    return finishBuild(app, setCar, 'bubble', { world, draw, note: (game: CampaignEvent) => { was = game.hazards.nursery!.clock.time },
      tell(game: CampaignEvent, part: number) { const { clock } = game.hazards.nursery!; Object.assign(hazards.clock, clock, { time: was + (clock.time - was) * part }) } })
  }
  const { bedroomRenderer } = await import('../bedroom/bedroom-render.ts'), world = garageWorld(bedroom.track), hazards = bedroomHazards(bedroom.hazards, 1, world)
  const { draw, setCar, app } = await bedroomRenderer(canvas, chosen, { world, hazards })
  let was = packBedroom(quiet.hazards.bedroom!.clock)
  return finishBuild(app, setCar, 'star', { world, draw, note: (game: CampaignEvent) => { was = packBedroom(game.hazards.bedroom!.clock) },
    tell(game: CampaignEvent, part: number) { hazards.show(bedroomBetween(was, packBedroom(game.hazards.bedroom!.clock), part, bedroom.hazards.dust.length)) } })
}
function finishBuild<T extends object>(app: Parameters<typeof pickupView>[0], setCar: (i: number, car: ReturnType<typeof savedCar>) => Promise<void>, kind: 'bubble' | 'star', more: T) {
  carMenu(savedCar(), car => setCar(0, car))
  return { ...more, care: pictureCare(canvas, app.graphicsDevice), drawPickups: pickupView(app, 1 / nursery.track.unitsPerMetre, kind) }
}
let built: ReturnType<typeof build> | undefined
const stage = () => built ??= build().catch(error => { built = undefined; throw error })
stage.failed = (error: unknown) => { console.error(error); show('<div class="column result"><h2>The room didn’t load</h2><p>Check your connection and try again.</p><button type="button" class="go" id="retry">Try again</button></div>'); on('#retry', card) }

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
Object.assign(leave, { type: 'button', className: 'round', id: 'campaign-leave', title: 'Pause', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>' })
leave.setAttribute('aria-label', 'Pause')
leave.addEventListener('click', () => pause.open())
const pause = pauseSheet(shell)
find('.game-menu').prepend(leave)

/** How near the sleeping giant is to waking. */
const noiseBar = document.createElement('div')
noiseBar.id = 'noise-bar'
noiseBar.hidden = true
noiseBar.innerHTML = '<span>Noise</span><i></i>'
shell.append(noiseBar)

/** A soft blip for something collected, a low one for a grab. The rest of the sound is the game's own. */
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
const nowhere = { x: 1e5, y: 1e5 }
let looping = 0
function stop() {
  cancelAnimationFrame(looping)
  looping = 0
  playing = undefined
  waiting = undefined
  nowPlaying()
  pause.during()
  release()
  stopDriving()
}
function begin(event: EventId) {
  if (event === 'boss') return comic(`${here!}/boss`, () => play(event))
  play(event)
}
async function play(event: EventId) {
  stop()
  const room = here!, words = events[room][event], others = rivalCars()
  show('<div class="column result"><h2>' + words.name + '</h2><p class="soft">Getting the ' + rooms.find(({ id }) => id === room)!.name + ' ready…</p></div>')
  const mine = Symbol(event)
  waiting = mine
  let ready: Awaited<ReturnType<typeof build>>
  try { ready = await stage() } catch (error) { return stage.failed(error) }
  if (waiting !== mine || playing) return
  const { world, draw, drawPickups, note, tell, care } = ready, help = helped(progress, room, event)
  const game = playing = campaignEvent(room, event, { seed: 1 + Math.floor(Math.random() * 1e6), help }), { run, me } = game
  const drive = demo ? campaignPilot(game, { careless: demo === 'careless' }) : undefined
  nowPlaying(room + '/' + event)
  pause.during({ leave: card, again: () => void play(event) }, 'Leave this event')
  screen.hidden = true
  shell.classList.add('solo-active', 'in-event')
  find('.game-menu').hidden = false
  find<HTMLButtonElement>('#car-toggle').hidden = false
  write(find('#game-title h1'), words.name)
  const showPlace = courseMap(game.race.course.points, ['#ff9809', ...others.map(car => hex(car.tint)), '#b8ff6a'])
  setMap(room)
  setScene('race')
  // ?skip= has the game's driver get this many seconds in before anything is drawn.
  if (drive) for (let k = Number(asked.get('skip')) / fixedStep; k > 0 && run.phase !== 'done'; k--) game.step(drive())
  run.moments.length = 0

  noiseBar.hidden = game.boss !== 'sleeper'
  const follow = officeFollower(), view = { x: me.car.x, y: me.car.y, z: me.car.z }
  let was = game.cars().map(car => car && { ...car }), recoveries = me.recovery, first = true, carry = 0, last = performance.now(), told = words.tip, toldFor = 5, pictures = 0, since = last, rate = '', ended = 0, beeped = 0, quiet = false
  const nextRow = (at: number) => ['1st', '2nd', '3rd', '4th'][at - 1]
  function frame(now: number) {
    looping = requestAnimationFrame(frame)
    const took = now - last, delta = Math.min(50, took), menuOpen = !find('#car-menu').hidden
    last = now
    if (pause.on) { if (!quiet) { quiet = true; stopDriving() } return }
    quiet = false
    if (showRate && (pictures++, now - since >= 1000)) { rate = Math.round(pictures * 1000 / (now - since)) + ' fps'; pictures = 0; since = now }
    let controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    buttons.apply(controls, true)
    if (!menuOpen) carry += delta / 1000
    while (carry >= fixedStep && run.phase !== 'done') {
      // Only the last step's start is needed, to draw between it and its end.
      if (carry < fixedStep * 2) {
        was = game.cars().map(car => car && { ...car })
        note(game)
      }
      if (drive) controls = drive()
      game.step(controls)
      carry -= fixedStep
      toldFor -= fixedStep
    }
    if (run.phase === 'done') carry = 0
    const heard = run.heard.splice(0)
    const part = carry / fixedStep, cars = game.cars()
    const poses = cars.map((car, slot) => {
      if (!car) return
      const from = was[slot], pose = { ...car, ride: game.hazards.nursery?.carried(car) }
      if (!from || Math.hypot(car.x - from.x, car.y - from.y) > 20) return pose
      const turn = Math.atan2(Math.sin(car.heading - from.heading), Math.cos(car.heading - from.heading))
      return { ...pose, x: from.x + (car.x - from.x) * part, y: from.y + (car.y - from.y) * part, z: from.z + (car.z - from.z) * part, heading: from.heading + turn * part }
    })
    follow(view, poses[0]!, delta, first || me.recovery !== recoveries)
    first = false
    recoveries = me.recovery
    tell(game, part)
    drawPickups(game.pickups, now / 1000, run.alarm === 'ringing' && run.phase === 'running' ? bedroom.hazards.phone : undefined)
    draw(view, poses as Parameters<typeof draw>[1], game.props, { mine: 0 })
    care(took)
    // The next thing to collect is on the map as well: it is often still out of the picture.
    showPlace([...cars.map(car => car ?? nowhere), game.next() ?? nowhere], 0)
    driveAudio(world, me.car, savedCar().engine, controls, delta, game.rivals.flatMap(({ slot }) => cars[slot] ? [{ slot, car: cars[slot], engine: others[slot - 1].engine }] : []),
      heard.flatMap(([slot, material, speed]) => cars[slot] ? [{ material, speed, x: cars[slot].x, y: cars[slot].y }] : []))

    for (const moment of run.moments.splice(0)) {
      if (moment === 'beep' || moment === 'go') countdownAudio(moment === 'go')
      if (moment === 'take') { blip(620, 1240, .12); if (run.taken === game.task.stars[0]) { told = 'That’s enough! Get the rest for more stars.'; toldFor = 3 } }
      if (moment === 'grab') {
        blip(300, 90, .4)
        if (game.boss) { const left = run.allowed - run.grabs; told = left > 0 ? 'Got you! ' + left + (left === 1 ? ' grab' : ' grabs') + ' left.' : left === 0 ? 'Last chance. Not one more!' : ''; toldFor = 2.5 }
      }
      if (moment === 'stir') { blip(160, 120, .5); told = 'They’re stirring…'; toldFor = 2 }
      if (moment === 'alarm') { told = 'The alarm! Get to the phone by the pillow!'; toldFor = 4 }
      if (moment === 'snooze') { blip(520, 260, .3); told = 'Snoozed. Now tiptoe out.'; toldFor = 3 }
      if (moment === 'lap' && run.phase === 'running' && event !== 'task') { told = 'Last lap!'; toldFor = 2 }
    }
    if (run.alarm === 'ringing' && run.phase === 'running' && now - beeped > 420) { beeped = now; blip(1760, 1760, .12) }
    buttons.meter(me.car.charge)
    const lap = 'Lap ' + Math.min(rules.laps, me.laps + 1) + ' of ' + rules.laps
    write(find('#lap-number'), event === 'race' ? lap + ' · ' + nextRow(game.position()) : event === 'task' ? run.taken + ' of ' + game.task.stars[0] + (room === 'nursery' ? ' bubbles' : ' stars')
      : game.boss === 'sleeper' ? lap : lap + ' · ' + Math.max(0, run.allowed - run.grabs) + ' grabs left')
    if (game.boss === 'sleeper') noiseBar.style.setProperty('--noise', String(Math.round(run.noise * 100)))
    write(find('#lap-time'), clock(event === 'task' ? run.clock : run.time))
    write(find('#best-lap'), rate)
    const skipped = me.route.told.missed
    write(status, run.phase === 'countdown' ? String(Math.ceil(run.left)) + ' · ' + words.tip : skipped ? 'You skipped ' + skipped + ', so you’re back where you left the road.' : me.car.phase === 'crashed' ? 'Back on the road in a moment…' : toldFor > 0 ? told : '')
    // A breath to see how it ended, then the result.
    if (run.phase === 'done' && (ended += delta) > 900) results(event, run.result!)
  }
  looping = requestAnimationFrame(frame)
}

function results(event: EventId, { stars: won, line }: { stars: number; line: string }) {
  cancelAnimationFrame(looping)
  stopDriving()
  release()
  nowPlaying()
  pause.during()
  setScene('results')
  const room = here!, own = rooms.find(({ id }) => id === room)!, ending = `${room}/end` as const, firstBoss = event === 'boss' && won > 0 && !progress.seen.includes(ending)
  const opened = record(progress, room, event, won), door = openRooms(progress).at(-1)!
  keepProgress(progress)
  if (opened) justOpened = door.id
  const best = progress.stars[room + '/' + event] ?? 0, following = eventIds.find(id => !progress.stars[room + '/' + id])
  const onward = firstBoss ? 'Go on' : opened ? 'See the house' : following && won ? 'Next: ' + events[room][following].name : won ? 'House' : 'Try again'
  show(`<div class="column result"><h2>${won ? events[room][event].name : 'So close'}</h2>${stars(won)}<p>${line}</p>${best > won && won ? `<p class="soft">Your best here is ${best} stars.</p>` : ''}
    ${opened ? `<p><b>A door has opened: the ${door.name}.</b></p>` : ''}${!won && helped(progress, room, event) && event === 'boss' ? `<p class="soft">From now on ${easier[room]}, for two stars at most.</p>` : ''}
    <button type="button" class="go" id="on">${onward}</button><div class="row">${won || opened ? '<button type="button" class="plain" id="again">Again</button>' : ''}<button type="button" class="plain" id="card">${own.name}</button></div></div>`, true)
  on('#on', () => firstBoss ? comic(ending, house) : opened ? house() : !won ? play(event) : following ? begin(following) : house())
  on('#again', () => play(event))
  on('#card', card)
}

/** Last summer's final. It has a page to itself: the Garden is a room like any other, and a phone should hold only one. */
async function lastSummer() {
  show('<div class="column result"><h2>Last summer</h2><p class="soft">Getting the Garden ready…</p></div>')
  const onward = () => { nowPlaying(); location.href = './campaign.html?from=opening' }
  try {
    const { playOpening } = await import('./opening-page.ts')
    let playing: Awaited<ReturnType<typeof playOpening>> | undefined
    const recover = find('#solo-recover').cloneNode(true) as HTMLElement
    find('#solo-recover').replaceWith(recover)
    recover.addEventListener('click', () => playing?.recover())
    addEventListener('keydown', event => { if (screen.hidden && actions.has(event.code)) { event.preventDefault(); if (!event.repeat) keys.add(event.code) } })
    playing = await playOpening({ canvas, keys, actions, buttons }, () => {
      nowPlaying('opening')
      pause.during({ leave: () => playing ? playing.stop() : onward(), again: () => { location.href = './campaign.html?opening=1' } }, 'Skip the opening')
      screen.hidden = true
      shell.classList.add('solo-active', 'in-event')
      find('.game-menu').hidden = false
      find('#car-toggle').hidden = true
    }, onward, { paused: () => pause.on, showRate, demo: !!demo, skip: demo ? Number(asked.get('skip')) || 0 : 0 })
  } catch (error) {
    // The story goes on without it.
    console.error(error)
    comic('opening', house)
  }
}
/** The phone let go of the picture, or the page had to load again half way. Say so, and offer it again with less to draw. */
function interrupted(what: string) {
  const [room, event] = what.split('/') as [BuiltRoom, EventId | undefined]
  show('<div class="column result"><h2>That race was cut off</h2><p>The page had to start again part way through. Nothing you have won is lost. It will use a lighter picture this time.</p><button type="button" class="go" id="retry">Race again</button><button type="button" class="plain" id="home">' + (event ? 'House' : 'Skip the opening') + '</button></div>')
  // Always on a new page, which starts with all the memory there is.
  on('#retry', () => { location.href = event ? `./campaign.html?room=${room}&event=${event}` : './campaign.html?opening=1' })
  on('#home', () => { location.href = event ? './campaign.html' : './campaign.html?from=opening' })
}
addEventListener('graphicslost', () => {
  const what = cutOff()
  cancelAnimationFrame(looping)
  stopDriving()
  pause.during()
  interrupted(what ?? here + '/race')
})

enableAudio(mix)
const straight = asked.get('event') as EventId | null, first = asked.get('room')
const cut = cutOff()
if (cut) interrupted(cut)
else if (first === 'nursery' || first === 'bedroom' || straight) {
  here = first === 'nursery' ? 'nursery' : 'bedroom'
  if (straight && eventIds.includes(straight)) void play(straight)
  else comic(`${here}/open`, card)
} else if (asked.get('opening') === '1') void lastSummer()
else if (asked.get('from') === 'opening') comic('opening', house, true)
else if (!progress.seen.includes('opening')) {
  show('<div class="column result"><p class="soft">The Garden, one year ago</p><h2 class="big">Last summer</h2><p>The Ledge GP final. You are Nine, number 9, and nobody has beaten you yet.</p><button type="button" class="go" id="drive">Drive</button><button type="button" class="plain" id="later">Skip the opening</button></div>')
  on('#drive', lastSummer)
  on('#later', () => comic('opening', house))
} else house()
finishLoading()
