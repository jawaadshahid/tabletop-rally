// The house as the campaign knows it: its nine rooms in the order the story goes through them, what there is to win in each, and what
// this browser remembers of it, and the two trips out. No drawing here, so that a test can read it.
import type { CourseId } from '../route.ts'

export type EventId = 'race' | 'task' | 'boss'
export const eventIds: readonly EventId[] = ['race', 'task', 'boss']
export type Room = { id: CourseId; name: string; hour: number; rival: string; boss: string }

export const rooms: readonly Room[] = [
  { id: 'bedroom', name: 'Bedroom', hour: 7, rival: 'Button', boss: 'The sleeping giant' },
  { id: 'nursery', name: 'Nursery', hour: 8, rival: 'Wobble', boss: 'Nap time' },
  { id: 'bathroom', name: 'Bathroom', hour: 9, rival: 'Socks', boss: 'The big wave' },
  { id: 'desk', name: 'Study', hour: 10, rival: 'Scuff', boss: 'The cat' },
  { id: 'games', name: 'Games Room', hour: 11, rival: 'Domino', boss: 'Snookered' },
  { id: 'living', name: 'Living Room', hour: 12, rival: 'Teacup', boss: 'The floor is lava' },
  { id: 'kitchen', name: 'Kitchen', hour: 13, rival: 'Crumbs', boss: 'Dinner rush' },
  { id: 'garage', name: 'Garage', hour: 14, rival: 'Dusty', boss: 'The robot vacuum' },
  { id: 'garden', name: 'Garden', hour: 15, rival: 'Sprout', boss: 'The mower' },
]
/** The two trips out, beside the house: neither is needed for the story. The bag in the Kitchen goes to one, a suitcase to the other. */
export const trips: readonly Room[] = [
  { id: 'supermarket', name: 'Supermarket', hour: 13, rival: 'Trundle', boss: 'The runaway trolley' },
  { id: 'beach', name: 'Beach', hour: 10, rival: 'Sandy', boss: 'The tide' },
]
/** Where the nine pieces of the holiday ticket are: how far on from the start a room's is, in points of its road, and how far to the side. */
export const hidesTicket: Partial<Record<CourseId, [sample: number, off: number]>> = {
  bedroom: [330, 70], nursery: [420, -70], bathroom: [180, 72], desk: [440, -70], games: [560, 72], living: [130, -72], kitchen: [330, 72], garage: [150, -72], garden: [130, 72],
}
/** The hour the wild patch is cut. */
export const mowingAt = 16
/** Stars held for each open room before the next one opens: finishing all three events once is always enough. The room's boss has to have
 *  been faced as well, won or lost, so that everyone meets it and nobody is held up by it. */
export const starsToOpen = 3

const stored = 'rally-campaign'
/** `stars` by `room/event`, the most ever won. `lost` counts tries lost in a row at each. `seen` are the comic strips watched. */
export type Progress = { stars: Record<string, number>; lost: Record<string, number>; seen: string[] }
export const nothingYet = (): Progress => ({ stars: {}, lost: {}, seen: [] })

const known = new Set([...rooms, ...trips].flatMap(room => eventIds.map(event => room.id + '/' + event)))
/** Whatever was saved, with anything that is not ours left out and not trusted. */
export function readProgress(text: string | null): Progress {
  const progress = nothingYet()
  try {
    const saved = JSON.parse(text ?? '{}')
    for (const [name, value] of Object.entries(saved?.stars ?? {})) if (known.has(name) && Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 3) progress.stars[name] = value as number
    for (const [name, value] of Object.entries(saved?.lost ?? {})) if (known.has(name) && Number.isInteger(value) && (value as number) >= 1) progress.lost[name] = value as number
    if (Array.isArray(saved?.seen)) progress.seen = [...new Set((saved.seen as unknown[]).filter((name): name is string => typeof name === 'string' && name.length < 40))]
  } catch { /* Something else was kept under this name: start again. */ }
  return progress
}
export function savedProgress() {
  try { return readProgress(localStorage.getItem(stored)) } catch { return nothingYet() }
}
export function keepProgress(progress: Progress) {
  try { localStorage.setItem(stored, JSON.stringify(progress)) } catch { /* Lasts until the page is left. */ }
}

/** Two lots of progress made into one, for when a driver signs in on a second device: the most stars from either, every strip seen on
 *  either, and nothing ever lost. Tries lost in a row count only where neither has a star yet. The order makes no difference, and nor does
 *  doing it twice, so a server can do it with whatever it is sent. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const merged = nothingYet()
  for (const name of [...known].sort()) {
    const stars = Math.max(a.stars[name] ?? 0, b.stars[name] ?? 0), lost = Math.max(a.lost[name] ?? 0, b.lost[name] ?? 0)
    if (stars) merged.stars[name] = stars
    else if (lost) merged.lost[name] = lost
  }
  merged.seen = [...new Set([...a.seen, ...b.seen])].sort()
  return merged
}

export const starsIn = (progress: Progress, room: CourseId) => eventIds.reduce((sum, event) => sum + (progress.stars[room + '/' + event] ?? 0), 0)
/** Has this room's boss been played to the end, either way? */
export const bossFaced = (progress: Progress, room: CourseId) => !!(progress.stars[room + '/boss'] || progress.lost[room + '/boss'])
/** The rooms whose doors are open. Each needs three stars for every room before it, wherever they were won, and their bosses faced. */
export function openRooms(progress: Progress): Room[] {
  const all = rooms.reduce((sum, room) => sum + starsIn(progress, room.id), 0)
  return rooms.filter((_, i) => all >= i * starsToOpen && rooms.slice(0, i).every(room => bossFaced(progress, room.id)))
}
export const ticketsFound = (progress: Progress) => rooms.filter(({ id }) => progress.seen.includes('ticket/' + id)).length
/** Is this trip on? The Supermarket once the dinner rush is beaten, the Beach once the ticket is whole and the story is over. */
export const tripOpen = (progress: Progress, id: CourseId) => id === 'supermarket' ? !!progress.stars['kitchen/boss'] : ticketsFound(progress) === rooms.length && !!progress.stars['garden/boss']
/** What the hall clock says: the hour of the last room with its door open. */
export const hourNow = (progress: Progress) => openRooms(progress).at(-1)!.hour

/** Tries lost in a row before an event gets easier, and the most stars it can give once it has. */
export const helpAfter = 3, helpedStars = 2
export const helped = (progress: Progress, room: CourseId, event: EventId) => (progress.lost[room + '/' + event] ?? 0) >= helpAfter

/** Notes how a try went. Stars are never lost again. Returns whether that opened another room. */
export function record(progress: Progress, room: CourseId, event: EventId, stars: number) {
  const name = room + '/' + event, open = openRooms(progress).length
  if (stars > 0) {
    progress.stars[name] = Math.max(progress.stars[name] ?? 0, stars)
    delete progress.lost[name]
  } else progress.lost[name] = (progress.lost[name] ?? 0) + 1
  return openRooms(progress).length > open
}

/** What a lost try is called, by how much of it was done, 0 to 1: only one that nearly made it was close. */
export const lostTitle = (got?: number) => got === undefined || got < .4 ? 'Not this time' : got < .8 ? 'Getting there' : 'So close'
