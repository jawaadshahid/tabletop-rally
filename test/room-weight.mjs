import { readdirSync, statSync } from 'node:fs'

/** What one driver downloads of a room, in MB: a phone has files of its own in place of some of the full ones, and nobody has both. */
export function roomWeight(room) {
  const folder = new URL(`../src/assets/${room}/`, import.meta.url), names = readdirSync(folder), weigh = has => names.filter(has).reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0) / 1e6
  return { 'a large screen': weigh(name => !name.includes('-phone.')), 'a phone': weigh(name => !names.includes(name.replace('.', '-phone.'))) }
}
