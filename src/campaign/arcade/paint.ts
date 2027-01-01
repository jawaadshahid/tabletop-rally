// Draws what is on the Games Room's television while the campaign plays on it: the two games to pick from, and either of them being played.
// Everything that matters stays in the column down the middle (screen.ts), and the rest of the set gets scenery.
import { opening } from './arcade.ts'
import type { Shown } from './arcade.ts'
import { invaderRules, waves } from './invaders.ts'
import type { Invaders } from './invaders.ts'
import { patch, patches, racerRules, roadAt } from './racer.ts'
import type { Racer } from './racer.ts'
import { field, middle, picture } from './screen.ts'

type Pen = CanvasRenderingContext2D
const { wide, high } = picture, full = 2 * Math.PI
const block = (pen: Pen, colour: string, x: number, y: number, w: number, h: number) => { pen.fillStyle = colour; pen.fillRect(x, y, w, h) }
const type = (pen: Pen, text: string, x: number, y: number, size: number, colour: string) => { pen.font = `italic 900 ${size}px "Helvetica Neue", Arial, sans-serif`; pen.textAlign = 'center'; pen.fillStyle = '#0009'; pen.fillText(text, x + size * .06, y + size * .08); pen.fillStyle = colour; pen.fillText(text, x, y) }
function plate(pen: Pen, colour: string, x: number, y: number, w: number, h: number, r: number) { pen.fillStyle = colour; pen.beginPath(); pen.roundRect(x, y, w, h, r); pen.fill() }

