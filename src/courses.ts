import { garageRoomCourse } from './garage/garage-course.ts'
import { bathroomRoomCourse } from './bathroom/bathroom-room-course.ts'
import { gardenRoomCourse } from './garden/garden-room-course.ts'
import { gamesRoomCourse } from './games/games-room-course.ts'
import { kitchenRoomCourse } from './kitchen/kitchen-room-course.ts'
import { nurseryRoomCourse } from './nursery/nursery-room-course.ts'
import { officeRoomCourse } from './office/office-room-course.ts'
import type { Course, CourseId } from './route.ts'
export type { Course, CourseId, Point } from './route.ts'

export const courses: Record<CourseId, Course> = {
  desk: officeRoomCourse,
  games: gamesRoomCourse,
  garage: garageRoomCourse,
  bathroom: bathroomRoomCourse,
  garden: gardenRoomCourse,
  kitchen: kitchenRoomCourse,
  nursery: nurseryRoomCourse,
}

export const defaultCourse: CourseId = 'desk'
export function isCourseId(value: unknown): value is CourseId {
  return typeof value === 'string' && Object.hasOwn(courses, value)
}
