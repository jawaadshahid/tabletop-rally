// The Garage Shed's own background tunes: hard drift funk. A kick pounds on every beat with a deep bass under it,
// everything ducks out of the kick's way, a riff runs over the top, and the whole mix is overdriven. They are written
// out below as patterns of sixteenth notes and played by the browser's synthesiser, so there is no recording to download.
export const barSteps = 16

const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// Two-bar riffs. Each entry: sixteenth it starts on, note (MIDI), length in sixteenths, and where it slides to.
type Riff = readonly (readonly [number, number, number, number?])[]
const kicks = [0, 4, 8, 12], extraKicks = [7, 14]

// A wobbling bass: sixteenth it starts on, note, length, how many times it opens and shuts a beat, whether it snarls,
// and the note it dives to.
type Wobble = readonly (readonly [number, number, number, number, boolean?, number?])[]
const halfKicks = [0, 10]

type Part = {
  /** Takes over from the lead for the second four bars of every eight. */
  answer?: Riff
  /** Two riffs, played in turn. */
  wobble?: readonly [Wobble, Wobble]
  /** A running bass: riffs of two bars, played in turn. */
  roll?: readonly Riff[]
  /** Which chord of the progression it starts on, the first if not given. */
  turn?: number
  /** Noise and a snare roll that climb until the next part. */
  rise?: boolean
  bar: number; kick?: boolean; busy?: boolean; clap?: boolean; hats?: boolean; bass?: Riff; lead?: Riff; stabs?: boolean; pad?: boolean }
export type Song = {
  name: string
  about: string
  beats: number                       // a minute
  bars: number
  swing: number                       // how late every other sixteenth falls, as a share of one
  drive: number                       // how hard the whole mix is pushed
  growl: number                       // how loud the bass is
  grit: number                        // how hard the bass itself is driven: 1 is round, 4 growls
  tone?: number                       // Hz the bass is dulled above, 420 if not given
  snap?: number                       // how loud the claps are, 1 if not given
  chords?: number                     // how loud the held chords and the stabs are, 1 if not given
  short?: boolean                     // bass notes stop at their written length instead of running into the next
  level: number                       // how loud it all comes out, so the songs match
  claps: readonly number[]            // on which sixteenths of a bar
  shuffles: readonly number[]
  hats: readonly [number, number, number]   // how loud between the beats, on odd sixteenths, and on the beat
  lead: 'cowbell' | 'pluck' | 'chime' | 'clang' | 'buzz' | 'brass' | 'saws' | 'yelp'
  loud: number                        // how loud the lead is
  chord: readonly number[]
  progression?: readonly (readonly number[])[]   // chords that take over from that one, two bars each
  bright?: number                     // Hz the held chords are dulled above, 500 if not given
  air?: number                        // Hz the whole mix is dulled above, 7500 if not given
  half?: boolean                      // half-time drums: a kick on the one and a big snare on the three
  kicks?: readonly number[]           // on which sixteenths of a bar, in place of the usual ones
  /** What plays in each stretch, by the bar it starts on. */
  parts: readonly Part[]
}

const burnOne: Riff = [[0, 36, 2], [3, 36, 3], [7, 36, 1], [8, 39, 2, 36], [12, 34, 4], [16, 32, 2], [19, 32, 3], [24, 34, 2], [27, 35, 5, 36]]
const burnTwo: Riff = [[0, 24, 4], [4, 36, 2, 24], [6, 24, 4], [10, 31, 2], [12, 30, 4, 29], [16, 32, 4], [20, 44, 2, 32], [22, 32, 4], [26, 34, 2], [28, 35, 4, 36]]
const clankOne: Riff = [[0, 72, 1], [1, 72, 1], [4, 75, 1], [6, 72, 1], [9, 74, 1], [10, 72, 1], [13, 67, 1], [16, 68, 1], [17, 68, 1], [20, 72, 1], [22, 70, 1], [25, 71, 1], [26, 72, 1], [29, 79, 1]]
const clankTwo: Riff = [[0, 84, 1], [2, 82, 1], [5, 79, 1], [8, 78, 1], [10, 79, 1], [13, 75, 1], [16, 80, 1], [18, 79, 1], [21, 75, 1], [24, 74, 1], [27, 71, 1], [30, 72, 1]]

/** The fiercest, in C minor: it starts at full tilt, and the bass leaps an octave and dives. */
const burnout: Song = {
  name: 'Burnout', about: 'Fierce, flat out from the start', beats: 130, bars: 40, swing: .1, drive: 1.7, growl: .27, grit: 5, loud: 1.7, level: .85,
  claps: [4, 12], shuffles: [2, 5, 11, 14], hats: [.6, .3, .2], lead: 'cowbell', chord: [36, 48, 51, 55],
  parts: [
    { bar: 0, kick: true, clap: true, bass: burnOne, lead: clankOne },
    { bar: 8, kick: true, busy: true, clap: true, hats: true, bass: burnTwo, lead: clankOne },
    { bar: 16, lead: clankTwo, pad: true, clap: true },
    { bar: 20, kick: true, busy: true, clap: true, hats: true, bass: burnTwo, lead: clankTwo },
    { bar: 28, kick: true, hats: true, bass: burnOne, stabs: true },
    { bar: 32, kick: true, busy: true, clap: true, hats: true, bass: burnTwo, lead: clankOne },
  ],
}

