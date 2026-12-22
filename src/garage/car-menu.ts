// The car button beside "Back to the game", and the menu it opens. The choice is remembered in this browser.
import './car-menu.css'
import { garageCars } from './cars.ts'
import type { GarageCarModel } from './cars.ts'

const stored = 'tabletop-rally:garage-car'

/** The car picked last time, or the first in the list. */
export function savedCar(): GarageCarModel {
  let id: string | null = null
  try { id = localStorage.getItem(stored) } catch { /* storage is blocked: start with the first car */ }
  return garageCars.find(car => car.id === id) ?? garageCars[0]
}

/** `pick` swaps the car on the track, and fails if the new one could not be loaded. */
export function carMenu(first: GarageCarModel, pick: (car: GarageCarModel) => Promise<void>) {
  const toggle = document.querySelector<HTMLButtonElement>('#car-toggle')!
  const menu = document.querySelector<HTMLElement>('#car-menu')!
  const list = menu.querySelector<HTMLElement>('.car-list')!
  const note = menu.querySelector<HTMLElement>('.car-note')!
  let current = first
  const cards = garageCars.map(car => {
    const card = document.createElement('button')
    const picture = document.createElement('img')
    card.type = 'button'
    picture.src = car.picture
    picture.alt = ''
    picture.width = 192
    picture.height = 120
    card.append(picture, car.name)
    card.addEventListener('click', () => void choose(car, card))
    list.append(card)
    return card
  })
  const mark = () => cards.forEach((card, i) => card.setAttribute('aria-pressed', String(garageCars[i] === current)))
  function open(show: boolean) {
    if (menu.hidden === !show) return
    menu.hidden = !show
    toggle.setAttribute('aria-expanded', String(show))
    note.textContent = ''
    if (show) cards[garageCars.indexOf(current)].focus({ preventScroll: true })
    // Hand the keyboard back to driving: a focused button would answer Enter and Space.
    else (document.activeElement as HTMLElement | null)?.blur()
  }
  async function choose(car: GarageCarModel, card: HTMLButtonElement) {
    if (car === current) return open(false)
    for (const each of cards) each.disabled = true
    card.classList.add('loading')
    note.textContent = 'Loading ' + car.name + '…'
    try {
      await pick(car)
      current = car
      mark()
      try { localStorage.setItem(stored, car.id) } catch { /* not remembered, still picked */ }
      open(false)
    } catch (error) {
      console.error(error)
      note.textContent = 'That car didn’t load. Check your connection and try again.'
    } finally {
      for (const each of cards) each.disabled = false
      card.classList.remove('loading')
    }
  }
  mark()
  toggle.disabled = false
  toggle.addEventListener('click', () => open(menu.hidden))
  addEventListener('pointerdown', event => {
    if (!menu.contains(event.target as Node) && !toggle.contains(event.target as Node)) open(false)
  })
  addEventListener('keydown', event => { if (event.code === 'Escape') open(false) })
  return { get open() { return !menu.hidden } }
}
