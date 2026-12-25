// The Kitchen as the launch, solo play and rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { kitchen } from './kitchen-course.ts'

const { edges, track } = kitchen
export const kitchenRoomCourse = levelCourse(track, {
  id: 'kitchen', name: 'Kitchen', setting: 'Family kitchen', kind: 'pan', backdrop: '#7d2a34', accent: '#ffb27a',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
