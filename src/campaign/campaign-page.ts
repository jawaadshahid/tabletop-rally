// The page behind campaign.html: the campaign in rough, with nine rooms and two trips out. It opens on last summer's final
// (opening-page.ts), then the house map, the comic as sketches, and a race, a task and a boss in every room. Stars are
// kept on this device: a race opens its room's task, a task its boss, and a boss beaten the next door. No menu leads here.
// ?all=1 opens every door and event. ?room= and a track's ID opens on that room's card if its door is open, and ?event=race, task or boss with it goes straight to one, open or not. ?demo=1 has the game drive it ?demo=careless has it driven without looking, and ?demo=onward has the finale driven without going back for Ace.
// ?tv=invaders or racer goes straight to that one of the games on the Games Room's television.
// With ?demo, ?skip=60 starts a minute in. ?fps=1 shows how many pictures a second this device draws, and ?fresh=1 forgets the stars on this device first.
import { vacuumSound } from './vacuum-sound.ts'
import { ballPaint } from './pool-boss.ts'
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
import { afterScene, captions, sceneWords } from './captions.ts'
import { countdownAudio, driveAudio, enableAudio, hazardVoices, setMap, setMix, setScene, stopDriving } from '../audio.ts'
import { fixedStep } from '../driving.ts'
import type { Controls, DigitalControl } from '../driving.ts'
import { carMenu, savedCar } from '../garage/car-menu.ts'
import { garageCars } from '../garage/cars.ts'
import { courseMap } from '../garage/course-map.ts'
import { workout } from './workout.ts'
import { garageWorld } from '../garage/garage-physics.ts'
import { finishLoading } from '../loading-screen.ts'
import { takeStill } from './finish-still.ts'
import { bedroom } from '../bedroom/bedroom-course.ts'
import type { giantView } from './giant-view.ts'
import { bedroomBetween, packBedroom } from '../bedroom/bedroom-motion.ts'
import { bedroomHazards } from '../bedroom/hazards.ts'
import { nursery, shownAs } from '../nursery/nursery-course.ts'
import { kitchenLayouts } from './layouts/kitchen.ts'
import { bubbleMachine } from './layouts/nursery.ts'
import { officeFollower } from '../office/office-camera.ts'
import { asSeen } from './square-view.ts'
import { straightTo } from './arcade/arcade.ts'
import { invaders } from './arcade/invaders.ts'
import { paintScreen } from './arcade/paint.ts'
import { paintFinal } from './television-final.ts'
import { racer } from './arcade/racer.ts'
import { picture as television } from './arcade/screen.ts'
import { mix } from '../profile.ts'
import type { CourseId } from '../route.ts'
import { cutOff, nowPlaying, pauseSheet, pictureCare } from './care.ts'
import { again as toldAgain, after, before, bothEndings, onTheWay, theEnd } from './beats.ts'
import { doorNeeds, eventIds, eventNeeds, eventOpen, helped, helpAfter, hourNow, keepProgress, lostTitle, nineHome, nothingYet, openRooms, record, rooms, savedProgress, starsIn, ticketsFound, tripOpen, trips } from './house.ts'
import type { EventId, Room } from './house.ts'
import { campaignEvent, collecting, rules } from './events.ts'
import type { BuiltRoom, CampaignEvent, Result } from './events.ts'
import { crew, stripAfterScene } from './more-strips.ts'
import { leaning, roomView, showBubbleMachine, showRaceRoad } from './room-view.ts'
import type { HostedRoom } from './room-view.ts'
import { eggs } from './egg.ts'
import { markTones, thingView } from './thing-view.ts'
import { drawOnce } from './warm.ts'
import { dying, hasTold, set as comesOn, showsItself, tapsFrom, wonRoom, wonScenes } from './won-scene.ts'
import type { SceneSound } from './won-scene.ts'
import { seenNow } from './won-scene-view.ts'
import { drivingHands } from './hands.ts'
import { pickupView } from './pickup-view.ts'
import { listed, shoppingList } from './shopping.ts'
import { campaignPilot } from './pilot.ts'
import { strip, toldAs } from './strips.ts'
import type { StripId } from './strips.ts'
import { pieces, tornPhoto } from './torn-photo.ts'
import { download } from '../download.ts'
import lastSummerPhoto from '../assets/campaign/last-summer.webp'

const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const shell = find('main'), area = find('#game'), screen = find('#campaign'), status = find('#status')
const asked = new URLSearchParams(location.search), demo = asked.get('demo'), showRate = asked.get('fps') === '1', calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const clock = (seconds: number) => { const tenths = Math.floor(Math.max(0, seconds) * 10); return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10 }
const hourText = (hour: number) => (hour + 11) % 12 + 1 + (hour < 12 ? ' am' : ' pm')
const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
const hex = (tint: number) => '#' + tint.toString(16).padStart(6, '0')

