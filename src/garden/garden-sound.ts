// What the Garden sounds like: real recordings, cut and packed by art/garden/make_sounds.py. Each hazard is heard before it strikes, from
// where it is and louder as a car comes near. Sound starts at the first key or touch, since browsers allow none before.
import { trackMix } from '../audio.ts'
import table from '../assets/garden/garden-sounds.json' with { type: 'json' }
import soundsUrl from '../assets/garden/garden-sounds.m4a?url'
import { garden } from './garden-course.ts'
import type { gardenSession } from './garden-course.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import { antsAt, ballAt, frogAt, jetAt, moleAt, pigeonAt, plankOf } from './hazards.ts'
import type { GardenClock } from './hazards.ts'

type Session = Pick<ReturnType<typeof gardenSession>, 'world'>
/** Whoever is listening, driven here or told of by a room's server. */
type Listener = Pick<GarageCar, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'phase'> & Partial<Pick<GarageCar, 'launchKind'>>
type Place = { x: number; y: number }
const { hazards: spec } = garden, plank = plankOf(spec.seesaw), pond = { x: -586, y: -526 }, kept = 'garden-sound'
/** What is heard under the wheels on each ground: how much of the toy car itself, of gravel and of grass, and how fast that is played. */
const tyres: Record<string, [number, number, number, number]> = { mown: [.45, 0, .22, .9], longgrass: [.25, 0, .95, 1], grass: [.25, 0, .85, 1], gravel: [.25, 1.1, 0, 1], soil: [.30, .45, 0, .6], path: [.55, .22, 0, .75], nest: [.45, .30, 0, .6], paving: [.75, 0, 0, 1] }
const onWood: [number, number, number, number] = [.6, 0, 0, .85]
const wooden = new Set(['boards', 'climb', 'planks', 'table', 'bough', 'seesaw'])

// One set for the whole visit: a room may leave this track and come back to it.
let sound: ReturnType<typeof instruments> | undefined, resting: ReturnType<typeof setTimeout> | undefined

/** In the game it follows the player's sound settings, and leaves the cars' engines, slides and knocks to the game. The `preview` page
 *  has none of those: there it has a button and a toy car's rolling of its own. */
