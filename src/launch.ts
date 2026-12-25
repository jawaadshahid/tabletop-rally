import { listedCourses } from './courses.ts'
import type { CourseId, ListedCourseId } from './courses.ts'

const tracks = listedCourses.map(course => course.id as ListedCourseId)

export function soloTrack(requested: string | null, random = Math.random): ListedCourseId {
  return tracks.find(track => track === requested) ?? tracks[Math.floor(random() * tracks.length)]
}

export function newRoomUrl(page: URL, track: CourseId) {
  const url = new URL('./', page)
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  url.searchParams.set('room', Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''))
  url.searchParams.set('track', track)
  url.hash = 'create'
  return url
}
