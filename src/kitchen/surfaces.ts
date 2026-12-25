// What each thing that cars drive on does to a car: how its body moves over it and what its wheels sound like, so that tiles, dough, honey
// and steel bars never feel alike. Only the picture and the sound change here: the grip, and all of the driving, belong to the track.
import type { KitchenHazards } from './hazards.ts'

type Spot = { x: number; y: number; z: number }
type Car = Spot & { heading: number; phase: string }
/** How wheels sound on it: one sound every so many units, from one pitch to another, for how long, how loud (0 to 1), and whether it is
 *  noise or a note. `wild` is how much each differs from the last. */
type Voice = { every: number; hz: number; end: number; seconds: number; loud: number; noise?: boolean; wild?: number }
/** `bumps`: how high it is at a spot, in units, under one wheel. It may be below 0 where wheels sink in. `tilt`: how much of that leans the car.
 *  `rattle`: bars that shake the whole car, `far` units up and to both sides, with a jolt `every` so many units
 *  along the road: small and quick over the sink, where they lie close, and bigger and slower in the dishwasher, where they are further apart. */
type Feel = { bumps(x: number, y: number): number; tilt: number; voices: Voice[]; rattle?: { along: 'x' | 'y'; far: number; every: number } }

const fract = (v: number) => v - Math.floor(v)
const speck = (i: number, j: number) => fract(Math.sin(i * 127.1 + j * 311.7) * 43758.5453)
/** Smooth lumps, -1 to 1, about `size` units across. */
export function lumps(x: number, y: number, size: number) {
  const i = Math.floor(x / size), j = Math.floor(y / size), u = fract(x / size), v = fract(y / size), s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v)
  const top = speck(i, j) * (1 - s) + speck(i + 1, j) * s, low = speck(i, j + 1) * (1 - s) + speck(i + 1, j + 1) * s
  return 2 * (top * (1 - t) + low * t) - 1
}
/** Rounded ridges this far apart, 0 to 1. */
const ridges = (v: number, gap: number) => .5 + .5 * Math.cos(2 * Math.PI * v / gap)
/** The floor's tiles, 200 mm: the joints run through the middle of the room. Wider here than they are drawn, to be seen at speed. */
export const tile = 109
const joint = (v: number) => Math.max(0, 1 - Math.abs(v - Math.round(v / tile) * tile) / 9)

export const feels = {
  steel: { bumps: (x, y) => .45 * ridges(y, 17) + .25 * ridges(y + .2 * x, 11), tilt: .7, rattle: { along: 'y', far: 1.2, every: 12 }, voices: [
    { every: 14.7, hz: 2350, end: 2200, seconds: .11, loud: 1, wild: .3 }, { every: 14.7, hz: 4200, end: 2600, seconds: .035, loud: 1, noise: true }] },
  wire: { bumps: (x, y) => 1.1 * ridges(x, 21) + .5 * ridges(x + .3 * y, 13), tilt: .7, rattle: { along: 'x', far: 2.6, every: 15.5 }, voices: [
    { every: 14, hz: 980, end: 920, seconds: .06, loud: 1, wild: .3 }, { every: 14, hz: 1500, end: 520, seconds: .035, loud: 1, noise: true }] },
  // Two small thumps as the front wheels and then the back ones cross a joint; kitchenSounds times these by the joints themselves.
  tiles: { bumps: (x, y) => -.8 * Math.max(joint(x), joint(y)), tilt: .8, voices: [{ every: 0, hz: 430, end: 190, seconds: .055, loud: .45 }] },
  wood: { bumps: (x, y) => .3 * lumps(x, y, 16), tilt: .5, voices: [{ every: 34, hz: 460, end: 300, seconds: .05, loud: .4, wild: .3 }] },
  // The chopping board, scored all over by the knife.
  scored: { bumps: (x, y) => .45 * ridges(x + .35 * y, 15) + .25 * lumps(x, y, 9), tilt: .6, voices: [
    { every: 19, hz: 820, end: 560, seconds: .045, loud: .65, wild: .5 }, { every: 27, hz: 1900, end: 1100, seconds: .035, loud: .5, noise: true }] },
  // Soft: wheels sink in and the car wallows. A dull pat, low and short, with nothing wet in it.
  dough: { bumps: (x, y) => -.7 + 1.1 * lumps(x, y, 46), tilt: 1, voices: [{ every: 40, hz: 620, end: 230, seconds: .11, loud: 1, noise: true }, { every: 61, hz: 150, end: 90, seconds: .08, loud: .6 }] },
  // Thick: it drags the nose down and lets go again.
  honey: { bumps: (x, y) => -1 + .8 * lumps(x, y, 30), tilt: 1.2, voices: [{ every: 26, hz: 520, end: 1500, seconds: .13, loud: 1, noise: true, wild: .4 }] },
  biscuit: { bumps: (x, y) => .9 * lumps(x, y, 12) + .4 * lumps(x, y, 7), tilt: .8, voices: [{ every: 13, hz: 2600, end: 900, seconds: .045, loud: .8, noise: true, wild: .6 }] },
  // Padded cotton over a springy board.
  padding: { bumps: (x, y) => -.4 + 1.0 * lumps(x, y, 60), tilt: .9, voices: [{ every: 34, hz: 1000, end: 480, seconds: .10, loud: .85, noise: true }] },
  cheese: { bumps: (x, y) => -1.5 * Math.max(0, lumps(x, y, 19)), tilt: .9, voices: [{ every: 24, hz: 390, end: 230, seconds: .07, loud: .6, wild: .4 }] },
  // Frozen over: a fine tremble, and a crunch.
  frost: { bumps: (x, y) => .5 * lumps(x, y, 9), tilt: .7, voices: [{ every: 18, hz: 5200, end: 3000, seconds: .05, loud: .3, noise: true, wild: .4 }] },
  // Along the prongs: next to no bumps, and a thin hum of steel.
  prongs: { bumps: (x, y) => .3 * lumps(x, y, 8), tilt: .9, voices: [{ every: 22, hz: 1650, end: 1600, seconds: .08, loud: .4, wild: .12 }] },
  china: { bumps: (x, y) => .6 * ridges(x, 40) + .2 * lumps(x, y, 14), tilt: .6, voices: [{ every: 30, hz: 1900, end: 1780, seconds: .07, loud: .4, wild: .25 }] },
  // A drawer with nothing under it but air.
  drawer: { bumps: (x, y) => .4 * lumps(x, y, 20), tilt: .6, voices: [{ every: 28, hz: 330, end: 190, seconds: .09, loud: .75, wild: .2 }] },
  // Slippery and wet: the car floats and sways, and the tyres hiss.
  slick: { bumps: (x, y) => .6 * lumps(x, y, 40), tilt: 1.1, voices: [{ every: 30, hz: 1500, end: 600, seconds: .10, loud: .35, noise: true }] },
} satisfies Record<string, Feel> as Record<string, Feel>
export type FeelName = 'steel' | 'wire' | 'tiles' | 'wood' | 'scored' | 'dough' | 'honey' | 'biscuit' | 'padding' | 'cheese' | 'frost' | 'prongs' | 'china' | 'drawer' | 'slick'

