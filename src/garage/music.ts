// The Garage Shed's own background tunes: hard drift funk. A kick pounds on every beat with a deep bass under it,
// everything ducks out of the kick's way, a riff runs over the top, and the whole mix is overdriven. They are written
// out below as patterns of sixteenth notes and played by the browser's synthesiser, so there is no recording to download.
export const barSteps = 16

const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// Two-bar riffs. Each entry: sixteenth it starts on, note (MIDI), length in sixteenths, and where it slides to.
type Riff = readonly (readonly [number, number, number, number?])[]
const bassOne: Riff = [[0, 29, 3], [6, 29, 2], [8, 29, 2], [11, 32, 2], [14, 28, 2, 29], [16, 29, 3], [22, 29, 2], [24, 25, 3], [27, 27, 2], [30, 27, 2, 39]]
const bassTwo: Riff = [[0, 29, 2], [3, 29, 2], [6, 36, 2, 29], [8, 34, 3], [14, 32, 2], [16, 25, 2], [19, 25, 2], [22, 27, 2], [24, 28, 4, 29], [30, 41, 2, 29]]
const bellsOne: Riff = [[0, 65, 1], [2, 65, 1], [3, 68, 1], [6, 67, 1], [8, 65, 1], [11, 63, 1], [12, 64, 1], [14, 65, 1],
  [16, 65, 1], [18, 65, 1], [19, 72, 1], [22, 70, 1], [24, 68, 1], [27, 67, 1], [28, 64, 1], [30, 60, 1]]
const bellsTwo: Riff = [[0, 77, 1], [3, 76, 1], [6, 72, 1], [8, 73, 1], [11, 72, 1], [14, 68, 1], [16, 77, 1], [19, 76, 1], [22, 80, 1], [24, 79, 1], [27, 76, 1], [30, 72, 1]]
const kicks = [0, 4, 8, 12], extraKicks = [7, 14]

type Part = { bar: number; kick?: boolean; busy?: boolean; clap?: boolean; hats?: boolean; bass?: Riff; lead?: Riff; stabs?: boolean; pad?: boolean }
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
  lead: 'cowbell' | 'pluck' | 'chime' | 'clang' | 'buzz' | 'brass'
  loud: number                        // how loud the lead is
  chord: readonly number[]
  /** What plays in each stretch, by the bar it starts on. */
  parts: readonly Part[]
}

/** Hard drift funk in F minor: a cowbell riff over a bass that slides about without a break. */
const redline: Song = {
  name: 'Redline', about: 'Cowbells over a sliding bass', beats: 130, bars: 40, swing: .08, drive: 1.5, growl: .29, grit: 4, loud: 1.7, level: .9, claps: [4, 12], shuffles: [3, 6, 10, 11],
  hats: [.5, .2, .3], lead: 'cowbell', chord: [41, 48, 53, 56],
  parts: [
    { bar: 0, lead: bellsOne, pad: true, hats: true },
    { bar: 4, lead: bellsOne, clap: true, hats: true, pad: true },
    { bar: 8, lead: bellsOne, kick: true, clap: true, hats: true, bass: bassOne },
    { bar: 16, kick: true, busy: true, clap: true, bass: bassTwo },
    { bar: 20, lead: bellsTwo, kick: true, busy: true, clap: true, hats: true, bass: bassTwo },
    { bar: 28, lead: bellsTwo, kick: true, bass: bassOne },
    { bar: 32, lead: bellsOne, kick: true, busy: true, clap: true, hats: true, bass: bassTwo },
  ],
}

// The second tune's bass keeps off the beat, so it bounces between the kicks.
const bounceOne: Riff = [[2, 31, 1], [3, 31, 3], [6, 31, 1], [7, 34, 3], [10, 31, 1], [11, 31, 3], [14, 29, 1], [15, 30, 3, 31],
  [18, 31, 1], [19, 31, 3], [22, 31, 1], [23, 34, 3], [26, 36, 1], [27, 34, 3], [30, 29, 1], [31, 38, 3, 31]]
const bounceTwo: Riff = [[2, 27, 1], [3, 27, 3], [6, 27, 1], [7, 34, 3, 27], [10, 29, 1], [11, 29, 3], [14, 29, 1], [15, 30, 3, 31],
  [18, 31, 1], [19, 31, 3], [22, 43, 1, 31], [23, 31, 3], [26, 31, 1], [27, 29, 3], [30, 26, 1], [31, 30, 3, 31]]
