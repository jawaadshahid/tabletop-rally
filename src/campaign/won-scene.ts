// The short scene that follows the last ball of the Games Room and the last of the Garage's vacuum: what happens in it and when, and where
// it is seen from. It comes once the boss is won and its stars are kept, so nothing in it can change how the event went. won-scene-view.ts
// draws it. No drawing here, so that a test can follow it.
//
// Games Room: the black comes back up out of its pocket, hops off the table and lands on the remote control. Across the room the television
// comes on, and shows last summer's final, with Ace driving past (television-final.ts). Garage: the vacuum fizzes out. Where the mower lay there is only the clean
// shape of it on the floor, and gold tyre tracks go from there out of the open door to the long grass.
import type { CourseId } from '../route.ts'
import type { Shot } from '../track-camera.ts'

type Spot = { x: number; y: number; z: number }
export type WonRoom = Extract<CourseId, 'games' | 'garage'>
/** What is heard, by the page's own words for it. */
export type SceneSound = 'pop' | 'rail' | 'floor' | 'remote' | 'on' | 'cough' | 'dies'
/** s: when it is over, when everything that it has to tell has been seen, and when its few words are up. */
type Timing = { ends: number; told: number; says: number; sounds: [at: number, sound: SceneSound][] }
export const wonScenes: Record<WonRoom, Timing> = {
  games: { ends: 8.9, told: 7.4, says: 3.6, sounds: [[.3, 'pop'], [.95, 'rail'], [1.4, 'floor'], [1.75, 'remote'], [2.35, 'on']] },
  garage: { ends: 6.6, told: 4.4, says: 3.7, sounds: [[.1, 'cough'], [.55, 'cough'], [1, 'dies']] },
}
/** s before a tap on the picture skips it: whoever has just won still has both thumbs on the screen. */
export const tapsFrom = 1.2
export const wonRoom = (room: CourseId | undefined, event: string): room is WonRoom => event === 'boss' && !!room && room in wonScenes

/** Is it shown by itself? Once, the first time that the boss is beaten. `seen` and `stars` are the driver's progress before this win. */
export const showsItself = (room: CourseId, event: string, won: number, { stars, seen }: { stars: Record<string, number>; seen: readonly string[] }) =>
  won > 0 && wonRoom(room, event) && !stars[room + '/' + event] && !seen.includes('scene/' + room)
/** Whoever has seen what it tells is told the rest by the comic after it. Whoever skipped it before that gets the whole strip. */
export const hasTold = (room: WonRoom, t: number) => t >= wonScenes[room].told

const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** From one shot to another: where the camera is, what it looks at and how much it takes in. */
export const between = (a: Shot, b: Shot, k: number): Shot => ({ eye: a.eye.map((v, i) => mix(v, b.eye[i], k)) as Shot['eye'], look: a.look.map((v, i) => mix(v, b.look[i], k)) as Shot['look'], fov: mix(a.fov, b.fov, k) })

