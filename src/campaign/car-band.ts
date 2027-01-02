// The Living Room's task: the car plays a tune on the room's own instruments. On the piano the notes slide down the keys in time, and it
// rolls forwards and back to be under each: the tune as everybody knows it, and then faster, in runs and leaps. The record has the next
// line, and then there are strings down the long straight, past the guitar, to steer from one to another of. Hit, a note sounds; missed,
// the tune has a hole in it.
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { living } from '../living/living-course.ts'
import { clamp, down, random } from './rules.ts'
import type { Rule, Table, Thing, ThingKind } from './rules.ts'

const { piano, record } = living.hazards
/** A note of the tune: which of five it is, C up to G, and how many beats it has. */
export type Score = [pitch: number, beats: number][]
/** Beethoven's Ode to Joy: its first line, and the start of its third for the record and of its last for the guitar. */
const ode = {
  first: [[2, 1], [2, 1], [3, 1], [4, 1], [4, 1], [3, 1], [2, 1], [1, 1], [0, 1], [0, 1], [1, 1], [2, 1], [2, 1.5], [1, .5], [1, 2]],
  third: [[1, 1], [1, 1], [2, 1], [0, 1], [1, 1], [2, .5], [3, .5], [2, 1], [0, 1]],
  last: [[2, 1], [2, 1], [3, 1], [4, 1], [4, 1], [3, 1], [2, 1], [1, 1]],
  close: [[1, 1.5], [0, .5], [0, 2]],
} satisfies Record<string, Score>
/** A bar of a variation, on the tune's two chords: a run, a broken chord or a leap. Which of them it is to be is the seed's. */
const figures: Record<'C' | 'G', Score[]> = {
  C: [[[0, .5], [1, .5], [2, .5], [3, .5], [4, 2]], [[2, 1], [4, 1], [2, 1], [0, 1]], [[4, 1], [2, 1], [4, 1], [2, 1]], [[0, 1], [2, 1], [0, 1], [2, 1]]],
  G: [[[4, .5], [3, .5], [2, .5], [1, .5], [1, 1], [3, 1]], [[4, 1], [2, 1], [3, 1], [1, 1]], [[3, 1], [1, 1], [3, 1], [4, 1]], [[1, 1], [3, 1], [1, 1], [3, 1]]],
}
/** As far as the car can get on the keys from one note to the next, in notes: two to a beat. */
const leap = 2
export function tuneFor(seed: number) {
  const chance = random(seed * 31 + 7)
  /** A bar on each of these chords, none the same as the one before, and each to be reached from the last. */
  const vary = (chords: ('C' | 'G')[], from: Score) => {
    const bars = [from]
    for (const chord of chords) {
      const [pitch, beats] = bars.at(-1)!.at(-1)!, fit = figures[chord].filter(([[first]]) => Math.abs(first - pitch) <= leap * beats)
      bars.push(fit[Math.floor(chance() * fit.length)])
    }
    return bars.slice(1).flat()
  }
  return { piano: [...ode.first, ...vary(['C', 'G', 'C'], ode.first), ...ode.close], record: ode.third, guitar: [...ode.last, ...vary(['C'], ode.last), ...ode.close] } satisfies Record<string, Score>
}
export const bandRules = {
  clock: 58, /** Shares of the notes for one star, two and three. */ stars: [.55, .72, .92], /** And for one star after three losses in a row. */ eased: .42,
  /** s to a beat on the piano, in the tune and then in its variation, s a note takes to come down the keys, and s before the first one lands. */
  beat: .64, faster: .58, falls: 2.3, lead: 2.6,
  /** How the car rolls along the keys: units/s, and units/s² on a pedal and off both. Flat out it is as fast as a run is. */
  roll: 450, pull: 2250, rest: 1650,
  /** keys to a note, units to either side of their middle that still play it, and s that it may be late. */
  wider: 3, under: 46, late: .06,
  /** units along the road to a beat on the record and on the guitar, between two notes side by side on each, and to the side that still counts. */
  spun: 165, apart: 225, grooves: 24, strings: 38, wide: 21,
}
const kinds: ThingKind[] = ['note0', 'note1', 'note2', 'note3', 'note4'], keyed = piano.key * piano.keys, line = -1412, top = piano.y0 + 12
/** The keys that are played are in the middle of the piano: where the middle of each note's are. */
const column = (pitch: number) => piano.x + piano.key * (Math.floor((piano.keys - 5 * bandRules.wider) / 2) + bandRules.wider * (pitch + .5))
/** The keys go up the screen of a phone held upright, above the pedals, with the notes coming in from the left; and across the top of a wide one. */
const uprightKeys = { x: column(2) - 70, y: -1504, z: piano.z, boundary: { width: 300, height: 840, angle: Math.PI } }, levelKeys = { x: column(2), y: -1470, z: piano.z, boundary: { width: 640, height: 390, angle: Math.PI / 2 } }
type By = 'piano' | 'record' | 'guitar'
type Note = { pitch: number; by: By; x: number; y: number; z: number; heading: number; /** When it lands, or how far along it lies. */ at: number; off: number; sample: number; played?: boolean }

