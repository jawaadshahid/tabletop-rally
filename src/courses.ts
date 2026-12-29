import { garageRoomCourse } from './garage/garage-course.ts'
import { bathroomRoomCourse } from './bathroom/bathroom-room-course.ts'
import { beachRoomCourse } from './beach/beach-room-course.ts'
import { bedroomRoomCourse } from './bedroom/bedroom-room-course.ts'
import { gardenRoomCourse } from './garden/garden-room-course.ts'
import { gamesRoomCourse } from './games/games-room-course.ts'
import { kitchenRoomCourse } from './kitchen/kitchen-room-course.ts'
import { livingRoomCourse } from './living/living-room-course.ts'
import { nurseryRoomCourse } from './nursery/nursery-room-course.ts'
import { officeRoomCourse } from './office/office-room-course.ts'
import { supermarketRoomCourse } from './supermarket/supermarket-room-course.ts'
import type { Course, CourseId } from './route.ts'
export type { Course, CourseId, Point } from './route.ts'

/** In the order the track picker shows them, first at the top. Rooms name a track by its ID, so the order is free to change. */
export const courses: Record<CourseId, Course> = {
  nursery: nurseryRoomCourse,
  garden: gardenRoomCourse,
  beach: beachRoomCourse,
  bedroom: bedroomRoomCourse,
  garage: garageRoomCourse,
  kitchen: kitchenRoomCourse,
  living: livingRoomCourse,
  supermarket: supermarketRoomCourse,
  bathroom: bathroomRoomCourse,
  games: gamesRoomCourse,
  desk: officeRoomCourse,
}

/** The menu suggests one of these when the address names no track, so that is where a new driver starts. */
export const starterCourses: CourseId[] = ['nursery', 'garden']

/** The track of a room whose messages name none. Not where drivers start: see `starterCourses`. */
export const defaultCourse: CourseId = 'desk'
export function isCourseId(value: unknown): value is CourseId {
  return typeof value === 'string' && Object.hasOwn(courses, value)
}
