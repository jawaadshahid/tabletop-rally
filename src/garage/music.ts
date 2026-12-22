// The Garage Shed's own background tune: dark, bass-heavy house in F minor at 124 beats a minute. It is written out
// below as patterns of sixteenth notes and played by the browser's synthesiser, so there is no recording to download.
export const stepSeconds = 60 / 124 / 4
const swing = .16                     // how late every other sixteenth falls, as a share of one
export const barSteps = 16
export const tuneBars = 40

const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// Two-bar riffs. Each entry: sixteenth it starts on, note (MIDI), length in sixteenths, and where it slides to.
type Riff = readonly (readonly [number, number, number, number?])[]
const bassOne: Riff = [[2, 29, 2], [6, 29, 1], [7, 32, 2], [10, 29, 2], [14, 27, 2, 29], [18, 29, 2], [22, 29, 1], [23, 36, 2, 34], [26, 32, 3], [30, 28, 2, 29]]
const bassTwo: Riff = [[2, 29, 3, 41], [7, 29, 1], [10, 32, 2], [13, 34, 1], [14, 32, 2], [18, 25, 3, 27], [23, 27, 1], [26, 28, 2, 29], [30, 24, 2]]
const bells: Riff = [[0, 72, 2], [3, 68, 2], [6, 65, 2], [11, 67, 1], [12, 68, 3], [16, 73, 2], [19, 68, 2], [22, 65, 2], [27, 64, 1], [28, 65, 3]]
const stabs: Riff = [[3, 53, 1], [11, 53, 1], [19, 53, 1], [27, 51, 1], [30, 51, 1]]

/** What plays in each stretch of the tune, by the bar it starts on. It goes round for ever. */
const parts = [
  { bar: 0, kick: 1, hats: 1, bass: undefined, bells: 1, stabs: 0, clap: 0 },
  { bar: 8, kick: 1, hats: 1, bass: bassOne, bells: 0, stabs: 0, clap: 1 },
  { bar: 16, kick: 1, hats: 1, bass: bassOne, bells: 1, stabs: 1, clap: 1 },
  { bar: 24, kick: 0, hats: 0, bass: undefined, bells: 1, stabs: 1, clap: 0 },
  { bar: 28, kick: 1, hats: 1, bass: bassTwo, bells: 0, stabs: 1, clap: 1 },
  { bar: 36, kick: 1, hats: 1, bass: bassTwo, bells: 1, stabs: 0, clap: 1 },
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
  const kick = drum(ctx, .32, t => Math.tanh(1.6 * Math.sin(2 * Math.PI * (47 * t + 5.2 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 9)))
  const clap = drum(ctx, .22, (t, n) => n * (t < .024 ? .7 * Math.exp(-(t % .009) * 260) : Math.exp(-(t - .024) * 24)))
  const hat = drum(ctx, .05, (t, n) => n * Math.exp(-t * 95))
  const open = drum(ctx, .2, (t, n) => n * Math.exp(-t * 19))
  // Everything but the drums dips as the kick lands, which is what makes house music pump.
  const pumped = ctx.createGain()
  pumped.connect(out)
  // The bells echo away across the garage.
  const echo = ctx.createDelay(1), again = ctx.createGain(), wet = ctx.createGain()
  echo.delayTime.value = stepSeconds * 3
  again.gain.value = .42
  wet.gain.value = .35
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
  /** One note: some oscillators through a filter that opens and closes with it. */
  function voice(waves: [OscillatorType, number, number][], midi: number, at: number, length: number, level: number,
    from: number, to: number, slide?: number, send?: AudioNode) {
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 5
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + length)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + .006)
    gain.gain.setValueAtTime(level, at + length * .6)
    gain.gain.linearRampToValueAtTime(0, at + length)
    filter.connect(gain).connect(pumped)
    if (send) gain.connect(send)
    for (const [type, octave, share] of waves) {
      const osc = ctx.createOscillator(), mix = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(note(midi) * octave, at)
      if (slide) osc.frequency.exponentialRampToValueAtTime(note(slide) * octave, at + length * .8)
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
    const fill = (bar + 1) % 8 === 0 && beat >= 12
    if (part.kick && beat % 4 === 0 && !fill) {
      hit(kick, at, .9)
      pumped.gain.setValueAtTime(.35, at)
      pumped.gain.linearRampToValueAtTime(1, at + stepSeconds * 2.6)
    }
    if (part.clap && beat % 8 === 4) hit(clap, at, .34, ['bandpass', 1500])
    if (fill && part.clap && beat !== 13) hit(clap, at, .2, ['bandpass', 1900])
    if (part.hats) {
      if (beat % 4 === 2) hit(open, at, .15, ['highpass', 7500])
      else hit(hat, at, beat % 2 ? .07 : .11, ['highpass', 8500])
    }
    for (const [on, midi, length, slide] of part.bass ?? []) {
      if (on === pair) voice([['sawtooth', 1, .5], ['sawtooth', 1.007, .4], ['sine', 1, .9]], midi, at, length * stepSeconds * .95, .42, 900, 170, slide)
    }
    if (part.bells) for (const [on, midi, length] of bells) {
      if (on === pair) voice([['triangle', 1, .7], ['sine', 2.76, .16]], midi, at, length * stepSeconds, .13, 3200, 900, undefined, echo)
    }
    if (part.stabs) for (const [on, midi] of stabs) {
      if (on === pair) for (const third of [0, 3, 7, 10]) voice([['sawtooth', 1, .5]], midi + third, at, stepSeconds * 1.4, .07, 1500, 350, undefined, echo)
    }
  }
}
