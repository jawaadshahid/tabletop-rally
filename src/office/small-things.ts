// The loose things a car can knock about, and the laptop's keys: small enough to be drawn by the game, close enough to be
// looked at. Each is built in the plan's own units (x along it, y towards the player, z up) as triangles with their normals.
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, PIXELFORMAT_SRGBA8, Texture } from 'playcanvas'
import type { GraphicsDevice } from 'playcanvas'
import { office } from './office-course.ts'

type Point = readonly [number, number, number]
/** Takes a flat face, its corners anticlockwise from outside, or with a normal for each corner. */
export type Take = (corners: Point[], normals?: Point[]) => void
/** One colour's worth of a thing. */
export type Piece = { c: string; gloss?: number; metal?: boolean; make: (take: Take) => void }

const unit = ([x, y, z]: Point): Point => { const long = Math.hypot(x, y, z) || 1; return [x / long, y / long, z / long] }

/** Something round lying along x: `profile` is its outline as [x, radius]. With few sides its flats show. */
function spindle(take: Take, profile: [number, number][], z: number, sides = 20, flats = false, lean = 0) {
  const spot = (x: number, r: number, a: number): Point => [x, r * Math.cos(a), z + r * Math.sin(a)]
  for (let k = 0; k + 1 < profile.length; k++) {
    const [[x0, r0], [x1, r1]] = [profile[k], profile[k + 1]], slope = Math.hypot(x1 - x0, r0 - r1) || 1, out = (x1 - x0) / slope, on = (r0 - r1) / slope
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i, i + 1].map(n => lean + n * 2 * Math.PI / sides), n = (w: number): Point => [on, out * Math.cos(w), out * Math.sin(w)], m = n((a + b) / 2)
      const corners = [spot(x0, r0, a), spot(x0, r0, b), spot(x1, r1, b), spot(x1, r1, a)], normals = flats ? [m, m, m, m] : [n(a), n(b), n(b), n(a)]
      // Where it comes to a point there is one corner fewer.
      if (r0 < 1e-6) take([corners[0], corners[2], corners[3]], [normals[0], normals[2], normals[3]])
      else if (r1 < 1e-6) take([corners[0], corners[1], corners[2]], [normals[0], normals[1], normals[2]])
      else take(corners, normals)
    }
  }
}

/** A block with rounded edges, from its middle: half its length, width and height. */
function block(take: Take, [x, y, z]: Point, [halfX, halfY, halfZ]: Point, soft: number, steps = 3) {
  const inner: Point = [halfX - soft, halfY - soft, halfZ - soft], n = steps + 1
  // A cube of patches, each corner pushed out from the inner block by the way it faces.
  for (const [u, v, w] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const side of [-1, 1]) {
    // 0..n on one edge's curve, n+1..2n+1 on the other's, with the flat between them.
    const turned = (k: number) => Math.tan(((k <= n ? k : k - 1) / n - 1) * Math.PI / 4)
    const at = (i: number, j: number) => {
      const way = [0, 0, 0], hold = [0, 0, 0]
      way[w] = side
      way[u] = turned(i)
      way[v] = turned(j)
      hold[w] = side * inner[w]
      hold[u] = (i <= n ? -1 : 1) * inner[u]
      hold[v] = (j <= n ? -1 : 1) * inner[v]
      const normal = unit([way[0], way[1], way[2]])
      return { p: [x + hold[0] + normal[0] * soft, y + hold[1] + normal[1] * soft, z + hold[2] + normal[2] * soft] as Point, normal }
    }
    const grid = Array.from({ length: 2 * n + 2 }, (_, i) => Array.from({ length: 2 * n + 2 }, (_, j) => at(i, j)))
    for (let i = 0; i < 2 * n + 1; i++) for (let j = 0; j < 2 * n + 1; j++) {
      const q = side > 0 ? [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]] : [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]]
      take(q.map(c => c.p), q.map(c => c.normal))
    }
  }
}

