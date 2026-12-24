// Desk Drop as the launch, solo play and rooms know it: the home office.
import { levelCourse } from '../garage/garage-course.ts'
import { office } from './office-course.ts'

export const officeRoomCourse = levelCourse(office.track, {
  id: 'desk', name: 'Desk Drop', setting: 'Home office', kind: 'book', backdrop: '#34345d', accent: '#c2b0ff',
}, sample => office.edges[((Math.floor(sample) % office.edges.length) + office.edges.length) % office.edges.length]).course