const sourOne: Riff = [[0, 45, 1], [2, 45, 1], [3, 57, 1], [5, 45, 1], [6, 48, 1.5, 45], [8, 45, 1], [10, 52, 1], [11, 45, 1], [13, 43, 1], [14, 44, 2, 45],
  [16, 45, 1], [18, 45, 1], [19, 57, 1], [21, 55, 1], [22, 52, 1.5, 45], [24, 41, 1], [26, 41, 1], [27, 53, 1], [29, 43, 1], [30, 55, 2, 43]]
const sourTwo: Riff = [[0, 45, 3, 57], [4, 45, 1], [6, 45, 1], [7, 51, 1, 52], [10, 45, 1], [12, 48, 1], [13, 50, 1], [14, 51, 2, 45],
  [16, 41, 3, 53], [20, 41, 1], [22, 41, 1], [23, 48, 1], [26, 43, 1], [28, 55, 1], [29, 52, 1], [30, 50, 2, 44]]
const squealOne: Riff = [[0, 69, 1], [3, 81, 1], [4, 69, 1], [6, 72, 1], [10, 76, 1], [11, 69, 1], [14, 75, 1], [16, 69, 1], [19, 81, 1], [20, 79, 1], [22, 76, 1], [26, 65, 1], [28, 67, 1], [30, 68, 1]]
const squealTwo: Riff = [[0, 81, 1], [1, 81, 1], [3, 84, 1], [6, 81, 1], [8, 79, 1], [9, 76, 1], [12, 75, 1], [14, 76, 1], [16, 77, 1], [17, 77, 1], [19, 81, 1], [22, 77, 1], [24, 79, 1], [27, 74, 1], [30, 80, 1]]

/** Sharp electro in A minor: the buzzing bass is the tune, and an acid line squeals back at it. */
const acidDrop: Song = {
  name: 'Acid Drop', about: 'Sharp electro with a buzzing bass', beats: 129, bars: 40, swing: .03, drive: .7, growl: .42, grit: 5, tone: 2600, snap: 1.5, short: true, loud: 1.3, level: 1.25,
  claps: [4, 12], shuffles: [7, 14], hats: [2.4, 1, .6], lead: 'buzz', chord: [45, 57, 60, 64],
  parts: [
    { bar: 0, clap: true, hats: true, lead: squealOne },
    { bar: 4, kick: true, hats: true, bass: sourOne },
    { bar: 8, kick: true, clap: true, hats: true, bass: sourOne, lead: squealOne },
    { bar: 16, kick: true, busy: true, clap: true, hats: true, bass: sourTwo },
    { bar: 22, clap: true, hats: true, lead: squealTwo, pad: true },
    { bar: 24, kick: true, busy: true, clap: true, hats: true, bass: sourTwo, lead: squealTwo },
    { bar: 32, kick: true, clap: true, hats: true, bass: sourOne, lead: squealOne, stabs: true },
  ],
}

const partyOne: Riff = [[0, 34, 2], [3, 34, 2], [6, 34, 1], [7, 37, 2], [10, 34, 2], [14, 32, 2], [16, 30, 2], [19, 30, 2], [22, 30, 1], [23, 34, 2], [26, 32, 2], [30, 33, 2, 34]]
const partyTwo: Riff = [[2, 34, 2], [6, 34, 2], [10, 34, 2], [14, 37, 2, 34], [18, 30, 2], [22, 30, 2], [26, 32, 2], [30, 32, 1], [31, 33, 1, 34]]
const hornsOne: Riff = [[0, 70, 1], [3, 70, 1], [6, 73, 1], [10, 72, 1], [12, 70, 1], [16, 66, 1], [19, 66, 1], [22, 70, 1], [26, 68, 1], [29, 69, 1]]
const hornsTwo: Riff = [[0, 77, 1], [2, 77, 1], [5, 75, 1], [8, 73, 1], [11, 70, 1], [14, 75, 1], [16, 73, 1], [18, 73, 1], [21, 70, 1], [24, 68, 1], [27, 72, 1], [30, 73, 1]]

/** Hands-in-the-air house in B flat minor: blaring horns, a round bass, and a breakdown to shout over. */
const fullHouse: Song = {
  name: 'Full House', about: 'Party house with blaring horns', beats: 125, bars: 44, swing: .06, drive: .55, growl: .36, grit: 1.8, short: true, loud: 1.7, level: 1.5, chords: 2.5,
  claps: [4, 12], shuffles: [3, 11, 14], hats: [1.2, .3, .15], lead: 'brass', chord: [46, 53, 58, 61],
  parts: [
    { bar: 0, clap: true, hats: true, lead: hornsOne },
    { bar: 4, kick: true, clap: true, hats: true, lead: hornsOne },
    { bar: 8, kick: true, clap: true, hats: true, bass: partyOne, lead: hornsOne },
    { bar: 16, kick: true, clap: true, hats: true, bass: partyTwo, stabs: true },
    { bar: 20, lead: hornsTwo, pad: true, hats: true },
    { bar: 28, kick: true, busy: true, clap: true, hats: true, bass: partyOne, lead: hornsTwo },
    { bar: 36, kick: true, clap: true, hats: true, bass: partyTwo, lead: hornsOne, stabs: true },
  ],
}

