import { courses, isCourseId } from './courses.ts'
import type { CourseId } from './courses.ts'

const tracks = Object.keys(courses) as CourseId[]

/** A track named in the address starts driving at once. Otherwise the game opens on its main menu. */
export function opensMenu(page: URL) {
  return !isCourseId(page.searchParams.get('track'))
}

/** The track asked for, or a random one for the menu to suggest. */
export function soloTrack(requested: string | null, random = Math.random): CourseId {
  return isCourseId(requested) ? requested : tracks[Math.floor(random() * tracks.length)]
}

export function newRoomUrl(page: URL, track: CourseId) {
  const url = new URL('./', page)
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  url.searchParams.set('room', Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''))
  url.searchParams.set('track', track)
  url.hash = 'create'
  return url
}
