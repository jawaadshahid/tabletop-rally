// What the Garden sounds like. Every sound is made here from hiss and simple tones: nothing is downloaded. Each hazard is heard before it
// strikes, from where it is and louder as a car comes near. Sound starts at the first key or touch, since browsers allow none before.
import { garden } from './garden-course.ts'
import type { gardenSession } from './garden-course.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import { antsAt, ballAt, frogAt, jetAt, moleAt, pigeonAt, plankOf } from './hazards.ts'
import type { GardenClock } from './hazards.ts'

type Session = ReturnType<typeof gardenSession>
type Place = { x: number; y: number }
const { hazards: spec } = garden, plank = plankOf(spec.seesaw), pond = { x: -586, y: -526 }, kept = 'garden-sound'
/** How the tyres sound on each ground: how high the hiss lies, how loud, and how rough. */
const tyres: Record<string, [number, number, number]> = { mown: [1500, .10, .3], longgrass: [2300, .20, .5], grass: [2300, .18, .5], gravel: [2700, .34, 1], soil: [620, .22, .7], path: [900, .10, .5], nest: [520, .16, .6], paving: [1100, .05, .1] }
const wooden = new Set(['boards', 'climb', 'planks', 'table', 'bough', 'seesaw'])

export function gardenSound(session: Session) {
  let sound: ReturnType<typeof instruments> | undefined, muted = false
  try { muted = localStorage.getItem(kept) === 'off' } catch { /* private browsing */ }

  const button = document.createElement('button')
  button.type = 'button'
  button.id = 'garden-sound'
  const label = () => {
    button.textContent = muted ? 'Sound off' : 'Sound on'
    button.setAttribute('aria-pressed', String(!muted))
  }
  Object.assign(button.style, { position: 'fixed', right: '14px', top: '78px', zIndex: '6', padding: '9px 13px', border: '0', borderRadius: '18px', background: 'rgba(20,24,30,.78)', color: '#fff', font: '600 12px/1 inherit' })
  label()
  button.addEventListener('click', () => {
    muted = !muted
    label()
    button.blur()
    sound?.volume(muted ? 0 : 1)
    try { localStorage.setItem(kept, muted ? 'off' : 'on') } catch { /* private browsing */ }
  })
  document.body.append(button)

  const wake = () => {
    if (!sound) {
      try { sound = instruments() } catch { return }
      sound.volume(muted ? 0 : 1)
    }
    if (sound.context.state !== 'running' && !document.hidden) void sound.context.resume()
  }
  for (const event of ['keydown', 'pointerdown', 'touchend']) addEventListener(event, wake, { passive: true })
  document.addEventListener('visibilitychange', () => { if (document.hidden) void sound?.context.suspend(); else if (sound) void sound.context.resume() })

  let was: ReturnType<typeof state> | undefined, travelled = 0, nextBird = 2, birdClock = 0
  function state(clock: GardenClock, car: GarageCar) {
    const { time } = clock, ball = ballAt(spec, clock)
    return { time, ball, puff: frogAt(spec.frog, time).puff, bird: pigeonAt(time), tilt: clock.tilt, phase: car.phase, vx: clock.ball.vx, vy: clock.ball.vy, scored: clock.ball.scored, x: car.x, y: car.y, vz: car.vz ?? 0,
      moles: spec.moles.map((_, i) => moleAt(i, spec.moles.length, time)) }
  }
  /** To be called for each frame. */
  return (clock: GardenClock, car: GarageCar, still: boolean) => {
    if (!sound || sound.context.state !== 'running') return
    const now = state(clock, car), before = was ?? now, { hit, tone, loops } = sound
    was = now
    const passed = now.time - before.time
    /** How loud something there is, 0 to 1, and from which side it comes. */
    const from = ({ x, y }: Place, reach = 760) => {
      const dx = x - car.x, dy = y - car.y
      return { loud: Math.max(0, 1 - Math.hypot(dx, dy) / reach) ** 2, side: Math.max(-1, Math.min(1, (dx - dy) / 700)) }
    }
    if (still) return loops.quiet()

    // ---- What sounds all the time.
    const { bees } = clock, cross = bees.mood === 'warn' ? Math.min(1, bees.since / 1.3) : bees.mood === 'chase' || bees.mood === 'sting' ? 1 : bees.mood === 'return' ? .35 : 0, swarm = from(bees, 900)
    loops.bees((.10 + .55 * cross) * swarm.loud, 1 + .55 * cross + (bees.mood === 'warn' ? .06 * Math.sin(now.time * 30) : 0), swarm.side)
    const water = from(pond, 900)
    loops.water(.10 * water.loud, water.side)
    const { sprinkler } = spec, jet = from(sprinkler, 1000), aim = jetAt(spec, now.time) - Math.atan2(car.y - sprinkler.y, car.x - sprinkler.x), facing = .5 + .5 * Math.cos(aim)
    loops.jet(jet.loud * (.05 + .16 * facing ** 3), jet.side)
    const digging = now.moles.reduce((best, mole, i) => { const at = from(spec.moles[i], 620); return mole.bulge * at.loud > best.loud ? { loud: mole.bulge * at.loud, side: at.side } : best }, { loud: 0, side: 0 })
    loops.rumble(.75 * digging.loud, digging.side)
    const speed = Math.hypot(car.vx, car.vy), down = car.phase === 'surface' || car.phase === 'landed', kind = down ? session.world.support(car.x, car.y, car.z)?.kind ?? 'grass' : '', tyre = tyres[kind]
    loops.tyres(tyre ? tyre[1] * Math.min(1, speed / 380) : 0, tyre?.[0] ?? 900, tyre?.[2] ?? 0)
    if (passed <= 0 || passed > .3) return

    // ---- What sounds once.
    if (Math.floor(now.time * 7) !== Math.floor(before.time * 7)) hit({ high: 2600, long: .035, loud: jet.loud * (.10 + .22 * facing ** 2), side: jet.side })
    const kick = Math.hypot(now.vx - before.vx, now.vy - before.vy), ball = from(now.ball)
    if (kick > 70) { tone({ from: 190, to: 70, long: .14, loud: .7 * ball.loud, side: ball.side }); hit({ high: 700, long: .04, loud: .4 * ball.loud, side: ball.side }) }
    if (before.ball.z > spec.ball.radius + 1 && now.ball.z <= spec.ball.radius + 1) tone({ from: 130, to: 62, long: .13, loud: .55 * ball.loud, side: ball.side })
    if (now.scored < before.scored) [660, 830, 990, 1320].forEach((pitch, i) => tone({ from: pitch, to: pitch, long: .22, loud: .20, after: i * .09, shape: 'triangle' }))
    now.moles.forEach((mole, i) => {
      if (!mole.rising || before.moles[i].rising) return
      const at = from(spec.moles[i], 620)
      hit({ high: 420, long: .18, loud: .9 * at.loud, side: at.side })
      tone({ from: 700, to: 1250, long: .12, loud: .16 * at.loud, side: at.side, after: .06 })
    })
    spec.ants.forEach((line, i) => {
      const band = antsAt(line, i, now.time), at = from(band, 330)
      if (at.loud > .01 && Math.floor(now.time * 22) !== Math.floor(before.time * 22)) hit({ high: band.waiting ? 5200 : 3900, long: .012, loud: .30 * at.loud * (.5 + .5 * Math.random()), side: at.side })
    })
    if (now.puff > 0 && before.puff === 0) {
      const at = from(frogAt(spec.frog, now.time), 700)
      for (const after of [0, .42, .84]) sound.croak(.55 * at.loud, at.side, after)
    }
    const bird = from({ x: plank.x + plank.ux * plank.half, y: plank.y + plank.uy * plank.half }, 700)
    if (now.bird.shadow > .05 && now.bird.up > 0 && Math.floor(now.time * 9) !== Math.floor(before.time * 9)) hit({ high: 480, long: .07, loud: .55 * bird.loud * Math.max(now.bird.shadow, 1 - now.bird.up), side: bird.side })
    if (now.bird.sits && !before.bird.sits) {
      for (const [k, after] of [0, .16].entries()) tone({ from: 430 - 40 * k, to: 380, long: .16, loud: .20 * bird.loud, side: bird.side, after })
      if (before.tilt > .6) { hit({ high: 300, long: .09, loud: bird.loud, side: bird.side }); tone({ from: 210, to: 120, long: .11, loud: .7 * bird.loud, side: bird.side }) }
    } else if (before.tilt > .02 && now.tilt <= .02 || before.tilt < .98 && now.tilt >= .98) tone({ from: 190, to: 110, long: .10, loud: .5 * bird.loud, side: bird.side })
    // The car's own: planks under its wheels, a spring, a landing.
    const flying = car.phase === 'jump' || car.phase === 'fall'
    if (car.phase === 'jump' && before.phase !== 'jump') {
      if (car.launchKind === 'mat') { tone({ from: 95, to: 260, long: .34, loud: .65, shape: 'triangle' }); tone({ from: 180, to: 420, long: .28, loud: .16 }) }
      else if (car.launchKind === 'seesaw') hit({ high: 900, long: .5, loud: .35 })
    }
    if (!flying && (before.phase === 'jump' || before.phase === 'fall') && car.phase !== 'crashed') { hit({ high: 260, long: .08, loud: .5 }); tone({ from: 120, to: 60, long: .10, loud: .4 }) }
    if (down && wooden.has(kind)) {
      travelled += Math.min(60, Math.hypot(now.x - before.x, now.y - before.y))
      if (travelled > 21.8) { travelled %= 21.8; hit({ high: 340 + 160 * Math.random(), long: .028, loud: .16 * Math.min(1, speed / 260) }) }
    }
    birdClock += passed
    if (birdClock > nextBird) {
      birdClock = 0
      nextBird = 2.5 + 5 * Math.random()
      const side = Math.random() * 1.6 - .8, pitch = 2600 + 1700 * Math.random(), notes = 2 + Math.floor(Math.random() * 4)
      for (let k = 0; k < notes; k++) tone({ from: pitch * (1 + .12 * Math.random()), to: pitch * (.8 + .5 * Math.random()), long: .07 + .05 * Math.random(), loud: .028, side, after: k * .13 })
    }
  }
}

