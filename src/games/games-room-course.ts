// The Games Room as the launch, solo play and rooms know it.
import { levelCourse } from '../garage/garage-course.ts'
import { games } from './games-course.ts'

export const gamesRoomCourse = levelCourse(games.track, {
  id: 'games', name: 'Games Room', setting: 'Family den', kind: 'piece', backdrop: '#1f4a38', accent: '#f3c87a',
}, sample => games.edges[((Math.floor(sample) % games.edges.length) + games.edges.length) % games.edges.length]).course