// ---------------------------------------------------------------- the Games Room
/** On the floor between the pool table and the property game, pointing at the television. */
export const remote = { x: 640, y: -690, z: 0, heading: Math.PI + .12, long: 92, wide: 30, high: 11 }
/** s: when the ball comes down on the remote, when the set comes on, when the picture starts to move in on it, and for how long it does. */
export const set = { lands: 1.75, on: 2.35, moves: 2.5, takes: 1.35 }
const ball = 15.6, rail = { y: -866, z: 441 }
/** Each hop: when it starts and ends, how high it goes over the straight line, and where it comes down. */
const hops = (from: Spot): { from: number; to: number; up: number; at: Spot }[] => {
  const over = { x: mix(Math.min(1150, Math.max(820, from.x)), 900, .5), y: rail.y, z: rail.z + ball }
  return [{ from: .3, to: .95, up: 120, at: over }, { from: .95, to: 1.4, up: 90, at: { x: 745, y: -712, z: ball } }, { from: 1.4, to: 1.75, up: 62, at: { x: remote.x + 8, y: remote.y, z: remote.high + ball } }, { from: 1.75, to: 1.98, up: 12, at: { x: remote.x - 74, y: remote.y + 34, z: ball } }, { from: 1.98, to: 2.5, up: 0, at: { x: remote.x - 120, y: remote.y + 62, z: ball } }]
}
/** Where the black is. `from` is the pocket that it went down. */
export function blackBall(t: number, from: Spot): Spot {
  let was: Spot = { x: from.x, y: from.y, z: from.z - 26 }
  for (const hop of hops(from)) {
    const k = clamp((t - hop.from) / (hop.to - hop.from))
    if (t < hop.to) return { x: mix(was.x, hop.at.x, k), y: mix(was.y, hop.at.y, k), z: mix(was.z, hop.at.z, k) + hop.up * 4 * k * (1 - k) }
    was = { ...hop.at }
  }
  return was
}
const gamesShots: Record<'upright' | 'across', [Shot, Shot]> = {
  // Down on the remote, and then up and over the tables to the television.
  upright: [{ eye: [900, -640, 330], look: [610, -686, 20], fov: 50 }, { eye: [640, -560, 560], look: [-2000, -245, 400], fov: 42 }],
  across: [{ eye: [880, -640, 280], look: [630, -690, 20], fov: 40 }, { eye: [640, -560, 560], look: [-2000, -245, 400], fov: 30 }],
}
/** `start` is how the table was seen as the last ball went down. `near` is how far in the picture has come on the television. */
export function gamesShot(t: number, upright: boolean, start: Shot): { from: Shot; near: number } {
  const [low, high] = gamesShots[upright ? 'upright' : 'across']
  return { from: t < set.moves - .35 ? between(start, low, smooth((t - .35) / 1.15)) : between(low, high, smooth((t - set.moves + .35) / .8)), near: clamp((t - set.moves - .2) / set.takes) }
}

// ---------------------------------------------------------------- the Garage
/** Where the mower lay, on its back, and the way out from there to the middle of the door. */
export const mowerPlace = { x: 54.5, y: 1280.75 }
export const wayOut: [number, number][] = [[20, 1262], [-240, 1238], [-620, 1276], [-1050, 1312], [-1480, 1262], [-1900, 1150], [-2290, 1010], [-2700, 900]]
/** s: when the vacuum gives up, and when the picture goes over to where the mower lay. */
export const fizz = { dies: 1, cut: 2.15 }
/** How the vacuum goes: its light from 0 to 1, and how it is thrown about, units up and radians. */
export function dying(t: number) {
  if (t >= fizz.dies) { const since = t - fizz.dies; return { lit: 0, up: 9 * Math.max(0, Math.sin(since * 16)) * Math.exp(-since * 7), turn: .5, tip: .05 * Math.sin(since * 21) * Math.exp(-since * 6) } }
  const k = t / fizz.dies
  return { lit: Number(Math.sin(t * 47) + Math.sin(t * 29) > .5 * k) * (1 - .4 * k), up: 2.2 * Math.abs(Math.sin(t * 38)) * k, turn: .5 * k + .05 * Math.sin(t * 44), tip: .03 * Math.sin(t * 51) * k }
}
/** The way to the door from behind where the mower lay: near the floor there, and then back until the door and what is outside are in it. */
const garageShots: Record<'upright' | 'across', [Shot, Shot]> = {
  upright: [{ eye: [520, 1180, 560], look: [20, 1270, 0], fov: 46 }, { eye: [1330, 1010, 720], look: [-800, 1210, -95], fov: 52 }],
  across: [{ eye: [560, 1180, 420], look: [0, 1270, 0], fov: 40 }, { eye: [1060, 1060, 560], look: [-900, 1230, -40], fov: 46 }],
}
export function garageShot(t: number, upright: boolean, start: Shot, vacuum: Spot): Shot {
  if (t < fizz.cut) return between(start, { eye: [vacuum.x + 190, vacuum.y + 130, vacuum.z + 430], look: [vacuum.x, vacuum.y, vacuum.z + 18], fov: upright ? 46 : 34 }, smooth(t / .8))
  const [near, far] = garageShots[upright ? 'upright' : 'across']
  return between(near, far, smooth((t - fizz.cut - .55) / 2.3))
}
