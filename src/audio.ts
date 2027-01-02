import { initialMix, levels, matchMap, raceSong, type Mix } from './preferences.ts'
import { fetchAhead } from './music.ts'
import { menuSongs } from './songs.ts'
import { defaultCourse } from './courses.ts'
import type { CourseId } from './route.ts'
import type { Controls } from './driving.ts'
import type { GarageWorld } from './garage/garage-physics.ts'
import type { RoomPlayback } from './room-playback.ts'
import type { Engine } from './garage/engine-sound.ts'
import { garageCars } from './garage/cars.ts'
import { side, garageSound, type HeardCar, type HeldKind, type Knock, type OtherCar } from './garage/sound.ts'
import { soundKeeper } from './sound-keeper.ts'
import type { MaterialName } from './garage/impacts.ts'

type Point = { x: number; y: number }
let mix = initialMix, voice = false, driving = false, boosted = false
let map: CourseId | undefined
/** Where the player is. Each place has its own music, and only the race's can be picked. */
export type Scene = keyof typeof menuSongs | 'race'
let scene: Scene = 'race', trying = false
function songNow() {
  if (trying && mix.song !== matchMap) return mix.song
  return scene === 'race' ? raceSong(mix.song, map ?? defaultCourse) : menuSongs[scene].name
}
/** The settings, with the song for this moment filled in. */
const heardMix = () => ({ ...mix, song: songNow() })
const keeper = soundKeeper(() => garageSound(garageCars[0].engine, heardMix(), voice))

export function setMix(value: Mix) { mix = value; keeper.current?.adjust(heardMix(), voice) }
/** The map to be raced. Its song is downloaded now, so that it is there when the race starts. */
export function setMap(value: CourseId) {
  map = value
  if (scene !== 'race' && levels(mix, voice).music) fetchAhead(raceSong(mix.song, map))
  keeper.current?.adjust(heardMix(), voice)
}
export function setScene(value: Scene) {
  if (scene === value) return
  scene = value
  keeper.current?.adjust(heardMix(), voice)
}
/** While a driver chooses a race song in Settings, it plays there and then, wherever they are. */
export function trySong(on: boolean) {
  if (trying === on) return
  trying = on
  keeper.current?.adjust(heardMix(), voice)
}
export function setVoice(joined: boolean) {
  voice = joined
  document.getElementById('voice-mix')!.hidden = !voice
  keeper.current?.adjust(heardMix(), voice)
}
export function enableAudio(value: Mix) {
  setMix(value)
}

/** Whether the driver can hear the game, or has turned it all down and will not miss it. Tries to start the sound first. */
export async function soundReady() {
  const { effects, music } = levels(mix, voice)
  return !effects && !music || keeper.ready()
}

export function battleWarning(index: number) {
  if (mix.sound === 'full' && mix.effects) keeper.current?.effect([980, 220, 1550, 130][index], 380, .36, .36, index === 3)
}

export function countdownAudio(go: boolean) {
  if (mix.sound === 'full') keeper.current?.beep(go)
}

export function stopDriving() {
  driving = false
  boosted = false
  keeper.current?.bend(1, 1)
  keeper.current?.stop()
}

export function driveAudio(world: GarageWorld, car: HeardCar, engine: Engine, controls: Controls,
                           delta: number, others: OtherCar[] = [], heard: Knock[] = []) {
  driving = true
  keeper.current?.follow(world, car, engine, controls.gas || !!controls.boost, controls.brake, delta / 1000, others, heard)
  world.hits.length = 0
  if (mix.sound === 'full' && controls.boost && !boosted) keeper.current?.effect(300, 3000, .45, .35, true)
  boosted = !!controls.boost
}

/** For a track with recordings of its own: how loud they may be now (0 to 1, and 0 when nobody is driving), and whether cars are heard. */
export const trackMix = () => ({ level: driving ? levels(mix, voice).effects : 0, cars: mix.sound === 'full' })

