import { initialMix, levels, startingSong, type Mix } from './preferences.ts'
import type { CourseId } from './route.ts'
import type { Controls } from './driving.ts'
import type { GarageWorld } from './garage/garage-physics.ts'
import type { RoomPlayback } from './room-playback.ts'
import type { Engine } from './garage/engine-sound.ts'
import { garageCars } from './garage/cars.ts'
import { garageSound, type HeardCar, type HeldKind, type Knock, type OtherCar } from './garage/sound.ts'
import type { MaterialName } from './garage/impacts.ts'

type Point = { x: number; y: number }
let audio: ReturnType<typeof garageSound> | undefined
let mix = initialMix, voice = false, driving = false, boosted = false
let map: CourseId | undefined
/** The settings, with the song this map starts on filled in. */
const heardMix = () => ({ ...mix, song: startingSong(mix.song, map) })

export function setMix(value: Mix) { mix = value; audio?.adjust(heardMix(), voice) }
/** Moves the music to a map's own song, unless the player picked one. */
export function setMap(value: CourseId) { map = value; audio?.adjust(heardMix(), voice) }
export function setVoice(joined: boolean) {
  voice = joined
  document.getElementById('voice-mix')!.hidden = !voice
  audio?.adjust(heardMix(), voice)
}
export function enableAudio(value: Mix) {
  setMix(value)
  function unlock() {
    if (!window.AudioContext || document.hidden) return
    try {
      audio ??= garageSound(garageCars[0].engine, heardMix(), voice)
      if (audio.ctx.state !== 'running') void audio.ctx.resume().catch(() => {})
    } catch { /* Driving remains available without Web Audio. */ }
  }
  for (const event of ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown']) window.addEventListener(event, unlock, true)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void audio?.ctx.suspend()
    else if (audio) unlock()
  })
}


export function countdownAudio(go: boolean) {
  if (mix.sound === 'full') audio?.beep(go)
}

export function stopDriving() {
  driving = false
  boosted = false
  audio?.stop()
}

export function driveAudio(world: GarageWorld, car: HeardCar, engine: Engine, controls: Controls,
                           delta: number, others: OtherCar[] = [], heard: Knock[] = []) {
  driving = true
  audio?.follow(world, car, engine, controls.gas || !!controls.boost, controls.brake, delta / 1000, others, heard)
  world.hits.length = 0
  if (mix.sound === 'full' && controls.boost && !boosted) audio?.effect(300, 3000, .45, .35, true)
  boosted = !!controls.boost
}

/** For a track with recordings of its own: how loud they may be now (0 to 1, and 0 when nobody is driving), and whether cars are heard. */
export const trackMix = () => ({ level: driving ? levels(mix, voice).effects : 0, cars: mix.sound === 'full' })

type Frame = NonNullable<ReturnType<RoomPlayback['frame']>>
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
    if (!driving || !audio || !mix.effects) return
    const close = near(view, source)
    if (close) audio.effect(hz, end, seconds, close * (noise ? .65 : .36), noise)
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
      if (!driving || !audio || !mix.effects) return
      const close = near(view, source)
      if (close) audio.knock(material, close * loud, pace)
    },
    /** To be called every frame, with nothing for `loud` while it is quiet. */
    hold(id: string, loud: number, view: Point, source: Point, hz: number, kind: HeldKind = 'noise') {
      if (driving && audio && mix.effects) audio.hold(id, hz, loud * near(view, source), kind)
    },
  }
}
