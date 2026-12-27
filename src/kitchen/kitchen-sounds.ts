// What the Kitchen's hazards sound like, off the same clock that draws them, so that each warning is heard as well as seen.
import type { hazardSounds, hazardVoices } from '../audio.ts'
import { burnerAt, carrotAt, hoodAt, iceAt, kettleAt, knifeAt, toastAt, toasted } from './hazards.ts'
import type { KitchenClock, KitchenHazards } from './hazards.ts'
import { feels, feelUnder, tilesUnder } from './surfaces.ts'

type Sound = ReturnType<typeof hazardSounds>
type Point = { x: number; y: number }
type Driven = Point & { z: number; heading: number; phase: string; wreck?: { angle: number } }
const quickest = .042                           // seconds between two knocks: any closer and they blur into a buzz

/** Call every frame, with each car in its own place. */
export function kitchenSounds(spec: KitchenHazards, sound: Sound, support: Parameters<typeof feelUnder>[1], { knock, hold }: ReturnType<typeof hazardVoices>) {
  const { burners, hood, ice, pin, kettle, toaster, knife } = spec
  let rolled = 0, rolledAt = 0
  /** For each car: what it was on last, and where; how far it has gone since each voice last sounded, and when that was. */
  const wheels: { on?: string; x: number; y: number; tiles: string[]; gone: number[]; at: number[]; count: number }[] = []
  return ({ time, pin: far }: KitchenClock, view: Point, cars: (Driven | undefined)[]) => {
    /** On and off again this often, for what clicks, rattles or whirs. */
    const every = (seconds: number) => time % seconds < seconds / 2
    for (const [i, burner] of burners.entries()) {
      const { spark, gas, flame } = burnerAt(i, time)
      sound('click' + i, spark && every(.15), view, burner, 2600, 1500, .035)
      sound('gas' + i, gas > .3, view, burner, 420, 900, .5, true)
      sound('fire' + i, flame > .3, view, burner, 1100, 260, 1.5, true)
    }
    // A car that is toasted goes up with a whoof, and then sizzles for as long as it stands there.
    cars.forEach((car, i) => {
      const cooked = !!car && toasted(spec, car)
      sound('burnt' + i, cooked, view, car ?? view, 620, 90, .55, true)
      sound('sizzle' + i, cooked && every(.18), view, car ?? view, 6800, 4300, .15, true)
    })

    // What the wheels make of the road goes by how far they roll, so it quickens with the car and stops when it stops. The two racks are the
    // loudest: bright steel over the sink, and duller, hollow coated wire in the dishwasher.
    cars.forEach((car, i) => {
      const was = wheels[i] ??= { x: 0, y: 0, tiles: [], gone: [], at: [], count: 0 }, on = car && feelUnder(spec, support, car)
      const rolled = car ? Math.hypot(car.x - was.x, car.y - was.y) : 0, fresh = on !== was.on || rolled > 120
      if (car) Object.assign(was, { on, x: car.x, y: car.y })
      else was.on = undefined
      if (!car || !on) return
      const under = on === 'tiles' ? tilesUnder(car) : [], crossed = !fresh && under.some((t, k) => t !== was.tiles[k])
      was.tiles = under
      for (const [k, voice] of feels[on].voices.entries()) {
        was.gone[k] = fresh ? 0 : was.gone[k] + rolled
        if (!(voice.every ? was.gone[k] >= voice.every : crossed) || Math.abs(time - (was.at[k] ?? -1)) < quickest) continue
        was.gone[k] = 0
        was.at[k] = time
        // No two are quite alike, and they take turns, so that one can start before the last has ended. A quiet one is put further off.
        const turn = was.count++ % 2, name = ['wheels', i, k].join('.'), own = 1 + (voice.wild ?? .1) * .5 * Math.sin(was.count * 2.4)
        const from = { x: car.x + (car.x < view.x ? -1 : 1) * 540 * (1 - voice.loud), y: car.y }
        sound(name + '.' + (1 - turn), false, view, from, voice.hz, voice.end, voice.seconds)
        sound(name + '.' + turn, false, view, from, voice.hz, voice.end, voice.seconds)
        sound(name + '.' + turn, true, view, from, voice.hz * own, voice.end * own, voice.seconds, voice.noise)
      }
    })

    // The fan whirs faster and higher as it winds up.
    const pull = hoodAt(time)
    sound('fan', pull > .03 && every(.3), view, hood, 200 + 420 * pull, 320 + 700 * pull, .42, true)

    const { rumble, jet } = kettleAt(time)
    sound('lid', rumble > .15 && every(.14), view, kettle, 1250, 620, .06)
    sound('whistle', jet > .1, view, kettle, 1700, 2350, .9)
    sound('steam', jet > .1, view, kettle, 5200, 2300, 2, true)

    const { glow, up } = toastAt(time)
    sound('lever', glow > 0, view, toaster, 460, 170, .09)
    sound('toast', up > .5, view, toaster, 520, 1320, .2)

    const bag = iceAt(time)
    sound('bag', bag.shaking && every(.24), view, ice.from, 3600, 1900, .12, true)
    sound('ice', bag.out && bag.since < .9 && every(.16), view, ice, 2900, 1700, .06)

    // Steel sings as the knife lifts; then the chop: the blade through a carrot and into the board. The low thump under it is lost on a phone.
    const chop = knifeAt(time)
    sound('knife', chop.warning && chop.up < .9, view, knife, 2900, 3700, .3)
    const chopped = chop.since >= 0 && chop.since < .1
    sound('chop', chopped, view, knife, 210, 70, .11)
    knock('board', chopped, view, knife, 'wood', .95, .8)
    knock('blade', chopped, view, knife, 'steel', .3, 1.5)
    const { feed, here } = carrotAt(time)
    knock('crunch', chopped && here > .9, view, knife, 'food', .5, 1.5)
    hold('carrot', feed > 0 && feed < 1 || here > 0 && here < 1 ? .1 : 0, view, knife, 700)

    // Wood trundling over dough, for as long as the pin is rolling.
    if (time !== rolledAt) {
      const speed = Math.abs(far - rolled) / Math.abs(time - rolledAt)
      const at = { x: pin.x + far, y: pin.y }, fast = Math.min(1, speed / 160)
      // The grain of it goes up and down with its speed, and its handles knock as it comes round.
      hold('pin', .34 * fast, view, at, 420 + 260 * fast)
      knock('handles', speed > 20 && Math.abs(far) % 90 < 45, view, at, 'wood', .16 + .2 * fast, .72)
      rolled = far
      rolledAt = time
    }
  }
}