// ?hitches=1 lists each picture that came late, and why.
if (asked.get('hitches') === '1') void import('../hitches.ts')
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
    task: { name: 'Snake on the loose', what: 'The snake is out of its tank. Catch it up and tap its tail three times, and watch out, because it strikes back. Then lead it home to its tank. You can be bitten twice.', tip: 'Catch its tail!' },
    boss: { name: 'The sleeping giant', what: `${rules.laps} laps without waking them. Bumps are loud, and so is speed on the bed. On the last lap the alarm goes off: get to the phone and stop it. If they wake, it is over: they get up and pick you up.`, tip: 'Quiet! Slow down on the bed.' },
  },
  nursery: {
    race: { name: 'Wake-up call', what: raceWords('nursery'), tip: 'Beat Wobble. Ace is quicker still.' },
    task: { name: 'Bubble trouble', what: `Pop ${rules.bubbles.stars[0]} bubbles in ${rules.bubbles.clock} seconds. There are ${rules.bubbles.count} round the lap, and each one gives you some boost.`, tip: 'Drive through the bubbles!' },
    boss: { name: 'Nap time', what: `The baby is awake, throwing toys and grabbing at cars. You can be hit ${rules.baby.grabs === 2 ? 'twice' : rules.baby.grabs + ' times'} on the first lap. The moon button sends it to sleep for a while. On the last lap, don’t let it touch you at all.`, tip: 'Keep out of its reach!' },
  },
  bathroom: {
    race: { name: 'Slippery when wet', what: raceWords('bathroom'), tip: 'Beat Socks. Ace is quicker still.' },
    task: { name: 'Dry run', what: 'Once round the floor, the other way round, without getting wet. Go round the puddles and the spills, and keep to the wooden strip in the shower. Three splashes at most, and don’t hang about.', tip: 'Stay dry!' },
    boss: { name: 'The big wave', what: `The shower is on, and a wave is coming round the room behind you. Go all the way round, over the bath and through the lanes, and back to the plughole in the basin. ${lives}`, tip: 'Go! Don’t stop!' },
  },
  desk: {
    race: { name: 'Rush job', what: raceWords('desk'), tip: 'Beat Scuff. Ace is quicker still.' },
    task: { name: 'Paper round', what: `Ace has torn up a photo of last summer’s final and fed it to the shredder. The paper only gets faster: drive against it, take the ${rules.photos.count} pieces as they come and steer round the rest. Go in the slot yourself and it takes your last piece back. Save ${rules.photos.stars[0]} or more.`, tip: 'Stay ahead of the shredder.' },
    boss: { name: 'The cat', what: 'The cat lands in its red ring. Push the ball of yarn over to it, and get out before the ring closes. Later it comes for you instead, but only if you hold still: stop in the green ring by the yarn, and go when yours turns red. Keep clear of its paws. Five times and it’s tangled up.', tip: 'Push the yarn, then back off.' },
  },
  games: {
    race: { name: 'Your move', what: raceWords('games'), tip: 'Beat Domino. Ace is quicker still.' },
    task: { name: 'Game on', what: 'Domino is on the console. Play Invaders and Racer on the television, in either order. Each is worth a goal to whoever wins it. Then settle it at air hockey: first to five goals, or ahead when the clock runs out.', tip: 'Pick a game!' },
    boss: { name: 'Snookered', what: 'You’re stuck on the pool table and the cue ball is after you. After the break, the faint line shows where the shot will go: line it up with a ball and a pocket, then dodge when it turns red. Pot all six, the black last. The black down early loses, and three hits and it’s over.', tip: 'Lead the shot, then dodge!' },
  },
  living: {
    race: { name: 'Pride of place', what: raceWords('living'), tip: 'Beat Teacup. Ace is quicker still.' },
    task: { name: 'One-car band', what: 'Play a tune with your car. On the piano, roll forwards and back to be under each note as it lands: it gets quicker. Then over the record, and steer from string to string for the guitar solo. You need just over half of the notes.', tip: 'Forwards and back on the keys!' },
    boss: { name: 'The floor is lava', what: 'Cross the room and get up the toboggan to the coffee table. When somebody shouts, climb on to something, quick! Cushions sink after a while, so jump to the books or the box beyond. You have three lives.', tip: 'Cushions sink. Books don’t.' },
  },
  kitchen: {
    race: { name: 'Out of the frying pan', what: raceWords('kitchen'), tip: 'Beat Crumbs. Ace is quicker still.' },
    task: { name: 'Special delivery', what: `An egg rides on your roof from the egg box to the frying pan: round the floor between the kerbs, up the table, and over a plank to the hob. Three hard knocks and it’s scrambled, and in ${eggs.clock} seconds it’s cold.`, tip: 'Gently, but get on!' },
    boss: { name: 'Dinner rush', what: 'Three courses, served the wrong way round the kitchen: from the hob all the way round to the sink, with plates, bowls and mugs coming down as you go. Move out of the ring before one lands. You can be hit three times.', tip: 'Keep moving over.' },
  },
  garage: {
    race: { name: 'Under repair', what: raceWords('garage'), tip: 'Beat Dusty. Ace is quicker still.' },
    task: { name: 'Gym circuit', what: `A full workout, once round the shed. Dodge what rolls and swings, go under the bars while they are up, drive over the gold mats, and keep your boost for the ramp. Then sprint home on the treadmill. ${workout.stars[0]} reps earns a star.`, tip: 'Dodge the weights!' },
    boss: { name: 'The robot vacuum', what: `It’s gone haywire and it’s after you. With it close behind, drive over the blue pedal and the pressure washer will soak it. Twice should do. You can be caught three times.`, tip: 'Lead it to the washer.' },
  },
  garden: {
    race: { name: 'The final, again', what: raceWords('garden'), tip: 'Beat Sprout. Ace is quicker still.' },
    task: { name: 'Bee line', what: 'One lap of the whole garden, and the bees are faster than you. Knock over the honey jars at the edge of the road and they’ll stop to eat. Miss one and they’ll carry you off, back down the road. You can be stung twice.', tip: 'Knock over the honey!' },
    boss: { name: 'The mower', what: 'The finale. Outrun it down the stripes, find Nine and tow him clear. Ace is in there somewhere too.', tip: 'Tow Nine to safety!' },
  },
  supermarket: {
    race: { name: 'Express lane', what: raceWords('supermarket'), tip: 'Beat Trundle. Ace is quicker still.' },
    task: { name: 'Shopping list', what: `Right round the shop in ${rules.shopping.clock} seconds, fetching what’s on the list in order. The next thing glows, and one you drive past is crossed off. You need ${rules.shopping.stars[0]} of the ${rules.shopping.count}.`, tip: 'Follow the list!' },
    boss: { name: 'The runaway trolley', what: `It has one bad wheel and no brakes, and it throws tins. Stay ahead once round the whole shop, back to the trolley park: it comes at you down the straights and can’t take a bend. You can be caught, or hit by a tin, three times.`, tip: 'Go! Mind the tins!' },
  },
  beach: {
    race: { name: 'Wish you were here', what: raceWords('beach'), tip: 'Beat Sandy. Ace is quicker still.' },
    task: { name: 'Shell trail', what: `Follow the shells round the whole beach before your time runs out. Each one gives you ${rules.shells.each} more seconds. Reach ${rules.shells.stars[0]} of ${rules.shells.count}.`, tip: 'The ring that beats is the next shell.' },
    boss: { name: 'The tide', what: 'When the big wave comes, be up on something: the rocks, the sandcastle, the boards, the groyne, or a mound. Once round the beach. You can be washed off three times.', tip: 'Get up high!' },
  },
}
const caughtOnce = 'you can be caught once more'
/** What is different after three losses in a row, for the events that can be lost. */
const easier: Record<BuiltRoom, { task: string; boss: string }> = {
  bedroom: { task: 'you can be bitten once more', boss: 'everything is a little quieter' },
  nursery: { task: `you have longer, and ${rules.bubbles.eased} bubbles are enough`, boss: 'the baby is slower and you can be hit ' + rules.baby.eased + ' times' },
  bathroom: { task: 'you can have one more splash and take longer', boss: 'the wave is slower and ' + caughtOnce },
  desk: { task: `${rules.photos.eased} pieces are enough`, boss: caughtOnce },
  games: { task: 'you are given a goal at air hockey', boss: 'the cue takes longer to aim and you can be hit once more' },
  living: { task: 'you need fewer of the notes', boss: 'you can be burnt once more' },
  kitchen: { task: 'the egg has a tougher shell and takes longer to go cold', boss: 'you can be hit once more' },
  garage: { task: `${workout.eased} reps are enough`, boss: 'the vacuum is slower and ' + caughtOnce },
  garden: { task: 'the bees are slower and you can be stung once more', boss: 'the mower is slower and ' + caughtOnce },
  supermarket: { task: `you have longer, and ${rules.shopping.eased} things are enough`, boss: 'the trolley is slower and ' + caughtOnce },
  beach: { task: `you have longer, and ${rules.shells.eased} shells are enough`, boss: 'you can be washed off once more' },
}
/** That, for this driver at this event, or nothing if they have not lost it so often. */
const helping = (room: BuiltRoom, event: EventId) => event !== 'race' && helped(progress, room, event) ? easier[room][event] : undefined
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
const lock = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
/** What a room's clock says. Everything happens on the one Saturday but the Beach. */
const when = ({ id, hour }: Room) => (id === 'beach' ? 'Sunday, ' : '') + hourText(hour)
function house() {
  stop()
  // Whoever left before the end was told has it now, wherever else they were going.
  const end = theEnd(progress)
  if (end.length) return comics(end, house)
  setScene('menu')
  const open = new Set(everywhere.filter(({ id }) => isOpen(id)).map(room => room.id)), found = ticketsFound(progress), hour = hourNow(progress), turn = hour % 12 * 30
  const tile = (room: Room) => `<button type="button" data-room="${room.id}" class="${open.has(room.id) ? 'open' : ''} ${room.id === justOpened ? 'just-opened' : ''}" aria-label="${room.name}, ${open.has(room.id) ? 'open, ' + starsIn(progress, room.id) + ' stars' : 'locked'}">
      <span class="picture"></span><span class="label"><span>${room.name}</span>${open.has(room.id) ? `<span>${starsIn(progress, room.id)} / 9 ★</span>` : lock}</span></button>`
  show(`<div class="column"><div class="house-top"><div><h2>Find Nine</h2><p class="soft">${nineHome(progress) ? 'Nine is home.' : 'The wild patch is cut at four.'}</p></div>
    <div class="hall-clock"><span><b>${hourText(hour)}</b><br><span class="soft">Saturday</span></span><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#fff8eb" stroke="#8a5a34" stroke-width="4"/><path d="M24 24V9" stroke="#14181f" stroke-width="2.500"/><path d="M24 24V13" stroke="#14181f" stroke-width="4" transform="rotate(${turn} 24 24)"/><circle cx="24" cy="24" r="2.500" fill="#c9302c"/><path d="M34 41l3 5" stroke="#c9302c" stroke-width="0"/></svg></div></div>
    <div><div class="roof"></div><div class="house">${rooms.map(tile).join('')}</div><h3>Trips out</h3><div class="house trips">${trips.map(tile).join('')}</div></div>
    <p class="soft">${open.has('supermarket') ? 'The shopping bag in the Kitchen is open.' : doorNeeds(progress, 'supermarket')} Holiday ticket: ${found} of ${rooms.length} pieces. There is one in every room of the house${open.has('beach') ? '.' : ', and the whole ticket opens the Beach once the story is over.'}</p>
    <div class="row"><button type="button" class="plain" id="opening">Opening again</button><button type="button" class="plain" id="menu">Main menu</button>${Object.keys(progress.stars).length || Object.keys(progress.lost).length ? '<button type="button" class="plain" id="forget">Start again</button>' : ''}${allOpen ? '<button type="button" class="plain" id="all">Shut the doors again</button>' : ''}</div></div>`)
  on('#opening', () => { location.href = './campaign.html?opening=1' })
  on('#menu', () => { location.href = './' })
  on('#forget', () => {
    show('<div class="column result"><h2>Start the story again?</h2><p>The stars, ticket pieces and open doors on this device will be forgotten. Lap records and settings stay.</p><div class="row"><button type="button" class="plain" id="keep">Keep them</button><button type="button" class="go" id="sure">Start again</button></div></div>')
    on('#keep', house)
    on('#sure', () => { keepProgress(nothingYet()); location.href = './campaign.html' })
  })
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
  show(`<div class="column"><h2>${room.name}, ${when(room)}</h2><p>${doorNeeds(progress, room.id)}</p>
    <p>Rival: ${room.rival}<br>Boss: ${room.boss}</p><div class="row"><button type="button" class="go" id="back">Back to the house</button></div></div>`)
  on('#back', house)
}
/** To a room that can be played: here if this page has not drawn another one, or by way of a new page. The last of the room before is told
 *  first, if it has not been. */
