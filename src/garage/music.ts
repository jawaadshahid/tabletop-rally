// The Garage Shed's own background tune: dark drift funk in F minor at 130 beats a minute, a cowbell riff over a
// broken beat and a bass that growls and slides. It is written out below as patterns of sixteenth notes and played by
// the browser's synthesiser, so there is no recording to download.
export const stepSeconds = 60 / 130 / 4
const swing = .08                     // how late every other sixteenth falls, as a share of one
export const barSteps = 16
export const tuneBars = 40

const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// Two-bar riffs. Each entry: sixteenth it starts on, note (MIDI), length in sixteenths, and where it slides to.
type Riff = readonly (readonly [number, number, number, number?])[]
const bassOne: Riff = [[0, 29, 3], [6, 29, 2], [8, 29, 2], [11, 32, 2], [14, 28, 2, 29], [16, 29, 3], [22, 29, 2], [24, 25, 3], [27, 27, 2], [30, 27, 2, 39]]
const bassTwo: Riff = [[0, 29, 2], [3, 29, 2], [6, 36, 2, 29], [8, 34, 3], [14, 32, 2], [16, 25, 2], [19, 25, 2], [22, 27, 2], [24, 28, 4, 29], [30, 41, 2, 29]]
const bellsOne: Riff = [[0, 65, 1], [2, 65, 1], [3, 68, 1], [6, 67, 1], [8, 65, 1], [11, 63, 1], [12, 64, 1], [14, 65, 1],
  [16, 65, 1], [18, 65, 1], [19, 72, 1], [22, 70, 1], [24, 68, 1], [27, 67, 1], [28, 64, 1], [30, 60, 1]]
const bellsTwo: Riff = [[0, 77, 1], [3, 76, 1], [6, 72, 1], [8, 73, 1], [11, 72, 1], [14, 68, 1], [16, 77, 1], [19, 76, 1], [22, 80, 1], [24, 79, 1], [27, 76, 1], [30, 72, 1]]
const kicks = [0, 6, 8, 14], claps = [4, 7, 12]

/** What plays in each stretch of the tune, by the bar it starts on. It goes round for ever. */
const parts: { bar: number; kick?: boolean; clap?: boolean; hats?: boolean; bass?: Riff; bells?: Riff; pad?: boolean }[] = [
  { bar: 0, bells: bellsOne, pad: true, hats: true },
  { bar: 4, bells: bellsOne, kick: true, hats: true, pad: true },
  { bar: 8, bells: bellsOne, kick: true, clap: true, hats: true, bass: bassOne },
  { bar: 16, kick: true, clap: true, hats: true, bass: bassTwo },
  { bar: 20, bells: bellsTwo, kick: true, clap: true, hats: true, bass: bassTwo },
  { bar: 28, bells: bellsTwo, pad: true },
  { bar: 32, bells: bellsOne, kick: true, clap: true, hats: true, bass: bassTwo },
]
export const partAt = (bar: number) => parts.filter(part => part.bar <= bar % tuneBars).at(-1)!

/** Drums are made once, up front. */
function drum(ctx: BaseAudioContext, seconds: number, wave: (t: number, noise: number) => number) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = wave(i / ctx.sampleRate, Math.random() * 2 - 1) * Math.min(1, (data.length - i) / 200)
  return buffer
}

export function tune(ctx: BaseAudioContext, out: AudioNode) {
  const kick = drum(ctx, .3, t => Math.tanh(2.4 * Math.sin(2 * Math.PI * (45 * t + 5.6 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 11)))
  const clap = drum(ctx, .2, (t, n) => n * (t < .024 ? .7 * Math.exp(-(t % .009) * 260) : Math.exp(-(t - .024) * 28)))
  const hat = drum(ctx, .05, (t, n) => n * Math.exp(-t * 95))
  // Everything but the drums dips as the kick lands.
  const pumped = ctx.createGain()
  pumped.connect(out)
  // The bass is driven hard, for the growl.
  const drive = ctx.createWaveShaper(), growl = ctx.createGain()
  drive.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh(4 * (i / 256 - 1)))
  growl.gain.value = .34
  drive.connect(growl).connect(pumped)
  // The cowbell echoes away across the garage.
  const echo = ctx.createDelay(1), again = ctx.createGain(), wet = ctx.createGain()
  echo.delayTime.value = stepSeconds * 3
  again.gain.value = .35
  wet.gain.value = .3
  echo.connect(again).connect(echo)
  echo.connect(wet).connect(pumped)

  function hit(buffer: AudioBuffer, at: number, level: number, filter?: [BiquadFilterType, number]) {
    const source = ctx.createBufferSource(), gain = ctx.createGain()
    source.buffer = buffer
    gain.gain.value = level
    gain.connect(out)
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
    [shape, hz]: [BiquadFilterType, number], struck: boolean, to: AudioNode[], slide?: number) {
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter()
    filter.type = shape
    filter.frequency.value = hz
    filter.Q.value = 1.5
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + (struck ? .002 : .008))
    if (struck) gain.gain.exponentialRampToValueAtTime(level / 200, at + length)
    else {
      gain.gain.setValueAtTime(level, at + length * .75)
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
    const bar = Math.floor(step / barSteps), part = partAt(bar), beat = step % barSteps, pair = step % (2 * barSteps)
    const at = start + (step % 2 ? swing * stepSeconds : 0)
    const fill = (bar + 1) % 4 === 0 && beat >= 12
    if (part.kick && kicks.includes(beat) && !(fill && beat === 14)) {
      hit(kick, at, beat ? .72 : .9)
      pumped.gain.setValueAtTime(.45, at)
      pumped.gain.linearRampToValueAtTime(1, at + stepSeconds * 1.8)
    }
    if (part.clap && (claps.includes(beat) || fill)) hit(clap, at, fill && beat > 12 ? .2 : .34, ['bandpass', 1700])
    if (part.hats) hit(hat, at, beat % 4 === 2 ? .13 : beat % 2 ? .05 : .08, ['highpass', 8000])
    for (const [on, midi, length, slide] of part.bass ?? []) {
      if (on === pair) voice([['sine', 1, .9], ['sawtooth', 1, .18]], midi, at, length * stepSeconds * .96, .8, ['lowpass', 700], false, [drive], slide)
    }
    for (const [on, midi] of part.bells ?? []) {
      // Two square waves a little under a fifth apart: the cowbell of an old drum machine.
      if (on === pair) voice([['square', 1, .5], ['square', 1.48, .4]], midi, at, .26, .16, ['bandpass', note(midi) * 2.2], true, [pumped, echo])
    }
    if (part.pad && pair === 0) for (const midi of [41, 48, 53, 56]) {
      voice([['sawtooth', 1, .5], ['sawtooth', 1.006, .5]], midi, at, 2 * barSteps * stepSeconds, .035, ['lowpass', 500], false, [pumped])
    }
  }
}
