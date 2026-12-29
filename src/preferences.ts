import { raceSongs } from './songs.ts'
import type { CourseId } from './route.ts'

export type Mix = { effects: number; music: number; song: string; sound: 'full' | 'hazards' }
export type Profile = Mix & { name: string; model: number }
/** Picked in place of a song, for each map to have its own. */
export const matchMap = 'Match the map'
export const mapSongs: Record<CourseId, string> = {
  nursery: 'Gearbox Windup',
  garden: 'Micro Turbo Cup',
  // Until it has a song of its own, the Bedroom borrows the Study's.
  bedroom: 'Desktop Derby',
  garage: 'Redline Clatter',
  kitchen: 'Dinner Rush',
  // Until it has a song of its own, the Living Room borrows the Games Room's.
  living: 'Cue Ball Grand Prix',
  // Until it has a song of its own, the Supermarket borrows the Kitchen's.
  supermarket: 'Dinner Rush',
  bathroom: 'Bathtub Grand Prix',
  games: 'Cue Ball Grand Prix',
  desk: 'Desktop Derby',
}
/** The song to race to on a map: the player's pick, or the map's own. */
export const raceSong = (picked: string, map: CourseId) => picked === matchMap ? mapSongs[map] : picked

export const initialMix: Mix = { effects: 60, music: 40, song: matchMap, sound: 'full' }

// Songs that players may have saved before they were taken off the playlist.
const retired = ['Redline', 'Night Shift', 'Velvet Rope', 'Kingpin', 'Pipework', 'Sunday Driver', 'Headlights',
  'Power Cut', 'Greenfly', 'Wind-Up', 'Acid Drop', 'Full House', 'Burnout', 'Deep End', 'Grand Toy Box']
/** What was saved, back to each map's own song if the one picked is gone. */
export const refreshSong = <T extends { song?: unknown }>(saved: T): T =>
  retired.includes(saved.song as string) ? { ...saved, song: matchMap } : saved

export function validMix(m: Partial<Mix>): m is Mix {
  const volume = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100
  return volume(m.effects) && volume(m.music) && (m.song === matchMap || raceSongs.some(song => song.name === m.song))
    && (m.sound === 'full' || m.sound === 'hazards')
}

export function levels(m: Mix, voice: boolean) {
  return { effects: m.effects / 100 * (voice ? .08 : 1), music: voice ? 0 : m.music / 100 }
}
