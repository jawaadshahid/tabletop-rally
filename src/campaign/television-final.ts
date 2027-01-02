// Last summer's final, as the Games Room's television shows it once the black has landed on the remote (won-scene.ts): a small car with a
// blank door, stalled, and the red number 9 pushing it out of the mower's way. And then what nobody has told: a gold car, number 1, drives past them both and on over the
// line, and the camera goes with it. Drawn on the same canvas as the games on that set, and all that
// matters is in the column down the middle of it, which is what a phone held upright shows (arcade/screen.ts).
import { middle, picture } from './arcade/screen.ts'

type Pen = CanvasRenderingContext2D
const { wide, high } = picture, ground = 372, full = 2 * Math.PI
/** s since the set came on: when Nine gets to the small car, when he lets go of it, when the mower has got to him, when the gold
 *  car is level with him, and when the tape runs out. From just after that the gold car has the middle of the picture. */
export const final = { meets: 1.65, shoves: 3.25, caught: 3.7, passes: 4.3, ends: 6.3 }
/** How fast the gold car goes, across the picture a second: it never slows. And where the finish line is, from where the picture starts. */
const flat = 740, line = -560
const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const block = (pen: Pen, colour: string, x: number, y: number, w: number, h: number) => { pen.fillStyle = colour; pen.fillRect(x, y, w, h) }
const disc = (pen: Pen, colour: string, x: number, y: number, r: number) => { pen.fillStyle = colour; pen.beginPath(); pen.arc(x, y, r, 0, full); pen.fill() }

/** Where each of them is across the picture, and how far the camera has gone along with them: `gone` with the push, and `after` with the gold car. */
export function finalAt(time: number) {
  const { meets, shoves, caught, passes } = final, push = clamp((time - meets) / (shoves - meets)), away = clamp((time - shoves) / .5)
  const small = middle - 78 - 22 * smooth(push) - 330 * away * away - 6 * Math.max(0, 1 - Math.abs(time - meets - .06) / .1)
  const nine = time < meets ? mix(middle + 420, middle + 50, smooth(time / meets) ** 1.4) : middle + 50 - 22 * smooth(push)
  // The camera starts after it a little late, and then keeps it in the middle of the picture.
  const ace = middle + 28 - flat * (time - passes), ahead = Math.max(0, middle + 120 - ace), after = ahead * ahead / (ahead + 120)
  return { small: small + after, nine: nine + after, ace: ace + after, line: line + after, after, mower: after + mix(middle + 190, middle + 62, smooth(time / shoves)) - 150 * smooth((time - shoves) / (caught - shoves)), gone: 210 * Math.max(0, Math.min(time, shoves + .3) - meets) }
}

/** A car from the side, facing left, `long` across. Its door is a white disc, with a number on it or without. */
function car(pen: Pen, x: number, long: number, colour: string, turned: number, number = '', shake = 0) {
  const s = long / 100
  pen.save()
  pen.translate(x, ground + shake)
  pen.fillStyle = '#0b1a0c55'; pen.beginPath(); pen.ellipse(0, 3, 54 * s, 7 * s, 0, 0, full); pen.fill()
  pen.scale(s, s)
  pen.lineWidth = 3.4
  pen.lineJoin = 'round'
  pen.strokeStyle = '#14181f'
  pen.fillStyle = colour
  pen.beginPath(); pen.moveTo(-50, -12); pen.quadraticCurveTo(-50, -29, -36, -31); pen.lineTo(-22, -33); pen.lineTo(-8, -51); pen.quadraticCurveTo(8, -56, 24, -50); pen.lineTo(36, -34); pen.quadraticCurveTo(50, -33, 50, -22); pen.lineTo(50, -12); pen.closePath(); pen.fill(); pen.stroke()
  pen.fillStyle = '#cfe7f2'; pen.beginPath(); pen.moveTo(-15, -34); pen.lineTo(-5, -46); pen.lineTo(3, -48); pen.lineTo(3, -34); pen.closePath(); pen.moveTo(8, -34); pen.lineTo(8, -48); pen.lineTo(21, -45); pen.lineTo(28, -34); pen.closePath(); pen.fill()
  for (const wheel of [-29, 29]) {
    disc(pen, '#14181f', wheel, -11, 12)
    disc(pen, '#c9ced6', wheel, -11, 5.5)
    pen.strokeStyle = '#14181f'; pen.lineWidth = 2; pen.beginPath(); pen.moveTo(wheel - 5 * Math.cos(turned), -11 - 5 * Math.sin(turned)); pen.lineTo(wheel + 5 * Math.cos(turned), -11 + 5 * Math.sin(turned)); pen.stroke()
  }
  pen.lineWidth = 2.4
  disc(pen, '#fffdf5', 2, -22, 14.5)
  pen.stroke()
  if (number) { pen.fillStyle = '#14181f'; pen.font = '900 25px "Helvetica Neue", Arial, sans-serif'; pen.textAlign = 'center'; pen.fillText(number, 2, -13) }
  pen.restore()
}