type Frame = NonNullable<ReturnType<RoomPlayback['frame']>>
const honking = new Set<number>()
let previous: NonNullable<Frame['desk']>['garage']
export function roomAudio(world: GarageWorld, frame: Frame, slot: number, controls: Controls, delta: number) {
  const desk = frame.desk, state = desk?.garage
  if (!desk || !state) return stopDriving()
  const others: OtherCar[] = [], heard: Knock[] = []
  let mine: HeardCar | undefined, engine = garageCars[0].engine
  for (const [i, model] of desk.models) {
    const pose = frame.cars[i], motion = desk.cars[i]
    if (!pose || !motion) continue
    const car = { ...pose, ...motion, z: pose.z ?? 0 }
    const fitted = (garageCars[model] ?? garageCars[0]).engine
    if (i === slot) { mine = car; engine = fitted }
    else others.push({ slot: i, car, engine: fitted })
  }
  if (!mine) return stopDriving()
  world.water = state.water
  world.blade.speed = state.bladeSpeed ?? 0
  // The same buffered snapshot can be drawn several times.
  if (state !== previous) {
    previous = state
    for (const [i, material, speed] of state.hits ?? []) {
      const pose = frame.cars[i]
      if (pose) heard.push({ material, speed, x: pose.x, y: pose.y })
    }
  }
  driveAudio(world, mine, engine, controls, delta, others, heard)
  // The air horns (power-ups.ts), each once as it starts.
  for (const pose of frame.cars.keys()) {
    if (!((state.pick?.held?.[pose]?.[2] ?? 0) & 8)) honking.delete(pose)
    else if (!honking.has(pose)) {
      honking.add(pose)
      const from = frame.cars[pose]
      if (from && mix.effects) keeper.current?.horn(.3 * (pose === slot ? 1 : near(mine, from)), side(mine, from.x, from.y))
    }
  }
}

/** How far off a hazard can be heard. */
const earshot = 540
const near = (view: Point, source: Point) => Math.max(0, 1 - Math.hypot(view.x - source.x, view.y - source.y) / earshot)

// Each renderer observes its own clock, including interpolated room snapshots.
export function hazardSounds() {
  const active = new Set<string>()
  return (id: string, on: boolean, view: Point, source: Point, hz: number, end: number, seconds: number, noise = false) => {
    if (!on) { active.delete(id); return }
    if (active.has(id)) return
    active.add(id)
    if (!driving || !keeper.current || !mix.effects) return
    const close = near(view, source)
    if (close) keeper.current.effect(hz, end, seconds, close * (noise ? .65 : .36), noise)
  }
}

/** Hazards that knock on something, and hazards that hum, buzz or run on. Both are given how loud they are close by, 0 to 1. */
export function hazardVoices() {
  const active = new Set<string>()
  return {
    /** Once, each time `on` comes on. */
    knock(id: string, on: boolean, view: Point, source: Point, material: MaterialName, loud: number, pace = 1) {
      if (!on) { active.delete(id); return }
      if (active.has(id)) return
      active.add(id)
      if (!driving || !keeper.current || !mix.effects) return
      const close = near(view, source)
      if (close) keeper.current.knock(material, close * loud, pace)
    },
    /** To be called every frame, with nothing for `loud` while it is quiet. */
    hold(id: string, loud: number, view: Point, source: Point, hz: number, kind: HeldKind = 'noise') {
      if (driving && keeper.current && mix.effects) keeper.current.hold(id, hz, loud * near(view, source), kind)
    },
    /** How fast the race's song plays, 1 being as it was recorded: the Living Room's record player bends it under the
     *  driver's own car. `loud` is how much of its level it keeps. */
    bend(pace: number, loud: number) {
      if (driving) keeper.current?.bend(pace, loud)
    },
    /** Fetches a track's own short recordings. Call it as often as you like. */
    ready(urls: readonly string[]) {
      keeper.current?.ready(urls)
    },
    /** Plays one of them at the driver's own car, and says whether they could hear it. */
    play(url: string, loud: number, pace: number) {
      return driving && !!keeper.current && mix.effects > 0 && keeper.current.play(url, loud, pace)
    },
  }
}
