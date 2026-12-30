// The page behind campaign.html: the campaign in rough, with nine rooms and two trips out. It opens on last summer's final
// (opening-page.ts), then the house map, the comic as sketches, and a race, a task and a boss in every room. Stars are
// kept on this device and open the next door. No menu leads here.
// ?room= and a track's ID opens on that room's card, and ?all=1 opens every door, and ?event=race, task or boss with it goes straight to one. ?demo=1 has the game drive it and ?demo=careless has it driven without looking.
// With ?demo, ?skip=60 starts a minute in. ?fps=1 shows how many pictures a second this device draws, and ?fresh=1 forgets the stars on this device first.
import '../style.css'
import '../garage/garage-ui.css'
import './campaign.css'
import bedroomPicture from '../assets/brand/room-bedroom.webp'
import nurseryPicture from '../assets/brand/room-nursery.webp'
import kitchenPicture from '../assets/brand/kitchen.webp'
import livingPicture from '../assets/brand/living.webp'
import roomsPicture from '../assets/brand/rooms.webp'
import beachPicture from '../assets/brand/room-beach.webp'
import supermarketPicture from '../assets/brand/supermarket.webp'
import gardenPicture from '../assets/garden/garden-card.webp'
import { captions } from './captions.ts'
import { countdownAudio, driveAudio, enableAudio, setMap, setScene, stopDriving } from '../audio.ts'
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
import { bossFaced, eventIds, helped, helpAfter, hourNow, keepProgress, nothingYet, openRooms, record, rooms, savedProgress, starsIn, starsToOpen, ticketsFound, tripOpen, trips } from './house.ts'
import type { EventId, Room } from './house.ts'
import { campaignEvent, collecting, rules } from './events.ts'
import type { BuiltRoom, CampaignEvent } from './events.ts'
import { crew } from './more-strips.ts'
import { leaning, roomView } from './room-view.ts'
import type { HostedRoom } from './room-view.ts'
import { thingView } from './thing-view.ts'
import { drivingHands } from './hands.ts'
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
const lives = 'You can be caught twice.'
const events: Record<BuiltRoom, Record<EventId, Words>> = {
  bedroom: {
    race: { name: 'Off the shelf', what: raceWords('bedroom'), tip: 'Beat Button. Ace is quicker still.' },
    task: { name: 'Snake on the loose', what: 'Ace has let the snake out. Catch it up and tap its tail three times, and watch out, because it strikes back. Then lead it home to its tank. You can be bitten twice.', tip: 'Catch its tail!' },
    boss: { name: 'The sleeping giant', what: `${rules.laps} laps without waking them. Bumps are loud, and so is speed on the bed. On the last lap the alarm goes off: get to the phone and stop it.`, tip: 'Quiet! Slow down on the bed.' },
  },
  nursery: {
    race: { name: 'Wake-up call', what: raceWords('nursery'), tip: 'Beat Wobble. Ace is quicker still.' },
    task: { name: 'Bubble trouble', what: `Pop ${rules.bubbles.stars[0]} bubbles in ${rules.bubbles.clock} seconds. There are ${rules.bubbles.count} round the lap, and each one gives you some boost.`, tip: 'Drive through the bubbles!' },
    boss: { name: 'Nap time', what: `The baby is awake and wants a toy car. Get through ${rules.laps} laps with no more than ${rules.baby.grabs} grabs. The moon button sends it to sleep for a while.`, tip: 'Keep to the far side of the crib.' },
  },
  bathroom: {
    race: { name: 'Slippery when wet', what: raceWords('bathroom'), tip: 'Beat Socks. Ace is quicker still.' },
    task: { name: 'Dry run', what: 'Two laps without getting wet. Go round the puddles, the running tap, the shower and the bath. Three splashes at most.', tip: 'Stay dry!' },
    boss: { name: 'The big wave', what: `The shower is on, and a wave is coming round the room behind you. Get past the plughole in the basin on your second lap. ${lives}`, tip: 'Go! Don’t stop!' },
  },
  desk: {
    race: { name: 'Rush job', what: raceWords('desk'), tip: 'Beat Scuff. Ace is quicker still.' },
    task: { name: 'Paper round', what: `Save ${rules.photos.count} photos of last summer’s final. The shredder takes one every ${rules.photos.lost!.every} seconds. Save ${rules.photos.stars[0]} or more.`, tip: 'Save the photos!' },
    boss: { name: 'The cat', what: 'Drive straight at the ball of yarn. When its ring turns red, swerve, and the cat gets the yarn instead of you. Do it three times and it’s tangled up.', tip: 'Aim for the yarn, then swerve.' },
  },
  games: {
    race: { name: 'Your move', what: raceWords('games'), tip: 'Beat Domino. Ace is quicker still.' },
    task: { name: 'House clearance', what: 'Knock down the 12 little houses and hotels in 40 seconds. You need five.', tip: 'Flatten the houses!' },
    boss: { name: 'Domino rally', what: `Giant dominoes are falling along the road behind you. Stay ahead of them for a lap and a half. ${lives}`, tip: 'Go! They’re falling!' },
  },
  living: {
    race: { name: 'Pride of place', what: raceWords('living'), tip: 'Beat Teacup. Ace is quicker still.' },
    task: { name: 'Channel hop', what: 'Drive over the button the screen asks for, blue or orange. There are ten pairs, and you need six right.', tip: 'Watch for the colour.' },
    boss: { name: 'The floor is lava', what: 'When somebody shouts, you have three seconds to stop on a cushion or get up off the floor. Two laps. You can be burnt twice.', tip: 'Listen for the shout.' },
  },
  kitchen: {
    race: { name: 'Out of the frying pan', what: raceWords('kitchen'), tip: 'Beat Crumbs. Ace is quicker still.' },
    task: { name: 'Special delivery', what: 'One lap with an egg on board. Three hard knocks and it’s scrambled.', tip: 'Gently!' },
    boss: { name: 'Dinner rush', what: 'Two laps, three courses, and plates coming down all the way. Move out of the ring before one lands. You can be hit three times.', tip: 'Keep moving over.' },
  },
  garage: {
    race: { name: 'Under repair', what: raceWords('garage'), tip: 'Beat Dusty. Ace is quicker still.' },
    task: { name: 'Treadmill test', what: 'Stay on the belt for 45 seconds while it speeds up. Fifteen earns a star. Save your boost for the end.', tip: 'Stay in the middle of the belt.' },
    boss: { name: 'The robot vacuum', what: `It’s after you. With it close behind, drive over the blue pedal and the pressure washer will soak it. Twice should do. You can be caught three times.`, tip: 'Lead it to the washer.' },
  },
  garden: {
    race: { name: 'The final, again', what: raceWords('garden'), tip: 'Beat Sprout. Ace is quicker still.' },
    task: { name: 'Bee line', what: 'One lap with the bees behind you all the way. Slow down and they sting. You can be stung twice.', tip: 'Don’t slow down!' },
    boss: { name: 'The mower', what: 'The finale. Outrun it down the stripes, find Nine, and get everyone home.', tip: 'Tow Nine to safety!' },
  },
  supermarket: {
    race: { name: 'Express lane', what: raceWords('supermarket'), tip: 'Beat Trundle. Ace is quicker still.' },
    task: { name: 'Shopping list', what: `Pick up ${rules.shopping.stars[0]} of the ${rules.shopping.count} things on the list in ${rules.shopping.clock} seconds.`, tip: 'Pick up the shopping!' },
    boss: { name: 'The runaway trolley', what: `It has one bad wheel and no brakes, and it throws tins. Stay ahead for a lap and a half. You can be caught three times.`, tip: 'Go! Mind the tins!' },
  },
  beach: {
    race: { name: 'Wish you were here', what: raceWords('beach'), tip: 'Beat Sandy. Ace is quicker still.' },
    task: { name: 'Shell trail', what: `Follow the shells before your time runs out. Each one gives you ${rules.shells.each} more seconds. Reach ${rules.shells.stars[0]} of ${rules.shells.count}.`, tip: 'Follow the shells!' },
    boss: { name: 'The tide', what: 'When the big wave comes, be on a mound or up on high ground. Two laps. You can be washed off three times.', tip: 'Watch the sea.' },
  },
}
const caughtOnce = 'you can be caught once more'
const easier: Record<BuiltRoom, string> = { bedroom: 'everything is a little quieter', nursery: rules.baby.eased + ' grabs are allowed', bathroom: 'the wave is slower and ' + caughtOnce, desk: caughtOnce, games: 'the dominoes are slower and ' + caughtOnce,
  living: 'you can be burnt once more', kitchen: 'you can be hit once more', garage: 'the vacuum is slower and ' + caughtOnce, garden: 'the mower is slower and ' + caughtOnce, supermarket: 'the trolley is slower and ' + caughtOnce, beach: 'you can be washed off once more' }
