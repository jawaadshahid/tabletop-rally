// The Garage Shed's sound: the engine, the tyres and the music, with a button for each of effects and music. Browsers
// allow no sound until the driver has pressed something, so it all starts on the first key or touch.
import { engineLoop, gearFor, loopRevs, revsFor, squeal } from './engine-sound.ts'
import type { Engine } from './engine-sound.ts'
import { stepSeconds, tune } from './music.ts'
import type { GarageCar } from './garage-physics.ts'

const effectsLevel = .5, musicLevel = .2
const ease = .06                      // seconds for a level or a pitch to follow the car

export function garageSound(first: Engine) {
  let engine = first, gear = 0, revs = first.idle
  let parts: ReturnType<typeof start> | undefined

  function choice(kind: 'effects' | 'music', change: () => void) {
    const button = document.querySelector<HTMLButtonElement>(`#${kind}-toggle`)!
    const stored = 'tabletop-rally:garage-' + kind
    let on = true
    try { on = localStorage.getItem(stored) !== 'off' } catch { /* storage is blocked: on, as for a new driver */ }
    const show = () => button.setAttribute('aria-pressed', String(on))
    show()
    button.addEventListener('click', () => {
      on = !on
      show()
      try { localStorage.setItem(stored, on ? 'on' : 'off') } catch { /* not remembered, still switched */ }
      // Hand the keyboard back to driving.
      button.blur()
      change()
    })
    return () => on
  }
  const effectsOn = choice('effects', () => parts?.levels())
  const musicOn = choice('music', () => parts?.levels())

  function start() {
    const ctx = new AudioContext()
    // Holds the peaks down when the music, a boost and a slide all come at once.
    const out = ctx.createDynamicsCompressor()
    out.connect(ctx.destination)
    const effects = ctx.createGain(), music = ctx.createGain()
    effects.connect(out)
    music.connect(out)

    const tone = ctx.createBiquadFilter(), loud = ctx.createGain()
    tone.type = 'lowpass'
    loud.gain.value = 0
    tone.connect(loud).connect(effects)
    const whine = ctx.createOscillator(), whineLoud = ctx.createGain()
    whineLoud.gain.value = 0
    whine.connect(whineLoud).connect(effects)
    whine.start()
    let motor: AudioBufferSourceNode | undefined
    function fit() {
      const loop = engineLoop(engine, ctx.sampleRate)
      const buffer = ctx.createBuffer(1, loop.length, ctx.sampleRate)
      buffer.copyToChannel(loop, 0)
      motor?.stop()
      motor = ctx.createBufferSource()
      motor.buffer = buffer
      motor.loop = true
      motor.connect(tone)
      motor.start()
    }
    fit()

    // Rubber on concrete: noise squeezed into two narrow, wavering pitches.
    const hiss = ctx.createBufferSource(), skid = ctx.createGain()
    hiss.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const noise = hiss.buffer.getChannelData(0)
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1
    hiss.loop = true
    skid.gain.value = 0
    skid.connect(effects)
    const pitches = [[980, 16, 1], [1530, 20, .6]].map(([hz, narrow, share]) => {
      const band = ctx.createBiquadFilter(), mix = ctx.createGain()
      band.type = 'bandpass'
      band.frequency.value = hz
      band.Q.value = narrow
      mix.gain.value = share
      hiss.connect(band).connect(mix).connect(skid)
      return { band, hz }
    })
    hiss.start()

    // The music is lined up a little ahead of time, a sixteenth note at a go.
    const play = tune(ctx, music)
    let step = 0, next = 0
    function lineUp() {
      if (ctx.state !== 'running' || !musicOn()) { next = 0; return }
      if (next < ctx.currentTime) next = ctx.currentTime + .05
      while (next < ctx.currentTime + .35) { play(step++, next); next += stepSeconds }
    }
    setInterval(lineUp, 90)

    const to = (param: AudioParam, value: number, time = ease) => param.setTargetAtTime(value, ctx.currentTime, time)
    function levels() {
      to(effects.gain, effectsOn() ? effectsLevel : 0)
      to(music.gain, musicOn() ? musicLevel : 0)
    }
    effects.gain.value = music.gain.value = 0
    levels()
    function follow(car: GarageCar, gas: boolean, brake: boolean, paused: boolean) {
      const share = (revs - engine.idle) / (engine.top - engine.idle)
      const running = !paused && car.phase !== 'crashed'
      if (motor) to(motor.playbackRate, revs / loopRevs)
      to(tone.frequency, 260 + engine.bright * (.25 + .75 * share) * (gas ? 1 : .45))
      to(loud.gain, running ? (gas ? .3 : .17) + .1 * share : paused ? .06 : .1)
      to(whine.frequency, 1500 + 4200 * share, .2)
      to(whineLoud.gain, running && gas ? .012 * (engine.whistle ?? 0) * share : 0, .2)
      const slip = running ? squeal(car, brake) : 0
      to(skid.gain, .5 * slip, slip ? .03 : .09)
      const waver = 1 + .05 * Math.sin(ctx.currentTime * 23) + .12 * slip
      for (const { band, hz } of pitches) to(band.frequency, hz * waver)
    }
    return { ctx, fit, follow, levels }
  }

  function wake() {
    if (document.hidden) return
    parts ??= start()
    if (parts.ctx.state !== 'running') void parts.ctx.resume().catch(() => { /* not a press the browser accepts: wait for the next */ })
  }
  for (const press of ['keydown', 'pointerdown', 'pointerup'] as const) addEventListener(press, wake)
  document.addEventListener('visibilitychange', () => {
    if (!parts) return
    if (document.hidden) void parts.ctx.suspend()
    else void parts.ctx.resume().catch(() => {})
  })

  return {
    /** Call once per drawn frame. */
    follow(car: GarageCar, gas: boolean, brake: boolean, paused: boolean, seconds: number) {
      const speed = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
      const flying = car.phase === 'jump' || car.phase === 'fall'
      if (!flying) gear = gearFor(speed, gear)
      const target = paused || car.phase === 'crashed' ? engine.idle : revsFor(engine, speed, gear, gas, flying || (car.rearSlip ?? 0) > .5)
      revs += (target - revs) * (1 - Math.exp(-seconds * (target > revs ? 11 : 7)))
      parts?.follow(car, gas, brake, paused)
    },
    setEngine(next: Engine) {
      engine = next
      revs = next.idle
      parts?.fit()
    },
    /** For ?debug: what is going on inside. */
    get state() { return { running: parts?.ctx.state, revs, gear } },
  }
}