/** Everything that makes a noise, joined up once. */
function instruments() {
  const context = new AudioContext(), master = context.createGain(), limit = context.createDynamicsCompressor()
  master.gain.value = 0
  master.connect(limit).connect(context.destination)
  const hiss = context.createBuffer(1, context.sampleRate * 2, context.sampleRate), data = hiss.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const gain = (value = 0) => { const node = context.createGain(); node.gain.value = value; return node }
  const pan = () => context.createStereoPanner()
  const filter = (type: BiquadFilterType, frequency: number, q = .8) => { const node = context.createBiquadFilter(); node.type = type; node.frequency.value = frequency; node.Q.value = q; return node }
  const noise = (offset = 0) => { const node = context.createBufferSource(); node.buffer = hiss; node.loop = true; node.start(0, offset); return node }
  const ease = (param: AudioParam, value: number, slow = .05) => param.setTargetAtTime(value, context.currentTime, slow)

  type Once = { loud: number; side?: number; long: number; after?: number }
  /** Something that swells at once and dies away. */
  function once({ loud, side = 0, long, after = 0 }: Once, source: AudioScheduledSourceNode, through: AudioNode = source) {
    const at = context.currentTime + after, level = gain(), place = pan()
    place.pan.value = side
    level.gain.setValueAtTime(.0001, at)
    level.gain.exponentialRampToValueAtTime(Math.max(.0002, loud), at + .004)
    level.gain.exponentialRampToValueAtTime(.0001, at + long)
    through.connect(level).connect(place).connect(master)
    source.start(at)
    source.stop(at + long + .02)
    source.onended = () => place.disconnect()
  }
  /** A knock, tick or puff: a moment of hiss round one pitch. */
  function hit({ high, ...how }: Once & { high: number }) {
    if (how.loud < .004) return
    const source = context.createBufferSource(), body = filter('bandpass', high, 1.1)
    source.buffer = hiss
    source.loop = true
    source.loopStart = Math.random()
    once({ ...how, loud: how.loud * 1.6 }, source, source.connect(body))
  }
  function tone({ from, to, shape = 'sine', ...how }: Once & { from: number; to: number; shape?: OscillatorType }) {
    if (how.loud < .004) return
    const source = context.createOscillator(), at = context.currentTime + (how.after ?? 0)
    source.type = shape
    source.frequency.setValueAtTime(from, at)
    source.frequency.exponentialRampToValueAtTime(to, at + how.long)
    once(how, source)
  }
  function croak(loud: number, side: number, after: number) {
    if (loud < .004) return
    const at = context.currentTime + after, source = context.createOscillator(), beat = context.createOscillator(), depth = gain(.5), chop = gain(.5), throat = filter('bandpass', 780, 2.2)
    source.type = 'sawtooth'
    source.frequency.setValueAtTime(118, at)
    source.frequency.linearRampToValueAtTime(152, at + .26)
    beat.type = 'square'
    beat.frequency.value = 31
    beat.connect(depth).connect(chop.gain)
    beat.start(at)
    beat.stop(at + .32)
    once({ loud: loud * 1.8, side, long: .30, after }, source, source.connect(chop).connect(throat))
  }

  // What never stops: only how loud it is changes.
  const bees = { level: gain(), place: pan(), notes: [168, 172.5, 181, 254].map(pitch => { const node = context.createOscillator(); node.type = 'sawtooth'; node.frequency.value = pitch; node.start(); return { node, pitch } }) }
  const wax = filter('lowpass', 950, .7), flutter = gain(.7), wobble = context.createOscillator(), shallow = gain(.3)
  wobble.frequency.value = 13
  wobble.connect(shallow).connect(flutter.gain)
  wobble.start()
  for (const { node } of bees.notes) node.connect(wax)
  wax.connect(flutter).connect(bees.level).connect(bees.place).connect(master)
  function loop(offset: number, ...through: AudioNode[]) {
    const level = gain(), place = pan()
    let last: AudioNode = noise(offset)
    for (const node of through) last = last.connect(node)
    last.connect(level).connect(place).connect(master)
    return { level, place }
  }
  const brook = filter('bandpass', 1050, 2.4), stir = context.createOscillator(), depth = gain(420)
  stir.frequency.value = 3.1
  stir.connect(depth).connect(brook.frequency)
  stir.start()
  const water = loop(.3, brook), jet = loop(.7, filter('highpass', 3200)), rumble = loop(1.1, filter('lowpass', 150, 3)), rubber = filter('bandpass', 900, .9), crackle = gain(1), grit = context.createOscillator(), rough = gain(0)
  grit.type = 'square'
  grit.frequency.value = 37
  grit.connect(rough).connect(crackle.gain)
  grit.start()
  const tyreLoop = loop(1.5, rubber, crackle)
  const set = (to: { level: GainNode; place: StereoPannerNode }, loud: number, side: number) => { ease(to.level.gain, loud); ease(to.place.pan, side) }
  const loops = {
    bees(loud: number, pitch: number, side: number) {
      set(bees, loud * .5, side)
      for (const note of bees.notes) ease(note.node.frequency, note.pitch * pitch)
    },
    water: (loud: number, side: number) => set(water, loud * 2, side),
    jet: (loud: number, side: number) => set(jet, loud, side),
    rumble: (loud: number, side: number) => set(rumble, loud * 1.8, side),
    tyres(loud: number, high: number, coarse: number) {
      set(tyreLoop, loud, 0)
      ease(rubber.frequency, high)
      ease(rough.gain, coarse * .45)
    },
    quiet() { for (const { level } of [bees, water, jet, rumble, tyreLoop]) ease(level.gain, 0) },
  }
  return { context, hit, tone, croak, loops, volume: (to: number) => ease(master.gain, to * .7, .03) }
}