const hookOne: Riff = [[0, 72, 6], [6, 75, 2], [8, 77, 7], [16, 75, 6], [22, 72, 7]]
const hookTwo: Riff = [[0, 72, 6], [6, 75, 2], [8, 80, 7], [16, 79, 6], [22, 75, 7]]
const wobbleOne: Wobble = [[0, 29, 4, 2], [4, 41, 2, 4, true], [6, 29, 2, 4], [10, 32, 2, 2, true], [12, 29, 4, 3],
  [16, 29, 6, 1], [22, 41, 2, 4, true], [26, 36, 2, 2, true], [28, 34, 2, 4, true], [30, 32, 2, 4]]
const wobbleTwo: Wobble = [[0, 25, 4, 2], [4, 37, 2, 4, true], [6, 25, 2, 4], [10, 29, 3, 3, true], [13, 32, 3, 4],
  [16, 27, 6, 3], [22, 39, 2, 4, true], [24, 27, 2, 2], [26, 34, 2, 4, true], [28, 31, 4, 6]]

/** Dubstep in F minor: a five-note hook over four wide chords, a climb, then the floor drops out into a wobbling bass. */
const powerCut: Song = {
  name: 'Power Cut', about: 'Dubstep with a huge wobbling drop', beats: 140, bars: 52, swing: 0, drive: .9, growl: .4, grit: 2, loud: .3, level: 1.15, chords: 1.5,
  half: true, bright: 2400, air: 13000, claps: [8], shuffles: [], hats: [.9, .35, .6], lead: 'saws', chord: [41, 53, 56, 60],
  progression: [[41, 53, 56, 60], [37, 53, 56, 61], [44, 51, 56, 60], [39, 51, 55, 58]],
  parts: [
    { bar: 0, lead: hookOne, answer: hookTwo, pad: true },
    { bar: 8, lead: hookOne, pad: true, hats: true, rise: true },
    { bar: 12, kick: true, clap: true, hats: true, wobble: [wobbleOne, wobbleTwo] },
    { bar: 20, kick: true, clap: true, hats: true, wobble: [wobbleOne, wobbleTwo], pad: true, lead: hookOne, answer: hookTwo },
    { bar: 28, lead: hookTwo, pad: true },
    { bar: 32, lead: hookOne, pad: true, hats: true, rise: true },
    { bar: 36, kick: true, clap: true, hats: true, wobble: [wobbleTwo, wobbleOne] },
    { bar: 44, kick: true, clap: true, hats: true, wobble: [wobbleOne, wobbleTwo], pad: true, lead: hookOne, answer: hookTwo },
  ],
}

const swarmOne: Riff = [[0, 76, 1], [1, 76, 1], [3, 76, 1], [6, 79, 1], [9, 76, 1], [11, 82, 1], [12, 81, 1], [16, 76, 1], [17, 76, 1], [19, 76, 1], [22, 74, 1], [25, 71, 1], [27, 75, 1], [28, 76, 1]]
const swarmTwo: Riff = [[0, 88, 1], [1, 88, 1], [3, 86, 1], [6, 83, 1], [9, 82, 1], [11, 81, 1], [12, 79, 1], [16, 83, 1], [17, 83, 1], [19, 81, 1], [22, 79, 1], [25, 78, 1], [27, 75, 1], [28, 76, 1], [30, 71, 1]]
const rolling: readonly Riff[] = [
  [[0, 40, 2], [3, 40, 1], [6, 40, 2], [9, 43, 1], [10, 52, 3, 40], [14, 38, 2], [16, 40, 2], [19, 40, 1], [22, 47, 2], [25, 46, 1], [26, 45, 3, 33], [30, 43, 2]],
  [[0, 33, 2], [3, 33, 1], [6, 45, 2], [9, 43, 1], [10, 45, 3, 33], [14, 36, 2], [16, 33, 2], [19, 33, 1], [22, 40, 2], [25, 43, 1], [26, 45, 3, 33], [30, 35, 2]],
  [[0, 36, 2], [3, 36, 1], [6, 36, 2], [9, 40, 1], [10, 48, 3, 36], [14, 36, 2], [16, 36, 2], [19, 36, 1], [22, 48, 2], [25, 47, 1], [26, 43, 3, 31], [30, 40, 2]],
  [[0, 35, 2], [3, 35, 1], [6, 35, 2], [9, 39, 1], [10, 47, 3, 35], [14, 35, 2], [16, 35, 3], [20, 47, 1], [22, 47, 1], [24, 45, 1], [26, 47, 4, 35], [30, 39, 2]],
]
const diving: readonly Riff[] = [
  [[0, 52, 4, 28], [4, 40, 1], [6, 40, 1], [7, 52, 1], [9, 40, 1], [11, 46, 1], [12, 45, 3, 40], [16, 40, 2], [19, 52, 1], [20, 40, 1], [22, 50, 2, 38], [25, 40, 1], [27, 43, 4, 31]],
  [[0, 48, 4, 24], [4, 36, 1], [6, 36, 1], [7, 48, 1], [9, 36, 1], [11, 42, 1], [12, 41, 3, 36], [16, 35, 2], [19, 47, 1], [20, 35, 1], [22, 47, 2, 35], [25, 39, 1], [27, 42, 4, 35]],
]

