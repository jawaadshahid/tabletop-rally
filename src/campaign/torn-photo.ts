// The photo of last summer's final that Ace has torn up: a frame of a longer cut of the flashback (last-straight.ts), of Nine shoving a small car clear
// of the mower. It is in nine pieces. Eight are scattered round the Study, and nobody has the ninth: the corner with
// Ace on it, driving past.
// The same shapes are drawn over the road (pickup-view.ts), beside the map, on the results and in the comic.
export type Tear = readonly [number, number]
export const photo = { wide: 960, high: 600, across: 3, down: 3 }
const { wide, high, across, down } = photo, cellX = wide / across, cellY = high / down
const chance = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }

/** Where the tears meet. Those on the photo's own edge slide along it. */
const corner = (i: number, j: number): Tear => [i * cellX + (i % across ? 26 * (chance(i * 7 + j * 31) - .5) : 0), j * cellY + (j % down ? 26 * (chance(i * 13 + j * 17 + 90) - .5) : 0)]
/** A tear wanders and is frayed; the photo's own edge is straight. Both pieces beside a tear have the same one. */
function tear(a: Tear, b: Tear, seed: number, straight: boolean): Tear[] {
  if (straight) return [a]
  const steps = 14, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy)
  return Array.from({ length: steps }, (_, k) => {
    const t = k / steps, off = k ? Math.sin(t * Math.PI) * 13 * Math.sin(t * 7 + seed) + 9 * (chance(seed * 50 + k) - .5) : 0
    return [a[0] + dx * t - dy / l * off, a[1] + dy * t + dx / l * off]
  })
}
const level = (i: number, j: number) => tear(corner(i, j), corner(i + 1, j), i + j * 5 + 1, j % down === 0)
const upright = (i: number, j: number) => tear(corner(i, j), corner(i, j + 1), i * 5 + j + 40, i % across === 0)
/** The same tear from its other end. */
const back = (line: Tear[], end: Tear) => [end, ...line.slice(1).reverse()]
const all = Array.from({ length: across * down }, (_, n) => {
  const i = n % across, j = Math.floor(n / across)
  return { x: (i + .5) * cellX, y: (j + .5) * cellY, edge: [...level(i, j), ...upright(i + 1, j), ...back(level(i, j + 1), corner(i + 1, j + 1)), ...back(upright(i, j), corner(i, j + 1))] }
})
/** The corner that nobody has, at the bottom on the left, and the pieces there are to find, by the pickup that each is. The last has the small car on it. */
const torn = (down - 1) * across
export const missing = all[torn], pieces = all.filter(piece => piece !== missing)

/** The photo as an svg, with the pieces in `have`. The rest are left out, or come `mended`: put through the shredder, and stuck back in strips.
 *  `name` keeps two of them on one page apart,
 *  and `you` is the player's colour: the small car in it is them, and was white when it was taken. */
export function tornPhoto(url: string, have: readonly number[], { name = 'photo', mended = false, you = '' } = {}) {
  const path = (edge: Tear[]) => 'M' + edge.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L') + 'Z'
  const strips = Array.from({ length: 60 }, (_, i) => `M${i * 16 + 8} 0V${high}`).join('')
  return `<svg class="torn-photo" viewBox="-14 -14 ${wide + 28} ${high + 28}"><defs><pattern id="${name}-print" patternUnits="userSpaceOnUse" width="${wide}" height="${high}"><image href="${url}" width="${wide}" height="${high}"/></pattern><pattern id="${name}-strips" patternUnits="userSpaceOnUse" width="${wide}" height="${high}"><rect width="${wide}" height="${high}" fill="#f4efe2"/><image href="${url}" width="${wide}" height="${high}" opacity=".78"/><path d="${strips}" stroke="#fffaf0" stroke-width="3.500"/></pattern></defs>${
    pieces.map(({ edge }, i) => have.includes(i) || mended ? `<path class="piece" style="--n:${i};--x:${(i * 37 % 11 - 5) * 60}px;--y:${(i * 53 % 9 - 4) * 70}px;--turn:${i * 71 % 90 - 45}deg" d="${path(edge)}" fill="url(#${name}-${have.includes(i) ? 'print' : 'strips'})" stroke="#fffaf0" stroke-width="7" stroke-linejoin="round"/>`
      : `<path class="gap" d="${path(edge)}"/>`).join('')}${you && (mended || have.includes(pieces.length - 1)) ? `<path class="piece" d="M669 545L667 514L684 488L688 475H766L768 500L767 524L757 547Z" fill="${you}" style="--n:13;--x:0px;--y:0px;--turn:0deg;mix-blend-mode:multiply"/>` : ''}<path class="gap" d="${path(missing.edge)}"/></svg>`
}
