// What the Garage's robot vacuum sounds like with the car in it (swallow.ts). The hum of its motor is the room's own (garage-render.ts); this
// is the rush of air as the car goes in, the thump as it is swallowed with the motor labouring over it, and the pop as it comes out.
import { swallowing } from './swallow.ts'

let hiss: AudioBuffer | undefined
/** `loud` is the player's setting for effects, 0 to 1. */
export function vacuumSound(ears: AudioContext, loud: number, what: 'suck' | 'gulp' | 'spit') {
  const now = ears.currentTime
  /** Something that gets louder and then dies away, through a filter that lets part of it by. */
  function part(source: OscillatorNode | AudioBufferSourceNode, type: BiquadFilterType, [from, to]: [number, number], [rises, lasts]: [number, number], level: number) {
    const filter = ears.createBiquadFilter(), gain = ears.createGain()
    filter.type = type
    filter.Q.value = type === 'bandpass' ? 1.4 : .7
    filter.frequency.setValueAtTime(from, now)
    filter.frequency.exponentialRampToValueAtTime(to, now + lasts)
    gain.gain.setValueAtTime(.0001, now)
    gain.gain.exponentialRampToValueAtTime(level * loud, now + rises)
    gain.gain.exponentialRampToValueAtTime(.0001, now + lasts)
    source.connect(filter).connect(gain).connect(ears.destination)
    source.start(now)
    source.stop(now + lasts)
    return gain
  }
  function air() {
    if (!hiss) {
      hiss = new AudioBuffer({ length: 44100, sampleRate: 44100 })
      const wave = hiss.getChannelData(0)
      for (let i = 0; i < wave.length; i++) wave[i] = Math.random() * 2 - 1
    }
    const source = ears.createBufferSource()
    source.buffer = hiss
    return source
  }
  const tone = (type: OscillatorType, from: number, to: number, seconds: number) => {
    const source = ears.createOscillator()
    source.type = type
    source.frequency.setValueAtTime(from, now)
    source.frequency.exponentialRampToValueAtTime(to, now + seconds)
    return source
  }
  const { sucks, chokes } = swallowing
  if (what === 'suck') part(air(), 'bandpass', [420, 2600], [sucks * .85, sucks + .05], .34)
  if (what === 'gulp') {
    part(tone('sine', 170, 46, .2), 'lowpass', [900, 300], [.006, .24], .5)
    part(air(), 'lowpass', [1500, 200], [.004, .09], .3)
    // The motor all but stalls on it, catches, and stalls again.
    const motor = tone('sawtooth', 250, 92, .16), level = part(motor, 'lowpass', [1300, 700], [.02, chokes], .12), catches = ears.createOscillator(), depth = ears.createGain()
    motor.frequency.exponentialRampToValueAtTime(168, now + .34)
    motor.frequency.exponentialRampToValueAtTime(84, now + .5)
    motor.frequency.exponentialRampToValueAtTime(215, now + chokes)
    catches.frequency.value = 19
    depth.gain.value = .05 * loud
    catches.connect(depth).connect(level.gain)
    catches.start(now)
    catches.stop(now + chokes)
  }
  if (what === 'spit') {
    part(tone('sine', 120, 430, .09), 'lowpass', [1400, 1400], [.006, .13], .42)
    part(air(), 'bandpass', [1900, 500], [.01, .22], .3)
  }
}