/** A round upright peg with a softened rim. */
function peg(take: Take, x: number, y: number, z0: number, z1: number, r0: number, r1 = r0, soft = .3, sides = 20) {
  const profile: [number, number][] = [[r0, z0], [r1, z1 - soft], [r1 - soft, z1], [0, z1]]
  for (let k = 0; k + 1 < profile.length; k++) {
    const [[ra, za], [rb, zb]] = [profile[k], profile[k + 1]], slope = Math.hypot(zb - za, ra - rb) || 1, out = (zb - za) / slope, up = (ra - rb) / slope
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i, i + 1].map(n => n * 2 * Math.PI / sides), at = (r: number, z: number, w: number): Point => [x + r * Math.cos(w), y + r * Math.sin(w), z]
      const n = (w: number): Point => [out * Math.cos(w), out * Math.sin(w), up]
      if (rb < 1e-6) take([at(ra, za, a), at(ra, za, b), at(rb, zb, b)], [n(a), n(b), n(b)])
      else take([at(ra, za, a), at(ra, za, b), at(rb, zb, b), at(rb, zb, a)], [n(a), n(b), n(b), n(a)])
    }
  }
}

/** A sheet of paper screwed up into a ball: flats of every size between sharp ridges, and deep folds. */
function crumple(take: Take, r: number, top: number, seed: number) {
  let state = seed * 7919 + 13
  const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647 }
  const way = () => { const up = random() * 2 - 1, a = random() * 2 * Math.PI, s = Math.sqrt(1 - up * up); return [s * Math.cos(a), s * Math.sin(a), up] as Point }
  const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const flats = Array.from({ length: 26 }, () => ({ p: way(), d: .76 + .2 * random() })), folds = Array.from({ length: 8 }, () => ({ p: way(), d: random() - .5, reach: .10 + .14 * random(), deep: .06 + .12 * random() }))
  const at = (i: number, j: number): Point => {
    // Corners a little out of line, so that no rows show.
    const k = j % 26, stray = (n: number) => (Math.sin((i * 26 + k) * 12.9898 + n) * 43758.5453 % 1) * (i % 16 ? .45 : 0)
    const up = Math.PI * (i + stray(1)) / 16, round = 2 * Math.PI * (k + stray(2)) / 26
    const n: Point = [Math.sin(up) * Math.cos(round), Math.sin(up) * Math.sin(round), Math.cos(up)]
    let far = 1.02
    for (const { p, d } of flats) if (dot(n, p) > .25) far = Math.min(far, d / dot(n, p))
    let cut = 0
    for (const { p, d, reach, deep } of folds) cut = Math.max(cut, deep * Math.max(0, 1 - Math.abs(dot(n, p) - d) / reach))
    return [r * n[0] * (far - cut), r * n[1] * (far - cut), top / 2 * (1 + n[2] * (far - cut))]
  }
  for (let i = 0; i < 16; i++) for (let j = 0; j < 26; j++) {
    if (i < 15) take([at(i + 1, j), at(i + 1, j + 1), at(i, j)])
    if (i > 0) take([at(i, j), at(i + 1, j + 1), at(i, j + 1)])
  }
}