function into(id: BuiltRoom) {
  if (here && here !== id) { location.href = './campaign.html?room=' + id; return }
  here = id
  comics(onTheWay(progress, id), card)
}
function card() {
  const id = here!, room = placed(id), trip = trips.includes(room), next = trip ? undefined : rooms[rooms.indexOf(room) + 1], shut = next && !isOpen(next.id), piece = progress.seen.includes('ticket/' + id)
  stop()
  setScene('menu')
  void stage()                                    // The room downloads while the card is read.
  show(`<div class="column"><div class="house-top"><div><h2>${room.name}</h2><p class="soft">${when(room)} · ${chapters[id]}</p></div><b>${starsIn(progress, id)} / 9 ★</b></div>
    <div class="room-events">${eventIds.map(event => {
      const { name, what } = events[id][event], open = allOpen || eventOpen(progress, id, event), easy = helping(id, event)
      return `<button type="button" data-event="${event}"${open ? '' : ' disabled'}><span class="kind">${kinds[event]}</span>${open ? stars(progress.stars[id + '/' + event] ?? 0) : lock}<span class="name">${name}</span><span class="what">${open ? what : `<b>${eventNeeds(progress, id, event)}</b>`}${open && easy ? ` <b>You have lost ${helpAfter} times running, so ${easy} for now, for two stars at most.</b>` : ''}</span></button>`
    }).join('')}</div>
    <div class="row"><button type="button" class="plain" id="back">House</button><button type="button" class="plain" id="story">Story again</button>${id === 'garden' && bothEndings(progress) ? '<button type="button" class="plain" id="other">The other ending</button>' : ''}</div>
    <p class="soft">${trip ? '' : piece ? 'You have found this room’s piece of the holiday ticket. ' : 'A piece of a holiday ticket is hidden at the edge of the road here. '}${!next ? '' : shut ? doorNeeds(progress, next.id) : `The ${next.name} door is open.`}</p></div>`)
  for (const button of screen.querySelectorAll<HTMLElement>('[data-event]')) button.addEventListener('click', () => begin(button.dataset.event as EventId))
  on('#back', house)
  on('#story', () => comics(toldAgain(progress, id), card, true))
  on('#other', () => comics(toldAgain(progress, id, true), card, true))
}
/** The pieces of the photo that have ever been saved: every one, for whoever has got past the Study without. */
const savedPieces = () => { const have = pieces.map((_, i) => i).filter(i => progress.seen.includes('photo/' + i)); return have.length ? have : pieces.map((_, i) => i) }
/** A strip of the comic, once, unless it is asked for `again`. A tap brings the next panel, and after the last one goes on. */
function comic(name: StripId, then: () => void, again = false, leave = then, shown = false) {
  const id = toldAs(name, progress.seen)
  if (!again && progress.seen.includes(id)) return then()
  // The end of these two is told by a scene in the room first, which is shown again with it. Whoever has seen that has only the rest told.
  const scene = wonRoom(here, 'boss') && id === `${here}/end` ? here : undefined
  if (scene && again && !shown) return void play('boss', false, undefined, () => comic(name, then, again, leave, true))
  if (here) void stage()
  const rest = scene && progress.seen.includes('scene/' + scene), you = hex(savedCar().tint)
  const panels = rest ? stripAfterScene(scene, you) : strip(id, you, tornPhoto(lastSummerPhoto, savedPieces(), { mended: true, you })), words = rest ? afterScene[scene] : captions[id]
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
  // Asked for again, a room's whole story can be left at once.
  on('#skip', again ? () => { then = leave; done() } : done)
  next()
}
/** Several strips, one after another. */
function comics([first, ...rest]: StripId[], then: () => void, again = false) {
  if (!first) return then()
  comic(first, () => comics(rest, then, again), again, then)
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
/** In the finale the first is Button, who goes back for Ace if nobody else does. */
const rivalCars = (finale = false) => [finale ? model(rivals.bedroom[0], shade(rivals.bedroom[1])) : model(rivals[here!][0], shade(rivals[here!][1])), model('dome', 0xe0a326), model('truck', 0x8f98a8)]
let playing: CampaignEvent | undefined
/** A picture for the scene, which the page shows too. Never through an <img>: once hosted, our files come from another host (server/start.ts),
 *  and WebGL refuses a picture from there that was not fetched. */
const loaded = async (url: string) => createImageBitmap(await download(url, 'reload'))
async function build() {
  const chosen = [savedCar(), ...rivalCars()]
  if (here !== 'bedroom' && here !== 'nursery') {
    const view = await roomView(canvas, here as HostedRoom, chosen)
    carMenu(savedCar(), car => { view.setCar(0, car); return Promise.resolve() })
    // Only these two have water that comes after the car.
    const toSun = here === 'bathroom' ? (await import('../bathroom/bathroom-course.ts')).bathroom.track.toSun : here === 'beach' ? (await import('../beach/beach-course.ts')).beach.track.toSun : undefined
    const drawWater = toSun && (await import('./wave-view.ts')).waveView(view.app, 1 / nursery.track.unitsPerMetre, toSun, (x, y) => view.world.support(x, y, 30)?.height)
    const drawLava = here === 'living' ? (await import('./lava-view.ts')).lavaView(view.app, 1 / nursery.track.unitsPerMetre) : undefined
    // What the pieces land on is the room as the dinner rush has it, with its boards and without the race's shortcut.
    const dinner = here === 'kitchen' ? garageWorld(kitchenLayouts.boss!(1).track) : undefined
    const drawCrockery = dinner ? (await import('./crockery-view.ts')).crockeryView(view.app, 1 / nursery.track.unitsPerMetre, (x, y, z) => dinner.support(x, y, z)?.height) : undefined
    const drawEgg = here === 'kitchen' ? (await import('./egg-view.ts')).eggView(view.app, 1 / nursery.track.unitsPerMetre, 'Car 1') : undefined
    const props = here === 'garage' || here === 'garden' ? await import('./props-view.ts') : undefined
    const drawWeights = here === 'garage' ? props!.weightsView(view.app, 1 / nursery.track.unitsPerMetre) : undefined, drawHoney = here === 'garden' ? props!.honeyView(view.app, 1 / nursery.track.unitsPerMetre) : undefined
    const won = wonRoom(here, 'boss') ? (await import('./won-scene-view.ts')).wonView(view.app, 1 / nursery.track.unitsPerMetre, here as 'games' | 'garage') : undefined
    return { won, hosted: view, world: view.world, drawWater, drawLava, drawCrockery, drawEgg, drawWeights, drawHoney, care: pictureCare(canvas, view.app.graphicsDevice), drawPickups: here === 'beach' ? (await import('./seashells.ts')).seashells(view.app, 1 / nursery.track.unitsPerMetre) : pickupView(view.app, 1 / nursery.track.unitsPerMetre, here === 'supermarket' ? 'grocery' : here === 'desk' ? 'photo' : 'star', here === 'desk' ? await loaded(lastSummerPhoto) : undefined), drawThings: thingView(view.app, 1 / nursery.track.unitsPerMetre, here) }
  }
  const quiet = campaignEvent(here!, 'task')
  // The renderer keeps hold of its world and hazards, so these stand for whichever try is on. `tell` gives them the hazards of a step
  // and the one before, and how far to be between the two.
  if (here === 'nursery') {
    const { nurseryRenderer } = await import('../nursery/nursery-render.ts'), world = garageWorld(nursery.track)
    const hazards = { clock: { ...quiet.hazards!.nursery!.clock }, baby: () => (playing ?? quiet).hazards!.nursery!.baby() }
    const session: Parameters<typeof nurseryRenderer>[2] = { world, hazards }, { draw, setCar, app } = await nurseryRenderer(canvas, chosen, session, { dropSide: true })
    const metres = 1 / nursery.track.unitsPerMetre, stands = nursery.track.colliders.find(({ name }) => name && shownAs(name) === bubbleMachine)!
    // Its handle stands up out of its box, and the slide's foot begins a little inside the far side of that.
    const machine = { x: [(stands.x - stands.halfX - 2) * metres, (stands.x + stands.halfX - 5.6) * metres], y: [stands.z0 * metres, (stands.z1 + 24) * metres], z: [(stands.y - stands.halfY - 2) * metres, (stands.y + stands.halfY + 2) * metres] } satisfies Parameters<typeof showBubbleMachine>[1]
    let was = 0
    return finishBuild(app, setCar, 'bubble', { world, draw,
      // The bubble task has bubbles of its own, and the race's machine is not in the room for it.
      begin(game: CampaignEvent) { session.noBubbles = game.own; showBubbleMachine(app, machine, !game.own) },
      note: (game: CampaignEvent) => { was = game.hazards!.nursery!.clock.time },
      tell(game: CampaignEvent, part: number) { const { clock } = game.hazards!.nursery!; Object.assign(hazards.clock, clock, { time: was + (clock.time - was) * part }) } })
  }
  const { bedroomRenderer } = await import('../bedroom/bedroom-render.ts'), world = garageWorld(bedroom.track), hazards = bedroomHazards(bedroom.hazards, 1, world)
  const { draw, setCar, app } = await bedroomRenderer(canvas, chosen, { world, hazards }), metres = 1 / bedroom.track.unitsPerMetre
  // Only the boss has them out of bed. Ready before the first lap, for a phone would stop to fetch them in the middle of it.
  let teen: ReturnType<typeof giantView> | undefined, up: Awaited<ReturnType<typeof giantView>> | undefined
  let was = packBedroom(quiet.hazards!.bedroom!.clock)
  return finishBuild(app, setCar, 'star', { world, draw, note: (game: CampaignEvent) => { was = packBedroom(game.hazards!.bedroom!.clock) },
    async fetchGiant() {
      if (up) return
      up = await (teen ??= import('./giant-view.ts').then(({ giantView }) => giantView(app, metres)))
      // Drawn once while the loading screen is still up: building their shaders stops the picture, on a phone for seconds, and would do it just as they wake.
      up.warm()
    },
    drawGiant(game: CampaignEvent) { up?.draw(game.giant?.body, game.me.car, app.root.findByName('Camera')!.getPosition(), !!game.giant?.scene, game.giant?.spot(), game.giant?.under()) },
    tell(game: CampaignEvent, part: number) { hazards.rise(game.giant?.leaving); hazards.show(bedroomBetween(was, packBedroom(game.hazards!.bedroom!.clock), part, bedroom.hazards.dust.length)) } })
}
function finishBuild<T extends object>(app: Parameters<typeof pickupView>[0], setCar: (i: number, car: ReturnType<typeof savedCar>) => Promise<void>, kind: 'bubble' | 'star', more: T) {
  carMenu(savedCar(), car => setCar(0, car))
  return { ...more, app, won: undefined, hosted: undefined, drawWater: undefined, drawLava: undefined, drawCrockery: undefined, drawEgg: undefined, drawWeights: undefined, drawHoney: undefined, drawThings: thingView(app, 1 / nursery.track.unitsPerMetre), care: pictureCare(canvas, app.graphicsDevice), drawPickups: pickupView(app, 1 / nursery.track.unitsPerMetre, kind) }
}
let built: ReturnType<typeof build> | undefined
const stage = () => built ??= build().catch(error => { built = undefined; throw error })
stage.failed = (error: unknown) => { console.error(error); show('<div class="column result"><h2>The room didn’t load</h2><p>Check your connection and try again.</p><button type="button" class="go" id="retry">Try again</button></div>'); on('#retry', () => { location.href = './campaign.html' + (here ? '?room=' + here : '') }) }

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
/** The torn photo as it comes together, beside the map. */
const photoSoFar = document.createElement('div')
photoSoFar.id = 'photo-so-far'
photoSoFar.hidden = true
const noiseBar = document.createElement('div')
noiseBar.id = 'noise-bar'
noiseBar.hidden = true
noiseBar.innerHTML = '<span>Noise</span><i></i>'
shell.append(photoSoFar, noiseBar)

/** For a scene in the middle of an event: on to the driving. */
const skipper = document.createElement('button')
Object.assign(skipper, { type: 'button', id: 'scene-skip', textContent: 'Skip', hidden: true })
skipper.addEventListener('click', () => { playing?.tot?.skip(); playing?.rule?.skipIntro?.(); skipScene?.(); release() })
shell.append(skipper)
/** The scene after a boss, while it is on: a tap anywhere on the picture goes on from it as well, once whoever won has let go of the wheel. */
let skipScene: ((tap?: boolean) => void) | undefined
area.addEventListener('pointerdown', event => { if (event.target instanceof HTMLCanvasElement) skipScene?.(true) })

/** A soft blip for something collected, a low one for a grab. The rest of the sound is the game's own. */
let ears: AudioContext | undefined
/** Something knocked, right by the car: `pace` is how high. */
const voices = hazardVoices(), close0 = { x: 0, y: 0 }
function rap(material: Parameters<typeof voices.knock>[4], loud: number, pace: number) { voices.knock('rap', false, close0, close0, material, 0); voices.knock('rap', true, close0, close0, material, loud, pace) }
function blip(from: number, to: number, seconds: number, loud = 1) {
  if (!mix.effects) return
  ears ??= new AudioContext()
  const tone = ears.createOscillator(), level = ears.createGain(), now = ears.currentTime
  tone.frequency.setValueAtTime(from, now)
  tone.frequency.exponentialRampToValueAtTime(to, now + seconds)
  level.gain.setValueAtTime(.16 * loud * mix.effects / 100, now)
  level.gain.exponentialRampToValueAtTime(.001, now + seconds)
  tone.connect(level).connect(ears.destination)
  tone.start(now)
  tone.stop(now + seconds)
}

function vacuum(what: Parameters<typeof vacuumSound>[2]) {
  if (mix.effects) vacuumSound(ears ??= new AudioContext(), mix.effects / 100, what)
}

/** What is heard in the scenes after the bosses. */
const sceneSounds: Record<SceneSound, () => void> = {
  pop: () => { rap('wood', .8, 1.2); blip(260, 720, .14) }, rail: () => rap('wood', .8, .95), floor: () => rap('wood', 1, .75), remote: () => { rap('plastic', 1, 1.1); blip(1400, 1400, .05, .6) },
  on: () => { blip(90, 60, .3); blip(5200, 7400, .25, .25) }, cough: () => vacuum('gulp'), dies: () => { rap('plastic', 1, .6); blip(640, 42, 1.1) },
}

/** The Garden's swarm: a buzz that is louder and higher the nearer it is, 0 to 1. It has to be asked for in every picture, and dies away by itself when it is not. */
let hive: { level: GainNode; wings: OscillatorNode[]; beat: OscillatorNode } | undefined
function buzz(near: number, pitch: number) {
  if (!mix.effects || !near && !hive) return
  ears ??= new AudioContext()
  const now = ears.currentTime
  if (!hive) {
    const level = ears.createGain(), soft = ears.createBiquadFilter(), throb = ears.createGain(), beat = ears.createOscillator(), depth = ears.createGain()
    level.gain.value = 0
    Object.assign(soft, { type: 'lowpass' })
    soft.frequency.value = 1500
    // Two sets of wings a little out of tune with each other, and a flutter over both.
    const wings = [1, 1.013].map(() => { const wing = ears!.createOscillator(); wing.type = 'sawtooth'; wing.connect(soft); wing.start(); return wing })
    throb.gain.value = .7
    beat.frequency.value = 23
    depth.gain.value = .3
    beat.connect(depth).connect(throb.gain)
    beat.start()
    soft.connect(throb).connect(level).connect(ears.destination)
    hive = { level, wings, beat }
  }
  const { level, wings, beat } = hive, loud = .2 * mix.effects / 100 * near
  level.gain.cancelScheduledValues(now)
  level.gain.setTargetAtTime(loud, now, .06)
  level.gain.setTargetAtTime(0, now + .3, .12)
  wings.forEach((wing, i) => wing.frequency.setTargetAtTime((150 + 150 * pitch) * (i ? 1.013 : 1), now, .08))
  beat.frequency.setTargetAtTime(21 + 16 * pitch, now, .1)
}

let shatter: AudioBuffer | undefined
/** A dish breaking: the crack as it lands, then its pieces ringing as they bounce, each at a pitch of its own. */
function smash() {
  if (!mix.effects) return
  ears ??= new AudioContext()
  const now = ears.currentTime, one = ears.createBufferSource(), level = ears.createGain()
  one.buffer = breaking()
  one.playbackRate.value = .86 + .3 * Math.random()
  level.gain.value = .34 * mix.effects / 100
  one.connect(level).connect(ears.destination)
  one.start(now)
}
/** What that sounds like, worked out once: it takes long enough to be felt at the wheel, so before the first lap. */
function breaking() {
  if (!shatter) {
    const rate = 44100
    shatter = new AudioBuffer({ length: Math.floor(rate * 1.1), sampleRate: rate })
    const wave = shatter.getChannelData(0)
    // The first is the crack itself. The rest come thick at first, then one by one, and fainter.
    for (let k = 0; k < 46; k++) {
      const at = k ? .012 + .85 * Math.random() ** 2.1 : 0, loud = (k ? .30 : .5) * Math.exp(-at * 3.2) * (.35 + .65 * Math.random()), pitch = 1900 + 5200 * Math.random(), lasts = .010 + .045 * Math.random(), from = Math.floor(at * rate)
      for (let i = 0; i < lasts * 7 * rate && from + i < wave.length; i++) { const t = i / rate; wave[from + i] += loud * Math.exp(-t / lasts) * (Math.sin(6.283 * pitch * t) + .6 * Math.sin(6.283 * pitch * 1.593 * t) + .35 * Math.sin(6.283 * pitch * 2.31 * t)) * .5 }
    }
    for (let i = 0; i < rate * .12; i++) { const t = i / rate; wave[i] += (Math.random() * 2 - 1) * .75 * Math.exp(-t / .018) + .5 * Math.sin(6.283 * 210 * t) * Math.exp(-t / .02) }
  }
  return shatter
}

/** What the Living Room's tune is played on: the waves that make up a note as [times its pitch, how loud, how it sounds], and how long it rings. */
const instruments = {
  piano: { rings: 1.3, waves: [[1, .5, 'triangle'], [2, .2, 'sine'], [3, .08, 'sine']] },
  record: { rings: 1.1, waves: [[.5, .4, 'triangle'], [1, .3, 'sine'], [1.5, .16, 'sine']] },
  guitar: { rings: 1.6, waves: [[.5, .3, 'sawtooth'], [1, .16, 'triangle'], [.502, .2, 'sawtooth']] },
} satisfies Record<string, { rings: number; waves: [number, number, OscillatorType][] }>
/** The five notes from C up to G. */
function playNote(by: keyof typeof instruments, pitch: number) {
  if (!mix.effects) return
  ears ??= new AudioContext()
  const { rings, waves } = instruments[by], now = ears.currentTime, soft = ears.createBiquadFilter(), high = 523.25 * 2 ** ([0, 2, 4, 5, 7][pitch] / 12)
  // Plucked or struck, it is bright at first and dulls as it rings.
  soft.type = 'lowpass'
  soft.frequency.setValueAtTime(high * 7, now)
  soft.frequency.exponentialRampToValueAtTime(high * 1.6, now + rings * .6)
  soft.connect(ears.destination)
  for (const [times, loud, type] of waves) {
    const tone = ears.createOscillator(), level = ears.createGain()
    tone.type = type
    tone.frequency.value = high * times
    level.gain.setValueAtTime(.0001, now)
    level.gain.exponentialRampToValueAtTime(loud * .5 * mix.effects / 100, now + .008)
    level.gain.exponentialRampToValueAtTime(.0001, now + rings)
    tone.connect(level).connect(soft)
    tone.start(now)
    tone.stop(now + rings)
  }
}

/** The event that starts as soon as the room is ready, unless the player goes elsewhere first. */
let waiting: symbol | undefined
/** The events that have been drawn before, in this visit to the room. */
const warmed = new Set<EventId>()
/** Whether this visit has been told what a near miss is for. */
let taughtClose = false
const nowhere = { x: 1e5, y: 1e5 }
let looping = 0
function stop() {
  cancelAnimationFrame(looping)
  looping = 0
  playing = undefined
  waiting = undefined
  skipper.hidden = true
  skipScene = undefined
  nowPlaying()
  pause.during()
  release()
  stopDriving()
  setMix(mix)
}
/** To an event, by way of whatever of the story comes before it and has not been told. */
function begin(event: EventId) {
  // The finale's first part is the run down the stripes, on a page of its own (long-grass-page.ts), which comes back here for the rest.
  comics(before(progress, here!, event), () => { if (event === 'boss' && here === 'garden') location.href = './long-grass.html?finale=1'; else void play(event) })
}
/** `again` is for somebody who is straight back in after a try at it: the countdown is shorter. `replay` is for only the scene
 *  that follows a boss, shown again, and is what comes after that. */
async function play(event: EventId, again = false, from?: Result['from'], replay?: () => void) {
  stop()
  const room = here!, words = events[room][event], others = rivalCars(room === 'garden' && event === 'boss')
  show('<div class="column result"><h2>' + words.name + '</h2><p class="soft">Getting the ' + placed(room).name + ' ready…</p></div>')
  // Straight from the first part of the finale: it loads behind the picture that that ended with, which is the one this starts with.
  const still = room === 'garden' && event === 'boss' ? takeStill() : undefined
  if (still) show(`<img class="still" src="${still}" alt=""><p class="soft still-note">Getting the ${placed(room).name} ready…</p>`)
  const mine = Symbol(event)
  waiting = mine
  let ready: Awaited<ReturnType<typeof build>>
  try { ready = await stage(); others.forEach((car, i) => ready.hosted?.setCar(i + 1, car)); if (event === 'boss' && 'fetchGiant' in ready) await ready.fetchGiant(); await ready.hosted?.prepare(event); if (room === 'garden' && event === 'boss') await ready.drawThings.fetchFinale() } catch (error) { return stage.failed(error) }
  if (waiting !== mine || playing) return
  const { won: scene, world, drawPickups, drawThings, drawWater, drawLava, drawCrockery, drawEgg, drawWeights, drawHoney, care, hosted } = ready, help = helped(progress, room, event)
  const game = playing = campaignEvent(room, event, { seed: 1 + Math.floor(Math.random() * 1e6), help, ticket: !progress.seen.includes('ticket/' + room), again, from }), { run, me } = game
  // The last event's count and rail go with it.
  for (const old of document.querySelectorAll('.tally, .pot-rail')) old.remove()
  const collect = event === 'task' ? collecting(room, help) : undefined, tally = collect && tallyBar(find('#lap-number').parentElement!, collect.count, collect.stars), note = (each: CampaignEvent) => ready.hosted ? ready.hosted.note(each) : ready.note(each)
  scene?.reset()
  // For the scene by itself, as the boss stands when it has just been won.
  if (replay) { game.rule!.settle!(); run.phase = 'running'; game.step({ left: false, right: false, gas: false, brake: false }); run.moments.length = 0 }
  hosted?.begin(game)
  if (!hosted && 'app' in ready) showRaceRoad(ready.app, room, !game.own)
  if ('begin' in ready) ready.begin(game)
  const drive = demo ? campaignPilot(game, { careless: demo === 'careless', onward: demo === 'onward' }) : undefined
  nowPlaying(room + '/' + event)
  pause.during({ leave: card, again: () => void play(event, !replay, undefined, replay) }, 'Leave this event')
  screen.hidden = true
  shell.classList.remove('no-hands')
  shell.classList.add('solo-active', 'in-event')
  find('.game-menu').hidden = false
  find<HTMLButtonElement>('#car-toggle').hidden = false
  write(find('#game-title h1'), words.name)
  const showPlace = courseMap(game.race.course.points, ['#ff9809', ...others.map(car => hex(car.tint)), '#b8ff6a'])
  setMap(room)
  setScene('race')
  // Where the car plays the tune itself, the room's own song would drown it.
  if (room === 'living' && event === 'task') setMix({ ...mix, music: 0 })
  // ?skip= has the game's driver get this many seconds in before anything is drawn.
  const skipTo = drive ? Number(asked.get('skip')) || 0 : 0
  for (let k = skipTo / fixedStep; k > 0 && run.phase !== 'done'; k--) game.step(drive!())
  run.moments.length = 0
  // ?wake=1 has the sleeping giant wake there and then.
  if (asked.get('wake') && game.boss === 'sleeper') run.noise = 1.05

  noiseBar.hidden = game.boss !== 'sleeper'
  noiseBar.classList.remove('awake')
  noiseBar.querySelector('span')!.textContent = 'Noise'
  const torn = room === 'desk' && event === 'task', soFar = () => game.pickups.flatMap((pickup, i) => pickup.taken && pickup.shown ? [i] : [])
  // The shopping list is in the same corner, ticked off as it is fetched.
  const shopping = room === 'supermarket' && event === 'task'
  photoSoFar.hidden = !torn && !shopping
  let shownPieces = 'none yet'
  let turned: number | undefined, watching = false, glance = 0, glanced = { x: 0, y: 0, z: 0 }, shake = 0, wider = 0
  const lean = leaning(), follow = officeFollower(), view = { x: me.car.x, y: me.car.y, z: me.car.z }
  let was = game.cars().map(car => car && { ...car }), recoveries = me.recovery, first = true, carry = 0, last = performance.now(), told = words.tip, toldFor = game.rule?.opens ? 0 : 5 - skipTo, pictures = 0, since = last, rate = '', ended = 0, beeped = 0, quiet = false, pictured = false
  /** The scene after the boss: s into it, where it starts, how the room was seen then, and what the win has already been kept as. */
  let film: { t: number; last: NonNullable<ReturnType<NonNullable<NonNullable<typeof game.rule>['last']>>>; start: ReturnType<typeof seenNow>; kept?: ReturnType<typeof keep> } | undefined, shown = false
  function startScene() {
    if (!wonRoom(room, event)) return
    // Kept before it is shown, so that nobody who leaves half way has to win again.
    film = { t: 0, last: game.rule!.last!(), start: seenNow(hosted!.app, 1 / nursery.track.unitsPerMetre), kept: replay ? undefined : keep(event, run.result!) }
    release()
    told = ''
    toldFor = 0
    skipScene = tap => { if (film && (!tap || film.t >= tapsFrom)) film.t = Infinity }
  }
  /** Goes on by this much, and says whether it is still on. */
  function goOn(by: number) {
    if (!film || !wonRoom(room, event)) return false
    const { ends, says, sounds } = wonScenes[room], was = film.t, skipped = was === Infinity
    film.t += by
    if (!skipped) for (const [at, sound] of sounds) if (was < at && film.t >= at) sceneSounds[sound]()
    if (!skipped && hasTold(room, film.t) && !progress.seen.includes('scene/' + room)) { progress.seen.push('scene/' + room); keepProgress(progress) }
    if (!skipped && film.t < ends) { if (was < says && film.t >= says) { told = sceneWords[room]; toldFor = ends } return true }
    shown = skipper.hidden = true
    skipScene = undefined
    write(status, '')
    if (replay) { stop(); replay() } else results(event, run.result!, undefined, game.done(), run.close, film.kept)
    return false
  }
  const nextRow = (at: number) => ['1st', '2nd', '3rd', '4th'][at - 1]
  function frame(now: number) {
    looping = requestAnimationFrame(frame)
    // The first picture after everything was drawn once can be stamped with a time from before that.
    const took = Math.max(0, now - last), delta = Math.min(50, took), menuOpen = !find('#car-menu').hidden
    last = now
    if (pause.on) { if (!quiet) { quiet = true; stopDriving() } return }
    quiet = false
    if (film && !goOn(delta / 1000)) return
    if (showRate && (pictures++, now - since >= 1000)) { rate = Math.round(pictures * 1000 / (now - since)) + ' fps'; pictures = 0; since = now }
    let controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[actions.get(key)!] = true
    // Over a game on the television the stick only goes left and right.
    hands.apply(controls, asSeen(me.car, turned), watching)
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
    // Whoever is not in the race, such as Ace behind Nine.
    game.rule?.extras?.().forEach((spot, i) => { if (spot && poses[0]) poses[i] = { ...poses[0], lift: 0, pitch: 0, roll: 0, phase: 'surface', wreck: undefined, ride: undefined, ...spot } })
    if (film && room === 'garage') {
      // It dies where it stands.
      const { lit, up, turn, tip } = dying(film.t), { last } = film
      run.state.rogue = { ...run.state.rogue!, ...last, z: last.z + up, heading: last.heading + turn, pitch: tip, lit }
      note(game)
    }
    drawThings([...game.laid(), ...game.rule?.things?.() ?? [], ...film ? scene!.things(film.t) : [], ...game.piece && !run.found ? [{ kind: 'ticket' as const, ...game.piece, heading: 0 }] : []], film ? [] : game.giant?.marks() ?? game.rule?.marks?.() ?? [], now / 1000)
    if (torn && shownPieces !== String(soFar())) photoSoFar.innerHTML = tornPhoto(lastSummerPhoto, soFar(), { name: 'so-far' })
    if (torn) shownPieces = String(soFar())
    if (shopping && shownPieces !== String(listed(game.pickups))) photoSoFar.innerHTML = shoppingList(listed(game.pickups))
    if (shopping) shownPieces = String(listed(game.pickups))
    drawWater?.(game.rule?.water?.(), now / 1000)
    drawLava?.(game.rule?.lava?.(), now / 1000)
    drawCrockery?.(game.rule?.crockery?.(), now / 1000)
    drawEgg?.(game.rule?.egg?.(), poses[0]!, savedCar().id)
    drawWeights?.(game.rule?.weights?.())
    drawHoney?.(game.rule?.jars?.())
    drawPickups(game.pickups, now / 1000, run.alarm === 'ringing' && run.phase === 'running' ? bedroom.hazards.phone : undefined)
    const upright = innerHeight > innerWidth, seen = game.rule?.camera?.(upright), set = seen && 'television' in seen.boundary ? seen.boundary.television : undefined
    const watched = film && scene!.draw(film.t, upright, film.last, film.start), running = film ? film.t - comesOn.on : 0
    const still = watched ? { ...seen!, boundary: { width: television.wide, height: television.high, television: { ...watched, ...television, paint: (pen: CanvasRenderingContext2D) => paintFinal(pen, running, hex(savedCar().tint)) } } } : seen && set ? { ...seen, boundary: { width: seen.boundary.width, height: seen.boundary.height, television: { near: set.near, from: set.from, ...television, paint: (pen: CanvasRenderingContext2D) => paintScreen(pen, set.shown, hex(savedCar().tint), () => ({ invaders: invaders(7), racer: racer(7) })) } } } : seen
    turned = still && 'angle' in still.boundary ? still.boundary.angle : undefined
    watching = !!set
    // All of it is in the picture, and the map is of the room.
    shell.classList.toggle('square-on', turned !== undefined && !seen?.follows || watching || !!film)
    shell.classList.toggle('steer-only', watching && set!.shown.game?.kind !== 'racer')
    // Before the picture is drawn: a canvas that changes its size is wiped, and would be shown black.
    care(took)
    if (ready.hosted) {
      ready.hosted.draw(game, poses, part, delta, me.recovery, game.rule?.threat?.(), still, shake * Math.sin(now * .09))
      shake *= Math.exp(-delta / 90)
    } else {
      follow(view, poses[0]!, delta, first || me.recovery !== recoveries)
      ready.tell(game, part)
      // Ahead to what is being chased, or back to what is chasing.
      const [x, y] = lean(poses[0]!, game.giant?.threat() ?? game.rule?.threat?.(), delta).map(by => by * (game.giant ? .45 : 1))
      // Over to the bed while they wake, and back; and the floor shakes under their feet.
      const seen = game.giant?.look()
      if (seen) glanced = seen
      glance = Math.max(0, Math.min(1, glance + (seen ? delta : -delta) / 520))
      const away = glance * glance * (3 - 2 * glance), jolt = shake * Math.sin(now * .09), { x: ax, y: ay, z: az } = view
      shake *= Math.exp(-delta / 90)
      // Further off when they are near, for there is a lot of them.
      const close = game.giant?.threat(), wish = away > .02 ? 1 : close ? Math.max(0, Math.min(1, (1500 - Math.hypot(close.x - me.car.x, close.y - me.car.y)) / 700)) * .85 : 0
      wider += (wish - wider) * (1 - Math.exp(-delta / 320))
      if ('drawGiant' in ready) ready.drawGiant(game)
      ready.draw({ ...view, x: ax + x + (glanced.x - ax - x) * away + jolt, y: ay + y + (glanced.y - ay - y) * away + jolt, z: az + (glanced.z - az) * away }, poses as Parameters<typeof ready.draw>[1], game.props, { mine: 0, snake: game.rule?.snake?.(), loose: game.tot?.baby(), side: game.tot?.side(), knock: game.tot?.knock(), away: glance > .5, effect: game.giant ? { orbit: 0, zoom: 1 - .36 * wider } : undefined, shot: game.tot?.shot() })
    }
    first = false
    recoveries = me.recovery
    shell.classList.toggle('no-hands', !!(game.tot?.scene || game.giant?.scene || game.rule?.intro?.() || film))
    skipper.hidden = !game.tot?.scene && !game.rule?.intro?.() && !film
    // The next thing to collect is on the map as well: it is often still out of the picture.
    showPlace([...cars.map(car => car ?? nowhere), game.next() ?? nowhere], 0)
    const pace = game.rule?.speed?.()
    driveAudio(world, game.tot?.scene || film ? { ...me.car, vx: 0, vy: 0 } : pace === undefined ? me.car : { ...me.car, vx: pace * Math.cos(me.car.heading), vy: pace * Math.sin(me.car.heading) }, savedCar().engine, controls, delta, game.rivals.flatMap(({ slot }) => cars[slot] ? [{ slot, car: cars[slot], engine: others[slot - 1].engine }] : []),
      heard.flatMap(([slot, material, speed]) => cars[slot] ? [{ material, speed, x: cars[slot].x, y: cars[slot].y }] : []))

    for (const moment of run.moments.splice(0)) {
      if (moment === 'beep' || moment === 'go') countdownAudio(moment === 'go')
      if (moment === 'take') blip(620, 1240, .12)
      if (moment === 'grab') {
        blip(300, 90, .4)
        // Whatever gets the car is felt.
        if (!calm) shake = Math.max(shake, 7)
        if (game.rule?.swallow) vacuum('suck')
      }
      // The Garage's vacuum has swallowed the car, and is rid of it again.
      if (moment === 'gulp' || moment === 'spit') { vacuum(moment); if (!calm) shake = Math.max(shake, moment === 'gulp' ? 9 : 4) }
      if (moment === 'good') { blip(520, 1040, .16); blip(780, 1560, .22) }
      // The games on the television: the lights, and a row of dominoes that climbs as it goes.
      if (moment === 'shot') blip(1500, 700, .05, .3)
      if (moment.startsWith('chain')) { const n = +moment.slice(5); rap('plastic', .55, 1 + n * .07); blip(330 * 2 ** (n / 6), 330 * 2 ** (n / 6), .09, .7) }
      if (moment === 'warn') blip(880, 880, .1)
      // A near miss, and the boost it gives. Nothing that is being said is talked over, but by the first one of a visit.
      if (moment === 'close') {
        blip(980, 1960, .09)
        setTimeout(() => blip(1320, 2640, .12), 70)
        if (!taughtClose) { taughtClose = true; told = 'Near miss! That fills your boost.'; toldFor = 3 }
      }
      if (moment === 'giggle') [0, 1, 2, 3].forEach(i => setTimeout(() => blip(720 - i * 40, 1050 - i * 60, .11), i * 135))
      // A car into the side of the crib.
      if (moment === 'knock') { rap('wood', 1, .7); blip(190, 60, .16) }
      if (moment === 'clunk') { blip(150, 55, .22); setTimeout(() => blip(210, 90, .12), 90) }
      if (moment === 'dud') blip(110, 82, .16)
      if (moment.includes(':')) { const [by, pitch] = moment.split(':'); playNote(by as keyof typeof instruments, +pitch) }
      if (moment === 'yawn') blip(620, 190, .9)
      // The air hockey: a clack off a car, a tick off a side, and a horn or a groan for a goal.
      if (moment === 'puck') rap('plastic', .6, 1.15)
      if (moment === 'puckHard') { rap('plastic', 1, .85); blip(240, 90, .09) }
      if (moment === 'puckRail') rap('wood', .45, 1.5)
      if (moment === 'goalOurs') { rap('wood', .9, .7); [523, 659, 784, 1047].forEach((tone, i) => setTimeout(() => blip(tone, tone, i === 3 ? .45 : .16), 90 + i * 95)) }
      if (moment === 'goalTheirs') { rap('wood', .9, .6); [330, 262, 196].forEach((tone, i) => setTimeout(() => blip(tone, tone * .94, .26), 90 + i * 150)) }
      if (moment === 'bang') blip(190, 60, .16)
      if (moment === 'smash') { smash(); if (!calm) shake = Math.max(shake, 10) }
      if (moment === 'ticket') {
        blip(660, 1980, .35)
        progress.seen.push('ticket/' + room)
        keepProgress(progress)
        told = `A piece of a holiday ticket! ${ticketsFound(progress)} of ${rooms.length}.`
        toldFor = 3
      }
      if (moment === 'awake') { blip(240, 90, .7); told = 'They’re awake!'; toldFor = 3 }
      if (moment === 'stomp') { const { hips } = game.giant!.body, near = Math.max(0, 1 - Math.hypot(hips.x - me.car.x, hips.y - me.car.y) / 1500); if (near > .05) blip(74, 38, .05 + .13 * near); if (!calm) shake = Math.max(shake, 5 * near) }
      if (moment === 'slam') { blip(120, 42, .22); if (!calm) shake = 11 }
      if (moment === 'stir') blip(160, 120, .5)
      if (moment === 'alarm') { told = 'The alarm! Get to the phone by the pillow!'; toldFor = 4 }
      if (moment === 'snooze') { blip(520, 260, .3); told = 'Snoozed. Now tiptoe out.'; toldFor = 3 }
      if (moment === 'lap' && run.phase === 'running' && (event === 'race' || !game.rule && event === 'boss')) { told = 'Last lap!'; toldFor = 2 }
    }
    const swarm = run.phase === 'running' ? game.rule?.swarm?.() : undefined
    if (swarm) {
      // Far off they are a murmur; on the car's tail they scream; over honey they hum, well fed.
      const close = Math.max(0, Math.min(1, 1 - swarm.gap / 950))
      buzz(swarm.carrying ? 1 : swarm.eating ? .16 + .2 * close : .07 + .93 * close ** 1.7, swarm.carrying ? 1 : swarm.eating ? .1 : close)
    }
    if (run.said) { told = run.said.text; toldFor = run.said.seconds; run.said = undefined }
    if (run.alarm === 'ringing' && run.phase === 'running' && now - beeped > 420) { beeped = now; blip(1760, 1760, .12) }
    hands.meter(me.car.charge)
    const lap = 'Lap ' + Math.min(rules.laps, me.laps + 1) + ' of ' + rules.laps
    tally?.(run.taken)
    if (game.rule?.rail) potRail(game.rule.rail())
    write(find('#lap-number'), event === 'race' ? lap + ' · ' + nextRow(game.position()) : collect ? collect.what + 's' + (run.taken < collect.stars[0] ? ' · need ' + collect.stars[0] : '') : game.rule ? game.rule.hud()
      : game.giant ? '' : game.boss === 'sleeper' ? lap : lap + ' · ' + Math.max(0, run.allowed - run.grabs) + ' grabs left')
    if (game.giant && !noiseBar.classList.contains('awake')) { noiseBar.classList.add('awake'); noiseBar.querySelector('span')!.textContent = 'Awake!' }
    if (game.boss === 'sleeper') noiseBar.style.setProperty('--noise', String(Math.round(run.noise * 100)))
    write(find('#lap-time'), clock(game.rule?.clock?.() ?? (collect && !game.paper ? run.clock : run.time)))
    write(find('#best-lap'), rate)
    const skipped = me.route.told.missed
    write(status, run.phase === 'countdown' && run.left > 0 ? String(Math.ceil(run.left)) + ' · ' + (from ? 'Win the table!' : words.tip) : skipped ? 'You skipped ' + skipped + ', so you’re back where you left the road.' : toldFor > 0 ? told : '')
    status.classList.toggle('counting', run.phase === 'countdown' && run.left > 0)
    // The first time that it is won, or when it is asked for, a scene; else a breath to see how it ended; then the result.
    if (run.phase === 'done' && scene && !film && !shown && pictured && (replay || showsItself(room, event, run.result!.stars, progress))) startScene()
    pictured = true
    if (run.phase === 'done' && !film && (ended += delta) > 900) results(event, run.result!, torn ? soFar() : undefined, game.done(), run.close)
  }
  // The first try at an event draws all of it once before the loading screen goes, so that nothing is seen for the first time at speed: a
  // picture of the start, which makes what the event brings, and then one with all there is in it.
  if (!warmed.has(event)) {
    warmed.add(event)
    frame(last)
    scene?.all()
    drawThings([...game.laid(), ...game.rule?.things?.() ?? [], ...event === 'boss' && scene ? [0, 99].flatMap(scene.things) : []], markTones.map(tone => ({ x: 0, y: 0, z: 0, radius: 1, tone })), 0)
    if (room === 'beach' && event === 'boss') drawWater?.warm(me.car)
    if (room === 'kitchen' && event === 'boss') { drawCrockery?.warm(); if (mix.effects) breaking() }
    drawOnce(ready.hosted?.app ?? (ready as { app: Parameters<typeof drawOnce>[0] }).app)
    scene?.reset()
    last = since = performance.now()
  } else looping = requestAnimationFrame(frame)
}
/** How far each event has been got through in this visit, 0 to 1, for whoever loses it again. */
const furthest = new Map<string, number>()
/** Keeps what was won, and says whether that has opened a door, or the shopping bag. `found` are the pieces of the photo. */
function keep(event: EventId, { stars: won, ending: went }: Result, found?: number[]) {
  const room = here!, bag = room === 'kitchen' && event === 'boss' && won > 0 && !progress.stars['kitchen/boss']
  if (won) for (const i of found ?? []) if (!progress.seen.includes('photo/' + i)) progress.seen.push('photo/' + i)
  // Which way the finale went is kept as soon as it is won, whether or not its comic is watched: the Beach is told by it (toldAs).
  if (won && room === 'garden' && event === 'boss') { const way = went === 'left' ? 'ace/left' : 'ace/fetched'; if (!progress.seen.includes(way)) progress.seen.push(way) }
  const opened = record(progress, room, event, won), door = openRooms(progress).at(-1)!
  keepProgress(progress)
  if (opened) justOpened = door.id
  return { opened, bag, door }
}
/** `got` is how much of it was done, 0 to 1, where that can be said, and `close` how many near misses there were. `kept` is what it has been kept
 *  as, if a scene came first. */
function results(event: EventId, result: Result, found?: number[], got?: number, close = 0, { opened, bag, door } = keep(event, result, found)) {
  const { stars: won, line, from, ending: went } = result
  cancelAnimationFrame(looping)
  stopDriving()
  release()
  nowPlaying()
  pause.during()
  setScene('results')
  const room = here!, own = placed(room), story = won ? after(progress, room, event, event === 'boss' && room === 'garden' ? went ?? 'fetched' : undefined) : []
  const best = progress.stars[room + '/' + event] ?? 0, following = event === 'boss' ? undefined : eventIds.find(id => !progress.stars[room + '/' + id])
  // How far a lost try got, beside the furthest so far.
  const key = room + '/' + event, before = furthest.get(key), far = won ? undefined : got, percent = (share: number) => Math.round(share * 100)
  if (far !== undefined) furthest.set(key, Math.max(before ?? 0, far))
  const wayWords = far === undefined ? '' : `${percent(far)}% of the way there.` + (before === undefined ? '' : percent(far) > percent(before) ? ' Your furthest yet!' : ` Your furthest is ${percent(before)}%.`)
  const way = far === undefined ? '' : `<div class="way" role="img" aria-label="${wayWords}"><i style="width:${percent(far)}%"></i>${before === undefined ? '' : `<b style="left:${percent(before)}%"></b>`}</div>`
  const shaves = close ? `${close} near ${close === 1 ? 'miss' : 'misses'}.` : ''
  const onward = story.includes('desk/task') ? 'See the photo' : story.length ? 'Go on' : opened ? 'See the house' : following && won ? 'Next: ' + events[room][following].name : won ? 'House' : 'Try again'
  show(`<div class="column result"><h2>${won ? events[room][event].name : lostTitle(far)}</h2>${stars(won)}${found ? tornPhoto(lastSummerPhoto, found) : ''}<p>${line}</p>${way}${wayWords || shaves ? `<p class="soft">${[wayWords, shaves].filter(Boolean).join(' ')}</p>` : ''}${best > won && won ? `<p class="soft">Your best here is ${best} stars.</p>` : ''}
    ${opened ? `<p><b>A door has opened: the ${door.name}.</b></p>` : ''}${bag ? '<p>There’s an open shopping bag by the door, too. The Supermarket is on the map.</p>' : ''}${!won && helping(room, event) ? `<p class="soft">From now on ${helping(room, event)}, for two stars at most.</p>` : ''}
    <button type="button" class="go" id="on">${onward}</button><div class="row">${won || opened ? '<button type="button" class="plain" id="again">Again</button>' : ''}<button type="button" class="plain" id="card">${own.name}</button></div></div>`, true)
  const next = () => !won ? void play(event, true, from) : opened || !following ? house() : begin(following)
  on('#on', () => comics(story, next))
  on('#again', () => play(event, true))
  on('#card', card)
  // Enter or the space bar goes on, or straight back in.
  screen.querySelector<HTMLElement>('#on')?.focus({ preventScroll: true })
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
const wanted = asked.get('tv')
if (wanted === 'invaders' || wanted === 'racer') straightTo.pick = wanted
const straight = asked.get('event') as EventId | null, first = asked.get('room')
const cut = cutOff()
if (cut) interrupted(cut)
else if (first && everywhere.some(({ id }) => id === first) || straight) {
  here = everywhere.find(({ id }) => id === first)?.id ?? 'bedroom'
  // The finale's run comes back to here for the tow. Finding Nine is shown at the end of the run itself, in the words of the strip
  // 'garden/found', and the tow opens on that same picture, so no strip comes between the two: "Story again" tells it as a strip.
  if (straight && eventIds.includes(straight)) void play(straight)
  else { const room = placed(here); here = undefined; enter(room, isOpen(room.id)) }
} else if (asked.get('opening') === '2') void lastSummer()
else if (asked.get('opening') === '1') comic('prologue', lastSummer, true)
else if (asked.get('from') === 'opening') comic('opening', house, true)
else if (!progress.seen.includes('opening')) comic('prologue', lastSummer)
else house()
finishLoading()

/** How many of a task's things the driver has, big enough to read at a glance: the number, and a bar that fills past a star at each
 *  count that earns one. Returns what to call with the count. */
function tallyBar(under: HTMLElement, count: number, stars: readonly number[]) {
  document.querySelector('.tally')?.remove()
  const box = document.createElement('div'), filled = document.createElement('i'), number = document.createElement('b'), bar = document.createElement('span')
  box.className = 'tally'
  box.setAttribute('aria-hidden', 'true')
  bar.append(filled, ...stars.map(at => { const star = document.createElement('em'); star.textContent = '★'; star.style.left = at / count * 100 + '%'; return star }))
  box.append(number, bar)
  under.after(box)
  let shown = -1
  return (taken: number) => {
    if (taken === shown) return
    // It jumps when the count goes up.
    if (shown >= 0 && taken > shown) { box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump') }
    shown = taken
    number.innerHTML = `${taken}<small>/${count}</small>`
    filled.style.width = Math.min(1, taken / count) * 100 + '%'
    bar.querySelectorAll('em').forEach((star, i) => star.classList.toggle('won', taken >= stars[i]))
    box.classList.toggle('through', taken >= stars[0])
  }
}

/** The pool table's rail down the side of the screen: the balls that have gone down, in the order they went, then rings for those
 *  still up, the black's last. */
let railShown = ''
function potRail({ down, up }: { down: number[]; up: number[] }) {
  const key = down.join() + '|' + up.join()
  if (key === railShown && document.querySelector('.pot-rail')) return
  railShown = key
  let rail = document.querySelector<HTMLElement>('.pot-rail')
  if (!rail) { rail = document.createElement('div'); rail.className = 'pot-rail'; rail.setAttribute('aria-hidden', 'true'); document.querySelector('main')!.append(rail) }
  rail.replaceChildren(...down.map((n, i) => { const ball = document.createElement('b'); ball.textContent = String(n); ball.style.background = ballPaint[n]; if (i === down.length - 1) ball.className = 'new'; return ball }),
    ...up.map(n => { const ring = document.createElement('i'); ring.style.borderColor = n === 8 ? '#15161a' : ballPaint[n]; if (n === 8) ring.textContent = '8'; return ring }))
}
