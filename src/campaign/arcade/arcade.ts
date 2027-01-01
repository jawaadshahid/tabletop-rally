// The first two parts of the Games Room's task. The car stands beside a controller, looking up at the television as it comes on. The driver
// steers to one of two games and plays Domino at it, and then at the other. Each is worth a goal on the air hockey table afterwards
// (hockey.ts). What is on the screen is the game itself (paint.ts).
import { clearDrift, fixedStep } from '../../driving.ts'
import type { Controls } from '../../driving.ts'
import type { Shot } from '../../track-camera.ts'
import type { Rule, Table } from '../rules.ts'
import { invaders } from './invaders.ts'
import type { Invaders } from './invaders.ts'
import { racer } from './racer.ts'
import type { Racer } from './racer.ts'
import type { ArcadeGame } from './screen.ts'

export type Pick = ArcadeGame['kind']
export type Score = { mine: number; theirs: number }
/** What is on the screen. `leans` is how far over to one of the two games the driver is, -1 to 1. */
export type Shown = { stage: 'opening' | 'pick' | 'ready' | 'play' | 'over' | 'score'; since: number; time: number; leans: number; score: Score; game?: Invaders | Racer }
/** s into the opening: the screen comes on, the picture has tilted up to it, the car bumps the controller, and the picture starts to move in. */
export const opening = { on: 1, up: 2.5, press: 3.7, ends: 4.1 }
/** s: for the picture to move in, holding the wheel over to pick, before a game starts, looking at how it ended and at the score, and until one is picked for nobody. */
const timing = { near: 1.3, pick: .45, ready: 1.4, over: 1.8, score: 2, waits: 14 }
/** On the television's stand, either side of the nearer controller, both looking up at the screen. */
const parked = [{ x: -1922, y: -84, z: 185.3, heading: Math.PI + .34 }, { x: -1922, y: 44, z: 185.3, heading: Math.PI + .34 }]
const nothing: Controls = { left: false, right: false, gas: false, brake: false }
const make = { invaders, racer }
const eased = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c) }

/** Low down behind the car and the controller, and then up to the television over them. A phone held upright sees less across, from further off. */
const shots: Record<'upright' | 'across', [Shot, Shot]> = {
  upright: [{ eye: [-1668, -22, 226], look: [-1930, -58, 200], fov: 48 }, { eye: [-1478, -70, 202], look: [-1990, -116, 338], fov: 58 }],
  across: [{ eye: [-1772, 2, 216], look: [-1930, -44, 200], fov: 40 }, { eye: [-1610, -50, 200], look: [-1990, -150, 330], fov: 56 }],
}
function shotAt(upright: boolean, time: number): Shot {
  const [low, high] = shots[upright ? 'upright' : 'across'], k = eased((time - opening.on + .15) / (opening.up - opening.on + .15))
  // It is never quite still.
  const mix = (a: number, b: number) => a + (b - a) * k, drift = time * 5
  return { eye: [mix(low.eye[0], high.eye[0]) - drift, mix(low.eye[1], high.eye[1]), mix(low.eye[2], high.eye[2])], look: [0, 1, 2].map(i => mix(low.look[i], high.look[i])) as Shot['look'], fov: mix(low.fov, high.fov) }
}

/** The game to go straight to, for trying one out. The page sets it from ?tv=. */
export const straightTo: { pick?: Pick } = {}

