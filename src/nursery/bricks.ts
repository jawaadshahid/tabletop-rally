// What a car does on the studs of the brick roads, to be seen and heard: its body bobbles and its wheels clack. Neither moves the car
// itself, so nothing here is sent to a room; what the studs do to its driving is in hazards.ts.
import type { hazardSounds } from '../audio.ts'
import type { NurseryHazards } from './hazards.ts'

type Car = { x: number; y: number; z: number; heading: number; vx: number; vy: number; phase: string; wreck?: object }

/** Is this car driving on studs? */
export const onStuds = (studs: NurseryHazards['studs'], { x, y, z, phase }: Pick<Car, 'x' | 'y' | 'z' | 'phase'>) =>
  (phase === 'surface' || phase === 'landed') && z > 3 && z < 120 && studs.some(a => x > a.x0 && x < a.x1 && y > a.y0 && y < a.y1)

const apart = 36.35                               // units from one stud to the next: .0667 m, as studs() in art/nursery/furniture.py
const wheelX = 11.3, wheelY = 8.2, turn = 2 * Math.PI / apart
const high = 4.4, tilt = .1, roll = .09           // the most the studs lift it, in units (about a pixel each), and lean it, in radians
// At speed the studs pass too quickly for the eye, so the body also rocks more slowly, over two or three of them at a time: how far to the side, and radians.
const swing = { side: 1.8, roll: .09, yaw: .05 }, slow = turn / 2.6
const crawl = 40, brisk = 260                     // units/s: a car that hardly moves sits flat, and one this fast bobbles fully

/** How high the road is under one wheel, 0 to 1. The rows are skewed a little, so that the wheels on the two sides never rise together. */
const stud = (x: number, y: number) => .5 + .25 * (Math.sin(turn * (x + .37 * y)) + Math.sin(turn * (y - .29 * x)))
/** How the studs move a car's body: up and to its right in units, and pitch, roll and yaw in radians. It goes by where the car is, so it quickens with the car. */
export function bobble({ x, y, heading, vx, vy }: Pick<Car, 'x' | 'y' | 'heading' | 'vx' | 'vy'>) {
  const cos = Math.cos(heading), sin = Math.sin(heading), much = Math.max(0, Math.min(1, (Math.hypot(vx, vy) - crawl) / (brisk - crawl)))
  const at = (along: number, across: number) => stud(x + along * cos - across * sin, y + along * sin + across * cos)
  const [fr, fl, br, bl] = [at(wheelX, wheelY), at(wheelX, -wheelY), at(-wheelX, wheelY), at(-wheelX, -wheelY)]
  // Two swings of different lengths, so that no two rocks are alike.
  const rock = .6 * Math.sin(slow * (x + .8 * y)) + .4 * Math.sin(1.6 * slow * (y - .7 * x))
  return {
    up: much * high * (fr + fl + br + bl) / 4, side: much * swing.side * rock, pitch: much * tilt * (fr + fl - br - bl) / 2,
    roll: much * (roll * (fl + bl - fr - br) / 2 + swing.roll * rock), yaw: much * swing.yaw * Math.sin(1.3 * slow * (x - .6 * y) + 1),
  }
}

const every = 24, jumped = 120, loud = .5         // units rolled from one clack to the next; units in a frame that mean it was put somewhere else
/** Hollow plastic under the wheels: a clack each time a car has rolled so far, higher and lower in turn. Call every frame for each car that can be heard. */
export function studSounds(studs: NurseryHazards['studs'], sound: ReturnType<typeof hazardSounds>) {
  const wheels: { x: number; y: number; gone: number; count: number }[] = []
  return (i: number, car: Car, view: { x: number; y: number }) => {
    const was = wheels[i] ??= { x: car.x, y: car.y, gone: 0, count: 0 }, rolled = Math.hypot(car.x - was.x, car.y - was.y)
    was.x = car.x
    was.y = car.y
    if (car.wreck || rolled > jumped || !onStuds(studs, car)) { was.gone = 0; return }
    was.gone += rolled
    if (was.gone < every) return
    was.gone %= every
    // They take turns, so that one can start before the last has ended. To be quieter it is put further off.
    const low = was.count++ % 2, own = 1 + .07 * Math.sin(was.count * 2.4), from = { x: car.x + 540 * (1 - loud), y: car.y }
    for (const [name, hz, end, seconds, noise] of [['clack', low ? 620 : 840, low ? 310 : 430, .04, false], ['tick', 2600, 1300, .022, true]] as const) {
      sound(name + i + '.' + (1 - low), false, view, from, hz, end, seconds)
      sound(name + i + '.' + low, false, view, from, hz, end, seconds)
      sound(name + i + '.' + low, true, view, from, hz * own, end * own, seconds, noise)
    }
  }
}