/** Breakbeat in E minor, fierce from the first bar: broken drums, a bass that runs, leaps and dives, and a plucked tune that buzzes on one note. */
const greenfly: Song = {
  name: 'Greenfly', about: 'Fierce broken beat with a diving bass', beats: 120, bars: 52, swing: .08, drive: 1.3, growl: .4, grit: 2, loud: .9, level: 1, chords: 1.4,
  half: true, kicks: [0, 10], bright: 3000, air: 13000, claps: [4, 12], shuffles: [7, 9], hats: [.9, .45, .35], lead: 'pluck', chord: [40, 55, 59, 64],
  progression: [[40, 55, 59, 64], [45, 55, 60, 64], [36, 55, 59, 64], [35, 57, 63, 66]],
  parts: [
    { bar: 0, kick: true, clap: true, hats: true, roll: rolling, lead: swarmOne },
    { bar: 8, kick: true, busy: true, clap: true, hats: true, roll: diving, stabs: true },
    { bar: 16, kick: true, clap: true, hats: true, roll: rolling, pad: true, lead: swarmOne, answer: swarmTwo },
    { bar: 24, pad: true, turn: 2, lead: swarmTwo, hats: true, rise: true },
    { bar: 28, kick: true, busy: true, clap: true, hats: true, roll: diving },
    { bar: 36, kick: true, busy: true, clap: true, hats: true, roll: rolling, pad: true, lead: swarmOne, answer: swarmTwo },
    { bar: 44, kick: true, busy: true, clap: true, hats: true, roll: diving, lead: swarmTwo },
  ],
}

const yelpOne: Riff = [[0, 69, 1], [2, 69, 1], [3, 72, 1.5], [6, 69, 1], [10, 76, 2], [16, 69, 1], [18, 69, 1], [19, 72, 1.5], [22, 74, 1], [24, 72, 2]]
const yelpTwo: Riff = [[0, 69, 1], [2, 69, 1], [3, 72, 1.5], [6, 69, 1], [10, 79, 2], [16, 77, 1], [18, 77, 1], [19, 76, 1.5], [22, 74, 1], [24, 72, 2]]
const yelpBack: Riff = [[4, 81, 1], [5, 81, 1], [12, 84, 1], [20, 81, 1], [21, 81, 1], [28, 79, 1]]
const boingOne: Wobble = [[0, 33, 1.5, 2], [2, 45, .8, 2, true], [3, 45, .8, 2, true], [6, 43, 1.5, 4, true, 33], [8, 33, 1, 2], [10, 36, .8, 2, true], [11, 38, .8, 2, true], [13, 40, 1.5, 4, true, 45],
  [16, 33, 1.5, 2], [18, 45, .8, 2, true], [19, 45, .8, 2, true], [22, 48, 1.5, 4, true, 36], [24, 33, 1, 2], [26, 40, .8, 2, true], [27, 38, .8, 2, true], [29, 36, 2.5, 6, true, 33]]
const boingTwo: Wobble = [[0, 29, 1.5, 2], [2, 41, .8, 2, true], [3, 41, .8, 2, true], [6, 43, 1.5, 4, true, 33], [8, 29, 1, 2], [10, 36, .8, 2, true], [11, 38, .8, 2, true], [13, 40, 1.5, 4, true, 45],
  [16, 31, 1.5, 2], [18, 43, .8, 2, true], [19, 43, .8, 2, true], [22, 47, 1.5, 4, true, 43], [24, 31, 1, 2], [26, 43, .8, 2, true], [27, 45, .8, 2, true], [29, 47, 2.5, 8, true, 31]]

