import { initialMix, levels } from './preferences.ts'
import type { Mix } from './preferences.ts'
import type { CarState } from './driving.ts'

type Point = { x: number; y: number }
let audio: ReturnType<typeof synthesizer> | undefined
let mix = initialMix, voice = false, driving = false

function synthesizer() {
  const ctx = new AudioContext()
  const bus = () => {
    const gain = ctx.createGain()
    gain.connect(ctx.destination)
    return gain
  }
  const music = bus(), effects = bus()
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  function note(output: GainNode, at: number, hz: number, end: number, seconds: number, volume: number,
                wave: OscillatorType | 'noise' = 'triangle') {
    const envelope = ctx.createGain()
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(volume, at + .006)
    envelope.gain.exponentialRampToValueAtTime(.0001, at + seconds)
    envelope.connect(output)
    if (wave === 'noise') {
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
      src.buffer = noise
      src.loop = true
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(hz, at)
      filter.frequency.exponentialRampToValueAtTime(end, at + seconds)
      src.connect(filter).connect(envelope)
      src.start(at)
      src.stop(at + seconds)
    } else {
      const osc = ctx.createOscillator()
      osc.type = wave
      osc.frequency.setValueAtTime(hz, at)
      osc.frequency.exponentialRampToValueAtTime(end, at + seconds)
      osc.connect(envelope)
      osc.start(at)
      osc.stop(at + seconds)
    }
  }

  // Two original eight-bar loops. Schedule ahead independently of rendering.
  const sprint = [0, 7, 12, 7, 15, 12, 10, 7, 0, 7, 12, 14, 15, 19, 17, 14]
  const cruise = [4, 7, 11, 14, 12, 11, 7, 4, 2, 7, 9, 11, 7, 4, 2, 7]
  let next = 0, step = 0
  window.setInterval(() => {
    if (ctx.state !== 'running' || !mix.music || voice) return
    const fast = mix.song === 'sprint'
    const beat = 30 / (fast ? 136 : 98)
    next = Math.max(next, ctx.currentTime)
    while (next < ctx.currentTime + .15) {
      const base = 110 * 2 ** ((fast ? [0, -5, -2, -7] : [0, 5, 2, 5])[Math.floor(step / 16)] / 12)
      const pitch = base * 2 * 2 ** ((fast ? sprint : cruise)[step % 16] / 12)
      if (step % 4 !== 3) note(music, next, pitch, pitch, beat * 1.6, .1, fast ? 'triangle' : 'sine')
      if (step % 2 === 0) note(music, next, base, base, beat * 2, .15)
      if (step % 4 === 0) note(music, next, 148, 38, .19, .24, 'sine')
      if (step % 4 === 2) note(music, next, 3200, 900, .14, .2, 'noise')
      if (step % 2) note(music, next, 8400, 5500, .07, .08, 'noise')
      next += beat
      step = (step + 1) % 64
    }
  }, 60)

  const engine = ctx.createOscillator(), throttle = ctx.createGain()
  engine.type = 'triangle'
  throttle.gain.value = 0
  engine.connect(throttle).connect(effects)
  engine.start()
  function adjust() {
    const level = levels(mix, voice)
    music.gain.setTargetAtTime(level.music, ctx.currentTime, .012)
    effects.gain.setTargetAtTime(level.effects, ctx.currentTime, .012)
  }
  adjust()
  let speed = 0, skid = 0, charge = 1, boostUntil = 0, previous = ''
  function car(state?: CarState, phase?: string) {
    const now = ctx.currentTime
    const moving = state && mix.sound === 'full' && mix.effects && phase !== 'crashed'
    const velocity = moving ? Math.hypot(state.vx, state.vy) : 0
    engine.frequency.setTargetAtTime(47 + velocity * .32, now, .05)
    throttle.gain.setTargetAtTime(Math.min(.11, velocity / 900), now, .04)
    if (mix.sound === 'full' && state && mix.effects) {
      if ((phase === 'crashed' && previous !== phase) || (moving && speed - velocity > 105)) {
        note(effects, now, 180, 38, .32, .44)
        note(effects, now, 2700, 260, .38, .6, 'noise')
      } else if (phase === 'landed' && previous !== phase) note(effects, now, 130, 54, .15, .34)
      if (Math.abs(state.slide ?? 0) > .2 && now > skid) {
        note(effects, now, 1900, 1200, .24, .32, 'noise')
        skid = now + .1
      }
    }
    if (moving && charge > (state.charge ?? 1) + .0001) {
      if (now > boostUntil) note(effects, now, 300, 3000, .45, .35, 'noise')
      boostUntil = now + .22
    }
    charge = state?.charge ?? 1
    speed = velocity
    previous = phase ?? ''
  }
  return { ctx, adjust, car, effect(hz: number, end: number, seconds: number, volume: number, noise: boolean) {
    note(effects, ctx.currentTime, hz, end, seconds, volume, noise ? 'noise' : 'triangle')
  } }
}

export function setMix(value: Mix) { mix = value; audio?.adjust() }
export function setVoice(joined: boolean) {
  voice = joined
  document.getElementById('voice-mix')!.hidden = !voice
  audio?.adjust()
}
export function enableAudio(value: Mix) {
  setMix(value)
  function unlock() {
    if (!window.AudioContext || document.hidden) return
    try {
      audio ??= synthesizer()
      if (audio.ctx.state !== 'running') void audio.ctx.resume().catch(() => {})
    } catch { /* Driving remains available without Web Audio. */ }
  }
  for (const event of ['pointerdown', 'keyup', 'touchend', 'keydown']) window.addEventListener(event, unlock, true)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void audio?.ctx.suspend()
    else if (audio) unlock()
  })
}

export function carAudio(state?: CarState, phase?: string) {
  driving = !!state
  audio?.car(state, phase)
}

// Each renderer observes its own clock, including interpolated room snapshots.
export function hazardSounds() {
  const active = new Set<string>()
  return (id: string, on: boolean, view: Point, source: Point, hz: number, end: number, seconds: number, noise = false) => {
    if (!on) { active.delete(id); return }
    if (active.has(id)) return
    active.add(id)
    if (!driving || !audio || !mix.effects) return
    const distance = Math.hypot(view.x - source.x, view.y - source.y)
    if (distance < 540) audio.effect(hz, end, seconds, (1 - distance / 540) * (noise ? .65 : .36), noise)
  }
}