export function gardenSound({ world }: Session, preview = false) {
  const wake = () => {
    if (!sound) {
      try { sound = instruments() } catch { return }
      if (preview) sound.volume(muted ? 0 : .9)
    }
    if (sound.context.state !== 'running' && !document.hidden) void sound.context.resume()
  }
  let muted = false
  for (const event of ['keydown', 'pointerdown', 'touchend']) addEventListener(event, wake, { passive: true })
  document.addEventListener('visibilitychange', () => { if (document.hidden) void sound?.context.suspend(); else if (sound) void sound.context.resume() })
  if (preview) soundButton()
  function soundButton() {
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
      sound?.volume(muted ? 0 : .9)
      try { localStorage.setItem(kept, muted ? 'off' : 'on') } catch { /* private browsing */ }
    })
    document.body.append(button)
  }

  let was: ReturnType<typeof state> | undefined, travelled = 0, sinceFlap = 9
  function state(clock: GardenClock, car: Listener) {
    const { time } = clock, ball = ballAt(spec, clock)
    return { time, ball, puff: frogAt(spec.frog, time).puff, bird: pigeonAt(time), tilt: clock.tilt, phase: car.phase, vx: clock.ball.vx, vy: clock.ball.vy, scored: clock.ball.scored, x: car.x, y: car.y,
      moles: spec.moles.map((_, i) => moleAt(i, spec.moles.length, time)) }
  }
  /** To be called for each frame. */
  return (clock: GardenClock, car: Listener, still: boolean) => {
    if (!sound || sound.context.state !== 'running') return
    const now = state(clock, car), before = was ?? now, { play, loops, volume } = sound
    was = now
    let cars = true
    if (!preview) {
      const mix = trackMix()
      volume(1.5 * mix.level)
      cars = mix.cars
      // Another track, or none: nothing calls this any more, so it has to fall silent by itself.
      clearTimeout(resting)
      resting = setTimeout(() => volume(0), 300)
    }
    const passed = now.time - before.time
    /** How loud something there is, 0 to 1, and from which side it comes. */
    const from = ({ x, y }: Place, reach = 760) => {
      const dx = x - car.x, dy = y - car.y
      return { loud: Math.max(0, 1 - Math.hypot(dx, dy) / reach) ** 2, side: Math.max(-1, Math.min(1, (dx - dy) / 700)) }
    }
    if (still) return loops.quiet()

    // ---- What sounds all the time.
    loops.birds(.55)
    const { bees } = clock, cross = bees.mood === 'warn' ? Math.min(1, bees.since / 1.3) : bees.mood === 'chase' || bees.mood === 'sting' ? 1 : bees.mood === 'return' ? .35 : 0, swarm = from(bees, 900)
    loops.bees(.8 * (1 - .7 * cross) * swarm.loud, swarm.side, 1 + .12 * cross)
    loops.swarm(1.5 * cross * swarm.loud, swarm.side, .9 + .2 * cross)
    const water = from(pond, 900)
    loops.pond(.8 * water.loud, water.side)
    const { sprinkler } = spec, jet = from(sprinkler, 1000), aim = jetAt(spec, now.time) - Math.atan2(car.y - sprinkler.y, car.x - sprinkler.x), facing = .5 + .5 * Math.cos(aim)
    loops.spray(jet.loud * (.35 + 1.0 * facing ** 3), jet.side)
    loops.ticking(jet.loud * (.35 + .55 * facing ** 2), jet.side)
    const digging = now.moles.reduce((best, mole, i) => { const at = from(spec.moles[i], 620); return mole.bulge * at.loud > best.loud ? { loud: mole.bulge * at.loud, side: at.side } : best }, { loud: 0, side: 0 })
    loops.digging(1.8 * digging.loud, digging.side)
    const speed = Math.hypot(car.vx, car.vy), down = car.phase === 'surface' || car.phase === 'landed', kind = down ? world.support(car.x, car.y, car.z)?.kind ?? 'grass' : '', fast = Math.min(1, speed / 380)
    const [toy, stones, blades, pace] = !down ? [0, 0, 0, 1] : tyres[kind] ?? onWood
    loops.toy(preview ? toy * fast : 0, 0, .75 + .45 * fast)
    loops.gravel(cars ? stones * fast : 0, 0, pace * (.75 + .3 * fast))
    loops.grass(cars ? blades * fast : 0, 0, pace * (.75 + .35 * fast))
    if (passed <= 0 || passed > .3) return

    // ---- What sounds once.
    const kick = Math.hypot(now.vx - before.vx, now.vy - before.vy), ball = from(now.ball)
    if (kick > 70) play('kick', { loud: .9 * ball.loud, side: ball.side, pace: .92 + .16 * Math.random() })
    if (before.ball.z > spec.ball.radius + 1 && now.ball.z <= spec.ball.radius + 1) play('bounce', { loud: .7 * ball.loud, side: ball.side, pace: .85 })
    if (now.scored < before.scored) play('net', { loud: .9 })
    now.moles.forEach((mole, i) => {
      if (!mole.rising || before.moles[i].rising) return
      const at = from(spec.moles[i], 620)
      play('soil', { loud: at.loud, side: at.side })
    })
    // The ants' feet: moments of the grass recording, quick and high.
    spec.ants.forEach((line, i) => {
      const band = antsAt(line, i, now.time), at = from(band, 330)
      if (at.loud > .01 && Math.floor(now.time * 16) !== Math.floor(before.time * 16)) play('grass', { loud: .5 * at.loud * (.4 + .6 * Math.random()), side: at.side, pace: 1.7 + .5 * Math.random(), skip: 1.2 * Math.random(), long: .05 })
    })
    if (now.puff > 0 && before.puff === 0) {
      const at = from(frogAt(spec.frog, now.time), 700)
      play(Math.random() < .5 ? 'frog1' : 'frog2', { loud: .8 * at.loud, side: at.side })
    }
    const bird = from({ x: plank.x + plank.ux * plank.half, y: plank.y + plank.uy * plank.half }, 700)
    sinceFlap += passed
    if (now.bird.shadow > .05 && now.bird.up > 0 && sinceFlap > .85) { sinceFlap = 0; play('flap', { loud: .8 * bird.loud, side: bird.side, pace: .88 + .24 * Math.random() }) }
    if (now.bird.sits && !before.bird.sits) {
      play('coo', { loud: .6 * bird.loud, side: bird.side, after: .25 })
      if (before.tilt > .6) play('board2', { loud: bird.loud, side: bird.side, pace: .55 })
    } else if (before.tilt > .02 && now.tilt <= .02 || before.tilt < .98 && now.tilt >= .98) play('board1', { loud: .7 * bird.loud, side: bird.side, pace: .6 })
    // The car's own: planks under its wheels, a spring, a landing.
    const flying = car.phase === 'jump' || car.phase === 'fall'
    if (car.phase === 'jump' && before.phase !== 'jump') {
      const from = car.launchKind ?? world.support(car.x, car.y, car.z)?.kind      // a room does not say what threw a car
      if (from === 'mat') play('boing', { loud: .9 })
      else if (from === 'seesaw') play('board3', { loud: .8, pace: .5 })
    }
    if (!flying && (before.phase === 'jump' || before.phase === 'fall') && car.phase !== 'crashed' && (preview || cars && wooden.has(kind))) play(wooden.has(kind) ? 'board1' : 'bounce', { loud: .55, pace: .75 })
    if (cars && down && wooden.has(kind)) {
      travelled += Math.min(60, Math.hypot(now.x - before.x, now.y - before.y))
      if (travelled > 21.8) { travelled %= 21.8; play((['board1', 'board2', 'board3'] as const)[Math.floor(3 * Math.random())], { loud: .22 * Math.min(1, speed / 260), pace: 1.1 + .4 * Math.random() }) }
    }
  }
}

