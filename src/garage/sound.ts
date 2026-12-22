// The Garage Shed's sound: the engine, the tyres, what the car hits and drives through, and the music, with a button for each of effects and music. Browsers
// allow no sound until the driver has pressed something, so it all starts on the first key or touch.
import { engineLoop, gearFor, loopRevs, revsFor, squeal } from './engine-sound.ts'
import type { Engine } from './engine-sound.ts'
import { jukebox } from './music.ts'
import { jetOn, washerWarn, wheels } from './garage-physics.ts'
import type { GarageCar, GarageWorld } from './garage-physics.ts'
import { hitLevel, impact, materialOf, materials } from './impacts.ts'
import type { MaterialName } from './impacts.ts'

const effectsLevel = .5, musicLevel = .2
const ease = .06                      // seconds for a level or a pitch to follow the car

/** How loud something is from the car: full beside it, fading across the garage. */
const nearness = (car: GarageCar, x: number, y: number) => 1 / (1 + (Math.hypot(car.x - x, car.y - y) / 420) ** 2)

export function garageSound(first: Engine, world: GarageWorld) {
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
    // The exhaust: driven a little hard for grit, then booming at the pitches of this car's pipes.
    const grit = ctx.createWaveShaper(), boom = [ctx.createBiquadFilter(), ctx.createBiquadFilter()]
    grit.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(4 * (i / 128 - 1)) / 1.9)
    for (const [i, pipe] of boom.entries()) {
      pipe.type = 'peaking'
      pipe.Q.value = 1.3
      pipe.gain.value = i ? 5 : 8
    }
    grit.connect(boom[0]).connect(boom[1]).connect(tone).connect(loud).connect(effects)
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
      motor.connect(grit)
      boom.forEach((pipe, i) => { pipe.frequency.value = engine.pipes[i] })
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

    // Things the car runs into, a sound for each material.
    const sample = (wave: Float32Array<ArrayBuffer>) => {
      const buffer = ctx.createBuffer(1, wave.length, ctx.sampleRate)
      buffer.copyToChannel(wave, 0)
      return buffer
    }
    const knocks = new Map((Object.keys(materials) as MaterialName[]).map(name => [name, { buffer: sample(impact(name, ctx.sampleRate)), last: -1 }]))
    function strike(name: MaterialName, level: number) {
      const knock = knocks.get(name)!
      // One hit is felt over several steps, and by several parts of the same thing: sound it once.
      if (!level || ctx.currentTime - knock.last < (name === 'ping' ? .05 : .11)) return
      knock.last = ctx.currentTime
      const source = ctx.createBufferSource(), gain = ctx.createGain()
      source.buffer = knock.buffer
      source.playbackRate.value = .92 + .16 * Math.random()
      gain.gain.value = level * .8
      source.connect(gain).connect(effects)
      source.start()
    }

    // Something that hisses or hums on for as long as it lasts: filtered noise with a level to turn up and down.
    function steady(type: BiquadFilterType, hz: number, q: number, source: AudioNode = hiss) {
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain()
      filter.type = type
      filter.frequency.value = hz
      filter.Q.value = q
      gain.gain.value = 0
      source.connect(filter).connect(gain).connect(effects)
      return { filter, gain }
    }
    // Tyres in wet paint: a run of small sucking pops over a low slosh.
    const goo = new Float32Array(ctx.sampleRate * 2)
    for (let pop = 0; pop < 46; pop++) {
      const start = Math.floor(Math.random() * goo.length), low = 160 + 260 * Math.random(), size = .3 + .7 * Math.random()
      let turn = 0
      for (let i = 0; i < ctx.sampleRate * .045; i++) {
        const t = i / ctx.sampleRate / .045
        turn += 2 * Math.PI * low * (1 + 2.4 * t * t) / ctx.sampleRate
        goo[(start + i) % goo.length] += .5 * size * Math.sin(turn) * Math.sin(Math.PI * t)
      }
    }
    const paint = ctx.createBufferSource()
    paint.buffer = sample(goo)
    paint.loop = true
    paint.start()
    const squelch = steady('lowpass', 1900, .7, paint), slosh = steady('lowpass', 420, .8)
    // The pressure washer: a hiss across the garage, and a roar of water for a car caught in it.
    const spray = steady('highpass', 2600, .5), rush = steady('bandpass', 700, .6)
    // The mower: a motor's hum, and air chopped by the two ends of the blade.
    const motorHum = ctx.createOscillator()
    motorHum.type = 'sawtooth'
    motorHum.start()
    const hum = steady('lowpass', 420, 1, motorHum), chopped = steady('bandpass', 950, .9)
    const chop = ctx.createOscillator(), chopDepth = ctx.createGain()
    chopDepth.gain.value = 0
    chop.connect(chopDepth).connect(chopped.gain.gain)
    chop.start()

    function surroundings(car: GarageCar, running: boolean) {
      for (const { name, speed } of world.hits) {
        const material = materialOf(name)
        strike(material, hitLevel(material, speed))
      }
      const rolling = running && (car.phase === 'surface' || car.phase === 'landed')
      const speed = Math.hypot(car.vx, car.vy), cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      const wet = rolling ? wheels.filter(([along, across]) => world.support(car.x + along * cos - across * sin,
        car.y + along * sin + across * cos, car.z)?.paint).length / 4 : 0
      const through = wet ? (.4 + .6 * wet) * Math.min(1, speed / 140) : 0
      to(squelch.gain.gain, .8 * through, .025)
      to(slosh.gain.gain, .7 * through, .04)
      to(paint.playbackRate, .7 + Math.min(1.1, speed / 300))

      const { washer, water, spinner, blade } = world
      if (washer) {
        const { jet } = washer, blowing = !!running && jetOn(water)
        const caught = blowing && Math.abs(car.x - jet.x) < jet.halfX && Math.abs(car.y - jet.y) < jet.halfY + 12 && car.z < jet.z1
        const spit = running && water.clock < washerWarn ? .3 * water.clock / washerWarn : 0
        to(spray.gain.gain, (blowing ? .3 : spit) * nearness(car, jet.x - jet.halfX, jet.y), .05)
        to(rush.gain.gain, caught ? 1.5 : blowing ? .3 * nearness(car, jet.x, jet.y) : 0, caught ? .02 : .15)
        // The swoosh sweeps up as the water strikes the car.
        to(rush.filter.frequency, caught ? 1500 : 600, .12)
      }
      if (spinner) {
        const spin = running ? Math.min(1, blade.speed / 36) : 0, near = nearness(car, spinner.x, spinner.y)
        to(motorHum.frequency, 38 + 74 * spin)
        to(hum.gain.gain, .22 * spin * near)
        to(chop.frequency, Math.max(.5, blade.speed / Math.PI))
        to(chopped.gain.gain, .5 * spin * near)
        to(chopDepth.gain, .4 * spin * near)
      }
    }

    // The music is lined up a little ahead of time, a sixteenth note at a go.
    const songs = jukebox(ctx, music)
    let next = 0, heard = false
    function lineUp() {
      if (!musicOn()) {
        // Turning the music off and on again brings in the other song.
        if (heard) songs.skip()
        heard = false
      }
      if (ctx.state !== 'running' || !musicOn()) { next = 0; return }
      heard = true
      if (next < ctx.currentTime) next = ctx.currentTime + .05
      while (next < ctx.currentTime + .35) next += songs.play(next)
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
      to(tone.frequency, 260 + 1.6 * engine.bright * (.25 + .75 * share) * (gas ? 1 : .5))
      to(loud.gain, running ? (gas ? .3 : .17) + .1 * share : paused ? .06 : .1)
      to(whine.frequency, 900 + 1500 * share, .2)
      to(whineLoud.gain, running && gas ? .0025 * (engine.whistle ?? 0) * share : 0, .2)
      // Rubber only squeals on something dry.
      const slip = running ? squeal(car, brake) * (world.support(car.x, car.y, car.z)?.kind === 'oil' ? .1 : 1) : 0
      to(skid.gain, .5 * slip, slip ? .03 : .09)
      const waver = 1 + .05 * Math.sin(ctx.currentTime * 23) + .12 * slip
      for (const { band, hz } of pitches) to(band.frequency, hz * waver)
      surroundings(car, running)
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
      world.hits.length = 0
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
