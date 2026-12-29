// The Bedroom as rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { bedroom } from './bedroom-course.ts'

const { edges, track } = bedroom
export const bedroomRoomCourse = levelCourse(track, {
  id: 'bedroom', name: 'Bedroom', setting: 'Someone’s still asleep', kind: 'pillow', backdrop: '#34405c', accent: '#ffb072',
}, sample => edges[((Math.floor(sample) % edges.length) + edges.length) % edges.length]).course