type Name = keyof typeof table

/** Everything that makes a noise, joined up once. The recordings arrive a moment later; until then all is quiet. */
function instruments() {
  const context = new AudioContext(), master = context.createGain(), limit = context.createDynamicsCompressor()
  master.gain.value = 0
  master.connect(limit).connect(context.destination)
  const ease = (param: AudioParam, value: number, slow = .05) => param.setTargetAtTime(value, context.currentTime, slow)
  let tape: AudioBuffer | undefined
  const arrived: (() => void)[] = []

  /** Something heard once: `pace` plays it faster and higher, `skip` and `long` (seconds) take only a part of it. */
  function play(name: Name, { loud, side = 0, pace = 1, after = 0, skip = 0, long }: { loud: number; side?: number; pace?: number; after?: number; skip?: number; long?: number }) {
    if (!tape || loud < .004) return
    const source = context.createBufferSource(), level = context.createGain(), place = context.createStereoPanner(), at = context.currentTime + after
    source.buffer = tape
    source.playbackRate.value = pace
    level.gain.value = loud
    if (long) {                                                       // cut from the middle of something: eased in and out, or it clicks
      level.gain.setValueAtTime(0, at)
      level.gain.linearRampToValueAtTime(loud, at + long * .3)
      level.gain.linearRampToValueAtTime(0, at + long)
    }
    place.pan.value = side
    source.connect(level).connect(place).connect(master)
    source.start(at, table[name].at + skip, long ? long * pace : table[name].long + .05)
    source.onended = () => place.disconnect()
  }

  /** Something that never stops: only how loud it is, where, and how fast it is played change. */
  function loop(name: Name) {
    const level = context.createGain(), place = context.createStereoPanner()
    let source: AudioBufferSourceNode | undefined
    level.gain.value = 0
    level.connect(place).connect(master)
    arrived.push(() => {
      const { at, long } = table[name]
      source = context.createBufferSource()
      source.buffer = tape!
      source.loop = true
      source.loopStart = at
      source.loopEnd = at + long
      source.connect(level)
      source.start(0, at + long * Math.random())
    })
    return (loud: number, side = 0, pace = 1) => {
      ease(level.gain, loud)
      ease(place.pan, side)
      if (source) ease(source.playbackRate, pace)
    }
  }
  const names = ['bees', 'swarm', 'spray', 'ticking', 'pond', 'birds', 'toy', 'gravel', 'grass', 'digging'] as const
  const each = Object.fromEntries(names.map(name => [name, loop(name)])) as Record<typeof names[number], ReturnType<typeof loop>>
  const loops = { ...each, quiet() { for (const name of names) each[name](0) } }
  void (async () => {
    try {
      tape = await context.decodeAudioData(await (await fetch(soundsUrl)).arrayBuffer())
      for (const start of arrived) start()
    } catch { /* no sound, and the game goes on */ }
  })()
  return { context, play, loops, volume: (to: number) => ease(master.gain, to, .03) }
}
