// Rooms: small marks by the edge of the picture for what the driver has picked up. Sticky tyres have a ring round them that ticks away over
// their ten seconds. The safety catch stays until it is used, and the battery, spent at once, shows for a moment. The oil has its button.
import { stickyFor } from './power-ups.ts'
import type { PowerUpMotion } from './power-ups.ts'

const flash = 2.2 // s the battery shows

/** Seconds of sticky tyres left, smoothly: the room tells them rounded up to a whole one. */
export function countdown() {
  let left = 0
  return (told: number, seconds: number) => {
    left = told ? Math.max(told - 1, Math.min(told, left - seconds)) : 0
    // Just taken, or taken again: a full ring.
    if (told === stickyFor && left < told - .99) left = told
    return left
  }
}

export function carrying(panel: HTMLElement) {
  const marks = new Map([...panel.querySelectorAll<HTMLElement>('[data-carrying]')].map(mark => [mark.dataset.carrying!, mark]))
  const ring = panel.querySelector<SVGElement>('.left')!, sticky = countdown()
  let battery = 0, was: PowerUpMotion | undefined
  const show = (what: string, on: boolean) => {
    const mark = marks.get(what)!
    if (mark.hidden === on) mark.hidden = !on
    return on
  }
  /** Every frame, with the newest the room has told and the seconds since the last. */
  return (pick: PowerUpMotion | undefined, slot: number | undefined, seconds: number) => {
    battery = pick ? Math.max(0, battery - seconds) : 0
    if (pick !== was) for (const [who, what] of pick?.events ?? []) if (who === slot && what === 'battery') battery = flash
    was = pick
    const [tyres, caught] = (slot !== undefined && pick?.held?.[slot]) || [0, 0], left = sticky(tyres, seconds)
    if (tyres) ring.style.strokeDashoffset = (100 - left / stickyFor * 100).toFixed(1)
    marks.get('sticky')!.classList.toggle('ending', left < 3)
    const shown = [show('sticky', tyres > 0), show('catch', !!caught), show('battery', battery > 0)].some(Boolean)
    if (panel.hidden === shown) panel.hidden = !shown
  }
}
