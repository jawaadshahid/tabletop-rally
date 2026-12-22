// The Garage Shed's sound: the engine, the tyres, what the car hits and drives through, and the music, with a button for each of effects and music. Browsers
// allow no sound until the driver has pressed something, so it all starts on the first key or touch.
import { engineLoop, gearFor, loopRevs, revsFor, squeal } from './engine-sound.ts'
import type { Engine } from './engine-sound.ts'
import { jukebox, songs } from './music.ts'
import { jetOn, washerWarn, wheels } from './garage-physics.ts'
import type { GarageCar, GarageWorld } from './garage-physics.ts'
import { groundPoint } from '../isometric.ts'
import { songMenu } from './song-menu.ts'
import { hitLevel, impact, materialOf, materials } from './impacts.ts'
import type { MaterialName } from './impacts.ts'

const effectsLevel = .5, musicLevel = .2
const ease = .06                      // seconds for a level or a pitch to follow the car

/** As much of a car as can be heard, so a car in a room will do as well as the one being simulated. */
type HeardCar = Pick<GarageCar, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'heading' | 'phase' | 'slide' | 'rearSlip'>
/** A friend's car, by the place they joined in, and something it ran into. */
export type OtherCar = { slot: number; car: HeardCar; engine: Engine }
export type Knock = { name: string; speed: number; x: number; y: number }
/** How loud something is from the car: full beside it, fading across the garage. */
const nearness = (car: HeardCar, x: number, y: number) => 1 / (1 + (Math.hypot(car.x - x, car.y - y) / 420) ** 2)

/** Where a sound comes from, -1 on the left of the screen to 1 on the right. Never all in one ear. */
const side = (car: HeardCar, x: number, y: number) => Math.max(-.7, Math.min(.7, groundPoint(x - car.x, y - car.y).x / 500))

/** One engine's revs, following its car. */
function revCounter(engine: Engine) {
  let gear = 0, revs = engine.idle
  return {
    engine,
    get gear() { return gear },
    get revs() { return revs },
    turn(car: HeardCar, gas: boolean, paused: boolean, seconds: number) {
      const speed = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
      const flying = car.phase === 'jump' || car.phase === 'fall'
      if (!flying) gear = gearFor(speed, gear)
      const target = paused || car.phase === 'crashed' ? engine.idle : revsFor(engine, speed, gear, gas, flying || (car.rearSlip ?? 0) > .5)
      revs += (target - revs) * (1 - Math.exp(-seconds * (target > revs ? 11 : 7)))
    },
  }
}
type RevCounter = ReturnType<typeof revCounter>

/** A guess at the pedals of a car somebody else drives, from how its speed changes. */
function pedals() {
  let before = 0, push = 0
  return {
    get push() { return push },
    read(car: HeardCar, seconds: number) {
      const speed = Math.hypot(car.vx, car.vy)
      if (seconds > 0) push += ((speed - before) / seconds - push) * (1 - Math.exp(-seconds * 8))
      before = speed
      return { gas: push > -40 && speed > 15, brake: push < -260 }
    },
  }
}