const pluckOne: Riff = [[2, 67, 1], [5, 70, 1], [7, 69, 1], [10, 67, 1], [13, 62, 1], [18, 67, 1], [21, 70, 1], [23, 74, 1], [26, 72, 1], [29, 70, 1], [31, 69, 1]]
const pluckTwo: Riff = [[1, 79, 1], [2, 79, 1], [5, 77, 1], [7, 74, 1], [10, 75, 1], [13, 74, 1], [17, 70, 1], [18, 70, 1], [21, 72, 1], [23, 69, 1], [26, 66, 1], [29, 67, 1]]

/** Darker and steadier, in G minor: a pounding kick, the bass bouncing in the gaps, and short stabs. It hardly lets up. */
const nightShift: Song = {
  name: 'Night Shift', about: 'Dark, steady and bouncing', beats: 125, bars: 40, swing: .04, drive: .95, growl: .34, grit: 4, loud: .8, level: 1.2, claps: [4, 12], shuffles: [2, 7, 9, 15],
  hats: [1, .35, .2], lead: 'pluck', chord: [43, 50, 55, 58],
  parts: [
    { bar: 0, kick: true, bass: bounceOne },
    { bar: 4, kick: true, bass: bounceOne, hats: true, stabs: true },
    { bar: 8, kick: true, bass: bounceOne, hats: true, clap: true, stabs: true, lead: pluckOne },
    { bar: 16, kick: true, bass: bounceTwo, hats: true, clap: true, stabs: true },
    { bar: 20, kick: true, bass: bounceTwo, hats: true, clap: true, stabs: true, lead: pluckTwo },
    { bar: 28, kick: true, bass: bounceOne, hats: true, lead: pluckOne },
    { bar: 32, kick: true, bass: bounceTwo, hats: true, clap: true, stabs: true, lead: pluckTwo },
  ],
}

const hopOne: Riff = [[2, 38, 1.5], [6, 38, 1.5], [10, 38, 1], [11, 41, 1], [14, 36, 1.5], [18, 34, 1.5], [22, 34, 1.5], [26, 36, 1], [27, 36, 1], [30, 33, 1.5]]
const hopTwo: Riff = [[2, 31, 1.5], [5, 31, 1], [6, 31, 1.5], [10, 34, 1.5], [14, 33, 1.5], [18, 38, 1.5], [21, 38, 1], [22, 38, 1.5], [26, 41, 1.5, 36], [30, 33, 1.5]]
const velvetOne: Riff = [[0, 74, 1], [3, 77, 1], [6, 76, 1], [12, 72, 1], [14, 74, 1], [16, 70, 1], [19, 74, 1], [22, 72, 1], [28, 69, 1], [30, 72, 1]]
const velvetTwo: Riff = [[0, 81, 1], [2, 79, 1], [4, 77, 1], [7, 74, 1], [12, 76, 1], [16, 77, 1], [18, 76, 1], [20, 74, 1], [23, 70, 1], [28, 73, 1]]

/** Slicker, in D minor: short bass notes hop between the kicks, with space around them, and it all drops away once. */
const velvetRope: Song = {
  name: 'Velvet Rope', about: 'Slick, bouncy house', beats: 126, bars: 40, swing: .03, drive: .62, growl: .5, grit: 1.3, short: true, loud: .55, level: 1.6,
  claps: [4, 12], shuffles: [2, 10], hats: [1.5, .25, .1], lead: 'pluck', chord: [38, 57, 62, 65],
  parts: [
    { bar: 0, kick: true, hats: true, lead: velvetOne },
    { bar: 4, kick: true, hats: true, clap: true, lead: velvetOne, stabs: true },
    { bar: 8, kick: true, hats: true, clap: true, bass: hopOne, lead: velvetOne },
    { bar: 16, lead: velvetTwo, pad: true, hats: true },
    { bar: 20, kick: true, hats: true, clap: true, bass: hopTwo, stabs: true },
    { bar: 24, kick: true, hats: true, clap: true, bass: hopTwo, stabs: true, lead: velvetTwo },
    { bar: 32, kick: true, hats: true, clap: true, bass: hopOne, stabs: true, lead: velvetOne },
  ],
}