type Loose = { name: string; halfX: number; halfY: number; top: number; c: string }
/** What a loose thing is made of, by its name in the layout. */
export function looseThing({ name, halfX, halfY, top, c }: Loose): Piece[] {
  const r = top / 2
  if (name === 'Pencil') {
    // Six flats of yellow paint, sharpened: the paint ends in scallops where the cone cuts each flat.
    const wood = halfX - 13, cone = halfX - 2.6, hex = r / Math.cos(Math.PI / 6) * .99, turn = Math.PI / 6
    return [
      { c, gloss: .72, make: take => {
        spindle(take, [[-halfX + 11.5, hex], [wood - 1.4, hex]], r, 6, true, turn)
        for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) {
          const a = turn + i * Math.PI / 3, b = a + Math.PI / 3, m = (a + b) / 2, n: Point = [0, Math.cos(m), Math.sin(m)]
          const on = (t: number, x: number): Point => [x, hex * (Math.cos(a) * (1 - t) + Math.cos(b) * t), r + hex * (Math.sin(a) * (1 - t) + Math.sin(b) * t)]
          const edge = (t: number) => wood - 1.4 + 3.4 * Math.sin(Math.PI * t)
          take([on(k / 6, wood - 1.4), on((k + 1) / 6, wood - 1.4), on((k + 1) / 6, edge((k + 1) / 6)), on(k / 6, edge(k / 6))], [n, n, n, n])
        }
      } },
      { c: '#2c4a3c', gloss: .72, make: take => spindle(take, [[-halfX + 10, hex * 1.004], [-halfX + 14.5, hex * 1.004]], r, 6, true, turn) },
      { c: '#e3bd8c', make: take => spindle(take, [[wood - 1.6, hex * .985], [cone, .85]], r, 18) },
      { c: '#2a2a2e', gloss: .65, make: take => spindle(take, [[cone - .1, .86], [halfX - .5, .28], [halfX, 0]], r, 12) },
      { c: '#c9b27a', gloss: .8, metal: true, make: take => spindle(take, [[-halfX + 4.4, r * .98], [-halfX + 5.2, r * 1.03], [-halfX + 6, r * .96], [-halfX + 6.8, r * 1.03], [-halfX + 7.6, r * .96], [-halfX + 8.4, r * 1.03], [-halfX + 9.2, r * .97], [-halfX + 11.8, r * .99]], r, 18) },
      { c: '#d98a86', make: take => spindle(take, [[-halfX, 0], [-halfX, r * .7], [-halfX + .7, r * .88], [-halfX + 4.6, r * .90]], r, 18) },
    ]
  }
  if (name === 'Eraser') return [
    { c: '#f1eeea', make: take => block(take, [0, 0, r], [halfX, halfY * .94, r * .94], 1.7) },
    { c: '#8b8588', make: take => block(take, [halfX - 2.1, 1.2, r + .15], [2.2, halfY * .72, r * .84], 1.6) },
    { c: '#2f5f94', gloss: .6, make: take => block(take, [-3.4, 0, r], [halfX - 5.4, halfY, r], .35, 1) },
    { c: '#f1eeea', gloss: .6, make: take => { block(take, [-3.4, 0, r + .06], [2.6, halfY + .06, r], .3, 1); block(take, [2.6, 0, r + .06], [.8, halfY + .06, r], .3, 1) } },
  ]
  if (name.startsWith('Battery')) return [
    { c, gloss: .75, make: take => spindle(take, [[-halfX + .8, 0], [-halfX + .8, halfY - .3], [-halfX + 1.1, halfY], [halfX * .36, halfY]], r, 24) },
    { c: '#c98d52', gloss: .8, metal: true, make: take => spindle(take, [[halfX * .36, halfY], [halfX - 2, halfY], [halfX - 1.6, halfY - .4]], r, 24) },
    { c: '#d4d8dd', gloss: .85, metal: true, make: take => { spindle(take, [[halfX - 1.6, halfY - .4], [halfX - 1.5, halfY * .36], [halfX - .2, halfY * .33], [halfX, 0]], r, 20); spindle(take, [[-halfX, 0], [-halfX, halfY * .8], [-halfX + .9, halfY * .86]], r, 20) } },
    { c: '#ece7da', gloss: .75, make: take => spindle(take, [[-halfX * .52, halfY + .03], [-halfX * .40, halfY + .03]], r, 24) },
  ]
  if (name.startsWith('Clip')) return [{ c: '#d5d9de', gloss: .88, metal: true, make: take => {
    // One wire, bent back on itself three times.
    const line: [number, number][] = [], arc = (x: number, y: number, q: number, from: number, to: number) => { for (let i = 0; i <= 8; i++) { const a = from + (to - from) * i / 8; line.push([x + q * Math.cos(a), y + q * Math.sin(a)]) } }
    const w = halfY - .5, L = halfX - .5, half = Math.PI / 2
    line.push([-L * .45, -w * .42])
    arc(L - w * .75 - 1.6, w * .08, w * .52, -half, half)
    arc(-L + w * .85, -w * .10, w * .72, half, 3 * half)
    arc(L - w, w * .06, w * .92, -half, half)
    line.push([-L * .55, w * .98])
    for (let i = 0; i + 1 < line.length; i++) {
      const [[x0, y0], [x1, y1]] = [line[i], line[i + 1]], long = Math.hypot(x1 - x0, y1 - y0)
      if (long < 1e-4) continue
      const nx = -(y1 - y0) / long, ny = (x1 - x0) / long, q = .55, lift = .6 + .5 * Math.min(1, i / line.length)
      for (let k = 0; k < 8; k++) {
        const [a, b] = [k, k + 1].map(n => n * Math.PI / 4), off = (t: number): Point => [nx * Math.cos(t), ny * Math.cos(t), Math.sin(t)]
        const spot = (x: number, y: number, t: number): Point => { const o = off(t); return [x + o[0] * q, y + o[1] * q, lift + o[2] * q] }
        take([spot(x0, y0, b), spot(x0, y0, a), spot(x1, y1, a), spot(x1, y1, b)], [off(b), off(a), off(a), off(b)])
      }
    }
  } }]
  if (name === 'Dice') return [
    { c: '#b23a30', gloss: .8, make: take => block(take, [0, 0, r], [halfX, halfY, r], 1.5) },
    { c: '#f4f1ea', make: take => {
      for (const [x, y] of [[-3.1, -3.1], [3.1, 3.1], [0, 0], [-3.1, 3.1], [3.1, -3.1]]) peg(take, x, y, top, top + .06, 1.15, 1.15, .02, 14)
      const spot = (at: (u: number, v: number) => Point, n: Point) => take(Array.from({ length: 14 }, (_, i) => at(1.15 * Math.cos(i * Math.PI / 7), 1.15 * Math.sin(i * Math.PI / 7))), Array(14).fill(n))
      for (const [x, z] of [[-3.1, -3.1], [3.1, 3.1], [0, 0]]) spot((u, v) => [x + u, halfY + .05, r + z - v], [0, 1, 0])
      for (const [y, z] of [[-3.1, 3.1], [3.1, -3.1]]) spot((u, v) => [halfX + .05, y + u, r + z + v], [1, 0, 0])
    } },
  ]
  if (name === 'Cork') return [
    { c: '#c9a06c', gloss: .25, make: take => peg(take, 0, 0, 0, top, halfX * .84, halfX, .9, 26) },
    { c: '#8a6238', gloss: .2, make: take => {
      for (let i = 0; i < 34; i++) {
        // The pits and streaks in the bark it was cut from.
        const a = i * 2.39996, q = halfX * .86 * Math.sqrt((i % 14 + .5) / 14), size = .35 + .5 * (i * .618 % 1)
        if (i < 14) peg(take, q * Math.cos(a), q * Math.sin(a), top, top + .03, size, size * .9, .01, 7)
        else {
          const z = top * (.08 + .8 * (i * .377 % 1)), wide = halfX * (.84 + .16 * z / top) + .04, turn = size * .13, n: Point = [Math.cos(a), Math.sin(a), 0]
          const at = (t: number, h: number): Point => [wide * Math.cos(a + t), wide * Math.sin(a + t), z + h]
          take([at(-turn, 0), at(0, -.4), at(turn, 0), at(0, .5)], [n, n, n, n])
        }
      }
    } },
  ]
  if (name === 'Toy brick') return [{ c, gloss: .82, make: take => {
    const high = top - 1.7
    block(take, [0, 0, high / 2], [halfX, halfY, high / 2], .22, 1)
    for (let i = 0; i < 4; i++) for (const y of [-.5, .5]) peg(take, (i - 1.5) * halfX / 2, y * halfY, high, top, halfX * .152, halfX * .152, .16, 18)
  } }]
  if (name === 'USB stick') return [
    { c: '#26282d', gloss: .6, make: take => block(take, [-3.5, 0, r], [halfX - 3.5, halfY, r], 1.1) },
    { c: '#c6cbd2', gloss: .85, metal: true, make: take => block(take, [halfX - 3.5, 0, r], [3.5, halfY - 1.2, r - .7], .2, 1) },
    { c: '#17181b', make: take => { for (const y of [-1.3, 1.3]) block(take, [halfX - 3.2, y, top - .72], [.7, .6, .06], .02, 1) } },
    { c: '#dfe3e8', make: take => block(take, [-4.5, 0, top], [5.4, halfY * .55, .05], .02, 1) },
    { c: '#6fb4e8', make: take => peg(take, -halfX + 2.6, 0, top, top + .1, .7, .7, .05, 12) },
  ]
  return [{ c: '#f5f3ee', gloss: .3, make: take => crumple(take, halfX, top, name.length) }]
}

