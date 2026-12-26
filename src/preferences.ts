import { songs } from './garage/music.ts'
import type { CourseId } from './route.ts'

export type Mix = { effects: number; music: number; song: string; sound: 'full' | 'hazards' }
export type Profile = Mix & { name: string; model: number }
/** Picked in place of a song, for each map to start on its own. */
export const matchMap = 'Match the map'
export const mapSongs: Record<CourseId, string> = {
  nursery: 'Wind-Up',
  garden: 'Greenfly',
  garage: 'Burnout',
  kitchen: 'Full House',
  bathroom: 'Deep End',
  games: 'Acid Drop',
  desk: 'Power Cut',
}
/** The song to start on. The menu has no map, so it starts at the top of the playlist. */
export const startingSong = (picked: string, map?: CourseId) =>
  picked !== matchMap ? picked : map ? mapSongs[map] : songs[0].name

export const initialMix: Mix = { effects: 60, music: 40, song: matchMap, sound: 'full' }

// Songs that players may have saved before they were taken off the playlist.
const retired = ['Redline', 'Night Shift', 'Velvet Rope', 'Kingpin', 'Pipework', 'Sunday Driver', 'Headlights']
/** What was saved, with Power Cut in place of a song that is gone. */
export const refreshSong = <T extends { song?: unknown }>(saved: T): T =>
  retired.includes(saved.song as string) ? { ...saved, song: 'Power Cut' } : saved

export function validMix(m: Partial<Mix>): m is Mix {
  const volume = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100
  return volume(m.effects) && volume(m.music) && (m.song === matchMap || songs.some(song => song.name === m.song))
    && (m.sound === 'full' || m.sound === 'hazards')
}

export function levels(m: Mix, voice: boolean) {
  return { effects: m.effects / 100 * (voice ? .08 : 1), music: voice ? 0 : m.music / 100 }
}