/** Toy-box electro in A minor: a choppy bass that boings about with gaps to bounce in, and a yelp that answers it back. */
const windUp: Song = {
  name: 'Wind-Up', about: 'Choppy, bouncy bass that talks back', beats: 110, bars: 42, swing: .14, drive: .9, growl: .4, grit: 2, loud: 1.1, level: 1.3, chords: 1.6,
  half: true, kicks: [0, 3, 8, 11], bright: 1800, air: 13000, claps: [4, 12], shuffles: [], hats: [1.1, .4, .4], lead: 'yelp', chord: [45, 57, 60, 64],
  progression: [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 57, 60, 65]],
  parts: [
    { bar: 0, lead: yelpOne, stabs: true, hats: true },
    { bar: 4, lead: yelpTwo, stabs: true, hats: true, rise: true },
    { bar: 6, kick: true, clap: true, hats: true, wobble: [boingOne, boingTwo] },
    { bar: 14, kick: true, clap: true, hats: true, wobble: [boingOne, boingTwo], lead: yelpBack, stabs: true },
    { bar: 22, lead: yelpOne, answer: yelpTwo, pad: true, stabs: true },
    { bar: 28, lead: yelpTwo, pad: true, hats: true, rise: true },
    { bar: 30, kick: true, busy: true, clap: true, hats: true, wobble: [boingOne, boingTwo], lead: yelpBack },
    { bar: 38, kick: true, busy: true, clap: true, hats: true, wobble: [boingOne, boingTwo], lead: yelpBack, pad: true, stabs: true },
  ],
}

const diveOne: Riff = [[0, 71, 1], [2, 71, 1], [5, 69, 1], [8, 66, 1], [10, 69, 1], [13, 71, 1], [16, 74, 1], [19, 73, 1], [22, 69, 1], [26, 66, 1], [28, 64, 1]]
const diveTwo: Riff = [[0, 71, 1], [2, 71, 1], [5, 69, 1], [8, 66, 1], [10, 69, 1], [13, 71, 1], [16, 76, 1], [19, 74, 1], [22, 71, 1], [26, 69, 1], [28, 71, 1], [30, 74, 1]]
const diveBack: Riff = [[6, 78, 1], [7, 78, 1], [14, 74, 1], [22, 78, 1], [23, 78, 1], [30, 76, 1]]
const splashOne: Wobble = [[0, 35, 1.5, 2], [2, 47, 1, 2, true], [5, 35, .8, 2], [6, 50, 1.5, 4, true, 47], [10, 47, .8, 2, true], [11, 45, .8, 2, true], [13, 42, 1.5, 4, true, 35],
  [16, 35, 1.5, 2], [18, 47, 1, 2, true], [21, 35, .8, 2], [22, 52, 1.5, 4, true, 50], [26, 47, .8, 2, true], [28, 45, 1, 3, true], [30, 42, 1.5, 6, true, 47]]
const splashTwo: Wobble = [[0, 31, 1.5, 2], [2, 43, 1, 2, true], [5, 31, .8, 2], [6, 47, 1.5, 4, true, 43], [10, 43, .8, 2, true], [11, 42, .8, 2, true], [13, 38, 1.5, 4, true, 31],
  [16, 33, 1.5, 2], [18, 45, 1, 2, true], [21, 33, .8, 2], [22, 49, 1.5, 4, true, 45], [26, 45, .8, 2, true], [28, 47, 3.5, 8, true, 35]]

/** Bass house in B minor: jumpy horns over a kick on every beat, and a rubbery bass that bounces between them. */
const deepEnd: Song = {
  name: 'Deep End', about: 'Bouncy horns over a rubbery bass', beats: 126, bars: 48, swing: .1, drive: .9, growl: .4, grit: 2, loud: 1.5, level: 1.2, chords: 1.7,
  half: true, kicks, bright: 2000, air: 13000, claps: [4, 12], shuffles: [], hats: [1.5, .4, .3], lead: 'brass', chord: [47, 59, 62, 66],
  progression: [[47, 59, 62, 66], [43, 59, 62, 67], [50, 57, 62, 66], [45, 57, 61, 64]],
  parts: [
    { bar: 0, kick: true, hats: true, lead: diveOne },
    { bar: 4, lead: diveTwo, pad: true, stabs: true, hats: true, rise: true },
    { bar: 8, kick: true, clap: true, hats: true, wobble: [splashOne, splashTwo] },
    { bar: 16, kick: true, clap: true, hats: true, wobble: [splashOne, splashTwo], lead: diveBack, stabs: true },
    { bar: 24, lead: diveOne, pad: true },
    { bar: 28, lead: diveTwo, pad: true, stabs: true, hats: true, rise: true },
    { bar: 32, kick: true, busy: true, clap: true, hats: true, wobble: [splashOne, splashTwo], lead: diveOne, answer: diveTwo },
    { bar: 40, kick: true, busy: true, clap: true, hats: true, wobble: [splashOne, splashTwo], lead: diveBack, pad: true, stabs: true },
  ],
}

/** The playlist, in order. */
export const songs: readonly Song[] = [powerCut, greenfly, windUp, acidDrop, fullHouse, burnout, deepEnd]
export const stepSeconds = (song: Song) => 60 / song.beats / 4
export const partAt = (song: Song, bar: number) => song.parts.filter(part => part.bar <= bar % song.bars).at(-1)!

/** Drums are made once, up front. */
function drum(ctx: BaseAudioContext, seconds: number, wave: (t: number, noise: number) => number) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = wave(i / ctx.sampleRate, Math.random() * 2 - 1) * Math.min(1, (data.length - i) / 200)
  return buffer
}

