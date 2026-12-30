// The Living Room's task: the car plays a tune on the room's own instruments. On the piano the notes slide down the keys in time, and it
// rolls forwards and back to be under each. The record has the next few, and then there are strings down the long straight, past the
// guitar, with a note to steer for on one of them at a time. Hit, a note sounds; missed, the tune has a hole in it.
import { clearDrift, fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { living } from '../living/living-course.ts'
import { down } from './rules.ts'
import type { Rule, Table, Thing, ThingKind } from './rules.ts'

const { piano, record } = living.hazards
/** Beethoven's Ode to Joy, as [which of five notes, how many beats]. The piano has the first line, the record the start of the next, the guitar the last. */
export const tune = {
  piano: [[2, 1], [2, 1], [3, 1], [4, 1], [4, 1], [3, 1], [2, 1], [1, 1], [0, 1], [0, 1], [1, 1], [2, 1], [2, 1.5], [1, .5], [1, 2]],
  record: [[1, 1], [1, 1], [2, 1], [0, 1]],
  guitar: [[2, 1], [2, 1], [3, 1], [4, 1], [4, 1], [3, 1], [2, 1], [1, 1], [0, 1], [0, 1], [1, 1], [2, 1], [1, 1.5], [0, .5], [0, 2]],
} satisfies Record<string, [number, number][]>
export const bandRules = {
  clock: 75, /** Shares of the notes for one star, two and three. */ stars: [.5, .7, .9],
  /** s to a beat on the piano, s a note takes to come down the keys, and s before the first one lands. */
  beat: .66, falls: 2, lead: 2.6,
  /** How the car rolls along the keys: units/s, and units/s² on a pedal and off both. */
  roll: 360, pull: 1500, rest: 1100,
  /** units along the straight to a beat, between two strings, and to the side that still counts. */
  apart: 225, strings: 30, wide: 23,
}
const kinds: ThingKind[] = ['note0', 'note1', 'note2', 'note3', 'note4'], keyed = piano.key * piano.keys, line = -1452, top = piano.y0 + 12
type Note = { pitch: number; by: 'piano' | 'record' | 'guitar'; x: number; y: number; z: number; heading: number; /** When it lands, or how far along it lies. */ at: number; off: number; sample: number; played?: boolean }

export function carBand(table: Table): Rule {
  const { race, per, ease } = table, { course } = race, me = race.driver(0), { car } = me, start = me.sample, wide = bandRules.wide + (ease ? 6 : 0)
  const column = (pitch: number) => piano.x + keyed * (pitch + .5) / 5, side = (pitch: number) => (2 - pitch) * bandRules.strings
  const notes: Note[] = []
  let beats = 0
  for (const [pitch, long] of tune.piano) { notes.push({ pitch, by: 'piano', x: column(pitch), y: line, z: piano.z, heading: 0, at: bandRules.lead + beats * bandRules.beat * (ease ? 1.2 : 1), off: 0, sample: 0 }); beats += long }
  const lay = (by: 'record' | 'guitar', pitch: number, x: number, y: number, z: number) => {
    const { sample } = course.locate(x, y, z), pose = course.pose(sample), off = side(pitch)
    notes.push({ pitch, by, x: pose.x - Math.sin(pose.heading) * off, y: pose.y + Math.cos(pose.heading) * off, z: pose.z, heading: pose.heading, at: ((sample - start + course.n) % course.n) * per, off, sample })
  }
  tune.record.forEach(([pitch], i) => lay('record', pitch, record.x, [-570, -420, -250, -90][i], record.z))
  const from = 1690, straight = 1417
  beats = 0
  for (const [pitch, long] of tune.guitar) { lay('guitar', pitch, from - beats * bandRules.apart, straight, 0); beats += long }
  let time = 0, left = bandRules.clock, hits = 0, row = 0, asked: Controls | undefined, flash = -9, last: 'piano' | 'record' | 'guitar' = 'piano', next = 0, done = -1
  const strung = beats * bandRules.apart + 60

  function answer(hit: boolean) {
    const note = notes[next++]
    note.played = hit
    if (hit) { hits++; row++; flash = time; table.moment(`${note.by}:${note.pitch}`); if (row > 1 && row % 8 === 0) table.say(row + ' in a row!', 1.2) }
    else { row = 0; table.moment('dud') }
    const after = notes[next]?.by
    if (after && after !== last) { last = after; table.say(after === 'record' ? 'Lovely! Now over the record!' : 'Guitar solo! Steer for the notes on the strings.', 2.6) }
    if (!after) done = 0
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
        const want = (asked?.gas ? 1 : 0) - (asked?.brake ? 1 : 0), goes = want * bandRules.roll, gain = (want ? bandRules.pull : bandRules.rest) * fixedStep, off = goes - car.vx
        const vx = car.vx + Math.sign(off) * Math.min(Math.abs(off), gain), x = Math.max(piano.x + 26, Math.min(piano.x + keyed - 26, car.x))
        clearDrift(car)
        Object.assign(car, { x, y: line, z: piano.z, heading: 0, vx: x === car.x ? vx : 0, vy: 0, vz: 0, phase: 'surface', wreck: undefined })
        if (time >= note.at) answer(Math.abs(car.x - note.x) < keyed / 10 + (ease ? 26 : 14))
        return
      }
      const cos = Math.cos(note.heading), sin = Math.sin(note.heading), dx = car.x - note.x, dy = car.y - note.y, ahead = dx * cos + dy * sin, aside = dy * cos - dx * sin
      if (down(car) && Math.abs(car.z - note.z) < 60 && Math.abs(ahead) < 26 && Math.abs(aside) < wide) answer(true)
      else if (table.along() > note.at + 45) answer(false)
    },
    outcome() {
      if (left && done < 1.2) return
      const share = hits / notes.length, stars = bandRules.stars.filter(least => share >= least).length
      return { stars, line: hits === notes.length ? 'Every note. The whole room sings along!' : `You played ${hits} of the ${notes.length} notes.` + (stars ? '' : ` You need ${Math.ceil(notes.length * bandRules.stars[0])}.`) }
    },
    done: () => Math.min(1, hits / Math.ceil(notes.length * bandRules.stars[0])),
    hud: () => `${last === 'piano' ? 'Piano' : last === 'record' ? 'Record player' : 'Guitar'} · ${hits} of ${notes.length} notes`,
    clock: () => left,
    camera: () => onPiano() ? { x: piano.x + keyed / 2, y: -1480, z: piano.z, boundary: { width: 860, height: 640 } } : undefined,
    goal: () => onPiano() ? undefined : notes[next],
    things() {
      const found: Thing[] = []
      if (onPiano()) {
        const speed = (line - top) / (bandRules.falls * (ease ? 1.2 : 1)), here = Math.floor((car.x - piano.x) / keyed * 5)
        for (let i = 0; i < 5; i++) found.push({ kind: i === here && time - flash < .18 ? kinds[i] : i === here ? 'landingOn' : 'landing', x: column(i), y: line, z: piano.z + 1.5, heading: 0, size: [keyed / 5 - 8, 30, 1] })
        for (const { by, at, pitch, x, played } of notes) {
          const y = line - (at - time) * speed
          if (by === 'piano' && played === undefined && y > top) found.push({ kind: kinds[pitch], x, y, z: piano.z + (y < -1545 ? 15 : 5), heading: 0, size: [keyed / 5 - 22, 20, 5] })
        }
        return found
      }
      const far = table.along()
      for (const { by, at, pitch, x, y, z, heading, played } of notes) if (by !== 'piano' && played === undefined && at - far < 1900) found.push({ kind: kinds[pitch], x, y, z: z + 5, heading, size: [22, 30, 5] })
      for (let i = 0; i < 5; i++) found.push({ kind: 'string', x: from + 60 - strung / 2, y: straight - side(i), z: 2, heading: 0, size: [strung, 1.6 + (4 - i) * .5, 1.5] })
      return found
    },
    advice: {
      off: sample => { const note = notes[next]; return note && note.by !== 'piano' && ((note.sample - sample + course.n) % course.n) * per < 420 ? note.off : 0 },
      drive() {
        if (!notes[next]) return
        if (!onPiano()) {
          // Along the straight, from one note to the one after it.
          const note = notes[next], after = notes[next + 1] ?? note, near = Math.hypot(note.x - car.x, note.y - car.y)
          if (note.by !== 'guitar' || near > 500 || !down(car)) return
          const to = near < 70 ? { x: after.x, y: after.y } : note, off = Math.atan2(to.y - car.y, to.x - car.x) - car.heading
          return { left: false, right: false, gas: Math.hypot(car.vx, car.vy) < 320, brake: false, steering: Math.max(-1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 4)) }
        }
        const off = notes[next].x - car.x - car.vx * Math.abs(car.vx) / (2 * bandRules.rest)
        return { left: false, right: false, gas: off > 14, brake: off < -14 }
      },
    },
  }
}