/** How wide each key is, row by row, as on a real keyboard. */
export const keyRows = [Array(14).fill(1), [...Array(13).fill(1), 1.6], [1.6, ...Array(13).fill(1)], [1.9, ...Array(11).fill(1), 1.7], [2.3, ...Array(10).fill(1), 2.3], [1, 1, 1, 1.3, 5.6, 1.3, 1, 1, 1, 1]] as number[][]
const legends = [
  ['esc', ...Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)), '\u23fb'], [...'`1234567890-=', 'delete'], ['tab', ...'QWERTYUIOP[]\\'], ['caps', ...'ASDFGHJKL;\'', 'return'],
  ['shift', ...'ZXCVBNM,./', 'shift'], ['fn', 'ctrl', 'opt', 'cmd', '', 'cmd', 'opt', '\u25c0', '\u25b2', '\u25b6'],
]
const shifted: Record<string, string> = Object.fromEntries([...'`1234567890-=[]\\;\',./'].map((k, i) => [k, '~!@#$%^&*()_+{}|:"<>?'[i]]))

/** Where each key lies in a well this big: from the back left corner, x along and y towards the player. Up and down share
 *  one key's place, half each. */
export function keyPlaces(wide: number, deep: number) {
  return keyRows.flatMap((widths, j) => {
    const total = widths.reduce((a, b) => a + b), row = deep / (keyRows.length - .4)
    let x = 0
    return widths.flatMap((share, i) => {
      const key = { x, y: row * (j ? j - .4 : 0), wide: share / total * wide, deep: j ? row : row * .6, says: legends[j][i] }
      x += key.wide
      return key.says === '\u25b2' ? [{ ...key, deep: row / 2 + .3 }, { ...key, y: key.y + row / 2 - .3, deep: row / 2 + .3, says: '\u25bc' }] : [key]
    })
  })
}