/** What the track calls each kind of surface. Anything else, such as polished stone, is smooth; the places in `feels` of the layout go first. */
const kinds: Record<string, FeelName> = { bridge: 'steel', floor: 'tiles', ramp: 'wood', flour: 'dough', honey: 'honey', spill: 'frost', plates: 'china', drawer: 'drawer', soap: 'slick', egg: 'slick' }
type Support = (x: number, y: number, z: number) => { kind: string; height: number } | undefined

/** What this car's wheels are on, if it is anything that can be felt. */
export function feelUnder({ feels: places }: Pick<KitchenHazards, 'feels'>, support: Support, car: Spot & { phase: string }): FeelName | undefined {
  if (car.phase !== 'surface' && car.phase !== 'landed') return undefined
  const under = support(car.x, car.y, car.z)
  if (!under || Math.abs(under.height - car.z) > 6) return undefined
  return places.find(p => p.kind === under.kind && Math.abs(car.z - p.z) < p.high && Math.abs(car.x - p.x) < p.halfX && Math.abs(car.y - p.y) < p.halfY)?.feel ?? kinds[under.kind]
}

const wheelX = 11.3, wheelY = 8.2, most = .12
/** From the camera, high over the road, one unit is about a pixel: the lumps are drawn this many times as high as they are, to be seen. */
const seen = 2
const within = (v: number) => Math.max(-most, Math.min(most, v))
/** How it moves the car's body: up and to its right in units, and pitch, roll and yaw in radians, from how high it is under each wheel. It goes by where the car
 *  is, so it quickens with the car and is still when the car is. */
export function sway(name: FeelName, { x, y, heading }: Pick<Car, 'x' | 'y' | 'heading'>) {
  const { bumps, tilt, rattle } = feels[name], cos = Math.cos(heading), sin = Math.sin(heading)
  const at = (along: number, across: number) => bumps(x + along * cos - across * sin, y + along * sin + across * cos)
  const [fr, fl, br, bl] = [at(wheelX, wheelY), at(wheelX, -wheelY), at(-wheelX, wheelY), at(-wheelX, -wheelY)]
  // A jolt spans two or three bars: each single one would be too quick for a screen. The three swings differ, so that no two jolts are alike.
  const p = rattle ? (rattle.along === 'x' ? x : y) * Math.PI / rattle.every : 0, far = rattle?.far ?? 0
  return {
    up: seen * (fr + fl + br + bl) / 4 + far * Math.abs(Math.sin(p)), side: .6 * far * Math.sin(1.37 * p + 1),
    pitch: within(seen * tilt * (fr + fl - br - bl) / 2 / (2 * wheelX) + .030 * far * Math.sin(p + .8)),
    roll: within(seen * tilt * (fl + bl - fr - br) / 2 / (2 * wheelY) + .036 * far * Math.sin(1.37 * p)), yaw: .024 * far * Math.sin(.83 * p + 2),
  }
}
/** Which tiles the front and the back wheels are on: when either changes, they have crossed a joint. */
export const tilesUnder = ({ x, y, heading }: Pick<Car, 'x' | 'y' | 'heading'>) => [1, -1].map(end => {
  const dx = end * wheelX * Math.cos(heading), dy = end * wheelX * Math.sin(heading)
  return Math.floor((x + dx) / tile) + ',' + Math.floor((y + dy) / tile)
})
