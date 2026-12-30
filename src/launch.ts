import { isCourseId, starterCourses } from './courses.ts'
import type { CourseId } from './courses.ts'
import { isOpponents } from './solo-setup.ts'
import type { SoloRace } from './solo-setup.ts'

/** A track named in the address starts driving at once. Otherwise the game opens on its main menu. */
export function opensMenu(page: URL) {
  return !isCourseId(page.searchParams.get('track'))
}

/** The track asked for, or one of the starter tracks for the menu to suggest. */
export function soloTrack(requested: string | null, random = Math.random): CourseId {
  return isCourseId(requested) ? requested : starterCourses[Math.floor(random() * starterCourses.length)]
}

export function newRoomUrl(page: URL, track: CourseId) {
  const url = new URL('./', page)
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  url.searchParams.set('room', Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''))
  url.searchParams.set('track', track)
  url.hash = 'create'
  return url
}

/** The server runs races, so a solo race has a room too. The driver never sees one: its address says that it is theirs alone, and
 *  what race to start. */
export function soloRaceUrl(page: URL, track: CourseId, { opponents, mode, powerUps }: SoloRace) {
  const url = newRoomUrl(page, track)
  url.searchParams.set('cpu', String(opponents))
  if (mode !== 'laps') url.searchParams.set('mode', mode)
  if (!powerUps) url.searchParams.set('powerUps', 'off')
  url.hash = ''
  return url
}

/** The solo race a room's address asks for, if it is one. */
export function soloRaceIn(page: URL): SoloRace | undefined {
  const opponents = Number(page.searchParams.get('cpu'))
  if (!opponents || !isOpponents(opponents)) return
  return { opponents, mode: page.searchParams.get('mode') === 'elimination' ? 'elimination' : 'laps', powerUps: page.searchParams.get('powerUps') !== 'off' }
}

/** Share only the public room code. A Render bookmark still opens the old browser's saves. */
export function inviteUrl(page: URL, code: string) {
  const production = ['https://tabletop-rally.onrender.com', 'https://ledgegp.com', 'https://www.ledgegp.com']
  const url = production.includes(page.origin) ? new URL('https://www.ledgegp.com/') : new URL('./', page)
  url.searchParams.set('room', code)
  return url.href
}
