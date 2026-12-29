// A design experiment, for solo drives opened with ?camera=chase: the view turns with the car, so the way it is going is
// always up the screen and the steering bar never swaps over. The usual camera holds still (isometric.ts).
type Car = { heading: number; phase?: string }

const settle = 120           // milliseconds, twice over: it eases into a bend and out of it
const fastest = 5            // radians a second: a car that is spun round does not whip the view round with it
const further = .82          // a little further out than usual, as a wide screen shows less ahead of the car than to its sides
const ahead = 75             // and the car sits below the middle, for the same reason
// The heading that is up the screen while the camera holds still: it looks from the 45 degree side.
const usual = -3 * Math.PI / 4

const turned = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

export const chaseWanted = (page: URL) => page.searchParams.get('camera') === 'chase'

export function chaseCamera() {
  /** The heading that is up the screen, and how fast it is coming round. */
  let up: number | undefined, pace = 0
  return {
    /** How far the view has turned from the usual one. */
    get orbit() { return up === undefined ? 0 : turned(up - usual) },
    /** One picture later, `delta` milliseconds on. `reset` is a recovery. A wreck is watched from where it happened. */
    step(car: Car, delta: number, reset = false) {
      if (up === undefined || reset) {
        up = car.heading
        pace = 0
      } else if (car.phase === 'crashed') pace = 0
      else {
        // A spring that never swings past, exact for any gap between pictures.
        const time = Math.min(50, delta) / 1000, w = 1000 / settle, off = turned(up - car.heading)
        const push = (pace + w * off) * time, left = Math.exp(-w * time)
        const next = (off + push) * left - off
        pace = Math.max(-fastest, Math.min(fastest, (pace - w * push) * left))
        up = turned(up + Math.max(-fastest * time, Math.min(fastest * time, next)))
      }
    },
    /** What to look at, and how, to follow `view`. */
    frame(view: { x: number; y: number; z: number }) {
      const along = up ?? usual
      return { view: { x: view.x + Math.cos(along) * ahead, y: view.y + Math.sin(along) * ahead, z: view.z },
        effect: { orbit: turned(along - usual), zoom: further } }
    },
  }
}
