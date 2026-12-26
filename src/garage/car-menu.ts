import { activeModel, chooseModel } from '../profile.ts'
// The car button beside "Back to the game", and the menu it opens. The choice is remembered in this browser.
import { carsInOrder, garageCars } from './cars.ts'
import type { GarageCarModel } from './cars.ts'
import { popup } from './popup.ts'

const stored = 'tabletop-rally:garage-car'

/** The car picked last time, or the first in the list. */
export function savedCar(): GarageCarModel {
  if (activeModel !== undefined) return garageCars[activeModel] ?? garageCars[0]
  let id: string | null = null
  try { id = localStorage.getItem(stored) } catch { /* storage is blocked: start with the first car */ }
  return garageCars.find(car => car.id === id) ?? carsInOrder[0]
}

/** Remembers the car. A saved profile keeps its own default, so with one the choice lasts for this tab. */
export function saveCar(car: GarageCarModel) {
  if (activeModel !== undefined) chooseModel(garageCars.indexOf(car))
  else try { localStorage.setItem(stored, car.id) } catch { /* not remembered, still picked */ }
}

/** `pick` swaps the car on the track, and fails if the new one could not be loaded. */
export function carMenu(first: GarageCarModel, pick: (car: GarageCarModel) => Promise<void>) {
  const toggle = document.querySelector<HTMLButtonElement>('#car-toggle')!
  const menu = document.querySelector<HTMLElement>('#car-menu')!
  const list = menu.querySelector<HTMLElement>('.car-list')!
  const note = menu.querySelector<HTMLElement>('.car-note')!
  let current = first
  const cards = carsInOrder.map(car => {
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
  const mark = () => cards.forEach((card, i) => card.setAttribute('aria-pressed', String(carsInOrder[i] === current)))
  const open = popup(toggle, menu, () => {
    note.textContent = ''
    cards[carsInOrder.indexOf(current)].focus({ preventScroll: true })
  })
  async function choose(car: GarageCarModel, card: HTMLButtonElement) {
    if (car === current) return open(false)
    for (const each of cards) each.disabled = true
    card.classList.add('loading')
    note.textContent = 'Loading ' + car.name + '…'
    try {
      await pick(car)
      current = car
      mark()
      saveCar(car)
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
  return { get open() { return !menu.hidden } }
}
