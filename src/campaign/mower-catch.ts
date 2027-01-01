// What is shown when the mower has the car: it rolls on over it, chokes, and throws the car up out of its grass box, where it lands
// again and the lid shuts on it. Funny, never grim. Only the timing is here, so that a test can read it: the page draws it.
// Times are seconds from the catch, lengths game units and turns radians.

/** `over`: the car is under the middle of the deck and the mower has stopped. `pop`: the lid flies open and the car comes out of the
 *  grass box. `land`: it is back in and the lid shuts. `end`: back to the grid. */
export const catchTimes = { over: .45, pop: 1, land: 1.75, end: 2.2 }
/** units the mower rolls on after the catch, which puts the car under the middle of its deck. */
export const rollOn = 195
/** units above the grass box that the car is thrown. */
export const thrown = 430
/** s before a driver who has seen it once can cut it short. */
export const watchFor = .4

const part = (v: number) => Math.max(0, Math.min(1, v))

export function catchScene(t: number) {
  const { over, pop, land, end } = catchTimes
  const rolling = part(t / over), flying = part((t - pop) / (land - pop))
  return {
    done: t >= end,
    /** units the mower has rolled on since the catch: quick at first, then stopped. */
    roll: rollOn * (1 - (1 - rolling) ** 3),
    /** 'hit': on the road still, knocked round. 'under': out of sight beneath the deck. 'thrown': in the air above the grass box.
     *  'boxed': inside it, out of sight again. */
    car: (t < over * .55 ? 'hit' : t < pop ? 'under' : t < land ? 'thrown' : 'boxed') as 'hit' | 'under' | 'thrown' | 'boxed',
    /** How far round the car has been knocked, or has tumbled since it was thrown. */
    spin: t < pop ? rolling * 2.2 : flying * Math.PI * 6,
    /** units above the grass box. */
    height: t >= pop && t < land ? thrown * 4 * flying * (1 - flying) : 0,
    /** 0 shut, 1 open. */
    lid: t < pop ? 0 : t < land ? part((t - pop) / .1) : 1 - part((t - land) / .07),
    /** 0 to 1: how hard the mower shakes. Hardest as it chokes on the car, and once more when the lid slams. */
    shudder: t < over ? 0 : t < pop ? 1 - .6 * (t - over) / (pop - over) : t < land ? .2 : Math.max(0, .6 - (t - land) * 2.5),
    /** Its engine against full revs: it dies away as it chokes. */
    revs: 1 - .65 * part(t / pop),
  }
}
