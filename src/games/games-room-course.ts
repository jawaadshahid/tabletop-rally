// The Games Room as rooms, the course map and Elimination know it. It takes Checkmate Chase's place in the list of tracks, and
// its ID, once that is agreed; until then only the room preview uses it (art/games/play-rooms.mjs).
import { levelCourse } from '../garage/garage-course.ts'
import { games } from './games-course.ts'

export const gamesRoomCourse = levelCourse(games.track, {
  id: 'games', name: 'Games Room', setting: 'Games room', kind: 'piece', backdrop: '#1f4a38', accent: '#f3c87a',
}, sample => games.edges[((Math.floor(sample) % games.edges.length) + games.edges.length) % games.edges.length]).course
