// The Nursery as rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { nursery } from './nursery-course.ts'

const { edges, track } = nursery
export const nurseryRoomCourse = levelCourse(track, {
  id: 'nursery', name: 'Nursery', setting: 'Baby’s room', kind: 'brick', backdrop: '#5a4a63', accent: '#ffd9a0',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