const chapters: Record<BuiltRoom, string> = { bedroom: 'Do not disturb', nursery: 'Rise and shine', bathroom: 'High tide', desk: 'Paper trail', games: 'Instant replay', living: 'Pride of place', kitchen: 'Too many cooks', garage: 'Under repair', garden: 'The long grass', supermarket: 'Something for the weekend', beach: 'Wish you were here' }
const everywhere = [...rooms, ...trips], placed = (id: CourseId) => everywhere.find(room => room.id === id)!
/** For testing: every door open, whatever has been won. */
const allKey = 'rally-campaign-all'
let allOpen = false
try { if (asked.get('all') === '1') localStorage.setItem(allKey, '1'); allOpen = localStorage.getItem(allKey) === '1' } catch { allOpen = asked.get('all') === '1' }
const isOpen = (id: CourseId) => allOpen || (trips.some(trip => trip.id === id) ? tripOpen(progress, id) : openRooms(progress).some(room => room.id === id))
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

const pictures: Partial<Record<CourseId, string>> = {
  nursery: `url(${nurseryPicture})`, bedroom: `url(${bedroomPicture})`, kitchen: `url(${kitchenPicture})`, living: `url(${livingPicture})`, garden: `url(${gardenPicture})`, supermarket: `url(${supermarketPicture})`, beach: `url(${beachPicture})`,
  desk: `url(${roomsPicture}) 0 12% / 200% auto`, games: `url(${roomsPicture}) 100% 12% / 200% auto`, garage: `url(${roomsPicture}) 0 88% / 200% auto`, bathroom: `url(${roomsPicture}) 100% 88% / 200% auto`,
}
let justOpened: CourseId | undefined
function house() {
  stop()
  setScene('menu')
  const open = new Set(everywhere.filter(({ id }) => isOpen(id)).map(room => room.id)), found = ticketsFound(progress), hour = hourNow(progress), turn = hour % 12 * 30
  const tile = (room: Room) => `<button type="button" data-room="${room.id}" class="${open.has(room.id) ? 'open' : ''} ${room.id === justOpened ? 'just-opened' : ''}" aria-label="${room.name}, ${open.has(room.id) ? 'open, ' + starsIn(progress, room.id) + ' stars' : 'locked'}">
      <span class="picture"></span><span class="label"><span>${room.name}</span>${open.has(room.id) ? `<span>${starsIn(progress, room.id)} / 9 ★</span>` : '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'}</span></button>`
  show(`<div class="column"><div class="house-top"><div><h2>Find Nine</h2><p class="soft">The wild patch is cut at four.</p></div>
    <div class="hall-clock"><span><b>${hourText(hour)}</b><br><span class="soft">Saturday</span></span><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#fff8eb" stroke="#8a5a34" stroke-width="4"/><path d="M24 24V9" stroke="#14181f" stroke-width="2.500"/><path d="M24 24V13" stroke="#14181f" stroke-width="4" transform="rotate(${turn} 24 24)"/><circle cx="24" cy="24" r="2.500" fill="#c9302c"/><path d="M34 41l3 5" stroke="#c9302c" stroke-width="0"/></svg></div></div>
    <div><div class="roof"></div><div class="house">${rooms.map(tile).join('')}</div><h3>Trips out</h3><div class="house trips">${trips.map(tile).join('')}</div></div>
    <p class="soft">${open.has('supermarket') ? 'The shopping bag in the Kitchen is open.' : 'Beat the dinner rush in the Kitchen to find a way to the Supermarket.'} Holiday ticket: ${found} of ${rooms.length} pieces. There is one in every room of the house${open.has('beach') ? '.' : ', and the whole ticket opens the Beach once the story is over.'}</p>
    <div class="row"><button type="button" class="plain" id="opening">Opening again</button><button type="button" class="plain" id="all">${allOpen ? 'Shut the doors again' : 'Testing: open every door'}</button></div><p class="soft">A rough test of the whole campaign.</p></div>`)
  on('#opening', () => { location.href = './campaign.html?opening=1' })
  on('#all', () => { allOpen = !allOpen; try { if (allOpen) localStorage.setItem(allKey, '1'); else localStorage.removeItem(allKey) } catch { /* Lasts until the page is left. */ } house() })
  for (const button of screen.querySelectorAll<HTMLElement>('[data-room]')) {
    const room = everywhere.find(({ id }) => id === button.dataset.room)!, picture = button.querySelector<HTMLElement>('.picture')!
    const position = pictures[room.id]!
    if (position.includes(' ')) picture.style.background = position
    else picture.style.backgroundImage = position
    button.addEventListener('click', () => enter(room, open.has(room.id)))
  }
  justOpened = undefined
}
function enter(room: Room, open: boolean) {
  if (open) return into(room.id)
  const before = rooms[rooms.indexOf(room) - 1], trip = trips.includes(room)
  show(`<div class="column"><h2>${room.name}, ${hourText(room.hour)}</h2><p>${trip ? room.id === 'supermarket' ? 'There is a shopping list and an open bag in the Kitchen. Beat the dinner rush to climb in.' : `A holiday ticket has been torn into ${rooms.length} pieces, and you have ${ticketsFound(progress)}. Find one in every room, and finish the story.` : `This door is shut. Win stars in the ${openRooms(progress).at(-1)!.name}${before && !openRooms(progress).includes(before) ? ' and the rooms after it' : ''} to get this far.`}</p>
    <p>Rival: ${room.rival}<br>Boss: ${room.boss}</p><div class="row"><button type="button" class="go" id="back">Back to the house</button></div></div>`)
  on('#back', house)
}
/** To a room that can be played: here if this page has not drawn another one, or by way of a new page. */
function into(id: BuiltRoom) {
  if (here && here !== id) { location.href = './campaign.html?room=' + id; return }
  here = id
  comic(`${id}/open`, card)
}
function card() {
  const id = here!, room = placed(id), trip = trips.includes(room), after = trip ? undefined : rooms[rooms.indexOf(room) + 1], shut = after && !openRooms(progress).includes(after), piece = progress.seen.includes('ticket/' + id)
  stop()
  setScene('menu')
  void stage()                                    // The room downloads while the card is read.
  show(`<div class="column"><div class="house-top"><div><h2>${room.name}</h2><p class="soft">${hourText(room.hour)} · ${chapters[id]}</p></div><b>${starsIn(progress, id)} / 9 ★</b></div>
    <div class="room-events">${eventIds.map(event => { const { name, what } = events[id][event]; return `<button type="button" data-event="${event}"><span class="kind">${kinds[event]}</span>${stars(progress.stars[id + '/' + event] ?? 0)}<span class="name">${name}</span><span class="what">${what}${event === 'boss' && helped(progress, id, event) ? ` <b>You have lost ${helpAfter} times running, so ${easier[id]} for now, for two stars at most.</b>` : ''}</span></button>` }).join('')}</div>
    <div class="row"><button type="button" class="plain" id="back">House</button><button type="button" class="plain" id="story">Story again</button></div>
    <p class="soft">${trip ? '' : piece ? 'You have found this room’s piece of the holiday ticket. ' : 'A piece of a holiday ticket is hidden at the edge of the road here. '}${!after ? '' : shut ? bossFaced(progress, id) || starsIn(progress, id) < starsToOpen ? `Three stars for each room so far open the ${after.name} door, once you have faced the boss.` : `You have the stars. Face the boss, win or lose, to open the ${after.name} door.` : `The ${after.name} door is open.`}</p></div>`)
  for (const button of screen.querySelectorAll<HTMLElement>('[data-event]')) button.addEventListener('click', () => begin(button.dataset.event as EventId))
  on('#back', house)
  on('#story', () => comic(`${id}/open`, card, true))
}
/** A strip of the comic, once, unless it is asked for `again`. A tap brings the next panel, and after the last one goes on. */
function comic(id: StripId, then: () => void, again = false) {
  if (!again && progress.seen.includes(id)) return then()
  if (here) void stage()
  const panels = strip(id, hex(savedCar().tint)), words = captions[id]
  show(`<div class="column telling"><div class="comic"><svg viewBox="0 0 320 200" role="img"></svg></div><p class="told" aria-live="polite"></p><div class="dots" aria-hidden="true">${panels.map(() => '<i></i>').join('')}</div><div class="row"><button type="button" class="plain" id="skip">Skip</button><button type="button" class="go" id="next">Next</button></div><p class="soft">Placeholder sketches.</p></div>`)
  const picture = find<SVGElement>('.comic svg'), dots = [...screen.querySelectorAll('.dots i')]
  let at = -1
  const done = () => {
    if (!progress.seen.includes(id)) { progress.seen.push(id); keepProgress(progress) }
    then()
  }
  // Whoever is reading turns the page.
  const next = () => {
    if (++at >= panels.length) return done()
    picture.innerHTML = panels[at].art
    picture.setAttribute('aria-label', panels[at].alt)
    picture.classList.remove('shown')
    void picture.getBoundingClientRect()
    picture.classList.add('shown')
    write(find('.told'), words[at] ?? '')
    dots.forEach((dot, i) => dot.classList.toggle('on', i <= at))
    write(find('#next'), at < panels.length - 1 ? 'Next' : 'Go')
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
const shade = (colour: string) => parseInt(colour.slice(1), 16)
const rivals: Record<BuiltRoom, [string, string]> = { bedroom: ['hyper', crew.button], nursery: ['speedster', crew.wobble], bathroom: ['rally', crew.socks], desk: ['muscle', crew.scuff], games: ['widebody', crew.domino], living: ['speedster', crew.teacup],
  kitchen: ['endurance', crew.crumbs], garage: ['truck', crew.dusty], garden: ['rally', crew.sprout], supermarket: ['endurance', crew.trundle], beach: ['speedster', crew.sandy] }
const rivalCars = (nine = false) => [nine ? model('classic', 0xc8202a) : model(rivals[here!][0], shade(rivals[here!][1])), model('dome', 0xe0a326), model('truck', 0x8f98a8)]
let playing: CampaignEvent | undefined
async function build() {
  const chosen = [savedCar(), ...rivalCars()]
  if (here !== 'bedroom' && here !== 'nursery') {
    const view = await roomView(canvas, here as HostedRoom, chosen)
    carMenu(savedCar(), car => { view.setCar(0, car); return Promise.resolve() })
    return { hosted: view, world: view.world, care: pictureCare(canvas, view.app.graphicsDevice), drawPickups: pickupView(view.app, 1 / nursery.track.unitsPerMetre, here === 'supermarket' || here === 'desk' ? 'bubble' : 'star'), drawThings: thingView(view.app, 1 / nursery.track.unitsPerMetre) }
  }
  const quiet = campaignEvent(here!, 'task')
  // The renderer keeps hold of its world and hazards, so these stand for whichever try is on. `tell` gives them the hazards of a step
  // and the one before, and how far to be between the two.
  if (here === 'nursery') {
    const { nurseryRenderer } = await import('../nursery/nursery-render.ts'), world = garageWorld(nursery.track)
    const hazards = { clock: { ...quiet.hazards!.nursery!.clock }, baby: () => (playing ?? quiet).hazards!.nursery!.baby() }
    const { draw, setCar, app } = await nurseryRenderer(canvas, chosen, { world, hazards })
    let was = 0
    return finishBuild(app, setCar, 'bubble', { world, draw, note: (game: CampaignEvent) => { was = game.hazards!.nursery!.clock.time },
      tell(game: CampaignEvent, part: number) { const { clock } = game.hazards!.nursery!; Object.assign(hazards.clock, clock, { time: was + (clock.time - was) * part }) } })
  }
  const { bedroomRenderer } = await import('../bedroom/bedroom-render.ts'), world = garageWorld(bedroom.track), hazards = bedroomHazards(bedroom.hazards, 1, world)
  const { draw, setCar, app } = await bedroomRenderer(canvas, chosen, { world, hazards })
  let was = packBedroom(quiet.hazards!.bedroom!.clock)
  return finishBuild(app, setCar, 'star', { world, draw, note: (game: CampaignEvent) => { was = packBedroom(game.hazards!.bedroom!.clock) },
    tell(game: CampaignEvent, part: number) { hazards.show(bedroomBetween(was, packBedroom(game.hazards!.bedroom!.clock), part, bedroom.hazards.dust.length)) } })
}
function finishBuild<T extends object>(app: Parameters<typeof pickupView>[0], setCar: (i: number, car: ReturnType<typeof savedCar>) => Promise<void>, kind: 'bubble' | 'star', more: T) {
  carMenu(savedCar(), car => setCar(0, car))
  return { ...more, hosted: undefined, drawThings: thingView(app, 1 / nursery.track.unitsPerMetre), care: pictureCare(canvas, app.graphicsDevice), drawPickups: pickupView(app, 1 / nursery.track.unitsPerMetre, kind) }
}
let built: ReturnType<typeof build> | undefined
const stage = () => built ??= build().catch(error => { built = undefined; throw error })
stage.failed = (error: unknown) => { console.error(error); show('<div class="column result"><h2>The room didn’t load</h2><p>Check your connection and try again.</p><button type="button" class="go" id="retry">Try again</button></div>'); on('#retry', card) }

// ---------------------------------------------------------------- playing an event
const actions = new Map<string, DigitalControl>([['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'], ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ShiftLeft', 'boost'], ['ArrowDown', 'brake'], ['KeyS', 'brake']])
const keys = new Set<string>(), hands = drivingHands(shell)
const release = () => { keys.clear(); hands.clear() }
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
const pause = pauseSheet(shell, hands)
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
  // The finale's first part is the run down the stripes, on a page of its own (long-grass-page.ts), which comes back here for the rest.
  if (event === 'boss' && here === 'garden') return comic('garden/boss', () => { location.href = './long-grass.html?finale=1' })
  if (event === 'boss') return comic(`${here!}/boss`, () => play(event))
  play(event)
}
async function play(event: EventId) {
  stop()
  const room = here!, words = events[room][event], others = rivalCars(room === 'garden' && event === 'boss')
  show('<div class="column result"><h2>' + words.name + '</h2><p class="soft">Getting the ' + placed(room).name + ' ready…</p></div>')
  const mine = Symbol(event)
  waiting = mine
  let ready: Awaited<ReturnType<typeof build>>
  try { ready = await stage() } catch (error) { return stage.failed(error) }
  if (waiting !== mine || playing) return
  const { world, drawPickups, drawThings, care, hosted } = ready, help = helped(progress, room, event)
  const game = playing = campaignEvent(room, event, { seed: 1 + Math.floor(Math.random() * 1e6), help, ticket: !progress.seen.includes('ticket/' + room) }), { run, me } = game
  const collect = event === 'task' ? collecting(room) : undefined, note = (each: CampaignEvent) => ready.hosted ? ready.hosted.note(each) : ready.note(each)
  others.forEach((car, i) => hosted?.setCar(i + 1, car))
  hosted?.begin(game)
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
  const lean = leaning(), follow = officeFollower(), view = { x: me.car.x, y: me.car.y, z: me.car.z }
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
    hands.apply(controls, me.car)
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
      const from = was[slot], pose = { ...car, ride: game.hazards?.nursery?.carried(car) }
      if (!from || Math.hypot(car.x - from.x, car.y - from.y) > 20) return pose
      const turn = Math.atan2(Math.sin(car.heading - from.heading), Math.cos(car.heading - from.heading))
      return { ...pose, x: from.x + (car.x - from.x) * part, y: from.y + (car.y - from.y) * part, z: from.z + (car.z - from.z) * part, heading: from.heading + turn * part }
    })
    // Nine on the tow rope, and Ace behind.
    game.rule?.extras?.().forEach((spot, i) => { if (spot && poses[0]) poses[i] = { ...poses[0], ...spot, lift: 0, pitch: 0, roll: 0, phase: 'surface', wreck: undefined, ride: undefined } })
    drawThings([...game.rule?.things?.() ?? [], ...game.piece && !run.found ? [{ kind: 'ticket' as const, ...game.piece, heading: 0 }] : []], game.rule?.marks?.() ?? [], now / 1000)
    drawPickups(game.pickups, now / 1000, run.alarm === 'ringing' && run.phase === 'running' ? bedroom.hazards.phone : undefined)
    if (ready.hosted) ready.hosted.draw(game, poses, part, delta, me.recovery, game.rule?.threat?.())
    else {
      follow(view, poses[0]!, delta, first || me.recovery !== recoveries)
      ready.tell(game, part)
      // Ahead to what is being chased, or back to what is chasing.
      const [x, y] = lean(poses[0]!, game.rule?.threat?.(), delta)
      ready.draw({ ...view, x: view.x + x, y: view.y + y }, poses as Parameters<typeof ready.draw>[1], game.props, { mine: 0, snake: game.rule?.snake?.() })
    }
    first = false
    recoveries = me.recovery
    care(took)
    // The next thing to collect is on the map as well: it is often still out of the picture.
    showPlace([...cars.map(car => car ?? nowhere), game.next() ?? nowhere], 0)
    driveAudio(world, me.car, savedCar().engine, controls, delta, game.rivals.flatMap(({ slot }) => cars[slot] ? [{ slot, car: cars[slot], engine: others[slot - 1].engine }] : []),
      heard.flatMap(([slot, material, speed]) => cars[slot] ? [{ material, speed, x: cars[slot].x, y: cars[slot].y }] : []))

    for (const moment of run.moments.splice(0)) {
      if (moment === 'beep' || moment === 'go') countdownAudio(moment === 'go')
      if (moment === 'take') { blip(620, 1240, .12); if (collect && run.taken === collect.stars[0]) { told = 'That’s enough! Get the rest for more stars.'; toldFor = 3 } }
      if (moment === 'grab') {
        blip(300, 90, .4)
        if (game.boss === 'baby') { const left = run.allowed - run.grabs; told = left > 0 ? 'Got you! ' + left + (left === 1 ? ' grab' : ' grabs') + ' left.' : left === 0 ? 'Last chance. Not one more!' : ''; toldFor = 2.5 }
      }
      if (moment === 'good') { blip(520, 1040, .16); blip(780, 1560, .22) }
      if (moment === 'warn') blip(880, 880, .1)
      if (moment === 'bang') blip(190, 60, .16)
      if (moment === 'ticket') {
        blip(660, 1980, .35)
        progress.seen.push('ticket/' + room)
        keepProgress(progress)
        told = `A piece of a holiday ticket! ${ticketsFound(progress)} of ${rooms.length}.`
        toldFor = 3
      }
      if (moment === 'stir') { blip(160, 120, .5); told = 'They’re stirring…'; toldFor = 2 }
      if (moment === 'alarm') { told = 'The alarm! Get to the phone by the pillow!'; toldFor = 4 }
      if (moment === 'snooze') { blip(520, 260, .3); told = 'Snoozed. Now tiptoe out.'; toldFor = 3 }
      if (moment === 'lap' && run.phase === 'running' && (event === 'race' || !game.rule && event === 'boss')) { told = 'Last lap!'; toldFor = 2 }
    }
    if (run.said) { told = run.said.text; toldFor = run.said.seconds; run.said = undefined }
    if (run.alarm === 'ringing' && run.phase === 'running' && now - beeped > 420) { beeped = now; blip(1760, 1760, .12) }
    hands.meter(me.car.charge)
    const lap = 'Lap ' + Math.min(rules.laps, me.laps + 1) + ' of ' + rules.laps
    write(find('#lap-number'), event === 'race' ? lap + ' · ' + nextRow(game.position()) : collect ? run.taken + ' of ' + collect.stars[0] + ' ' + collect.what + 's' : game.rule ? game.rule.hud()
      : game.boss === 'sleeper' ? lap : lap + ' · ' + Math.max(0, run.allowed - run.grabs) + ' grabs left')
    if (game.boss === 'sleeper') noiseBar.style.setProperty('--noise', String(Math.round(run.noise * 100)))
    write(find('#lap-time'), clock(game.rule?.clock?.() ?? (collect && !collect.lost ? run.clock : run.time)))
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
  const room = here!, own = placed(room), ending = `${room}/end` as const, firstBoss = event === 'boss' && won > 0 && !progress.seen.includes(ending)
  const bag = room === 'kitchen' && event === 'boss' && won > 0 && !progress.stars['kitchen/boss']
  const opened = record(progress, room, event, won), door = openRooms(progress).at(-1)!
  keepProgress(progress)
  if (opened) justOpened = door.id
  const best = progress.stars[room + '/' + event] ?? 0, following = eventIds.find(id => !progress.stars[room + '/' + id])
  const onward = firstBoss ? 'Go on' : opened ? 'See the house' : following && won ? 'Next: ' + events[room][following].name : won ? 'House' : 'Try again'
  show(`<div class="column result"><h2>${won ? events[room][event].name : 'So close'}</h2>${stars(won)}<p>${line}</p>${best > won && won ? `<p class="soft">Your best here is ${best} stars.</p>` : ''}
    ${opened ? `<p><b>A door has opened: the ${door.name}.</b></p>` : ''}${bag ? '<p>There’s an open shopping bag by the door, too. The Supermarket is on the map.</p>' : ''}${!won && helped(progress, room, event) && event === 'boss' ? `<p class="soft">From now on ${easier[room]}, for two stars at most.</p>` : ''}
    <button type="button" class="go" id="on">${onward}</button><div class="row">${won || opened ? '<button type="button" class="plain" id="again">Again</button>' : ''}<button type="button" class="plain" id="card">${own.name}</button></div></div>`, true)
  on('#on', () => firstBoss ? comic(ending, () => room === 'garden' ? comic('ending', () => comic('loft', house)) : house()) : opened ? house() : !won ? play(event) : following ? begin(following) : house())
  on('#again', () => play(event))
  on('#card', card)
}

/** Last summer's final. It has a page to itself: the Garden is a room like any other, and a phone should hold only one. */
async function lastSummer() {
  show('<div class="column result old"><p>One year ago</p><h2 class="big">Last summer</h2><p class="soft">Getting the Garden ready…</p></div>')
  const onward = () => { nowPlaying(); location.href = './campaign.html?from=opening' }
  try {
    const { playOpening } = await import('./opening-page.ts')
    let playing: Awaited<ReturnType<typeof playOpening>> | undefined
    const recover = find('#solo-recover').cloneNode(true) as HTMLElement
    find('#solo-recover').replaceWith(recover)
    recover.addEventListener('click', () => playing?.recover())
    addEventListener('keydown', event => { if (screen.hidden && actions.has(event.code)) { event.preventDefault(); if (!event.repeat) keys.add(event.code) } })
    playing = await playOpening({ canvas, keys, actions, hands }, () => {
      nowPlaying('opening')
      pause.during({ leave: () => playing ? playing.stop() : onward(), again: () => { location.href = './campaign.html?opening=2' } }, 'Skip the opening')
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
  on('#retry', () => { location.href = event ? `./campaign.html?room=${room}&event=${event}` : './campaign.html?opening=2' })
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
else if (first && everywhere.some(({ id }) => id === first) || straight) {
  here = everywhere.find(({ id }) => id === first)?.id ?? 'bedroom'
  if (straight && eventIds.includes(straight)) void play(straight)
  else comic(`${here}/open`, card)
} else if (asked.get('opening') === '2') void lastSummer()
else if (asked.get('opening') === '1') comic('prologue', lastSummer, true)
else if (asked.get('from') === 'opening') comic('opening', house, true)
else if (!progress.seen.includes('opening')) comic('prologue', lastSummer)
else house()
finishLoading()
