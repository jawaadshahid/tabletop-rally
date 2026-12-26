import { songs } from './garage/music.ts'

export type Mix = { effects: number; music: number; song: string; sound: 'full' | 'hazards' }
export type Profile = Mix & { name: string; model: number }
export const initialMix: Mix = { effects: 60, music: 40, song: 'Power Cut', sound: 'full' }

// Songs that players may have saved before they were taken off the playlist.
const retired = ['Redline', 'Night Shift', 'Velvet Rope', 'Kingpin', 'Pipework', 'Sunday Driver']
/** What was saved, with the first song in place of one that is gone. */
export const refreshSong = <T extends { song?: unknown }>(saved: T): T =>
  retired.includes(saved.song as string) ? { ...saved, song: initialMix.song } : saved

export function validMix(m: Partial<Mix>): m is Mix {
  const volume = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100
  return volume(m.effects) && volume(m.music) && songs.some(song => song.name === m.song)
    && (m.sound === 'full' || m.sound === 'hazards')
}

export function levels(m: Mix, voice: boolean) {
  return { effects: m.effects / 100 * (voice ? .08 : 1), music: voice ? 0 : m.music / 100 }
}
