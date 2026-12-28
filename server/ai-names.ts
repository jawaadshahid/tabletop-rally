import { maxDrivers, parseDriverName } from '../src/room-protocol.ts'

/** What the computer drivers are called: things found lying about a house. */
export const aiNames = ['Crumbs', 'Marbles', 'Dusty', 'Domino', 'Biscuit', 'Socks', 'Teacup', 'Pickles', 'Button', 'Scuff', 'Sprout', 'Wobble']

/** `count` different names at random, leaving out any that a person in the room already goes by. */
export function pickAiNames(count: number, taken: Array<string | undefined> = [], random = Math.random) {
  const used = new Set(taken.map(name => parseDriverName(name)?.toLowerCase()))
  const free = aiNames.filter(name => !used.has(name.toLowerCase()))
  return Array.from({ length: Math.min(count, maxDrivers) }, () => free.splice(Math.floor(random() * free.length), 1)[0])
}
