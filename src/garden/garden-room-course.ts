// The Garden as the launch, solo play and rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { garden } from './garden-course.ts'

const { edges, track } = garden
export const gardenRoomCourse = levelCourse(track, {
  id: 'garden', name: 'Garden', setting: 'Back garden', kind: 'flower', backdrop: '#2f4a26', accent: '#b8dc6a',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