export function carBand(table: Table): Rule {
  const { race, per } = table, { course } = race, me = race.driver(0), { car } = me, start = me.sample, tune = tuneFor(table.seed)
  const side = (pitch: number, by: By) => (2 - pitch) * (by === 'guitar' ? bandRules.strings : bandRules.grooves)
  const notes: Note[] = []
  let at = bandRules.lead
  tune.piano.forEach(([pitch, long], i) => {
    notes.push({ pitch, by: 'piano', x: column(pitch), y: line, z: piano.z, heading: 0, at, off: 0, sample: 0 })
    at += long * (i < ode.first.length ? bandRules.beat : bandRules.faster)
  })
  const lay = (by: By, pitch: number, x: number, y: number, z: number) => {
    const { sample } = course.locate(x, y, z), pose = course.pose(sample), off = side(pitch, by)
    notes.push({ pitch, by, x: pose.x - Math.sin(pose.heading) * off, y: pose.y + Math.cos(pose.heading) * off, z: pose.z, heading: pose.heading, at: ((sample - start + course.n) % course.n) * per, off, sample })
  }
  let beats = 0
  for (const [pitch, long] of tune.record) { lay('record', pitch, record.x, record.y - 720 + beats * bandRules.spun, record.z); beats += long }
  const from = 1690, straight = 1417
  beats = 0
  for (const [pitch, long] of tune.guitar) { lay('guitar', pitch, from - beats * bandRules.apart, straight, 0); beats += long }
  const wants = table.ease ? [bandRules.eased, ...bandRules.stars.slice(1)] : bandRules.stars
  let time = 0, left = bandRules.clock, hits = 0, asked: Controls | undefined, flash = -9, last: By = 'piano', next = 0, done = -1, answered = 0, off = -1
  const strung = beats * bandRules.apart + 60

  function answer(hit: boolean) {
    const note = notes[next++]
    note.played = hit
    answered = time
    if (hit) { hits++; flash = time; table.moment(`${note.by}:${note.pitch}`) }
    else table.moment('dud')
    const after = notes[next]?.by
    if (after && after !== last) { if (last === 'piano') off = time; last = after; table.say(after === 'record' ? 'Now over the record!' : 'Guitar solo!', 2) }
    if (!after) done = 0
  }
  /** The road that far on. Which way it goes is over a stretch of it, so that a bend comes on smoothly. */
  function spot(units: number) {
    const a = table.place(units - 60), b = table.place(units + 60)
    return { ...table.place(units), heading: Math.atan2(b.y - a.y, b.x - a.x) }
  }
  const onPiano = () => notes[next]?.by === 'piano'

  return {
    before(controls) { asked = controls; return onPiano() ? { left: false, right: false, gas: false, brake: false } : controls },
    step() {
      time += fixedStep
      if (done >= 0) { done += fixedStep; return }
      left = Math.max(0, left - fixedStep)
      const note = notes[next]
      if (note.by === 'piano') {
        // The keys are its rails: the pedals roll it along them, and it cannot leave.
        const want = (asked?.gas ? 1 : 0) - (asked?.brake ? 1 : 0), goes = want * bandRules.roll, gain = (want ? bandRules.pull : bandRules.rest) * fixedStep, more = goes - car.vx
        const vx = car.vx + Math.sign(more) * Math.min(Math.abs(more), gain), x = clamp(car.x, piano.x + 26, piano.x + keyed - 26)
        clearDrift(car)
        Object.assign(car, { x, y: line, z: piano.z, heading: 0, vx: x === car.x ? vx : 0, vy: 0, vz: 0, phase: 'surface', wreck: undefined })
        const under = Math.abs(car.x - note.x) < bandRules.under
        if (time >= note.at && (under || time > note.at + bandRules.late)) answer(under)
        return
      }
      const cos = Math.cos(note.heading), sin = Math.sin(note.heading), dx = car.x - note.x, dy = car.y - note.y, ahead = dx * cos + dy * sin, aside = dy * cos - dx * sin
      if (down(car) && Math.abs(car.z - note.z) < 60 && Math.abs(ahead) < 26 && Math.abs(aside) < bandRules.wide) answer(true)
      else if (table.along() > note.at + 45) answer(false)
    },
    outcome() {
      if (left && done < 1.2) return
      const share = hits / notes.length, stars = wants.filter(least => share >= least).length
      return { stars, line: hits === notes.length ? 'Every note. The whole room sings along!' : `You played ${hits} of the ${notes.length} notes.` + (stars ? '' : ` You need ${Math.ceil(notes.length * wants[0])}.`) }
    },
    done: () => Math.min(1, hits / Math.ceil(notes.length * wants[0])),
    hud: () => `${last === 'piano' ? 'Piano' : last === 'record' ? 'Record player' : 'Guitar'} · ${hits} of ${notes.length} notes`,
    clock: () => left,
    camera(upright) {
      const keys = upright ? uprightKeys : levelKeys
      if (off < 0) return keys
      // Then it goes along behind the car, or beside it on a wide screen, so that the road always runs the long way of the screen.
      const { lead, low, turn, ...view } = upright ? { lead: 140, low: 0, turn: Math.PI, width: 300, height: 830 } : { lead: 185, low: 28, turn: Math.PI / 2, width: 860, height: 400 }
      const along = table.along(), here = spot(along), dx = car.x - here.x, dy = car.y - here.y, cos = Math.cos(here.heading), sin = Math.sin(here.heading), on = along + dx * cos + dy * sin, aside = dy * cos - dx * sin
      const ahead = spot(on + lead), to = clamp((time - off) / 1.3, 0, 1), part = to * to * (3 - 2 * to), mix = (a: number, b: number) => a + (b - a) * part, drift = aside * clamp(Math.abs(aside) / 200, .25, 1)
      // On a wide screen it is a little above the middle, clear of the pedals.
      const angle = spot(on + lead / 2).heading + turn
      return { x: mix(keys.x, ahead.x - Math.sin(ahead.heading) * drift + Math.cos(angle) * low), y: mix(keys.y, ahead.y + Math.cos(ahead.heading) * drift + Math.sin(angle) * low), z: mix(keys.z, ahead.z), follows: true,
        boundary: { width: mix(keys.boundary.width, view.width), height: mix(keys.boundary.height, view.height), angle } }
    },
    goal: () => onPiano() ? undefined : notes[next],
    things() {
      const found: Thing[] = []
      if (onPiano()) {
        const speed = (line - top) / bandRules.falls, here = [0, 1, 2, 3, 4].find(i => Math.abs(car.x - column(i)) < bandRules.under), note = notes[next], near = 1 - (note.at - time) / .5
        // Each place on the keys is as wide as it catches. The next one fills up with its note's colour until that lands.
        for (let i = 0; i < 5; i++) found.push({ kind: i === here && time - flash < .18 ? kinds[i] : i === here ? 'landingOn' : 'landing', x: column(i), y: line, z: piano.z + 1.5, heading: 0, size: [bandRules.under * 2, 34, 1] })
        if (near > 0) found.push({ kind: kinds[note.pitch], x: note.x, y: line + 22, z: piano.z + 2, heading: 0, size: [bandRules.under * 2 * Math.min(1, near), 7, 2] })
        for (const { by, at, pitch, x, played } of notes) {
          const y = line - (at - time) * speed
          if (by === 'piano' && played === undefined && y > top) found.push({ kind: kinds[pitch], x, y, z: piano.z + (y < -1545 ? 15 : 5), heading: 0, size: [bandRules.under * 2, 16, 5] })
        }
        return found
      }
      const far = table.along()
      for (const { by, at, pitch, x, y, z, heading, played } of notes) if (by !== 'piano' && played === undefined && at - far < 1900) found.push({ kind: kinds[pitch], x, y, z: z + 5, heading, size: [22, 30, 5] })
      for (let i = 0; i < 5; i++) found.push({ kind: 'string', x: from + 60 - strung / 2, y: straight - side(i, 'guitar'), z: 2, heading: 0, size: [strung, 1.6 + (4 - i) * .5, 1.5] })
      return found
    },
    advice: {
      off: sample => { const note = notes[next]; return note && note.by !== 'piano' && ((note.sample - sample + course.n) % course.n) * per < 420 ? note.off : 0 },
      drive(pace = 1) {
        const note = notes[next]
        if (!note) return
        // Nobody is off to the next note the moment they have the last, and somebody slower less so.
        const seen = time - answered > .1 + (1 - pace) * .4
        if (!onPiano()) {
          // From one note to the one after it.
          const near = Math.hypot(note.x - car.x, note.y - car.y)
          if (near > 500 || !down(car)) return
          const to = seen ? note : { x: car.x + Math.cos(car.heading) * 100, y: car.y + Math.sin(car.heading) * 100 }, turned = Math.atan2(to.y - car.y, to.x - car.x) - note.heading
          // Never so far round that it is across the road.
          const more = clamp(Math.atan2(Math.sin(turned), Math.cos(turned)), -.5, .5) + note.heading - car.heading
          return { left: false, right: false, gas: Math.hypot(car.vx, car.vy) < 380 * pace, brake: false, steering: clamp(Math.atan2(Math.sin(more), Math.cos(more)) * 4, -1, 1) }
        }
        // Under a note, but on the side that the next one is.
        const after = notes[next + 1], aim = note.x + (after?.by === 'piano' ? clamp(after.x - note.x, -22, 22) : 0)
        const more = (seen ? aim - car.x : 0) - car.vx * Math.abs(car.vx) / (2 * bandRules.rest), quick = Math.abs(car.vx) > bandRules.roll * pace
        return { left: false, right: false, gas: more > 10 && !(quick && car.vx > 0), brake: more < -10 && !(quick && car.vx < 0) }
      },
    },
  }
}
