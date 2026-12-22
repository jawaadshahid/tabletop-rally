import { garageRoomCourse } from './garage/garage-course.ts'
import { checkmateGates, checkmatePoints, checkmateStart, checkmateSurface, checkmateWidth } from './checkmate-course.ts'
import { circuit } from './desk-drop-solo-physics.ts'
import { defineCourse, pose } from './route.ts'
import type { Course, CourseId } from './route.ts'
export type { Course, CourseId, Point } from './route.ts'

export const courses: Record<CourseId, Course> = {
  desk: circuit,
  games: defineCourse({
    id: 'games', name: 'Checkmate Chase', setting: 'Games table',
    backdrop: '#352a51', accent: '#f8b5d4', kind: 'piece',
    points: checkmatePoints, gateSamples: checkmateGates, start: checkmateStart,
    widthAt: checkmateWidth,
    heightAt(sample) {
      const { x, y } = pose(checkmatePoints, sample)
      return checkmateSurface(x, y)?.height ?? 0
    },
  }),
  garage: garageRoomCourse,
}

export const defaultCourse: CourseId = 'desk'
export function isCourseId(value: unknown): value is CourseId {
  return typeof value === 'string' && Object.hasOwn(courses, value)
}