/** One song, ready to play. */
export function tune(ctx: BaseAudioContext, out: AudioNode, song: Song) {
  const sixteenth = stepSeconds(song), snap = song.snap ?? 1, chords = song.chords ?? 1
  const kick = drum(ctx, .34, t => Math.tanh(3.2 * Math.sin(2 * Math.PI * (47 * t + 5 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 9)))
  // The whole tune goes through one overdriven stage, which squashes the peaks and thickens what is under them.
  const mix = ctx.createGain(), squash = ctx.createWaveShaper(), tame = ctx.createBiquadFilter()
  squash.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(song.drive * 1.5 * (i / 512 - 1)) * song.level)
  squash.oversample = '2x'
  mix.gain.value = 1 / 1.5
  tame.type = 'lowpass'
  tame.frequency.value = song.air ?? 7500
  mix.connect(squash).connect(tame).connect(out)
  const clap = drum(ctx, .2, (t, n) => n * (t < .024 ? .7 * Math.exp(-(t % .009) * 260) : Math.exp(-(t - .024) * 28)))
  const snare = song.half && drum(ctx, .32, (t, n) => Math.tanh(1.6 * (Math.sin(2 * Math.PI * (185 * t + 2 * (1 - Math.exp(-t * 60)))) * Math.exp(-t * 16) + n * .8 * Math.exp(-t * 13))))
  const hiss = song.half && drum(ctx, 2, (_, n) => n)
  const hat = drum(ctx, .05, (t, n) => n * Math.exp(-t * 95))
  // Everything but the drums dips as the kick lands.
  const pumped = ctx.createGain()
  pumped.connect(mix)
  // The bass is driven hard, for the growl.
  const grit = ctx.createWaveShaper(), growl = ctx.createGain()
  grit.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh(song.grit * (i / 256 - 1)))
  growl.gain.value = song.growl
  grit.connect(growl).connect(pumped)
  // The cowbell echoes away across the garage.
  const echo = ctx.createDelay(1), again = ctx.createGain(), wet = ctx.createGain()
  echo.delayTime.value = sixteenth * 3
  again.gain.value = .35
  wet.gain.value = .3
  echo.connect(again).connect(echo)
  echo.connect(wet).connect(pumped)

  // The wobble is overdriven after its filter, so it tears as it opens.
  const tear = ctx.createWaveShaper(), torn = ctx.createGain()
  tear.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(3.5 * (i / 512 - 1)))
  tear.oversample = '2x'
  torn.gain.value = .75
  tear.connect(torn).connect(pumped)

  /** One wobbling bass note, with a steady sine under it to hold the bottom. */
  function wobble(midi: number, at: number, length: number, rate: number, snarl = false, dive?: number) {
    const hz = note(midi), fall = dive ? note(dive) / hz : 1, end = at + length, filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    const lfo = ctx.createOscillator(), depth = ctx.createGain()
    lfo.frequency.value = rate * song.beats / 60
    filter.type = snarl ? 'bandpass' : 'lowpass'
    filter.frequency.value = snarl ? 1100 : 850
    filter.Q.value = snarl ? 2.5 : 6
    depth.gain.value = snarl ? 800 : 720
    lfo.connect(depth).connect(filter.frequency)
    const hold = (level: GainNode, loud: number) => {
      level.gain.setValueAtTime(0, at)
      level.gain.linearRampToValueAtTime(loud, at + .006)
      level.gain.setValueAtTime(loud, end - .02)
      level.gain.linearRampToValueAtTime(0, end)
    }
    hold(gain, snarl ? .9 : .45)
    filter.connect(gain).connect(tear)
    const bendDown = (osc: OscillatorNode, from: number) => {
      if (!dive) return
      osc.frequency.setValueAtTime(from, at)
      osc.frequency.exponentialRampToValueAtTime(from * fall, at + length * .85)
    }
    const run = (osc: OscillatorNode) => { osc.start(at); osc.stop(end + .02) }
    run(lfo)
    for (const [type, times] of [['sawtooth', 1], ['sawtooth', 1.009], ['square', 2]] as const) {
      const osc = ctx.createOscillator(), share = ctx.createGain()
      osc.type = type
      osc.frequency.value = hz * times
      bendDown(osc, hz * times)
      share.gain.value = .4
      if (snarl) {
        // Bending the pitch at its own speed is what turns a buzz into a snarl.
        const bend = ctx.createOscillator(), far = ctx.createGain()
        bend.frequency.value = hz * 2
        far.gain.value = hz * 5
        bend.connect(far).connect(osc.frequency)
        run(bend)
      }
      osc.connect(share).connect(filter)
      run(osc)
    }
    const sub = ctx.createOscillator(), under = ctx.createGain()
    sub.frequency.value = midi > 35 ? hz / 2 : hz
    bendDown(sub, midi > 35 ? hz / 2 : hz)
    hold(under, .4)
    sub.connect(under).connect(pumped)
    run(sub)
  }
  /** Noise that climbs until the drop. */
  function climb(at: number, length: number) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = hiss as AudioBuffer
    source.loop = true
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(400, at)
    filter.frequency.exponentialRampToValueAtTime(7000, at + length)
    gain.gain.setValueAtTime(.01, at)
    gain.gain.exponentialRampToValueAtTime(.22, at + length)
    source.connect(filter).connect(gain).connect(mix)
    source.start(at)
    source.stop(at + length)
  }

  function hit(buffer: AudioBuffer, at: number, level: number, filter?: [BiquadFilterType, number]) {
    const source = ctx.createBufferSource(), gain = ctx.createGain()
    source.buffer = buffer
    gain.gain.value = level
    gain.connect(mix)
    if (filter) {
      const shape = ctx.createBiquadFilter()
      shape.type = filter[0]
      shape.frequency.value = filter[1]
      source.connect(shape).connect(gain)
    } else source.connect(gain)
    source.start(at)
  }
  /** One note: some oscillators through a filter, held and let go, or struck and dying away. */
  function voice(waves: [OscillatorType, number, number][], midi: number, at: number, length: number, level: number,
    [shape, hz]: [BiquadFilterType, number], struck: boolean, to: AudioNode[], slide?: number, sweep = 1) {
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter()
    filter.type = shape
    // A sweep opens the filter that many times wider at first, then closes it: the 'wow' of an acid line or a horn.
    filter.frequency.setValueAtTime(hz * sweep, at)
    if (sweep > 1) filter.frequency.exponentialRampToValueAtTime(hz, at + length * .7)
    filter.Q.value = sweep > 3 ? 9 : 1.5
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + (struck ? .002 : .008))
    if (struck) gain.gain.exponentialRampToValueAtTime(level / 200, at + length)
    else {
      gain.gain.setValueAtTime(level, at + Math.max(length * .75, length - .03))
      gain.gain.linearRampToValueAtTime(0, at + length)
    }
    filter.connect(gain)
    for (const node of to) gain.connect(node)
    for (const [type, times, share] of waves) {
      const osc = ctx.createOscillator(), mix = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(note(midi) * times, at)
      if (slide) osc.frequency.exponentialRampToValueAtTime(note(slide) * times, at + length * .8)
      mix.gain.value = share
      osc.connect(mix).connect(filter)
      osc.start(at)
      osc.stop(at + length + .02)
    }
  }

  /** Line up everything that starts on one sixteenth of the tune, at a time on the context's clock. */
  return function play(step: number, start: number) {
    const bar = Math.floor(step / barSteps), part = partAt(song, bar), beat = step % barSteps, pair = step % (2 * barSteps)
    const at = start + (step % 2 ? song.swing * sixteenth : 0)
    const into = bar % song.bars - part.bar, chord = song.progression?.[((into >> 1) + (part.turn ?? 0)) % song.progression.length] ?? song.chord
    const mainKicks = song.kicks ?? (song.half ? halfKicks : kicks)
    const fill = !song.half && (bar + 1) % 4 === 0 && beat >= 12
    if (part.kick && (mainKicks.includes(beat) || part.busy && extraKicks.includes(beat))) {
      const main = song.half ? !beat || !!song.kicks && beat === 8 : kicks.includes(beat)
      hit(kick, at, main ? .72 : .5)
      pumped.gain.setValueAtTime(main ? .2 : .5, at)
      pumped.gain.linearRampToValueAtTime(1, at + sixteenth * (main ? 2.4 : 1.4))
    }
    if (part.clap && snare && song.claps.includes(beat)) hit(snare, at, 1)
    if (part.rise) {
      const next = song.parts.find(later => later.bar > part.bar)?.bar ?? song.bars, left = (next - part.bar - into) * barSteps - beat
      // The last two sixteenths are left empty, to take a breath before the drop.
      if (!into && !beat) climb(at, (left - 2) * sixteenth)
      const every = left > 32 ? 4 : left > 16 ? 2 : 1
      if (snare && left > 2 && beat % every === 0) hit(snare, at, .2 + .4 * (1 - left / 64))
    }
    if (part.clap && !snare && (song.claps.includes(beat) || fill)) hit(clap, at, fill && beat > 12 ? 1.3 * snap : 2.4 * snap, ['bandpass', 2100])
    // A dry, quiet knock between the claps gives the beat its shuffle.
    if (part.clap && song.shuffles.includes(beat)) hit(clap, at, .7 * snap, ['bandpass', 1000])
    if (part.hats) hit(hat, at, song.hats[beat % 4 === 2 ? 0 : beat % 2 ? 1 : 2], ['highpass', 8000])
    for (const [i, [on, midi, written, slide]] of (part.bass ?? []).entries()) {
      // Each note is held until the next, so the bottom never drops out, unless the song wants gaps.
      const length = song.short ? written : (part.bass![i + 1]?.[0] ?? 2 * barSteps) - on
      if (on === pair) voice([['sine', 1, 1], ['sawtooth', 1, .1]], midi, at, length * sixteenth, .8, ['lowpass', song.tone ?? 420], false, [grit], slide)
    }
    // Saws rubbing against each other, torn a little, over a steady sine.
    for (const [on, midi, written, slide] of part.roll?.[(into >> 1) % part.roll.length] ?? []) {
      if (on !== pair) continue
      voice([['sawtooth', 1, .4], ['sawtooth', 1.014, .4], ['sawtooth', .99, .3]], midi, at, written * sixteenth, .5, ['lowpass', 800], false, [tear], slide, 2)
      voice([['sine', 1, 1]], midi, at, written * sixteenth, .45, ['lowpass', 420], false, [pumped], slide)
    }
    for (const [on, midi, written, rate, snarl, dive] of part.wobble?.[(into >> 1) % 2] ?? []) if (on === pair) wobble(midi, at, written * sixteenth, rate, snarl, dive)
    for (const [on, midi, written] of (part.answer && into % 8 >= 4 ? part.answer : part.lead) ?? []) {
      if (on !== pair) continue
      // A cheeky little shout that scoops up to its note.
      if (song.lead === 'yelp') {
        voice([['sawtooth', 1, .5], ['square', 1.005, .4]], midi - 5, at, written * sixteenth, song.loud, ['bandpass', 1300], false, [pumped, echo], midi, 2)
        continue
      }
      // A wall of saws, each a hair out of tune, held for as long as it is written.
      if (song.lead === 'saws') {
        voice([['sawtooth', 1, .4], ['sawtooth', 1.007, .35], ['sawtooth', .993, .35], ['sawtooth', .5, .3]], midi, at, written * sixteenth, song.loud, ['lowpass', 4200], false, [pumped, echo])
        continue
      }
      // Two square waves a little under a fifth apart: the cowbell of an old drum machine.
      if (song.lead === 'cowbell') voice([['square', 1, .5], ['square', 1.48, .4]], midi, at, .3, song.loud, ['bandpass', note(midi) * 3], true, [pumped, echo])
      // A small cold bell that rings on.
      else if (song.lead === 'chime') voice([['sine', 1, .6], ['sine', 2.76, .3], ['sine', 5.4, .12]], midi, at, .7, song.loud, ['lowpass', 6000], true, [pumped, echo])
      // A length of pipe: pitches that belong to no scale, with a hard edge.
      else if (song.lead === 'clang') voice([['sine', 1, .5], ['square', 2.41, .16], ['sine', 3.89, .3], ['sine', 6.13, .16]], midi, at, .32, song.loud, ['bandpass', note(midi) * 3], true, [pumped, echo])
      else if (song.lead === 'buzz') voice([['sawtooth', 1, .7], ['square', .5, .3]], midi, at, .2, song.loud, ['lowpass', note(midi) * 1.5], true, [pumped, echo], undefined, 5)
      // A section of horns: the note with the fourth and the octave below it.
      else if (song.lead === 'brass') voice([['sawtooth', 1, .5], ['sawtooth', 1.007, .4], ['sawtooth', .749, .35], ['sawtooth', .5, .35]], midi, at, .34, song.loud, ['lowpass', 900], true, [pumped, echo], undefined, 2.6)
      // Rounder and darker: a hollow pluck.
      else voice([['square', 1, .5], ['triangle', 2.003, .5]], midi, at, .24, song.loud, ['lowpass', 1500], true, [pumped, echo])
    }
    if (part.stabs && (beat === 6 || beat === 11)) for (const midi of chord.slice(1)) {
      voice([['sawtooth', 1, .5], ['sawtooth', 1.008, .5]], midi + 12, at, .16, .3 * chords, ['bandpass', 850], true, [pumped, echo])
    }
    if (part.pad && pair === 0) for (const midi of chord) {
      voice([['sawtooth', 1, .5], ['sawtooth', 1.006, .5]], midi, at, 2 * barSteps * sixteenth, .035 * chords, ['lowpass', song.bright ?? 500], false, [pumped])
    }
  }
}