const pictureOf = (device: GraphicsDevice, name: string, canvas: HTMLCanvasElement, repeats: boolean) => {
  const around = repeats ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE
  const texture = new Texture(device, { name, width: canvas.width, height: canvas.height, format: PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8, addressU: around, addressV: around })
  texture.setSource(canvas)
  return texture
}
const blank = (width: number, height: number) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  return { canvas, pen: canvas.getContext('2d')! }
}

/** The tops of the laptop's keys: letters on dark caps, a little lighter in the middle where fingers have been. */
export function keyPicture(device: GraphicsDevice, wide: number, deep: number, lettersOnly = false) {
  const { canvas, pen } = blank(1024, 512), sx = canvas.width / wide, sy = canvas.height / deep
  pen.fillStyle = lettersOnly ? '#000000' : '#121316'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  for (const key of keyPlaces(wide, deep)) {
    const [x, y, w, h] = [(key.x + .8) * sx, (key.y + .8) * sy, (key.wide - 1.6) * sx, (key.deep - 1.6) * sy]
    pen.fillStyle = lettersOnly ? '#000000' : '#2a2c31'
    pen.beginPath()
    pen.roundRect(x, y, w, h, 7)
    pen.fill()
    if (!lettersOnly) {
      const light = pen.createRadialGradient(x + w / 2, y + h * .55, 0, x + w / 2, y + h * .55, Math.max(w, h) * .6)
      light.addColorStop(0, 'rgba(255,255,255,.05)')
      light.addColorStop(1, 'rgba(255,255,255,0)')
      pen.fillStyle = light
      pen.fill()
      pen.strokeStyle = 'rgba(255,255,255,.10)'
      pen.lineWidth = 1.5
      pen.stroke()
    }
    pen.fillStyle = '#e4e7ec'
    pen.textBaseline = 'middle'
    const { says } = key, word = says.length > 1, over = shifted[says], arrow = '\u25b6\u25bc\u25c0\u25b2'.indexOf(says)
    if (says && arrow >= 0) {
      const size = (key.deep < deep / 8 ? .19 : .11) * h, turn = arrow * Math.PI / 2
      pen.beginPath()
      for (const [a, b] of [[1, 0], [-.75, -.95], [-.75, .95]]) pen.lineTo(x + w / 2 + (a * Math.cos(turn) - b * Math.sin(turn)) * size, y + h / 2 + (a * Math.sin(turn) + b * Math.cos(turn)) * size)
      pen.fill()
      continue
    }
    pen.font = `${word ? 500 : 400} ${word ? h * .27 : h * (key.deep < deep / 8 ? .5 : .42)}px "Helvetica Neue", Arial, sans-serif`
    pen.textAlign = word && key.x < 1 ? 'left' : word && key.x + key.wide > wide - 1 ? 'right' : 'center'
    const across = pen.textAlign === 'left' ? x + 7 : pen.textAlign === 'right' ? x + w - 7 : x + w / 2
    if (over) {
      pen.font = pen.font.replace(/[\d.]+px/, h * .33 + 'px')
      pen.fillText(over, across, y + h * .30)
      pen.fillText(says, across, y + h * .72)
    } else pen.fillText(says, across, y + h * (word && key.deep > deep / 8 ? .76 : .54))
  }
  return pictureOf(device, 'Laptop keys', canvas, false)
}