const strutOne: Riff = [[0, 28, 6], [7, 28, 2], [10, 31, 3], [14, 26, 2, 28], [16, 28, 5], [22, 24, 4], [26, 26, 3], [30, 35, 2, 28]]
const strutTwo: Riff = [[0, 24, 6], [6, 24, 2], [10, 26, 4], [16, 28, 6], [23, 40, 2, 28], [26, 28, 3], [30, 27, 2]]
const chimeOne: Riff = [[0, 76, 1], [4, 79, 1], [6, 78, 1], [10, 76, 1], [14, 71, 1], [20, 72, 1], [22, 74, 1], [26, 71, 1]]
const chimeTwo: Riff = [[2, 83, 1], [3, 83, 1], [6, 79, 1], [8, 78, 1], [12, 76, 1], [18, 84, 1], [19, 83, 1], [22, 79, 1], [24, 75, 1], [28, 76, 1]]

/** Slow and heavy, in E minor: nearly all bass, long notes that swoop, and a cold little chime. */
const kingpin: Song = {
  name: 'Kingpin', about: 'Slow, heavy swagger', beats: 98, bars: 32, swing: .12, drive: .62, growl: .64, grit: 1.1, loud: .55, level: 1.55,
  claps: [4, 12], shuffles: [7, 15], hats: [1, .3, .15], lead: 'chime', chord: [40, 59, 64, 67],
  parts: [
    { bar: 0, kick: true, bass: strutOne, lead: chimeOne },
    { bar: 4, kick: true, bass: strutOne, lead: chimeOne, clap: true, hats: true },
    { bar: 12, kick: true, bass: strutTwo, clap: true, hats: true, stabs: true },
    { bar: 16, kick: true, busy: true, bass: strutTwo, clap: true, hats: true, lead: chimeTwo },
    { bar: 22, lead: chimeOne, pad: true, bass: strutTwo },
    { bar: 24, kick: true, busy: true, bass: strutOne, clap: true, hats: true, stabs: true, lead: chimeTwo },
  ],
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

const pulseOne: Riff = [[2, 35, 1.5], [6, 35, 1], [7, 35, 1], [10, 35, 1.5], [14, 35, 1.5], [18, 35, 1.5], [22, 35, 1], [23, 38, 1], [26, 35, 1.5], [30, 33, 1.5]]
const pulseTwo: Riff = [[2, 35, 1.5], [3, 35, 1], [6, 35, 1.5], [10, 30, 1.5], [14, 33, 1.5], [18, 35, 1.5], [19, 35, 1], [22, 35, 1.5], [26, 40, 1, 35], [30, 30, 1.5]]
const clangOne: Riff = [[0, 71, 1], [3, 74, 1], [7, 71, 1], [10, 78, 1], [13, 73, 1], [19, 71, 1], [22, 66, 1], [26, 74, 1], [29, 71, 1]]
const clangTwo: Riff = [[1, 83, 1], [4, 71, 1], [6, 78, 1], [9, 76, 1], [12, 71, 1], [15, 74, 1], [17, 83, 1], [20, 71, 1], [23, 69, 1], [25, 78, 1], [28, 66, 1], [30, 73, 1]]

/** Bare machine techno in B minor: a deep kick, ticking hats, and someone hitting pipes. */
const pipework: Song = {
  name: 'Pipework', about: 'Bare techno and ringing metal', beats: 124, bars: 44, swing: .02, drive: .42, growl: .5, grit: 1.1, short: true, loud: 1.5, level: 2.1,
  snap: .6, claps: [4, 12], shuffles: [7, 10, 15], hats: [2.8, 1.2, .7], lead: 'clang', chord: [35, 59, 62, 66],
  parts: [
    { bar: 0, hats: true, lead: clangOne },
    { bar: 4, kick: true, hats: true, lead: clangOne },
    { bar: 8, kick: true, hats: true, bass: pulseOne, lead: clangOne },
    { bar: 16, kick: true, hats: true, clap: true, bass: pulseTwo, lead: clangTwo },
    { bar: 24, hats: true, lead: clangTwo, pad: true },
    { bar: 28, kick: true, hats: true, clap: true, bass: pulseTwo, lead: clangOne, stabs: true },
    { bar: 36, kick: true, hats: true, clap: true, bass: pulseOne, lead: clangTwo },
  ],
}

const strollOne: Riff = [[0, 40, 2], [3, 40, 1], [6, 47, 1.5], [8, 45, 2], [11, 43, 1], [14, 42, 1.5], [16, 45, 2], [19, 45, 1], [22, 52, 1.5], [24, 50, 2], [27, 47, 1], [30, 42, 1.5]]
const strollTwo: Riff = [[0, 48, 2], [3, 48, 1], [6, 43, 1.5], [10, 45, 2], [14, 47, 1.5], [16, 40, 2], [19, 52, 1], [22, 47, 1.5], [25, 49, 1], [26, 50, 2], [30, 47, 1.5]]
const humOne: Riff = [[2, 71, 1], [5, 74, 1], [8, 73, 1], [14, 69, 1], [18, 71, 1], [21, 67, 1], [24, 66, 1]]
const humTwo: Riff = [[0, 78, 1], [3, 76, 1], [6, 74, 1], [10, 71, 1], [16, 76, 1], [19, 74, 1], [22, 73, 1], [26, 69, 1], [29, 71, 1]]

/** The easy one, in E minor with the windows down: a warm walking bass, soft chords and long breathers. */
const sundayDriver: Song = {
  name: 'Sunday Driver', about: 'Warm, easy-going house', beats: 122, bars: 40, swing: .14, drive: .5, growl: .42, grit: 1.5, tone: 600, short: true, loud: .9, level: 1.6, chords: 3,
  snap: .7, claps: [4, 12], shuffles: [7, 15], hats: [2.8, .7, .2], lead: 'pluck', chord: [52, 59, 62, 66],
  parts: [
    { bar: 0, kick: true, hats: true, bass: strollOne },
    { bar: 4, kick: true, hats: true, clap: true, bass: strollOne, pad: true },
    { bar: 8, kick: true, hats: true, clap: true, bass: strollOne, pad: true, lead: humOne },
    { bar: 16, hats: true, bass: strollTwo, pad: true, lead: humTwo },
    { bar: 24, kick: true, hats: true, clap: true, bass: strollTwo, stabs: true, pad: true },
    { bar: 32, kick: true, hats: true, clap: true, bass: strollOne, stabs: true, pad: true, lead: humTwo },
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

/** The playlist, in order. */
export const songs: readonly Song[] = [redline, nightShift, velvetRope, kingpin, burnout, pipework, sundayDriver, acidDrop, fullHouse]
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
  tame.frequency.value = 7500
  mix.connect(squash).connect(tame).connect(out)
  const clap = drum(ctx, .2, (t, n) => n * (t < .024 ? .7 * Math.exp(-(t % .009) * 260) : Math.exp(-(t - .024) * 28)))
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
    const fill = (bar + 1) % 4 === 0 && beat >= 12
    if (part.kick && (kicks.includes(beat) || part.busy && extraKicks.includes(beat))) {
      const main = kicks.includes(beat)
      hit(kick, at, main ? .72 : .5)
      pumped.gain.setValueAtTime(main ? .2 : .5, at)
      pumped.gain.linearRampToValueAtTime(1, at + sixteenth * (main ? 2.4 : 1.4))
    }
    if (part.clap && (song.claps.includes(beat) || fill)) hit(clap, at, fill && beat > 12 ? 1.3 * snap : 2.4 * snap, ['bandpass', 2100])
    // A dry, quiet knock between the claps gives the beat its shuffle.
    if (part.clap && song.shuffles.includes(beat)) hit(clap, at, .7 * snap, ['bandpass', 1000])
    if (part.hats) hit(hat, at, song.hats[beat % 4 === 2 ? 0 : beat % 2 ? 1 : 2], ['highpass', 8000])
    for (const [i, [on, midi, written, slide]] of (part.bass ?? []).entries()) {
      // Each note is held until the next, so the bottom never drops out, unless the song wants gaps.
      const length = song.short ? written : (part.bass![i + 1]?.[0] ?? 2 * barSteps) - on
      if (on === pair) voice([['sine', 1, 1], ['sawtooth', 1, .1]], midi, at, length * sixteenth, .8, ['lowpass', song.tone ?? 420], false, [grit], slide)
    }
    for (const [on, midi] of part.lead ?? []) {
      if (on !== pair) continue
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
    if (part.stabs && (beat === 6 || beat === 11)) for (const midi of song.chord.slice(1)) {
      voice([['sawtooth', 1, .5], ['sawtooth', 1.008, .5]], midi + 12, at, .16, .3 * chords, ['bandpass', 850], true, [pumped, echo])
    }
    if (part.pad && pair === 0) for (const midi of song.chord) {
      voice([['sawtooth', 1, .5], ['sawtooth', 1.006, .5]], midi, at, 2 * barSteps * sixteenth, .035 * chords, ['lowpass', 500], false, [pumped])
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
