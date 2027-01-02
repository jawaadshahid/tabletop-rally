// Where the run down the stripes is seen from, behind the car (long-grass-page.ts), with the mower closing. No drawing here, so that a test can
// see that the camera is never in the mower, nor the mower in front of the car.
// All in units; the mower (real-mower.ts) is measured back from its front edge, and to the side from its middle.

/** How far back over the front of its deck the camera goes at most: behind that stands the engine. */
const overDeck = 45
/** How high the mower is, from its front edge to this far back, and then from there to the next: its deck, its engine, its grass box and its handle. */
export const mowerShape: [back: number, high: number][] = [[15, 75], [70, 125], [260, 245], [560, 245], [640, 410]]
const ease = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }

/** How high a camera has to be there to be well clear of it. */
export const clearOf = (back: number, aside = 0) => back > 700 ? 0 : Math.max(0, Math.min(back > 470 ? 460 : 300, 75 + 2.6 * (back + 20))) * (1 - ease((Math.abs(aside) - 165) / 70))

/** How far behind the car, how high and how much wider than usual, in degrees. `near` is 0 with the mower out of the picture and 1 with it right
 *  behind, and `gap` how far it is behind the car. */
export function chaseView(near: number, gap: number) {
  const wanted = 115 + 150 * near, back = Math.min(wanted, Math.max(0, gap) + overDeck), pushed = wanted - back
  // `near` is a moment behind what the mower does: when it lunges, the camera gets up in time all the same.
  return { back, high: Math.max(72 + 150 * near + .5 * pushed, clearOf(back - gap)), wider: .05 * pushed }
}
