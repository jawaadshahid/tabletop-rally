// Home Office for launch, solo play and rooms. Drivers see it as Study.
import { levelCourse } from '../garage/garage-course.ts'
import { office } from './office-course.ts'

export const officeRoomCourse = levelCourse(office.track, {
  id: 'desk', name: 'Study', setting: 'Study', kind: 'book', backdrop: '#34345d', accent: '#c2b0ff',
}, sample => office.edges[((Math.floor(sample) % office.edges.length) + office.edges.length) % office.edges.length]).course
