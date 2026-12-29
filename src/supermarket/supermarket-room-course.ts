// The Supermarket as the launch, solo play and rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { supermarket } from './supermarket-course.ts'

const { edges, track } = supermarket
export const supermarketRoomCourse = levelCourse(track, {
  id: 'supermarket', name: 'Supermarket', setting: 'Corner shop', kind: 'record', backdrop: '#1d2f3a', accent: '#f2c230',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