export function garageSound(first: Engine, world: GarageWorld) {
  let motor = revCounter(first)
  // Friends' engines. Nobody tells us when they press the gas: a car that is not slowing down is taken to be on it.
  const others = new Map<number, { motor: RevCounter; press: ReturnType<typeof pedals>; pressed: { gas: boolean; brake: boolean } }>()
  let watched = pedals()
  let parts: ReturnType<typeof start> | undefined

  function choice(kind: 'effects' | 'music', button: HTMLButtonElement, change: () => void) {
    const stored = 'tabletop-rally:garage-' + kind
    let on = true
    try { on = localStorage.getItem(stored) !== 'off' } catch { /* storage is blocked: on, as for a new driver */ }
    const show = () => button.setAttribute('aria-pressed', String(on))
    show()
    const turn = (next: boolean) => {
      on = next
      show()
      change()
      try { localStorage.setItem(stored, on ? 'on' : 'off') } catch { /* not remembered, still switched */ }
    }
    button.addEventListener('click', () => {
      turn(!on)
      // Hand the keyboard back to driving.
      if (kind === 'effects') button.blur()
    })
    return { get on() { return on }, turn }
  }
  const effects = choice('effects', document.querySelector('#effects-toggle')!, () => parts?.levels())
  // A different song first on each visit.
  let song = Math.floor(Math.random() * songs.length)
  const playlist = songMenu(songs, pick => {
    song = pick
    parts?.choose(pick)
    music.turn(true)
  })
  const music = choice('music', playlist.power, () => {
    parts?.levels()
    playlist.show(song, music.on)
  })
  playlist.show(song, music.on)

  function start() {
    const ctx = new AudioContext()
    // Holds the peaks down when the music, a boost and a slide all come at once.
    const out = ctx.createDynamicsCompressor()
    out.connect(ctx.destination)
    const effectsBus = ctx.createGain(), musicBus = ctx.createGain()
    effectsBus.connect(out)
    musicBus.connect(out)

    // Rubber on concrete is this noise squeezed into two narrow, wavering pitches.
    const hiss = ctx.createBufferSource()
    hiss.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const noise = hiss.buffer.getChannelData(0)
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1
    hiss.loop = true
    hiss.start()
    const curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(4 * (i / 128 - 1)) / 1.9)

    /** One car's engine and tyres, into `into`. */
    function voice(into: AudioNode) {
      const tone = ctx.createBiquadFilter(), loud = ctx.createGain()
      tone.type = 'lowpass'
      loud.gain.value = 0
      // The exhaust: driven a little hard for grit, then booming at the pitches of this car's pipes.
      const grit = ctx.createWaveShaper(), boom = [ctx.createBiquadFilter(), ctx.createBiquadFilter()]
      grit.curve = curve
      for (const [i, pipe] of boom.entries()) {
        pipe.type = 'peaking'
        pipe.Q.value = 1.3
        pipe.gain.value = i ? 5 : 8
      }
      grit.connect(boom[0]).connect(boom[1]).connect(tone).connect(loud).connect(into)
      const whine = ctx.createOscillator(), whineLoud = ctx.createGain()
      whineLoud.gain.value = 0
      whine.connect(whineLoud).connect(into)
      whine.start()
      const skid = ctx.createGain()
      skid.gain.value = 0
      skid.connect(into)
      const pitches = [[980, 16, 1], [1530, 20, .6]].map(([hz, narrow, share]) => {
        const band = ctx.createBiquadFilter(), mix = ctx.createGain()
        band.type = 'bandpass'
        band.frequency.value = hz
        band.Q.value = narrow
        mix.gain.value = share
        hiss.connect(band).connect(mix).connect(skid)
        return { band, hz }
      })
      let source: AudioBufferSourceNode | undefined, fitted: Engine | undefined
      return ({ engine, revs }: RevCounter, car: HeardCar, gas: boolean, brake: boolean, paused: boolean) => {
        if (fitted !== engine) {
          fitted = engine
          source?.stop()
          source = ctx.createBufferSource()
          source.buffer = sample(engineLoop(engine, ctx.sampleRate))
          source.loop = true
          source.connect(grit)
          boom.forEach((pipe, i) => { pipe.frequency.value = engine.pipes[i] })
          source.start()
        }
        const share = (revs - engine.idle) / (engine.top - engine.idle)
        const running = !paused && car.phase !== 'crashed'
        to(source!.playbackRate, revs / loopRevs)
        to(tone.frequency, 260 + 1.6 * engine.bright * (.25 + .75 * share) * (gas ? 1 : .5))
        to(loud.gain, running ? (gas ? .3 : .17) + .1 * share : paused ? .06 : .1)
        to(whine.frequency, 900 + 1500 * share, .2)
        to(whineLoud.gain, running && gas ? .0025 * (engine.whistle ?? 0) * share : 0, .2)
        // Rubber only squeals on something dry.
        const slip = running ? squeal(car, brake) * (world.support(car.x, car.y, car.z)?.kind === 'oil' ? .1 : 1) : 0
        to(skid.gain, .5 * slip, slip ? .03 : .09)
        const waver = 1 + .05 * Math.sin(ctx.currentTime * 23) + .12 * slip
        for (const { band, hz } of pitches) to(band.frequency, hz * waver)
      }
    }
    const mine = voice(effectsBus)
    const theirs = new Map<number, { play: ReturnType<typeof voice>; level: GainNode; pan: StereoPannerNode }>()

    // Things the car runs into, a sound for each material.
    const sample = (wave: Float32Array<ArrayBuffer>) => {
      const buffer = ctx.createBuffer(1, wave.length, ctx.sampleRate)
      buffer.copyToChannel(wave, 0)
      return buffer
    }
    const knocks = new Map((Object.keys(materials) as MaterialName[]).map(name => [name, { buffer: sample(impact(name, ctx.sampleRate)), last: [-1, -1] }]))
    function strike(name: MaterialName, level: number, pan?: number) {
      const knock = knocks.get(name)!, whose = pan === undefined ? 0 : 1   // a friend's must not hush one's own
      // One hit is felt over several steps, and by several parts of the same thing: sound it once.
      if (level < .01 || ctx.currentTime - knock.last[whose] < (name === 'ping' ? .05 : .11)) return
      knock.last[whose] = ctx.currentTime
      const source = ctx.createBufferSource(), gain = ctx.createGain()
      source.buffer = knock.buffer
      source.playbackRate.value = .92 + .16 * Math.random()
      gain.gain.value = level * .8
      source.connect(gain)
      if (pan === undefined) gain.connect(effectsBus)
      else {
        const panner = ctx.createStereoPanner()
        panner.pan.value = pan
        gain.connect(panner).connect(effectsBus)
      }
      source.start()
    }

    /** The countdown: three short notes, and a longer one an octave up for go. */
    function beep(go: boolean) {
      const note = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime, lasts = go ? .55 : .16
      note.type = 'triangle'
      note.frequency.value = go ? 880 : 440
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(.4, now + .008)
      gain.gain.setValueAtTime(.4, now + lasts * .6)
      gain.gain.linearRampToValueAtTime(0, now + lasts)
      note.connect(gain).connect(effectsBus)
      note.start(now)
      note.stop(now + lasts)
    }

    // Something that hisses or hums on for as long as it lasts: filtered noise with a level to turn up and down.
    function steady(type: BiquadFilterType, hz: number, q: number, source: AudioNode = hiss) {
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain()
      filter.type = type
      filter.frequency.value = hz
      filter.Q.value = q
      gain.gain.value = 0
      source.connect(filter).connect(gain).connect(effectsBus)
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

    function surroundings(car: HeardCar, running: boolean) {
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
    const box = jukebox(ctx, musicBus, song, now => {
      song = now
      playlist.show(song, music.on)
    })
    let next = 0
    function lineUp() {
      if (ctx.state !== 'running' || !music.on) { next = 0; return }
      if (next < ctx.currentTime) next = ctx.currentTime + .05
      while (next < ctx.currentTime + .35) next += box.play(next)
    }
    function choose(pick: number) {
      box.choose(pick)
      next = 0
      lineUp()
    }
    setInterval(lineUp, 90)

    const to = (param: AudioParam, value: number, time = ease) => param.setTargetAtTime(value, ctx.currentTime, time)
    function levels() {
      to(effectsBus.gain, effects.on ? effectsLevel : 0)
      to(musicBus.gain, music.on ? musicLevel : 0)
    }
    effectsBus.gain.value = musicBus.gain.value = 0
    levels()
    function follow(car: HeardCar, gas: boolean, brake: boolean, paused: boolean, cars: OtherCar[], heard: Knock[]) {
      mine(motor, car, gas, brake, paused)
      surroundings(car, !paused && car.phase !== 'crashed')
      for (const { slot, car: other } of cars) {
        let part = theirs.get(slot)
        if (!part) {
          const level = ctx.createGain(), pan = ctx.createStereoPanner()
          level.gain.value = 0
          level.connect(pan).connect(effectsBus)
          theirs.set(slot, part = { play: voice(level), level, pan })
        }
        const { motor, pressed } = others.get(slot)!
        part.play(motor, other, pressed.gas, pressed.brake, paused)
        to(part.level.gain, .75 * nearness(car, other.x, other.y), .08)
        to(part.pan.pan, side(car, other.x, other.y), .08)
      }
      for (const [slot, { level }] of theirs) if (!cars.some(each => each.slot === slot)) to(level.gain, 0)
      for (const { name, speed, x, y } of heard) {
        const material = materialOf(name)
        strike(material, .75 * hitLevel(material, speed) * nearness(car, x, y), side(car, x, y))
      }
    }
    return { ctx, follow, levels, choose, beep }
  }

  // iPhones count sound from a web page as a ringtone, muted by silent mode, unless the page says it is playing music.
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
  if (audioSession) audioSession.type = 'playback'

  function wake() {
    if (document.hidden) return
    parts ??= start()
    if (parts.ctx.state !== 'running') void parts.ctx.resume().catch(() => { /* not a press the browser accepts: wait for the next */ })
  }
  // Which part of a touch may start sound differs: on some phones only the finger lifting counts. Listen for them all, ahead of
  // the driving buttons.
  for (const press of ['keydown', 'pointerdown', 'pointerup', 'touchend', 'click'] as const) addEventListener(press, wake, { capture: true, passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!parts) return
    if (document.hidden) void parts.ctx.suspend()
    else void parts.ctx.resume().catch(() => {})
  })

  return {
    /** Call once per drawn frame. `pressed` is what this car's driver does, if that is known; a friend's being watched is guessed.
     *  `cars` are the others, and `heard` what they have just run into. */
    follow(car: HeardCar, pressed: { gas: boolean; brake: boolean } | undefined, paused: boolean, seconds: number, cars: OtherCar[] = [], heard: Knock[] = []) {
      const { gas, brake } = pressed ?? watched.read(car, seconds)
      motor.turn(car, gas, paused, seconds)
      for (const { slot, car, engine } of cars) {
        let other = others.get(slot)
        if (other?.motor.engine !== engine) others.set(slot, other = { motor: revCounter(engine), press: pedals(), pressed: { gas: false, brake: false } })
        other.pressed = other.press.read(car, seconds)
        other.motor.turn(car, other.pressed.gas, paused, seconds)
      }
      parts?.follow(car, gas, brake, paused, cars, heard)
      world.hits.length = 0
    },
    setEngine(next: Engine) { motor = revCounter(next); watched = pedals() },
    beep: (go: boolean) => parts?.beep(go),
    /** For ?debug: what is going on inside. */
    get state() { return { running: parts?.ctx.state, revs: motor.revs, gear: motor.gear, others: [...others].map(([slot, { motor, press }]) => ({ slot, revs: motor.revs, push: press.push })), song: songs[song].name } },
    /** Is the playlist open? */
    get menuOpen() { return playlist.open },
  }
}