// ---------------------------------------------------------------- Domino invaders
const specks = Array.from({ length: 90 }, (_, i) => ({ x: i * 197.3 % wide, y: i * 91.7 % high, near: .3 + i % 5 * .17 }))
/** A domino, standing: `turned` is how far over it is, in radians, about the corner it goes over. */
function domino(pen: Pen, x: number, y: number, turned: number, seen: number, look: { double: boolean; cracked: boolean; pips: number }, scale = 1) {
  const w = 18 * scale, h = 34 * scale, side = Math.sign(turned)
  pen.save()
  pen.globalAlpha = seen
  pen.translate(x + side * w / 2, y + h / 2)
  pen.rotate(turned)
  pen.translate(-side * w / 2, -h / 2)
  plate(pen, look.double ? '#a8720f' : '#8d86a8', -w / 2, -h / 2 + 2, w, h, 3)
  plate(pen, look.double ? '#ffc53d' : '#fbf6e9', -w / 2, -h / 2, w, h, 3)
  block(pen, look.double ? '#7a4d00' : '#2a2440', -w / 2 + 3, -.8, w - 6, 1.6)
  pen.fillStyle = look.double ? '#7a4d00' : '#2a2440'
  for (const [end, n] of [[-1, look.pips % 3 + 1], [1, (look.pips + 1) % 3 + 1]]) for (let i = 0; i < n; i++) {
    const [px, py] = n === 1 ? [0, 0] : n === 2 ? [[-1, -1], [1, 1]][i] : [[-1, -1], [0, 0], [1, 1]][i]
    pen.beginPath()
    pen.arc(px * 4.2 * scale, end * h / 4 + py * 4.2 * scale, 1.9 * scale, 0, full)
    pen.fill()
  }
  if (look.cracked) { pen.strokeStyle = '#5c3300'; pen.lineWidth = 2; pen.beginPath(); pen.moveTo(-w / 2, -6); pen.lineTo(-1, 1); pen.lineTo(-4, 6); pen.lineTo(w / 2, 11); pen.stroke() }
  pen.restore()
}
/** A car seen from above, nose up unless `down`. */
function above(pen: Pen, x: number, y: number, colour: string, stripe: string, down = false, size = 1) {
  pen.save()
  pen.translate(x, y)
  pen.scale(size, down ? -size : size)
  for (const side of [-1, 1]) for (const end of [-1, 1]) block(pen, '#15131f', side * 13 - 3, end * 10 - 5, 6, 10)
  plate(pen, colour, -12, -20, 24, 40, 6)
  block(pen, stripe, -3, -20, 6, 40)
  plate(pen, '#1c2740', -9, -8, 18, 17, 4)
  plate(pen, colour, -7, -3, 14, 9, 2)
  for (const side of [-1, 1]) block(pen, '#fff6c8', side * 8 - 2.5, -20, 5, 3)
  pen.restore()
}
function drawInvaders(pen: Pen, game: Invaders, time: number, ours: string) {
  const sky = pen.createLinearGradient(0, 0, 0, high)
  sky.addColorStop(0, '#120b2e'); sky.addColorStop(.7, '#2a1458'); sky.addColorStop(1, '#54206e')
  pen.fillStyle = sky
  pen.fillRect(0, 0, wide, high)
  for (const { x, y, near } of specks) block(pen, `rgba(255,255,255,${near * .7})`, x, (y + time * 26 * near) % high, 2, 2 + near * 2)
  // The edges of what can be played on.
  for (const side of [-1, 1]) { block(pen, '#ff4fa3', middle + side * (field + 3) - 1.5, 0, 3, high); block(pen, '#0a061c88', side < 0 ? 0 : middle + field + 5, 0, middle - field - 5, high) }
  block(pen, '#ff4fa366', middle - field, 466, field * 2, 3)
  const { car, domino: foe } = invaderRules
  for (const tile of game.tiles) {
    const { x, y } = game.tileAt(tile), look = { double: tile.double, cracked: tile.hits > 0, pips: tile.row * 3 + tile.col }
    if (tile.gone === undefined) { domino(pen, x, y, 0, 1, look); continue }
    // Over it goes, on to the next one, and then away.
    if (tile.gone < .55) domino(pen, x, y + 160 * Math.max(0, tile.gone - .16) ** 2, tile.way * Math.min(1.35, (tile.gone / .13) ** 1.6), Math.min(1, (.55 - tile.gone) / .3), look)
  }
  if (game.wave === waves.length - 1 && game.domino.hits < foe.hits) {
    // Lit from behind, or a black car would be lost against the sky.
    pen.fillStyle = '#ffc53d55'; pen.beginPath(); pen.arc(game.domino.x, foe.y, 31, 0, full); pen.fill()
    above(pen, game.domino.x + (game.domino.hurt ? 4 * Math.sin(time * 90) : 0), foe.y, game.domino.hurt ? '#ff5b4d' : '#23222b', '#ffc53d', true)
    for (let i = 0; i < foe.hits; i++) block(pen, i < foe.hits - game.domino.hits ? '#ffc53d' : '#ffffff30', middle - foe.hits * 9 + i * 18 + 2, 10, 14, 4)
  }
  for (const { x, y } of game.shots) { block(pen, '#fff6c8', x - 7, y - 9, 3, 16); block(pen, '#fff6c8', x + 4, y - 9, 3, 16) }
  for (const drop of game.drops) {
    if (drop.thrown) domino(pen, drop.x, drop.y, drop.spin * 9, 1, { double: false, cracked: false, pips: 2 }, .9)
    else { pen.fillStyle = '#ff5b6e'; pen.beginPath(); pen.arc(drop.x, drop.y, 5.5, 0, full); pen.fill(); block(pen, '#ff5b6e55', drop.x - 2, drop.y - 18, 4, 14) }
  }
  if (game.lives > 0 ? !game.safe || Math.floor(time * 12) % 2 : false) {
    if (game.quick) { pen.fillStyle = '#ffe98a44'; pen.beginPath(); pen.arc(game.x, car.y, 30, 0, full); pen.fill() }
    above(pen, game.x, car.y, ours, '#ffffff')
  }
  const { chain } = game
  if (chain.count > 2 && chain.age < .8) { pen.globalAlpha = Math.min(1, (.8 - chain.age) * 3); type(pen, '×' + chain.count, Math.max(middle - field + 30, Math.min(middle + field - 30, chain.x)), chain.y - 22 - chain.age * 30, 20 + chain.count * 2, '#ffe14d'); pen.globalAlpha = 1 }
}

