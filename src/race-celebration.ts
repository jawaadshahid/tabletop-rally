import type { RoomSnapshot, RoundVictory } from './room-protocol.ts'

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const colours = ['#f3c877', '#ed876c', '#83d2b9', '#91bce7', '#f4e8ca']
let active: { slot: number; began: number; duration: number; pose?: RoundVictory } | undefined
let timer: number | undefined

function hide() {
  clearTimeout(timer)
  active = undefined
  document.querySelector('#race-celebration')?.remove()
  document.body.classList.remove('celebrating-win')
}

export function presentWin(previous?: RoomSnapshot, current?: RoomSnapshot) {
  if (!current || current.race.phase === 'practice' ||
    current.race.phase === 'racing' && previous?.race.phase === 'countdown' ||
    current.race.phase === 'countdown' && previous?.race.phase === 'finished') {
    if (active) hide()
    return
  }
  if (previous?.race.phase !== 'racing') return
  const { race } = current
  const final = race.phase === 'finished'
  const slot = final ? race.order[0]
    : race.phase === 'countdown' && current.round !== previous.round ? race.roundWinner : undefined
  if (slot === undefined) return
  const duration = final ? 3100 : 2500
  hide()
  const overlay = document.createElement('div')
  overlay.id = 'race-celebration'
  const title = document.createElement('p')
  title.setAttribute('role', 'status')
  const name = current.players.find(player => player.slot === slot)?.name || `Driver ${slot + 1}`
  title.textContent = `${name} wins the ${final ? 'race' : 'round'}!`
  overlay.append(title)
  if (!reducedMotion.matches) for (let i = 0; i < (final ? 48 : 24); i++) {
    const piece = document.createElement('i')
    piece.setAttribute('aria-hidden', 'true')
    piece.style.background = colours[i % colours.length]
    piece.style.setProperty('--x', `${(Math.random() - .5) * 86}vw`)
    piece.style.setProperty('--peak', `${-11 - Math.random() * 37}vh`)
    piece.style.setProperty('--spin', `${(Math.random() - .5) * 840}deg`)
    piece.style.setProperty('--delay', `${i % 8 * 16}ms`)
    piece.style.setProperty('--flight', final ? '2.65s' : '2.05s')
    overlay.append(piece)
  }
  document.querySelector('main')!.append(overlay)
  document.body.classList.add('celebrating-win')
  active = { slot, began: performance.now(), duration, pose: final ? undefined : race.roundVictory }
  timer = window.setTimeout(hide, duration)
}

export function victoryCamera() {
  if (!active) return
  const progress = Math.min(1, (performance.now() - active.began) / active.duration)
  const ease = (t: number) => t * t * (3 - 2 * t)
  const push = reducedMotion.matches ? 0 : ease(Math.min(1, progress / .43))
  const pull = ease(Math.max(0, (progress - .66) / .34))
  const blend = push * (1 - pull)
  return { slot: active.slot, pose: active.pose, showGrid: progress >= .66,
    push, pull, orbit: blend * (.18 + .65 * progress), zoom: 1 + .88 * blend }
}