/** The mower, coming from the right: three times as high as a car, with the blade going round under its front. */
function mower(pen: Pen, x: number, time: number) {
  const shake = 2.5 * Math.sin(time * 61)
  pen.save()
  // On the far side of the two of them, until it is upon him.
  pen.translate(x, ground - 20 + shake)
  pen.fillStyle = '#0b1a0c66'; pen.beginPath(); pen.ellipse(150, 6 - shake, 190, 13, 0, 0, full); pen.fill()
  pen.lineWidth = 5
  pen.lineJoin = 'round'
  pen.strokeStyle = '#14181f'
  pen.beginPath(); pen.moveTo(250, -120); pen.lineTo(420, -330); pen.lineWidth = 15; pen.stroke()
  pen.lineWidth = 5
  for (const [colour, a, b, w, h] of [['#c9ced6', 92, -226, 110, 84], ['#2b3038', 74, -248, 146, 34]] as const) { pen.fillStyle = colour; pen.beginPath(); pen.roundRect(a, b, w, h, 12); pen.fill(); pen.stroke() }
  for (let i = 0; i < 4; i++) block(pen, '#2b3038', 106 + i * 24, -198, 10, 42)
  pen.fillStyle = '#2f9e44'; pen.beginPath(); pen.moveTo(0, -46); pen.quadraticCurveTo(4, -132, 62, -144); pen.lineTo(262, -144); pen.quadraticCurveTo(300, -140, 300, -46); pen.closePath(); pen.fill(); pen.stroke()
  block(pen, '#7ccf7f', 58, -130, 190, 9)
  // The dark under it, and the blade.
  block(pen, '#14181f', 4, -48, 292, 16)
  const turn = Math.cos(time * 34)
  block(pen, '#e9edf1', 104 - 104 * Math.abs(turn), -33, 208 * Math.abs(turn), 9)
  for (const [wheel, r] of [[52, 42], [252, 50]]) { disc(pen, '#14181f', wheel, -r, r); disc(pen, '#8d949e', wheel, -r, r * .48); disc(pen, '#14181f', wheel + r * .3 * Math.cos(-time * 9), -r + r * .3 * Math.sin(-time * 9), 5) }
  // What it throws up in front.
  for (let i = 0; i < 16; i++) { const age = (time * 2.3 + i * .37) % 1; block(pen, i % 3 ? '#8fd05f' : '#4d9a3c', -8 - age * (50 + i * 7 % 60), -18 - 120 * age * (1 - age) * (1 + i % 4 * .4), 7, 4) }
  pen.restore()
}

/** The finish line, which nobody has crossed yet: two posts, and the chequers between them and on the grass. */
function finish(pen: Pen, x: number) {
  const chequers = (left: number, top: number, across: number, down: number, size: number) => { for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) block(pen, (i + j) % 2 ? '#14181f' : '#fffdf5', left + i * size, top + j * size, size, size) }
  chequers(x - 16, 300, 2, 9, 18)
  for (const post of [-76, 70]) block(pen, '#f4efe2', x + post, 130, 9, 172)
  chequers(x - 80, 112, 10, 3, 16)
}

