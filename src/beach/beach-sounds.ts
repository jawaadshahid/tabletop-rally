// What the Beach's hazards sound like, off the same clock that draws them, so that each warning is heard as well as seen. All of it
// is made here from tones and hiss: phone speakers play next to nothing under about 400 Hz, so nothing relies on a low note alone.
import type { hazardSounds, hazardVoices } from '../audio.ts'
import { ballAt, boardAt, crabAt, gullAt, gustAt, jellyAt, sprayAt, squirtAt, waveAt, waveRuns } from './hazards.ts'
import type { BeachClock, BeachHazards } from './hazards.ts'

type Sound = ReturnType<typeof hazardSounds>
type Point = { x: number; y: number }

/** Call every frame, with where the picture's middle is. */
export function beachSounds(spec: BeachHazards, sound: Sound, { knock, hold }: ReturnType<typeof hazardVoices>) {
  const { sea, squirts, gull, crab, wind, ball } = spec
  let bounced = 0, board: number | undefined, clacks = 0, drove = { x: 0, y: 0 }
  /** `own` is the driver's own car, or nothing while it is in the air. */
  return (clock: BeachClock, view: Point, own?: Point & { z: number }) => {
    const { time } = clock
    /** On and off again this often, for what clicks, rattles or flaps. */
    const every = (seconds: number) => time % seconds < seconds / 2

    // Boards clack under the driver's own wheels, one after another, no two quite alike: slower and deeper on the groyne's thick ones.
    const over = own && boardAt(spec, own), now = over && Math.floor(over.at), moved = own ? Math.hypot(own.x - drove.x, own.y - drove.y) : 0
    if (own) drove = { x: own.x, y: own.y }
    if (now !== undefined && board !== undefined && now !== board && moved < 60) clacks++
    board = now
    for (const turn of [0, 1]) knock('board ' + turn, !!clacks && clacks % 2 === turn, view, own ?? view, 'wood', over?.loose === false ? .5 : .42,
      (over?.loose === false ? .8 : 1.15) + .16 * Math.sin((now ?? 0) * 7.3))

    // The sea is heard from wherever on the line of its edge is nearest: a hiss that swells as a wave runs up and sinks as it drains,
    // and the crump of the breaker just before.
    const wave = waveAt(time), shore = { x: Math.max(sea.from, Math.min(sea.to, view.x)), y: sea.low + (sea.high - sea.low) * wave.up * wave.reach }
    hold('sea', .08 + .3 * wave.up * wave.reach + (wave.runs ? .12 : 0), view, shore, wave.runs ? 2300 : 1500)
    hold('sea far', .1, view, { x: view.x, y: sea.low + 220 }, 700)
    sound('breaker', wave.t > 7.55 || wave.t < .2, view, { x: view.x, y: sea.low }, 900, 380, .5, true)
    sound('wash', wave.runs && wave.t > .15, view, shore, 3800, 1900, waveRuns, true)
    // The spray slaps over the groyne's foot.
    const spray = sprayAt(time)
    sound('spray', spray > .15, view, sea.spray, 5200, 2400, .5, true)
    knock('spray slap', spray > .15, view, sea.spray, 'wood', .7, .8)

    // A razor clam: its hole bubbles, and then it spits.
    const clam = squirtAt(time), hole = squirts[clock.squirts[0]] ?? squirts[0]
    sound('bubbles', clam.since < 0 && clam.warn > .4 && every(.14), view, hole, 1500 + 500 * Math.sin(time * 40), 2200, .04)
    sound('squirt', clam.jet > .1, view, hole, 1700, 4200, .22, true)

    // The jellyfish: it slaps on to the sand, hisses as its tentacles rise, and sucks at whoever it has hold of.
    const it = jellyAt(spec, time, clock.jelly, clock.creep)
    knock('jelly lands', it.t > .9 && it.t < 2, view, it, 'food', .7, .7)
    sound('jelly rises', it.up > .1 && !clock.held, view, it, 700, 2600, .6, true)
    sound('jelly stings', !!clock.held, view, it, 2400, 500, .25)
    sound('jelly sucks', !!clock.held && every(.24), view, it, 620, 980, .08)

    // The gull: it calls as it draws its head back, and its beak raps the towel.
    const bird = gullAt(time), chip = gull.spots[clock.gull[0]] ?? gull.spots[0]
    sound('gull call', bird.aim > .1 && bird.down === 0, view, gull, 1250, 1750, .22)
    sound('gull call again', bird.aim > .55 && bird.down === 0, view, gull, 1500, 2100, .2)
    knock('peck', bird.down > .9, view, chip, 'card', 1, 1.3)

    // The crab clacks its claws at each end before it sets off, and its feet tick over the rock.
    const nipper = crabAt(crab, time)
    knock('claws', nipper.claws > .6 && !nipper.crossing && every(.26), view, nipper, 'plastic', .7, 1.7)
    knock('claws again', nipper.claws > .6 && !nipper.crossing && !every(.26), view, nipper, 'plastic', .6, 1.9)
    sound('crab feet', nipper.crossing && every(.1), view, nipper, 2600, 2100, .03, true)

    // The wind gets up: it hisses over the sand, the windbreak's canvas flaps, and the ball bumps along.
    const gust = gustAt(time), blown = ballAt(spec, clock)
    hold('wind', .34 * gust.warn, view, wind, 950 + 500 * gust.blows)
    sound('canvas', gust.warn > .3 && every(.22), view, wind, 520, 300, .06, true)
    const lands = blown.z <= ball.radius + 1.5 && Math.hypot(blown.vx, blown.vy) > 40
    if (lands && time - bounced > .12 || time < bounced) bounced = time
    knock('ball', lands && time - bounced < .05, view, blown, 'plastic', .5, .7)
  }
}