// ---------------------------------------------------------------- the racer
const looks = [
  { sky: ['#23245c', '#b3487f', '#ffb066'], sun: '#ffe08a', hills: '#3b2a5e', grass: ['#2f8f5b', '#287d50'], road: ['#494b57', '#444652'], post: 'palm' },
  { sky: ['#0b1030', '#1d2a63', '#5a4a9c'], sun: '#dfe8ff', hills: '#141a3c', grass: ['#1f3550', '#1a2d46'], road: ['#33364a', '#2e3144'], post: 'tower' },
  { sky: ['#16062c', '#5c1370', '#ff4fa3'], sun: '#ff9a3d', hills: '#2a0b45', grass: ['#2b0f4d', '#230a40'], road: ['#2a2342', '#251e3b'], post: 'sign' },
] as const
const paints = ['#3fa7d6', '#e8635a', '#8fd14f', '#f4efe4']
/** A car seen from behind, `size` 1 being as wide as 100 points. */
function behind(pen: Pen, x: number, y: number, size: number, colour: string, stripe?: string, lean = 0) {
  pen.save()
  pen.translate(x, y)
  pen.scale(size, size)
  pen.fillStyle = '#0006'; pen.beginPath(); pen.ellipse(0, 0, 58, 8, 0, 0, full); pen.fill()
  for (const side of [-1, 1]) block(pen, '#17181d', side * 38 - 11, -20, 22, 20)
  pen.transform(1, 0, -lean * .1, 1, 0, 0)
  plate(pen, colour, -50, -42, 100, 30, 9)
  plate(pen, colour, -35, -66, 70, 32, 10)
  plate(pen, '#1e2b45', -28, -61, 56, 19, 6)
  if (stripe) { block(pen, stripe, -7, -66, 14, 6); block(pen, stripe, -7, -42, 14, 28) }
  for (const side of [-1, 1]) plate(pen, '#ff3d3d', side * 38 - 9, -36, 18, 9, 3)
  block(pen, '#17181d', -46, -16, 92, 6)
  pen.restore()
}
const eyes = { high: 3.7, back: 7, deep: .84, half: 5.6 }, sight = 60
function drawRacer(pen: Pen, game: Racer, time: number, ours: string) {
  const share = Math.min(1, game.z / racerRules.length), look = looks[Math.min(2, Math.floor(share * 3))], horizon = 176
  const sky = pen.createLinearGradient(0, 0, 0, horizon + 20), at = game.z - eyes.back, bend = roadAt(game.z).bend
  look.sky.forEach((colour, i) => sky.addColorStop([0, .55, 1][i], colour))
  pen.fillStyle = sky
  pen.fillRect(0, 0, wide, high)
  // How far round the road has come, for what is a long way off.
  let round = 0
  for (let i = 0; i < at / patch; i++) round += patches[i].bend
  pen.fillStyle = look.sun
  pen.beginPath(); pen.arc(middle + 60 - round * .5 % 500, horizon - 34, 38, 0, full); pen.fill()
  for (let k = -2; k < 26; k++) { const x = ((k * 46 - round * 1.1) % 1200 + 1200) % 1200 - 120, tall = 16 + (k * k * 7 + 5) % 34; block(pen, look.hills, x, horizon - tall, 48, tall + 40) }

  // The road from near to far, each patch hiding whatever is behind and below it.
  const first = Math.floor(at / patch), eye = eyes.high + (roadAt(game.z).high + (roadAt(game.z + patch).high - roadAt(game.z).high) * (game.z % patch / patch))
  const spots: { z: number; x: number; y: number; s: number; clip: number }[] = []
  let drift = 0, across = 0, low = high
  const point = (z: number, off: number, up: number) => { const far = Math.max(.6, z - at), s = eyes.deep * high / far; return { x: middle + (off - game.x * eyes.half * .8) * s, y: horizon + 26 + (eye - up) * s, s } }
  for (let i = 0; i < sight; i++) {
    const n = Math.min(patches.length - 2, first + i), here = patches[Math.max(0, n)], beyond = patches[Math.max(0, n + 1)], from = point(n * patch, across, here.high)
    spots.push({ z: n * patch, x: from.x, y: from.y, s: from.s, clip: low })
    drift += here.bend * .115 * (i ? 1 : 1 - (at % patch) / patch)
    across += drift
    const to = point((n + 1) * patch, across, beyond.high)
    if (to.y >= low || to.y >= from.y) continue
    const odd = Math.floor(n / 2) & 1, bottom = Math.min(low, from.y), last = (n + 1) * patch
    const strip = (colour: string, a: number, b: number) => { pen.fillStyle = colour; pen.beginPath(); pen.moveTo(from.x + a * from.s, from.y + .5); pen.lineTo(from.x + b * from.s, from.y + .5); pen.lineTo(to.x + b * to.s, to.y - .6); pen.lineTo(to.x + a * to.s, to.y - .6); pen.fill() }
    block(pen, look.grass[odd], 0, to.y - .6, wide, bottom - to.y + .6)
    strip(odd ? '#e8e4d8' : '#d23f36', -eyes.half * 1.12, eyes.half * 1.12)
    strip(look.road[odd], -eyes.half, eyes.half)
    if (last > racerRules.length && n * patch <= racerRules.length) strip('#ffffff', -eyes.half, eyes.half)
    else if (odd) for (const line of [-1 / 3, 1 / 3]) strip('#f1e9cf', eyes.half * line - .09, eyes.half * line + .09)
    low = to.y
  }
  /** Where something on the road is in the picture. */
  const find = (z: number, x: number) => {
    const i = (z - spots[0].z) / patch, k = Math.floor(i), a = spots[k], b = spots[k + 1]
    if (!a || !b || z - at < 2) return
    const part = i - k, near = Math.max(.6, z - at), s = eyes.deep * high / near, mix = (from: number, to: number) => from + (to - from) * part
    // Along the ground, evenly by the road and not by the picture.
    const off = mix((a.x - middle) / a.s, (b.x - middle) / b.s), up = mix((a.y - horizon - 26) / a.s, (b.y - horizon - 26) / b.s)
    return { x: middle + (off + x * eyes.half) * s, y: horizon + 26 + up * s, s, clip: a.clip }
  }
  const things: { z: number; draw(): void }[] = []
  const put = (z: number, x: number, paint: (x: number, y: number, s: number) => void) => {
    if (z < at + 2 || z > at + (sight - 3) * patch) return
    things.push({ z, draw() {
      const spot = find(z, x)
      if (!spot || spot.y - spot.s * 5 > spot.clip) return
      pen.save(); pen.beginPath(); pen.rect(0, 0, wide, spot.clip + 1); pen.clip()
      paint(spot.x, spot.y, spot.s)
      pen.restore()
    } })
  }
  for (let n = Math.floor(at / 24); n < at / 24 + sight * patch / 24; n++) for (const side of [-1, 1]) if ((n * 7 + side) % 3) put(n * 24 + (side > 0 ? 9 : 0), side * (1.45 + n * 13 % 5 * .12), (x, y, s) => {
    if (look.post === 'palm') { block(pen, '#7a5230', x - .18 * s, y - 5 * s, .36 * s, 5 * s); pen.fillStyle = '#1f7a4a'; for (const a of [-1.1, -.45, .3, 1]) { pen.beginPath(); pen.ellipse(x + Math.sin(a) * 1.3 * s, y - 5 * s + Math.abs(a) * .5 * s, 1.5 * s, .34 * s, a * .7, 0, full); pen.fill() } }
    else if (look.post === 'tower') { const tall = 6 + n * 5 % 6; block(pen, '#0e1430', x - 1.9 * s + side * 2 * s, y - tall * s, 3.8 * s, tall * s); for (let k = 0; k < 8; k++) block(pen, k * 3 % 5 ? '#ffd76a' : '#0e1430', x + side * 2 * s + (k % 2 ? .5 : -1.1) * s, y - tall * s + (.7 + Math.floor(k / 2) * 1.2) * s, .6 * s, .6 * s) }
    else { block(pen, '#8d7bd6', x - .08 * s, y - 3 * s, .16 * s, 3 * s); plate(pen, n % 2 ? '#35e6ff' : '#ffe14d', x - 1.5 * s, y - 4.4 * s, 3 * s, 1.6 * s, .2 * s); pen.fillStyle = '#16062c'; for (const way of [0, 1]) { pen.beginPath(); pen.moveTo(x + side * -(.9 - way * .9) * s, y - 4.1 * s); pen.lineTo(x + side * -(.2 - way * .9) * s, y - 3.6 * s); pen.lineTo(x + side * -(.9 - way * .9) * s, y - 3.1 * s); pen.fill() } }
  })
  const { rows } = racerRules
  for (const row of game.rows) put(row.z, 0, (x, y, s) => {
    for (let i = 0; i < rows.tiles; i++) {
      if (i >= row.gap && i < row.gap + rows.gap) continue
      // They go over one after another from the one that was hit.
      const since = row.hit === undefined ? -1 : row.hit - Math.abs(i - row.from) * .06, way = Math.sign(i - row.from) || 1
      domino(pen, x + (i / (rows.tiles - 1) * 2 - 1) * eyes.half * s, y - .75 * s, since > 0 ? way * Math.min(1.45, since * 9) : 0, 1, { double: false, cracked: false, pips: i }, s * .044)
    }
  })
  for (const other of game.others) put(other.z, other.x, (x, y, s) => behind(pen, x, y, s * .02, paints[other.colour]))
  put(game.domino.z, game.domino.x, (x, y, s) => { behind(pen, x, y, s * .021, '#23222b', '#ffc53d'); if (game.domino.z - game.z > 30) { pen.fillStyle = '#ffc53d'; const size = Math.max(5, s * .5), top = y - s * 1.5 - size * 1.8 - 2 * Math.sin(time * 6); pen.beginPath(); pen.moveTo(x - size, top); pen.lineTo(x + size, top); pen.lineTo(x, top + size * 1.3); pen.fill() } })
  put(racerRules.length, 0, (x, y, s) => { for (const side of [-1, 1]) block(pen, '#f4efe4', x + side * eyes.half * 1.15 * s - .15 * s, y - 5.2 * s, .3 * s, 5.2 * s); for (let k = 0; k < 24; k++) block(pen, k % 2 ? '#17181d' : '#ffffff', x + (k % 12 / 6 - 1) * eyes.half * 1.15 * s, y - (k < 12 ? 5.2 : 4.6) * s, eyes.half * 1.15 / 6 * s + 1, .6 * s) })
  // Ours goes in with the rest, for whatever is alongside or behind.
  const own = () => {
    if (game.safe && Math.floor(time * 14) % 2) return
    const spot = find(game.z, game.x), jolt = game.grass && game.v > 8 ? 2.5 * Math.sin(time * 70) : Math.sin(time * 40) * game.v * .008
    if (!spot) return
    if (game.towed > .1) { pen.strokeStyle = `rgba(255,255,255,${.5 * game.towed})`; pen.lineWidth = 2; for (let k = 0; k < 8; k++) { const side = k % 2 ? 1 : -1, x = spot.x + side * (62 + k * 11), y = spot.y - 20 - (k * 37 + time * 300) % 120; pen.beginPath(); pen.moveTo(x, y); pen.lineTo(x + side * 10, y + 26); pen.stroke() } }
    behind(pen, spot.x, spot.y + jolt, spot.s * .021, ours, '#ffffff', game.turn)
  }
  things.push({ z: game.z, draw: own })
  for (const thing of things.sort((a, b) => b.z - a.z)) thing.draw()

  // How far there is to go, with both of them on it.
  const from = middle - 120, long = 240
  plate(pen, '#0008', from - 8, 34, long + 16, 10, 5)
  for (const [z, colour, size] of [[game.domino.z, '#ffc53d', 7], [game.z, ours, 8]] as const) { pen.fillStyle = '#fff'; pen.beginPath(); pen.arc(from + long * Math.min(1, z / racerRules.length), 39, size + 1.5, 0, full); pen.fill(); pen.fillStyle = colour; pen.beginPath(); pen.arc(from + long * Math.min(1, z / racerRules.length), 39, size, 0, full); pen.fill() }
  // Which way a hard bend is about to go.
  const soon = roadAt(game.z + game.v * 1.5).bend
  if (Math.abs(soon) > 1.8 && Math.abs(bend) < 1.5 && Math.floor(time * 5) % 2) type(pen, soon > 0 ? '»»' : '««', middle, 120, 54, '#ffe14d')
}