/** What the printer is printing: a page of notes. */
export function pagePicture(device: GraphicsDevice) {
  const { canvas, pen } = blank(512, 664)
  pen.fillStyle = '#ffffff'
  pen.fillRect(0, 0, 512, 664)
  const words = 'the lap time to beat is written on the lid of the box beside the lamp and the cat has been told twice to keep off the tape so mind the yarn on the second bend where the light comes in from the yard'.split(' ')
  let next = 0
  const lines = (x: number, y: number, wide: number, count: number) => {
    pen.font = '500 17px "Helvetica Neue", Arial, sans-serif'
    pen.fillStyle = '#33363c'
    for (let i = 0; i < count; i++) {
      let line = ''
      while (pen.measureText(line).width < wide * (i === count - 1 ? .5 : .88)) line += `${words[next++ % words.length]} `
      pen.fillText(line, x, y + i * 23, wide)
    }
  }
  pen.fillStyle = '#28567c'
  pen.fillRect(44, 40, 424, 40)
  pen.fillStyle = '#ffffff'
  pen.font = '700 23px "Helvetica Neue", Arial, sans-serif'
  pen.fillText('RACE NOTES', 58, 68)
  lines(44, 116, 424, 6)
  lines(44, 282, 200, 8)
  // The course, sketched.
  const { points } = office.track, xs = points.map(p => p[0]), ys = points.map(p => p[1]), left = Math.min(...xs), top = Math.min(...ys)
  const scale = Math.min(196 / (Math.max(...xs) - left), 168 / (Math.max(...ys) - top))
  for (const [colour, wide] of [['#28567c', 11], ['#ffffff', 5]] as const) {
    pen.strokeStyle = colour
    pen.lineWidth = wide
    pen.lineJoin = 'round'
    pen.beginPath()
    for (const [x, y] of points) pen.lineTo(270 + (x - left) * scale, 276 + (y - top) * scale)
    pen.closePath()
    pen.stroke()
  }
  pen.fillStyle = '#c4442f'
  pen.fillRect(270 + (points[0][0] - left) * scale - 4, 276 + (points[0][1] - top) * scale - 11, 8, 22)
  lines(44, 492, 424, 5)
  // The edge of the sheet, where the light catches it.
  pen.strokeStyle = 'rgba(96,100,108,.5)'
  pen.lineWidth = 3
  pen.strokeRect(1, 1, 510, 662)
  return pictureOf(device, 'Printed page', canvas, false)
}

