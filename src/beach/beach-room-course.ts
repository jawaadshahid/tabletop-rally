// The Beach as the launch, solo play and rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { beach } from './beach-course.ts'

const { edges, track } = beach
export const beachRoomCourse = levelCourse(track, {
  id: 'beach', name: 'Beach', setting: 'Seaside', kind: 'shell', backdrop: '#2c5f6e', accent: '#ffd27a',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
