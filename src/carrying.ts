// Rooms: small marks by the edge of the picture for what the driver has picked up. The battery has a ring round it that goes down as its
// boost is used. The safety catch stays until it is needed. What waits for a press has its button.
import { superFor } from './power-ups.ts'
import type { PowerUpMotion } from './power-ups.ts'

export function carrying(panel: HTMLElement) {
  const marks = new Map([...panel.querySelectorAll<HTMLElement>('[data-carrying]')].map(mark => [mark.dataset.carrying!, mark]))
  const cell = marks.get('battery')!, ring = cell.querySelector<SVGElement>('.left')!
  const show = (what: string, on: boolean) => {
    const mark = marks.get(what)!
    if (mark.hidden === on) mark.hidden = !on
    return on
  }
  /** Every frame, with the newest the room has told. */
  return (pick: PowerUpMotion | undefined, slot: number | undefined) => {
    const [caught, , , boost = 0] = (slot !== undefined && pick?.held?.[slot]) || [0, 0, 0]
    if (boost) ring.style.strokeDashoffset = (100 - boost / superFor * 100).toFixed(1)
    // Its last second and a half blinks.
    cell.classList.toggle('ending', boost < 1.5)
    const shown = [show('catch', !!caught), show('battery', boost > 0)].some(Boolean)
    if (panel.hidden === shown) panel.hidden = !shown
  }
}
