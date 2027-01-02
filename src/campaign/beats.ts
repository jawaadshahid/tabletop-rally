// When each strip of the comic is told. Every event has one before it and one after it: the way in, the race, what came of it, the task, what
// came of that, the boss's own, the boss, and the way on. No drawing here, so that a test can follow it. What is in them is in strips.ts.
import type { CourseId } from '../route.ts'
import { eventIds, rooms } from './house.ts'
import type { EventId, Progress } from './house.ts'
import { toldAs } from './strips.ts'
import type { StripId } from './strips.ts'

type Beat = { id: StripId; /** The event it leads in to, and the one it comes after. */ into?: EventId; after?: EventId }
const beats = (room: CourseId): Beat[] => [{ id: `${room}/open`, into: 'race' }, { id: `${room}/race`, into: 'task', after: 'race' }, { id: `${room}/task`, after: 'task' }, { id: `${room}/boss`, into: 'boss' }]
/** The finale is told two ways, by whether anybody went back for Ace, and the story ends with it. */
const fetched: StripId[] = ['garden/end', 'ending'], left: StripId[] = ['garden/left', 'ending/left']
const won = (progress: Progress, room: CourseId, event: EventId) => !!progress.stars[room + '/' + event]
const unseen = (progress: Progress, ids: StripId[]) => ids.filter(id => !progress.seen.includes(toldAs(id, progress.seen)))

/** What a room ends on. `way` is how the finale has just gone; without it, how it went when it was last told, or won. */
function closing(progress: Progress, room: CourseId, way?: 'left' | 'fetched'): StripId[] {
  if (room !== 'garden') return [`${room}/end`]
  const has = (...ids: string[]) => ids.some(id => progress.seen.includes(id))
  return [...(way ?? (has('ace/left', 'garden/left') && !has('ace/fetched', 'garden/end') ? 'left' : 'fetched')) === 'left' ? left : fetched, 'loft']
}
/** What has not been told yet and comes before this event, in order: what it follows from, and its own. With every door open for testing
 *  there may be nothing behind it, and then it has only the way in to the room and its own. */
export function before(progress: Progress, room: CourseId, event: EventId): StripId[] {
  const all = beats(room), last = all.findIndex(({ into }) => into === event)
  return unseen(progress, all.slice(0, last + 1).filter(({ id, into, after }, i) => i === last || id === `${room}/open` || (after && won(progress, room, after))).map(({ id }) => id))
}
/** And once it has been won, before its result leads anywhere. */
export function after(progress: Progress, room: CourseId, event: EventId, way?: 'left' | 'fetched'): StripId[] {
  if (!won(progress, room, event)) return []
  const reached = eventIds.indexOf(event)
  return unseen(progress, [...beats(room).filter(({ after }) => after && eventIds.indexOf(after) <= reached && won(progress, room, after)).map(({ id }) => id), ...event === 'boss' ? closing(progress, room, way) : []])
}
/** On the way in to a room: how the one before it ended, for whoever left that before it was told. */
export function onTheWay(progress: Progress, room: CourseId): StripId[] {
  const past = rooms[rooms.findIndex(({ id }) => id === room) - 1]
  return [...past && won(progress, past.id, 'boss') ? unseen(progress, closing(progress, past.id)) : [], ...unseen(progress, [`${room}/open`])]
}
/** The end of the story, for whoever has won the finale and left before it was told. */
export const theEnd = (progress: Progress) => won(progress, 'garden', 'boss') ? unseen(progress, closing(progress, 'garden')) : []
/** Everything of a room's that has been reached, in order, to be told again. `other` has the finale the other way, for whoever has seen both. */
export function again(progress: Progress, room: CourseId, other = false): StripId[] {
  const had = (id: StripId) => progress.seen.includes(toldAs(id, progress.seen)), ends = closing(progress, room, other ? 'left' : undefined)
  return [...beats(room).filter(({ id, after }) => id === `${room}/open` || had(id) || after && won(progress, room, after)).map(({ id }) => id),
    ...room === 'garden' && won(progress, room, 'boss') ? ['garden/found' as const] : [], ...won(progress, room, 'boss') || had(ends[0]) ? ends : []]
}
export const bothEndings = (progress: Progress) => [...fetched, ...left].every(id => progress.seen.includes(id))