// ---------------------------------------------------------------- picking one, and before and after
let samples: { invaders: Invaders; racer: Racer } | undefined, sampled = 0
function drawPick(pen: Pen, { leans, time }: Shown, ours: string, make: () => NonNullable<typeof samples>) {
  // Both of them play themselves on their halves of the screen.
  samples ??= make()
  let steps = Math.min(8, Math.max(0, Math.round((time - sampled) * 120)))
  if (time < sampled) { samples = make(); steps = 0 }
  sampled = time
  for (; steps > 0; steps--) for (const game of [samples.invaders, samples.racer]) { const { steer, gas, brake } = game.pilot() as { steer: number; gas?: boolean; brake?: boolean }; if (game.over) { samples = make(); break } game.step(steer, !!gas, !!brake); game.events.length = 0 }
  const line = middle - leans * 60
  for (const side of [-1, 1]) {
    pen.save()
    pen.beginPath()
    if (side < 0) pen.rect(0, 0, line, high); else pen.rect(line, 0, wide - line, high)
    pen.clip()
    pen.translate(side * 92, 0)
    if (side < 0) { pen.translate(middle * .5, high * .24); pen.scale(.5, .5); drawInvaders(pen, samples.invaders, time, ours) }
    else { pen.translate(middle * .42, high * .2); pen.scale(.58, .58); drawRacer(pen, samples.racer, time, ours) }
    pen.restore()
    // Round each, so that it reads as a card.
    const x = middle + side * 92, chosen = Math.max(0, side * leans)
    const shade = pen.createLinearGradient(0, 0, 0, high)
    shade.addColorStop(0, side < 0 ? '#1b0f40' : '#23245c'); shade.addColorStop(1, side < 0 ? '#54206e' : '#b3487f')
    pen.fillStyle = shade
    pen.beginPath()
    if (side < 0) pen.rect(0, 0, line, high); else pen.rect(line, 0, wide - line, high)
    pen.roundRect(x - 82, 112, 164, 240, 12)
    pen.fill('evenodd')
    pen.strokeStyle = chosen ? '#ffe14d' : '#ffffff90'
    pen.lineWidth = 3 + chosen * 5
    pen.beginPath(); pen.roundRect(x - 82, 112, 164, 240, 12); pen.stroke()
    type(pen, side < 0 ? 'INVADERS' : 'RACER', x, 92, side < 0 ? 27 : 30, '#fff8eb')
    // Steer to it.
    const push = 6 * Math.sin(time * 6) * side, tip = x + side * (26 + push)
    pen.fillStyle = chosen ? '#ffe14d' : '#fff8eb'
    pen.beginPath(); pen.moveTo(tip, 400); pen.lineTo(tip - side * 34, 378); pen.lineTo(tip - side * 34, 422); pen.fill()
    if (chosen) { block(pen, '#ffffff40', x - 60, 440, 120, 8); block(pen, '#ffe14d', x - 60, 440, 120 * chosen, 8) }
  }
  block(pen, '#fff8eb', line - 2, 0, 4, high)
}

