// The Living Room as the launch, solo play and rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { living } from './living-course.ts'

const { edges, track } = living
export const livingRoomCourse = levelCourse(track, {
  id: 'living', name: 'Living Room', setting: 'Front room', kind: 'record', backdrop: '#4a2f2a', accent: '#f2b65a',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
