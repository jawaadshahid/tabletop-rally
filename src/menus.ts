// The full-screen menus: main menu, track select, garage, pause and settings tabs. main.ts decides what each choice does.
import { courses } from './courses.ts'
import type { CourseId } from './courses.ts'
import { courseOutline } from './course-outline.ts'
import { garageCars } from './garage/cars.ts'
import type { GarageCarModel } from './garage/cars.ts'
import hero from './assets/brand/menu-hero.webp?url&no-inline'

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!

/** Changes a button's words and keeps its icon. */
export function relabel(button: HTMLElement, text: string) {
  const words = button.querySelector('span') ?? button
  if (words.textContent !== text) words.textContent = text
}

const setIcon = (button: HTMLElement, icon: string) => button.querySelector('use')!.setAttribute('href', '#i-' + icon)

/** Is a menu covering the game? */
export const menuOpen = () => !!document.querySelector('dialog[open]')

/** One car from the picture sheet, two across and four down in the order of garageCars. */
export function showCar(picture: HTMLElement, index: number) {
  picture.style.backgroundPosition = index % 2 * 100 + '% ' + Math.floor(index / 2) * 100 / 3 + '%'
}

export function showCarCard(card: HTMLElement, index: number) {
  showCar(card.querySelector<HTMLElement>('.car-art')!, index)
  card.querySelector('strong')!.textContent = garageCars[index].name
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog')!.close())
}
for (const button of document.querySelectorAll('[data-settings]')) {
  button.addEventListener('click', () => find('#settings-open').click())
}

/** Highlights one of a pair of buttons that share a data attribute. */
export function segments(group: HTMLElement, key: string, value: string) {
  for (const button of group.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset[key] === value))
  }
}

export function settingsTab(tab: 'audio' | 'profile') {
  segments(find('#settings-tabs'), 'tab', tab)
  find('#settings-audio').hidden = find('#settings-done').hidden = tab !== 'audio'
  find('#settings-profile').hidden = find('#save-profile').hidden = tab !== 'profile'
  find('#profile-status').hidden = tab !== 'profile'
}
find('#settings-tabs').addEventListener('click', event => {
  const tab = (event.target as HTMLElement).dataset.tab
  if (tab === 'audio' || tab === 'profile') settingsTab(tab)
})
find('#settings-open').addEventListener('click', () => settingsTab('audio'))

type TrackChoice = { kicker: string; next: string; icon: string; current: CourseId; pick: (track: CourseId) => void }
let trackChoice: TrackChoice | undefined
let track: CourseId
const trackScreen = find<HTMLDialogElement>('#track-screen')
const trackCards = Object.values(courses).map((course, i) => {
  const card = document.createElement('button')
  card.type = 'button'
  card.className = 'track-card'
  card.dataset.track = course.id
  card.innerHTML = `<i class="room-art" data-track="${course.id}"></i><span class="kicker-line">${String(i + 1).padStart(2, '0')}</span>
    <strong></strong><small></small>${courseOutline(course)}<b class="tick"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg></b>`
  card.querySelector('strong')!.textContent = course.name
  card.querySelector('small')!.textContent = course.setting
  card.addEventListener('click', () => markTrack(course.id))
  return card
})
trackScreen.querySelector('.track-list')!.append(...trackCards)
function markTrack(id: CourseId) {
  track = id
  for (const card of trackCards) card.setAttribute('aria-pressed', String(card.dataset.track === id))
}
const trackNext = trackScreen.querySelector<HTMLButtonElement>('[data-next]')!
trackNext.addEventListener('click', () => trackChoice?.pick(track))

export function chooseTrack(choice: TrackChoice) {
  trackChoice = choice
  trackScreen.querySelector('.kicker')!.textContent = choice.kicker
  relabel(trackNext, choice.next)
  setIcon(trackNext, choice.icon)
  markTrack(choice.current)
  if (!trackScreen.open) trackScreen.showModal()
  trackCards.find(card => card.dataset.track === choice.current)!.focus()
}
export const closeTracks = () => trackScreen.close()

/** `pick` may take a while, as it downloads the car, and fails if the car could not be loaded. */
type CarChoice = { next: string; icon: string; current: number; pick: (car: GarageCarModel, index: number) => void | Promise<void>; stay?: boolean }
let carChoice: CarChoice | undefined
let picked = 0
const garage = find<HTMLDialogElement>('#garage-screen')
const garageNote = garage.querySelector('.screen-note')!
const garageNext = garage.querySelector<HTMLButtonElement>('[data-next]')!
const carCards = garageCars.map((car, i) => {
  const card = document.createElement('button')
  card.type = 'button'
  card.className = 'car-choice'
  card.innerHTML = '<i class="car-art"></i><strong></strong><b class="tick"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg></b>'
  showCar(card.querySelector<HTMLElement>('.car-art')!, i)
  card.querySelector('strong')!.textContent = car.name
  card.addEventListener('click', () => markCar(i))
  return card
})
garage.querySelector('.car-grid')!.append(...carCards)
function markCar(index: number) {
  picked = index
  garageNote.textContent = ''
  carCards.forEach((card, i) => card.setAttribute('aria-pressed', String(i === index)))
  garage.querySelector('.car-count')!.textContent = `${String(index + 1).padStart(2, '0')} / ${String(garageCars.length).padStart(2, '0')}`
}
garageNext.addEventListener('click', async () => {
  const choice = carChoice, index = picked
  if (!choice || garageNext.disabled) return
  for (const button of [...carCards, garageNext]) button.disabled = true
  const slow = setTimeout(() => { garageNote.textContent = 'Loading ' + garageCars[index].name + '…' }, 250)
  try {
    await choice.pick(garageCars[index], index)
    if (!choice.stay) garage.close()
  } catch (error) {
    console.error(error)
    clearTimeout(slow)
    garageNote.textContent = 'That car didn’t load. Check your connection and try again.'
  } finally {
    clearTimeout(slow)
    for (const button of [...carCards, garageNext]) button.disabled = false
  }
})

export function chooseCar(choice: CarChoice) {
  carChoice = choice
  relabel(garageNext, choice.next)
  setIcon(garageNext, choice.icon)
  markCar(choice.current)
  if (!garage.open) garage.showModal()
  carCards[choice.current].focus()
}

/** Shows the main menu once its picture and lettering are ready, so that it does not appear in pieces. */
export async function mainMenu(note = '') {
  const menu = find('#main-menu')
  menu.querySelector<HTMLElement>('.home-art')!.style.backgroundImage = `url("${hero}")`
  find('#menu-note').textContent = note
  find('main').classList.add('at-menu')
  menu.hidden = false
  const picture = new Image()
  picture.src = hero
  // Someone arriving from outside the game sees the title for a moment. Coming back from a drive does not wait.
  const returning = document.referrer.startsWith(location.origin)
  await Promise.race([
    Promise.allSettled([picture.decode(), document.fonts.load('italic 900 20px Archivo'),
      new Promise(done => setTimeout(done, returning ? 0 : Math.max(0, 1100 - performance.now())))]),
    new Promise(done => setTimeout(done, 6000)),
  ])
}
