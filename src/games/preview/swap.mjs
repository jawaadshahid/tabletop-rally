// Plays the real game with the Games Room in Checkmate Chase's place, without changing the game: these three files are loaded
// instead of the game's own. For art/games/play-rooms.mjs and test/games-race.test.mjs; goes away with the real swap.
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const folder = new URL('./', import.meta.url).href
const instead = { 'courses.ts': 'courses.ts', 'checkmate-race.ts': 'race.ts', 'checkmate-render.ts': 'render.ts' }
/** What to load instead of `specifier`, or nothing. The files here get the real ones. */
function swapped(specifier, parent) {
  if (!/^\.\.?\//.test(specifier) || parent.includes('/src/games/preview/')) return
  const name = specifier.split('/').at(-1).split('?')[0]
  return Object.hasOwn(instead, name) ? folder + instead[name] : undefined
}
/** For the server and the tests. Load it before anything of the game's. */
export const swapInNode = () => registerHooks({
  resolve: (specifier, context, next) => next(swapped(specifier, context.parentURL ?? '') ?? specifier, context),
})
/** For the pages. */
export const swapInVite = {
  name: 'games-room-instead-of-checkmate-chase', enforce: 'pre',
  resolveId(specifier, importer) {
    const url = swapped(specifier, importer ?? '')
    return url && fileURLToPath(url)
  },
}
