import { isCourseId, starterCourses } from './courses.ts'
import type { CourseId } from './courses.ts'

/** A track named in the address starts driving at once. Otherwise the game opens on its main menu. */
export function opensMenu(page: URL) {
  return !isCourseId(page.searchParams.get('track'))
}

/** The track asked for, or one of the starter tracks for the menu to suggest. */
export function soloTrack(requested: string | null, random = Math.random): CourseId {
  return isCourseId(requested) ? requested : starterCourses[Math.floor(random() * starterCourses.length)]
}

/** `computers`: how many computer drivers the new room opens with. None unless asked for. */
export function newRoomUrl(page: URL, track: CourseId, computers = 0) {
  const url = new URL('./', page)
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  url.searchParams.set('room', Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''))
  url.searchParams.set('track', track)
  if (computers) url.searchParams.set('cpu', String(computers))
  url.hash = 'create'
  return url
}