/** Somebody who is straight back in has seen the opening, and goes on to the games. */
export function arcade(table: Table): Rule & { over(): boolean; score(): Score; leave(share: number): void } {
  const { car } = table.race.driver(0), score: Score = { mine: 0, theirs: 0 }, shown: Shown = { stage: table.again ? 'pick' : 'opening', since: 0, time: 0, leans: 0, score }
  let asked: Controls | undefined, left = 0, near = 0, played = 0, finished = false, filmed = table.again ? opening.ends : 0
  const turn = (to: Shown['stage']) => { shown.stage = to; shown.since = 0 }
  function park() {
    // Its nose comes up as the screen lights, and it gives the controller a bump to start.
    const looks = eased((filmed - opening.on) / .5), bump = Math.max(0, 1 - Math.abs(filmed - opening.press + .08) / .16)
    clearDrift(car)
    Object.assign(car, parked[0], { y: parked[0].y + 9 * bump, vx: 0, vy: 0, vz: 0, pitch: .13 * looks, roll: 0, lift: 7 * bump, turn: 0, phase: 'surface', wreck: undefined })
  }
  park()
  function start(pick: Pick) { shown.game = make[pick](table.seed + played * 7); turn('ready'); table.moment('good') }
  return {
    over: () => finished,
    score: () => score,
    opens: true,
    intro: () => shown.stage === 'opening',
    skipIntro() { if (shown.stage === 'opening') { filmed = opening.ends; turn('pick') } },
    /** The picture goes back out from the screen as the games are left behind. */
    leave: share => { left = share },
    before(controls) { asked = controls; return nothing },
    step() {
      shown.since += fixedStep
      shown.time += fixedStep
      if (shown.stage === 'opening') {
        const was = filmed
        filmed += fixedStep
        for (const [at, moment] of [[opening.on, 'clunk'], [opening.on + .35, 'good'], [opening.press, 'take']] as const) if (was < at && filmed >= at) table.moment(moment)
        park()
        if (filmed >= opening.ends) turn('pick')
        return
      }
      park()
      near = Math.min(1, near + fixedStep / timing.near)
      const steer = Math.max(-1, Math.min(1, asked?.steering ?? Number(!!asked?.right) - Number(!!asked?.left))), { game } = shown
      if (shown.stage === 'pick') {
        if (near < .8) return
        if (straightTo.pick) return start(straightTo.pick)
        shown.leans = steer ? Math.max(-1, Math.min(1, shown.leans + Math.sign(steer) * fixedStep / timing.pick)) : shown.leans * (1 - 3 * fixedStep)
        if (Math.abs(shown.leans) === 1) start(shown.leans < 0 ? 'invaders' : 'racer')
        else if (shown.since > timing.waits) start(table.seed % 2 ? 'invaders' : 'racer')
      } else if (shown.stage === 'ready') {
        if (shown.since >= timing.ready) { turn('play'); table.moment('go') }
      } else if (shown.stage === 'play' && game) {
        game.step(steer, !!asked?.gas || !!asked?.boost, !!asked?.brake)
        for (const event of game.events.splice(0)) table.moment(event as Parameters<Table['moment']>[0])
        if (game.over) turn('over')
      } else if (shown.stage === 'over' && game) {
        if (shown.since < timing.over) return
        const won = game.over === 'won'
        score[won ? 'mine' : 'theirs']++
        played++
        table.moment(won ? 'goalOurs' : 'goalTheirs')
        turn('score')
      } else if (shown.stage === 'score' && game && !finished) {
        if (shown.since < timing.score) return
        // The one that was not picked comes second.
        if (played < 2) start(game.kind === 'racer' ? 'invaders' : 'racer')
        else finished = true
      }
    },
    // Neither game ends it: that is for the table.
    outcome: () => undefined,
    done: () => Math.min(1, (played + (shown.stage === 'score' ? 0 : shown.game?.done() ?? 0)) / 2),
    hud: () => shown.stage === 'score' ? `You ${score.mine} · Domino ${score.theirs}` : shown.game?.hud() ?? 'Pick a game',
    clock: () => shown.game?.time ?? 0,
    speed: () => shown.game?.kind === 'racer' && shown.stage === 'play' ? shown.game.v * 6.6 : 0,
    marks: () => [], things: () => [],
    camera: upright => ({ x: -1998, y: -245, z: 414, boundary: { width: 760, height: 430, television: { near: near * (1 - left), from: shotAt(upright, filmed), shown } } }),
    extras: () => [undefined, parked[1]],
    advice: { drive() {
      const { stage, game } = shown
      if (stage === 'pick') return near < .8 ? nothing : { ...nothing, steering: table.seed % 2 ? -1 : 1 }
      if (stage !== 'play' || !game) return nothing
      const { steer, gas, brake } = game.pilot() as ReturnType<ArcadeGame['pilot']>
      return { ...nothing, steering: steer, gas: !!gas, brake: !!brake }
    } },
  }
}
