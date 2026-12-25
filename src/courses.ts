import { garageRoomCourse } from './garage/garage-course.ts'
import { bathroomRoomCourse } from './bathroom/bathroom-room-course.ts'
import { gamesRoomCourse } from './games/games-room-course.ts'
import { nurseryRoomCourse } from './nursery/nursery-room-course.ts'
import { officeRoomCourse } from './office/office-room-course.ts'
import type { Course, CourseId } from './route.ts'
export type { Course, CourseId, Point } from './route.ts'

export const courses: Record<CourseId, Course> = {
  desk: officeRoomCourse,
  games: gamesRoomCourse,
  garage: garageRoomCourse,
  bathroom: bathroomRoomCourse,
  nursery: nurseryRoomCourse,
}

/** Tracks still being tried out: a room made from their own page can race on them, but nothing in the game offers them. */
type Preview = 'nursery'
const previews: Record<Preview, true> = { nursery: true }
export type ListedCourseId = Exclude<CourseId, Preview>
export const listedCourses = Object.values(courses).filter(({ id }) => !Object.hasOwn(previews, id))

export const defaultCourse: ListedCourseId = 'desk'
export function isCourseId(value: unknown): value is CourseId {
  return typeof value === 'string' && Object.hasOwn(courses, value)
}
