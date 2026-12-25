// What a car sounds like: revs from its speed, squeal from its slip, and one engine note per car, all worked out here
// from numbers rather than recordings. sound.ts plays it.
import { maxRoadSpeed } from '../driving.ts'

/** An engine's character. */
export type Engine = {
  cylinders: number
  /** Revs per minute at a standstill and flat out: a real engine's idle, but a lower top, to keep the note a growl. */
  idle: number
  top: number
  /** 0 fires evenly, like a V12. Towards 1 the beats bunch up into a V8's burble. */
  lope: number
  /** The pitches its exhaust booms at, in Hz, lowest first. They stay put as the revs climb, as a real pipe's do. */
  pipes: [number, number]
  /** Breath and grit against tone, 0 to 1. */
  rasp: number
  /** How far the sound opens up under power, in Hz. */
  bright: number
  /** Turbo whistle, 0 to 1. */
  whistle?: number
}

export const loopRevs = 3000        // the revs the loop below is made at
const loopCycles = 12

/** One seamless loop of the engine at `loopRevs`: a burst down the exhaust each time a cylinder fires. */
export function engineLoop(engine: Engine, rate: number) {
  const cycle = 120 / loopRevs * rate           // two turns of the crank fire every cylinder once
  const loop = new Float32Array(Math.round(cycle * loopCycles))
  // The same engine always comes out the same.
  let seed = engine.cylinders * 7919 + engine.top
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const beat = cycle / engine.cylinders
  const length = Math.min(loop.length, Math.round(rate * .045))
  for (let c = 0; c < loopCycles; c++) {
    // No two turns of a real engine are quite alike.
    const mood = .86 + .28 * random()
    for (let k = 0; k < engine.cylinders; k++) {
      const late = engine.lope * beat * .38 * Math.sin(k * 2.4 + 1)
      const start = Math.round(c * cycle + k * beat + late + loop.length)
      // One bank of cylinders is louder than the other, which puts a rumble an octave under the beat.
      const strength = mood * (1 - (.3 + engine.lope * .35) * (k % 2)) * (.85 + .3 * random())
      let hiss = 0
      for (let i = 0; i < length; i++) {
        const t = i / rate
        hiss += (random() * 2 - 1 - hiss) * .12
        // A thump of gas, falling in pitch as it leaves the pipe.
        const thump = Math.sin(2 * Math.PI * (62 * t + 1.1 * (1 - Math.exp(-t * 160)))) * Math.exp(-t * 95)
        loop[(start + i) % loop.length] += strength * (thump * (1 - engine.rasp) + hiss * engine.rasp * 5 * Math.exp(-t * 170))
      }
    }
  }
  const middle = loop.reduce((sum, v) => sum + v, 0) / loop.length
  let power = 0
  for (let i = 0; i < loop.length; i++) { loop[i] -= middle; power += loop[i] ** 2 }
  // Every engine equally loud, whatever its shape.
  const scale = .2 / Math.sqrt(power / loop.length)
  return loop.map(v => v * scale)
}

const gears = [.3, .54, .8, 1.32]     // the share of top road speed each gear runs out at (boost goes past 1)
/** The gear for a speed, holding on to the one it is in for a little so it does not hunt between two. */
export function gearFor(speed: number, gear: number) {
  const share = Math.abs(speed) / maxRoadSpeed
  while (gear < gears.length - 1 && share > gears[gear]) gear++
  while (gear > 0 && share < gears[gear - 1] * .86) gear--
  return gear
}
/** Revs per minute in a gear at a speed. In the air, or with the tyres spinning, the engine runs free. */
export function revsFor(engine: Engine, speed: number, gear: number, gas: boolean, free: boolean) {
  const share = Math.min(1, Math.abs(speed) / maxRoadSpeed / gears[gear])
  const held = share * (gear ? 1 : .94) + (gas ? .06 : 0)
  return engine.idle + (engine.top - engine.idle) * Math.min(1, free && gas ? Math.max(.9, held) : held)
}

/** How hard the tyres are squealing, 0 to 1: sliding sideways, or braking hard at speed. Never in the air. */
export function squeal(car: { vx: number; vy: number; heading: number; phase: string; slide?: number }, brake: boolean) {
  if (car.phase !== 'surface' && car.phase !== 'landed') return 0
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  const forward = car.vx * cos + car.vy * sin, sideways = Math.abs(car.vy * cos - car.vx * sin)
  const slip = Math.max(0, Math.min(1, (sideways - 58) / 110))
  const locked = brake ? Math.max(0, Math.min(.7, (forward - 170) / 260)) : 0
  return Math.max(slip, locked, .5 * (car.slide ?? 0))
}
