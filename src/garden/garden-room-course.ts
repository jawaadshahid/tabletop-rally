// The Garden as the launch, solo play and rooms will know it. It is not in src/courses.ts, so nothing in the game offers it yet.
import { levelCourse } from '../garage/garage-course.ts'
import type { CourseId } from '../route.ts'
import { garden } from './garden-course.ts'

const { edges, track } = garden
export const gardenRoomCourse = levelCourse(track, {
  id: 'garden' as CourseId, name: 'Garden', setting: 'Back garden', kind: 'piece', backdrop: '#2f4a26', accent: '#b8dc6a',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