/** `time` is s since it came on, less than nothing before, and `ours` the player's own colour. */
export function paintFinal(pen: Pen, time: number, ours: string) {
  pen.save()
  block(pen, '#07090d', 0, 0, wide, high)
  if (time < 0) {
    // Off: a little of the room in the glass.
    const shine = pen.createLinearGradient(0, 0, wide, high)
    shine.addColorStop(.2, '#ffffff00'); shine.addColorStop(.42, '#ffffff12'); shine.addColorStop(.5, '#ffffff00')
    pen.fillStyle = shine
    pen.fillRect(0, 0, wide, high)
    return pen.restore()
  }
  // It opens from a bright line.
  const open = smooth(time / .28)
  pen.beginPath(); pen.rect(0, high / 2 * (1 - open) - 2, wide, high * open + 4); pen.clip()
  const now = finalAt(time), { ends, meets, caught } = final, by = now.gone + now.after
  const sky = pen.createLinearGradient(0, 0, 0, 230)
  sky.addColorStop(0, '#7fbfe0'); sky.addColorStop(1, '#dff0ee')
  pen.fillStyle = sky
  pen.fillRect(0, 0, wide, 240)
  // The long grass behind, and the lawn in stripes. Both go by as the camera follows the push.
  for (const [far, top, tall, colour, step] of [[.35, 168, 62, '#3b7d38', 17], [.55, 196, 52, '#4f9a44', 13]] as const) {
    block(pen, colour, 0, top + tall, wide, 70)
    pen.fillStyle = colour
    pen.beginPath()
    const shift = by * far % step
    for (let x = -step * 2; x < wide + step; x += step) { const n = Math.round((x + shift - by * far) / step), lean = 5 * Math.sin(n * 2.1 + time * 2), up = tall * (.55 + .45 * Math.abs(Math.sin(n * 1.7))); pen.moveTo(x + shift - step * .6, top + tall + 2); pen.lineTo(x + shift + lean, top + tall - up); pen.lineTo(x + shift + step * .6, top + tall + 2) }
    pen.fill()
  }
  block(pen, '#63b152', 0, 284, wide, high)
  const stripe = 150, at = by % (stripe * 2)
  for (let x = -stripe * 4; x < wide + stripe * 2; x += stripe * 2) { pen.fillStyle = '#58a248'; pen.beginPath(); pen.moveTo(x + at + 90, 284); pen.lineTo(x + at + 90 + stripe * .8, 284); pen.lineTo(x + at + stripe, high); pen.lineTo(x + at - 20, high); pen.fill() }
  if (now.line > -160) finish(pen, now.line)
  if (now.mower < wide + 40) mower(pen, now.mower, time)
  const turned = -now.gone / 14
  // Stalled: a thread of smoke from under the bonnet.
  for (let i = 0; i < 4; i++) { const age = (time * .8 + i / 4) % 1; disc(pen, `rgba(70,76,84,${.42 * (1 - age)})`, now.small - 26 + age * 22 + 6 * Math.sin(time * 3 + i * 2), ground - 40 - age * 74, 7 + 13 * age) }
  car(pen, now.small, 120, ours, turned)
  car(pen, now.nine, 134, '#c8202a', time < meets ? -time * 16 : turned, '9', time > meets ? 1.3 * Math.sin(time * 53) : 0)
  // Grass off his tyres as he pushes.
  if (time > meets && time < caught + .2) for (let i = 0; i < 9; i++) { const age = (time * 2.9 + i * .29) % 1; block(pen, '#3f8a35', now.nine + 58 + age * 58, ground - 6 - 42 * age * (1 - age) * (1 + i % 3 * .5), 6, 4) }
  // Ace, nearer than they are, and larger: flat out, with the lawn flying up behind.
  if (now.ace < wide + 120) {
    pen.save()
    pen.translate(0, 34)
    for (let i = 0; i < 22; i++) { const age = (time * 3.1 + i * .29) % 1; block(pen, i % 2 ? '#3f8a35' : '#8fd05f', now.ace + 74 + age * (90 + i * 23 % 110), ground - 8 - (60 + i * 13 % 50) * age * (1 - age) * 2, 8, 5) }
    for (let i = 0; i < 5; i++) block(pen, '#ffffff66', now.ace + 92 + i * 17 % 40, ground - 20 - i * 11, 70 + i * 31 % 60, 3)
    car(pen, now.ace, 176, '#e0a326', -time * 24, '1', 1.6 * Math.sin(time * 47))
    pen.restore()
  }
  // It plays: a tape, with its lines, a bar that rolls down it, and snow at the end.
  disc(pen, '#00000066', middle - 146, 42, 20)
  pen.fillStyle = '#fff'; pen.beginPath(); pen.moveTo(middle - 152, 31); pen.lineTo(middle - 152, 53); pen.lineTo(middle - 134, 42); pen.fill()
  block(pen, '#ffffff14', 0, time * 130 % (high + 80) - 80, wide, 46)
  const snow = smooth((time - ends) / .2)
  if (snow) for (let y = 0; y < high; y += 8) for (let x = 0; x < wide; x += 16) { const n = Math.sin(x * 12.9 + y * 78.2 + Math.floor(time * 24) * 37.7) * 43758.5, v = n - Math.floor(n); if (v < .35 + .65 * snow) { const grey = Math.round(40 + 190 * (v * 7.3 % 1)); block(pen, `rgba(${grey},${grey},${grey + 8},${snow})`, x, y, 16, 8) } }
  pen.fillStyle = '#00000018'
  for (let y = 0; y < high; y += 4) pen.fillRect(0, y, wide, 1.5)
  if (open < 1) block(pen, `rgba(255,255,255,${.85 * (1 - open)})`, 0, 0, wide, high)
  pen.restore()
}
