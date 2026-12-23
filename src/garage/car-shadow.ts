// The car's baked shadow, laid over whatever is under it: a small sheet of cloth rather than a stiff card, so it
// bends up a ramp or down a kerb and never cuts through a tilted car.
import type { GarageWorld } from './garage-physics.ts'

export const shadowCells = 16         // squares along each side of the sheet
const above = 1.9                     // how far over the ground it lies
const climb = 24                      // ground this far above the car's own still catches its shadow
const edge = 40                       // past a drop deeper than this there is no shadow
const bodyLong = 24, bodyWide = 15    // the part of the sheet that lies under the car, in units

const headings = 36                   // baked shadows, one for each 10 degrees the car can point

/** The two baked shadows either side of a car pointing this way, in radians, and how much of the second to mix in: 0 points
 * along +x, and they go round with the heading. */
export function shadowTurn(heading: number) {
  const at = heading / (2 * Math.PI) * headings, first = Math.floor(at), wrap = (step: number) => (step % headings + headings) % headings
  return { first: wrap(first), second: wrap(first + 1), mix: at - first }
}

type Pose = { x: number; y: number; z: number; heading: number; pitch: number; roll: number; lift?: number }

/** How strong the shadow is on ground this far below the ground under the car: soft and faint down a step. */
export const shadowStrength = (drop: number) => 1 - .92 * Math.max(0, Math.min(1, (drop - 8) / 16))

/**
 * Where each corner of the sheet lies, as x, y, z in game units, row by row, for a sheet reaching `half` each way
 * from `at` in the car's frame. A corner over a deep drop is NaN: leave out the squares that touch it.
 */
export function drapeShadow(support: GarageWorld['support'], car: Pose, at: { x: number; y: number; height: number }, half: number, out: Float32Array) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  const nose = Math.tan(car.pitch), lean = Math.tan(car.roll)
  for (let row = 0, k = 0; row <= shadowCells; row++) {
    const across = (row / shadowCells * 2 - 1) * half
    for (let column = 0; column <= shadowCells; column++, k += 3) {
      const along = (column / shadowCells * 2 - 1) * half
      const x = at.x + along * cos - across * sin, y = at.y + along * sin + across * cos
      const ground = support(x, y, at.height, climb)?.height ?? -Infinity
      let z = ground < at.height - edge ? NaN : ground + above
      // Under the car itself, stay below its floor.
      const dx = x - car.x, dy = y - car.y
      const u = dx * cos + dy * sin, v = dy * cos - dx * sin
      if (Math.abs(u) < bodyLong && Math.abs(v) < bodyWide) z = Math.min(z, car.z + (car.lift ?? 0) + nose * u - lean * v + above)
      out[k] = x
      out[k + 1] = y
      out[k + 2] = z
    }
  }
}
