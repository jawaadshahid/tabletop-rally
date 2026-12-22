// Friends' names over their cars, and in elimination everybody's lives.
import { startingLives } from '../room-protocol.ts'

type Tag = { x: number; y: number; name: string; colour: string; fade: number; lives?: number }

/** Call with the cars to label, by slot, and where each label goes on the page. */
export function nameTags() {
  const page = document.querySelector('main')!
  const tags: { node: HTMLElement; name: HTMLElement; lives: HTMLElement }[] = []
  return (cars: (Tag | undefined)[]) => cars.forEach((car, slot) => {
    if (!car) {
      if (tags[slot]) tags[slot].node.hidden = true
      return
    }
    if (!tags[slot]) {
      const node = document.createElement('p'), name = document.createElement('bdi'), lives = document.createElement('span')
      node.className = 'name-tag'
      node.append(name, lives)
      page.append(node)
      tags[slot] = { node, name, lives }
    }
    const { node, name, lives } = tags[slot]
    node.hidden = false
    if (name.textContent !== car.name) name.textContent = car.name
    const pips = car.lives === undefined ? '' : '●'.repeat(car.lives) + '○'.repeat(startingLives - car.lives)
    if (lives.textContent !== pips) lives.textContent = pips
    node.style.setProperty('--colour', car.colour)
    node.style.opacity = String(car.fade)
    node.style.transform = `translate(${car.x.toFixed(1)}px, ${car.y.toFixed(1)}px) translate(-50%, -100%)`
  })
}