/** Our car and Domino's, `apart` from the middle `x`, with a score under each or nothing yet. */
function versus(pen: Pen, ours: string, x: number, y: number, size: number, apart: number, score?: Shown['score']) {
  above(pen, x - apart, y, ours, '#ffffff', false, size)
  pen.fillStyle = '#ffc53d55'; pen.beginPath(); pen.arc(x + apart, y, 27 * size, 0, full); pen.fill()
  above(pen, x + apart, y, '#23222b', '#ffc53d', false, size)
  if (!score) return type(pen, 'VS', x, y + 12, 32, '#fff8eb')
  type(pen, String(score.mine), x - apart, y + 150, 96, '#ffe14d')
  type(pen, String(score.theirs), x + apart, y + 150, 96, '#ffe14d')
  type(pen, '–', x, y + 138, 60, '#fff8eb')
}
function dusk(pen: Pen, time: number) {
  const sky = pen.createLinearGradient(0, 0, 0, high)
  sky.addColorStop(0, '#1b0f40'); sky.addColorStop(.7, '#54206e'); sky.addColorStop(1, '#b3487f')
  pen.fillStyle = sky
  pen.fillRect(0, 0, wide, high)
  for (const { x, y, near } of specks) block(pen, `rgba(255,255,255,${near * .6})`, x, (y + time * 20 * near) % high, 2, 2 + near * 2)
}
/** The set comes on: a line, the whole screen, the name of the game, and then it waits for somebody to press start. It is all over to the left,
 *  above the car, or a phone held upright would not see the car and the name together. */
