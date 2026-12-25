// The Bathroom as the launch, solo play and rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { bathroom } from './bathroom-course.ts'

const { edges, track } = bathroom
export const bathroomRoomCourse = levelCourse(track, {
  id: 'bathroom', name: 'Bathroom', setting: 'Family bathroom', kind: 'duck', backdrop: '#1f5561', accent: '#8fdcec',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