/** The soft shade a sheet of paper throws on what it lies on: `edge` of its width is blur. */
export function sheetShade(device: GraphicsDevice, edge: number) {
  const { canvas, pen } = blank(128, 128), blur = 128 * edge
  for (let i = 0; i < 16; i++) {
    const inset = blur * i / 16
    pen.fillStyle = `rgba(0,0,0,${.02 + .004 * i})`
    pen.beginPath()
    pen.roundRect(inset, inset, 128 - 2 * inset, 128 - 2 * inset, blur - inset + 1)
    pen.fill()
  }
  return pictureOf(device, 'Page shade', canvas, false)
}

/** Parcel tape as it comes off the roll: brown, printed over and over, with the odd crease and bubble. */
export function parcelPicture(device: GraphicsDevice) {
  const { canvas, pen } = blank(512, 128)
  pen.fillStyle = '#b48547'
  pen.fillRect(0, 0, 512, 128)
  for (let i = 0; i < 90; i++) {
    const y = i * 61.8 % 128
    pen.fillStyle = `rgba(${i % 2 ? '255,226,170' : '92,56,18'},${.03 + .05 * (i * .37 % 1)})`
    pen.fillRect(0, y, 512, 1 + i % 3)
  }
  for (const [x, lean] of [[38, 9], [171, -6], [300, 5], [455, -10]]) {
    const crease = pen.createLinearGradient(x - 7, 0, x + 7, 0)
    crease.addColorStop(0, 'rgba(80,46,12,0)')
    crease.addColorStop(.45, 'rgba(80,46,12,.22)')
    crease.addColorStop(.55, 'rgba(255,235,190,.34)')
    crease.addColorStop(1, 'rgba(255,235,190,0)')
    pen.save()
    pen.transform(1, 0, lean / 64, 1, -lean, 0)
    pen.fillStyle = crease
    pen.fillRect(x - 7, 0, 14, 128)
    pen.restore()
  }
  pen.fillStyle = 'rgba(143,45,34,.92)'
  pen.font = '800 50px "Helvetica Neue", Arial, sans-serif'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.fillText('FRAGILE', 178, 67)
  pen.font = '600 21px "Helvetica Neue", Arial, sans-serif'
  pen.fillText('HANDLE WITH CARE', 410, 67, 170)
  for (const y of [22, 106]) pen.fillRect(0, y - 2, 512, 4)
  const edge = pen.createLinearGradient(0, 0, 0, 128)
  for (const [at, dark] of [[0, .30], [.05, 0], [.95, 0], [1, .30]]) edge.addColorStop(at, `rgba(60,34,8,${dark})`)
  pen.fillStyle = edge
  pen.fillRect(0, 0, 512, 128)
  return pictureOf(device, 'Parcel tape', canvas, true)
}