const overCar = 292
function drawOpening(pen: Pen, { since, time }: Shown, ours: string) {
  const on = since - opening.on, pressed = since - opening.press
  block(pen, '#07060c', 0, 0, wide, high)
  if (on < 0) return
  const open = Math.min(1, on / .28) ** 2 * high
  pen.beginPath(); pen.rect(0, (high - open) / 2, wide, Math.max(3, open)); pen.clip()
  dusk(pen, time)
  const size = 84 * Math.min(1, .6 + Math.max(0, on - .25) * 1.6)
  type(pen, 'GAME', overCar, 118, size, '#ffe14d')
  type(pen, 'ON', overCar, 196, size, '#ffe14d')
  versus(pen, ours, overCar, 282, 1.6, 78)
  if (pressed > 0 ? Math.floor(pressed * 16) % 2 === 0 : on > .7 && on % .7 < .45) type(pen, 'PRESS START', overCar, 404, 34, '#fff8eb')
  if (on < .4) block(pen, `rgba(255,255,255,${.8 * (1 - on / .4)})`, 0, 0, wide, high)
}

/** `ours` is the driver's own colour, and `make` two games to show on the cards. */
export function paintScreen(pen: Pen, shown: Shown, ours: string, make: () => NonNullable<typeof samples>) {
  pen.save()
  const { stage, since, time, game } = shown
  if (stage === 'opening') drawOpening(pen, shown, ours)
  else if (stage === 'score') { dusk(pen, time); versus(pen, ours, middle, 150, 2.1, 92, shown.score) }
  else if (!game) drawPick(pen, shown, ours, make)
  else {
    if (game.kind === 'invaders') drawInvaders(pen, game, time, ours)
    else drawRacer(pen, game, time, ours)
    if (stage === 'ready') type(pen, 'READY', middle, 262, 62 + 10 * Math.max(0, 1 - since * 4), '#ffe14d')
    if (stage === 'play' && since < .6) { pen.globalAlpha = 1 - since / .6; type(pen, 'GO!', middle, 262, 74 + since * 60, '#ffe14d'); pen.globalAlpha = 1 }
    if (stage === 'over') {
      block(pen, `rgba(10,6,28,${Math.min(.62, since * 1.6)})`, 0, 0, wide, high)
      type(pen, game.over === 'won' ? 'YOU WIN' : 'GAME OVER', middle, 256, (game.over === 'won' ? 70 : 54) * Math.min(1, .5 + since * 2.5), game.over === 'won' ? '#ffe14d' : '#ff6b7d')
    }
  }
  // The lines of the set itself.
  pen.fillStyle = '#00000018'
  for (let y = 0; y < high; y += 4) pen.fillRect(0, y, wide, 1.5)
  pen.restore()
}