/** Plays the songs one after another for ever. `changed` is told whenever it moves to another. */
export function jukebox(ctx: BaseAudioContext, out: AudioNode, first: number, changed: (song: number) => void = () => {}) {
  // Each song is set up the first time it is played, on its own level so that it can be cut off.
  const players: { play: ReturnType<typeof tune>; level: GainNode }[] = []
  let current = first, step = 0
  function player(song: number) {
    if (!players[song]) {
      const level = ctx.createGain()
      level.connect(out)
      players[song] = { play: tune(ctx, level, songs[song]), level }
    }
    return players[song]
  }
  function moveTo(song: number) {
    current = song
    step = 0
    changed(song)
  }
  return {
    get current() { return current },
    /** Cut to another song, from its start. */
    choose(song: number) {
      if (song === current) return
      players[current]?.level.gain.setTargetAtTime(0, ctx.currentTime, .03)
      player(song).level.gain.setTargetAtTime(1, ctx.currentTime, .005)
      moveTo(song)
    },
    /** Line up the next sixteenth at a time, and say how long it lasts. */
    play(at: number) {
      const song = songs[current], { play, level } = player(current)
      if (!step) level.gain.setTargetAtTime(1, ctx.currentTime, .005)
      play(step++, at)
      if (step === song.bars * barSteps) moveTo((current + 1) % songs.length)
      return stepSeconds(song)
    },
  }
}
