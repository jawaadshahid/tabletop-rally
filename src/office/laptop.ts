// The laptop on the start line: cars drive across its keyboard. Its screen shows somebody's work, left open: that is painted
// once, when the page opens, and nothing in it moves or tells the time. As a car crosses the line a message comes up over it
// for a few seconds: GO!, or the lap just driven. art/office/build-office.mjs places the laptop.
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { Application } from 'playcanvas'
import { office } from './office-course.ts'

/** A lit screen that shows a canvas. Its corners go round from the bottom left, in the engine's own space. */
export function litPicture(app: Application, name: string, canvas: HTMLCanvasElement, corners: number[][], facing: number[]) {
  const texture = new Texture(app.graphicsDevice, { width: canvas.width, height: canvas.height, format: PIXELFORMAT_RGBA8, mipmaps: true, anisotropy: 4, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  const material = new StandardMaterial()
  material.useLighting = material.useSkybox = false
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveMap = texture
  material.cull = CULLFACE_NONE
  material.update()
  const mesh = new Mesh(app.graphicsDevice)
  mesh.setPositions(corners.flat())
  mesh.setNormals(corners.flatMap(() => facing))
  mesh.setUvs(0, [0, 1, 1, 1, 1, 0, 0, 0])
  mesh.setIndices([0, 1, 2, 0, 2, 3])
  mesh.update()
  const node = new Entity(name, app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
  app.root.addChild(node)
  return { node, material, refresh: () => texture.setSource(canvas) }
}

/** A computer's desktop: a drawing of this room in one window, and a list of things to do in another. */
export function paintDesktop(paper: CanvasRenderingContext2D, wide: number, tall: number) {
  const text = 'system-ui, -apple-system, sans-serif'
  const fill = (style: string | CanvasGradient, x: number, y: number, w: number, h: number, round = 0) => {
    paper.fillStyle = style
    paper.beginPath()
    paper.roundRect(x, y, w, h, round)
    paper.fill()
  }
  const write = (words: string, x: number, y: number, size: number, colour: string, weight = 500) => {
    paper.font = `${weight} ${size}px ${text}`
    paper.fillStyle = colour
    paper.fillText(words, x, y)
  }
  const shadowed = (draw: () => void) => {
    paper.save()
    Object.assign(paper, { shadowColor: 'rgba(8,14,26,.5)', shadowBlur: 34, shadowOffsetY: 14 })
    draw()
    paper.restore()
  }
  paper.textBaseline = 'middle'
  paper.textAlign = 'left'
  paper.lineJoin = paper.lineCap = 'round'

  // Dunes at dawn.
  const sky = paper.createLinearGradient(0, 0, 0, tall)
  for (const [at, colour] of [[0, '#27466b'], [.45, '#7f93a8'], [.72, '#e6b48c'], [1, '#d98d63']] as const) sky.addColorStop(at, colour)
  fill(sky, 0, 0, wide, tall)
  for (const [k, colour] of ['#c97f5c', '#a75c4a', '#743f41', '#432b38'].entries()) {
    paper.fillStyle = colour
    paper.beginPath()
    paper.moveTo(0, tall)
    for (let x = 0; x <= wide; x += 16) paper.lineTo(x, tall * (.60 + .10 * k) + tall * .07 * Math.sin(x / wide * (4.2 - k * .5) + k * 2.1) + tall * .02 * Math.sin(x / wide * 11 + k))
    paper.lineTo(wide, tall)
    paper.fill()
  }

  const bar = 30
  fill('rgba(18,24,36,.55)', 0, 0, wide, bar)
  fill('#f4f5f7', 18, 9, 12, 12, 4)
  ;['Drafter', 'File', 'Edit', 'Draw', 'View', 'Window', 'Help'].forEach((word, i) => write(word, [46, 118, 164, 212, 270, 326, 404][i], bar / 2 + 1, 15, '#f4f5f7', i ? 500 : 750))
  for (const [i, high] of [4, 7, 10, 13].entries()) fill('#f4f5f7', wide - 96 + i * 6, 21 - high, 4, high, 1)
  fill('#f4f5f7', wide - 58, 9, 28, 12, 3)
  fill('#2c3547', wide - 56, 11, 24, 8, 2)
  fill('#f4f5f7', wide - 56, 11, 17, 8, 2)

  const pane = (x: number, y: number, w: number, h: number, name: string, body: string, head: string, ink: string) => {
    shadowed(() => fill(body, x, y, w, h, 12))
    paper.save()
    paper.beginPath()
    paper.roundRect(x, y, w, h, 12)
    paper.clip()
    fill(head, x, y, w, 38)
    paper.restore()
    for (const [i, colour] of ['#ee6a5f', '#f5bd4f', '#61c454'].entries()) fill(colour, x + 16 + i * 21, y + 12, 14, 14, 7)
    write(name, x + 92, y + 20, 16, ink, 650)
  }

  // The drawing: this very room from above, with the course through it.
  const [x, y, w, h] = [34, 52, wide * .665, tall - 158]
  pane(x, y, w, h, 'Home office.plan', '#fbfaf6', '#e6e3dc', '#3a3d44')
  fill('#efede7', x, y + 38, 62, h - 50)
  for (let i = 0; i < 6; i++) {
    if (i === 2) fill('#cfdcea', x + 9, y + 52 + i * 48, 44, 40, 8)
    paper.strokeStyle = i === 2 ? '#2b5f94' : '#6d7078'
    paper.lineWidth = 3
    paper.beginPath()
    const [a, b] = [x + 31, y + 72 + i * 48]
    if (i === 0) for (const [p, q] of [[-8, -11], [-8, 9], [-2, 4], [3, 12], [7, 10], [2, 2], [9, 1], [-8, -11]]) paper.lineTo(a + p, b + q)
    else if (i === 1) paper.rect(a - 10, b - 8, 20, 16)
    else if (i === 2) paper.bezierCurveTo(a - 14, b + 12, a - 2, b - 22, a + 12, b + 8)
    else if (i === 3) paper.arc(a, b, 10, 0, 7)
    else if (i === 4) for (const [p, q] of [[-9, 10], [0, -11], [9, 10], [5, 2], [-5, 2]]) paper.lineTo(a + p, b + q)
    else for (const [p, q] of [[-10, 8], [8, -10], [11, -6], [-7, 11], [-10, 8]]) paper.lineTo(a + p, b + q)
    paper.stroke()
  }
  const { points } = office.track, solid = office.shapes.filter(s => 'halfX' in s && s.n !== 'Floor')
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]), [left, right, top, low] = [Math.min(...xs) - 120, Math.max(...xs) + 120, Math.min(...ys) - 120, Math.max(...ys) + 120]
  const scale = Math.min((w - 62 - 28) / (right - left), (h - 38 - 30) / (low - top))
  const middle = [x + 62 + (w - 62) / 2, y + 38 + (h - 38) / 2]
  const at = (px: number, py: number) => [middle[0] + (px - (left + right) / 2) * scale, middle[1] + (py - (top + low) / 2) * scale] as const
  paper.save()
  paper.beginPath()
  paper.roundRect(x + 62, y + 38, w - 62, h - 38, [0, 0, 12, 0])
  paper.clip()
  paper.fillStyle = '#e3e6e8'
  for (let gx = x + 62; gx < x + w; gx += 22) paper.fillRect(gx, y + 38, 1, h)
  for (let gy = y + 38; gy < y + h; gy += 22) paper.fillRect(x + 62, gy, w, 1)
  const outline = (names: string[], colour: string, line: string) => {
    for (const s of solid) {
      if (!names.includes(s.n) || !('halfX' in s)) continue
      const [cx, cy] = at(s.x, s.y)
      paper.save()
      paper.translate(cx, cy)
      paper.rotate(s.heading)
      paper.fillStyle = colour
      paper.strokeStyle = line
      paper.lineWidth = 2
      paper.beginPath()
      paper.rect(-s.halfX * scale, -s.halfY * scale, 2 * s.halfX * scale, 2 * s.halfY * scale)
      paper.fill()
      paper.stroke()
      paper.restore()
    }
  }
  outline(['Rug'], '#d5e2ef', '#8fa9c4')
  outline(['Work desk', 'Side desk', 'Gaming desk', 'Gaming side desk'], '#ecdcc6', '#a98a63')
  outline(['Storage box', 'Cabinet'], '#dbe5da', '#86a089')
  outline(['Books', 'Toy crate', 'Suitcase', 'Cable box', 'Console box', 'Long box', 'Archive box'], '#eceae4', '#b3b0a8')
  for (const [colour, width] of [['#ffffff', 13], ['#e2632c', 7]] as const) {
    paper.strokeStyle = colour
    paper.lineWidth = width
    paper.beginPath()
    for (const [px, py] of points) paper.lineTo(...at(px, py))
    paper.closePath()
    paper.stroke()
  }
  paper.restore()

  // Things to do.
  const [nx, ny, nw, nh] = [wide * .625, tall * .30, wide * .345, tall * .515]
  pane(nx, ny, nw, nh, 'To do', '#fdf3c4', '#f4e08c', '#5a4a14')
  for (const [i, [job, done]] of ([['Feed the cat', 1], ['Post the parcel', 1], ['Order more ink', 0], ['Water the plants', 0], ['Tidy the drawer', 0]] as const).entries()) {
    const line = ny + 38 + (i + .5) * (nh - 50) / 5
    fill('#b59a3a', nx + 20, line - 12, 24, 24, 7)
    fill(done ? '#b59a3a' : '#fdf3c4', nx + 23, line - 9, 18, 18, 4)
    if (done) {
      paper.strokeStyle = '#ffffff'
      paper.lineWidth = 4
      paper.beginPath()
      for (const [p, q] of [[26, 0], [31, 5], [39, -6]]) paper.lineTo(nx + p, line + q)
      paper.stroke()
    }
    write(job, nx + 58, line + 1, 29, done ? '#a3925a' : '#3f3718', 600)
  }

  // The dock.
  const icons = ['#f2f3f5', '#3c86d8', '#e2632c', '#f2c33c', '#3fa36b', '#8d62c9', '#e2517a', '#37404f', '#57b6c9'], size = 58, gap = 14, long = icons.length * (size + gap) + gap
  shadowed(() => fill('rgba(238,232,228,.42)', (wide - long) / 2, tall - 90, long, 80, 22))
  for (const [i, colour] of icons.entries()) {
    const [ix, iy] = [(wide - long) / 2 + gap + i * (size + gap), tall - 79]
    fill(colour, ix, iy, size, size, 15)
    paper.strokeStyle = paper.fillStyle = i ? '#ffffff' : '#3c86d8'
    paper.lineWidth = 5
    paper.beginPath()
    const [a, b] = [ix + size / 2, iy + size / 2]
    if (i === 0) { paper.rect(a - 16, b - 11, 32, 22); paper.moveTo(a - 16, b - 11); paper.lineTo(a, b + 3); paper.lineTo(a + 16, b - 11) }
    else if (i === 1) { paper.arc(a, b, 16, 0, 7); paper.moveTo(a - 16, b); paper.lineTo(a + 16, b); paper.ellipse(a, b, 7, 16, 0, Math.PI, 3 * Math.PI) }
    else if (i === 2) { paper.moveTo(a - 14, b + 14); paper.lineTo(a + 12, b - 12); paper.moveTo(a - 14, b + 14); paper.lineTo(a - 3, b + 14) }
    else if (i === 3) for (const q of [-10, 0, 10]) { paper.moveTo(a - 14, b + q); paper.lineTo(a + (q ? 14 : 5), b + q) }
    else if (i === 4) for (const [q, tallness] of [[-12, 12], [0, 22], [12, 30]]) { paper.moveTo(a + q, b + 14); paper.lineTo(a + q, b + 14 - tallness) }
    else if (i === 5) { paper.arc(a - 8, b + 10, 5, 0, 7); paper.moveTo(a - 3, b + 10); paper.lineTo(a - 3, b - 14); paper.lineTo(a + 13, b - 9) }
    else if (i === 6) { paper.moveTo(a, b + 14); paper.bezierCurveTo(a - 30, b - 6, a - 12, b - 24, a, b - 8); paper.bezierCurveTo(a + 12, b - 24, a + 30, b - 6, a, b + 14) }
    else if (i === 7) { for (const [p, q] of [[-13, -9], [-3, 0], [-13, 9]]) paper.lineTo(a + p, b + q); paper.moveTo(a + 2, b + 11); paper.lineTo(a + 14, b + 11) }
    else { paper.arc(a, b, 10, 0, 7); for (let k = 0; k < 8; k++) { paper.moveTo(a + 13 * Math.cos(k * Math.PI / 4), b + 13 * Math.sin(k * Math.PI / 4)); paper.lineTo(a + 17 * Math.cos(k * Math.PI / 4), b + 17 * Math.sin(k * Math.PI / 4)) } }
    paper.stroke()
  }
}

/** What the screen says as a car crosses the line. */
export type LineMessage = { kind: 'go' } | { kind: 'lap'; lap: number; seconds: number; best?: number } | { kind: 'missed'; what: string }
export const messageSeconds = 3.6
const arrives = .42, leaves = .35

/** How far in the message is at this moment, 0 to 1, and how big: it springs up a little too large, and shrinks as it goes. */
export function messageAt(since: number) {
  if (!(since >= 0 && since < messageSeconds)) return { shown: 0, size: 1 }
  const t = Math.min(1, since / arrives), going = Math.max(0, (since - messageSeconds + leaves) / leaves)
  return { shown: Math.min(1, t * 3) * (1 - going), size: (1 - Math.exp(-6.5 * t) * Math.cos(7.5 * t) * .45) * (1 - .06 * going) }
}
const minutes = (seconds: number) => {
  const hundredths = Math.floor(seconds * 100 + 1e-6)
  return `${Math.floor(hundredths / 6000)}:${String(Math.floor(hundredths / 100) % 60).padStart(2, '0')}.${String(hundredths % 100).padStart(2, '0')}`
}
/** Its words: a line above, the big one, and a line below with the colour it is written in. */
export function messageWords(message: LineMessage) {
  if (message.kind === 'go') return { above: 'LAP 1', big: 'GO!', below: '', tint: '#ffb52e' }
  if (message.kind === 'missed') return { above: 'LAP DIDN\u2019T COUNT', big: 'MISSED', below: message.what, tint: '#ff8d6b' }
  const { lap, seconds, best } = message, behind = best === undefined ? 0 : seconds - best
  return { above: `LAP ${lap}`, big: minutes(seconds),
    below: best === undefined ? 'First lap done' : behind < 0 ? `New best, by ${(-behind).toFixed(2)} s` : `${behind.toFixed(2)} s off your best`, tint: best === undefined || behind < 0 ? '#5fe08f' : '#ffb52e' }
}

const cardWide = 832, cardTall = 400
function paintMessage(paper: CanvasRenderingContext2D, message: LineMessage) {
  const { above, big, below, tint } = messageWords(message), face = (weight: number, size: number) => `italic ${weight} ${size}px system-ui, -apple-system, sans-serif`
  paper.clearRect(0, 0, cardWide, cardTall)
  paper.save()
  paper.beginPath()
  paper.roundRect(4, 4, cardWide - 8, cardTall - 8, 34)
  paper.fillStyle = '#12161f'
  paper.fill()
  paper.clip()
  const light = paper.createLinearGradient(0, 0, 0, cardTall)
  light.addColorStop(0, 'rgba(120,150,200,.26)')
  light.addColorStop(.6, 'rgba(120,150,200,0)')
  paper.fillStyle = light
  paper.fillRect(0, 0, cardWide, cardTall)
  paper.fillStyle = tint
  paper.fillRect(0, cardTall - 18, cardWide, 18)
  paper.restore()
  paper.textAlign = 'center'
  paper.textBaseline = 'alphabetic'
  const line = (words: string, y: number, weight: number, size: number, colour: string) => {
    paper.font = face(weight, size)
    paper.fillStyle = colour
    paper.fillText(words, cardWide / 2, y, cardWide - 70)
  }
  line(above, 82, 800, 54, tint)
  line(big, below ? 252 : 306, 900, below ? 190 : 262, '#ffffff')
  if (below) line(below, 336, 700, 52, '#d5dbe6')
}

export function laptopScreen(app: Application, metres: number) {
  const { x0, x1, y, z, high, lean } = office.laptop, wide = 1024, tall = Math.round(wide * high / (x1 - x0))
  const canvas = document.createElement('canvas')
  canvas.width = wide
  canvas.height = tall
  paintDesktop(canvas.getContext('2d')!, wide, tall)
  // The lid leans back from its hinge; the picture lies just in front of it, inside its rim.
  const rim = 6, up = Math.sin(lean), back = Math.cos(lean)
  const corner = (x: number, along: number, off = .6) => [x * metres, (z + along * up + off * back) * metres, (y - along * back + off * up) * metres]
  const { node, material: desktop, refresh } = litPicture(app, 'Laptop picture', canvas, [corner(x0 + rim, rim), corner(x1 - rim, rim), corner(x1 - rim, high - rim), corner(x0 + rim, high - rim)], [0, back, up])
  refresh()

  // The message is a card of its own over that picture, painted once each time it is needed: only its size and how much
  // it shows change from frame to frame. Two chequered bands run along the top and bottom of the screen while it is up.
  const paper = Object.assign(document.createElement('canvas'), { width: cardWide, height: cardTall }), pen = paper.getContext('2d')!
  const [midX, midUp] = [(x0 + x1) / 2, high / 2], card = { halfX: (x1 - x0) * .385, half: (x1 - x0) * .385 * cardTall / cardWide }
  const flat = (halfX: number, low: number, top: number) => [[-halfX, low], [halfX, low], [halfX, top], [-halfX, top]].map(([a, b]) => [a * metres, b * up * metres, -b * back * metres])
  const over = (picture: ReturnType<typeof litPicture>, along: number, off: number) => {
    const [px, py, pz] = corner(midX, along, off)
    picture.node.setPosition(px, py, pz)
    picture.node.render!.meshInstances[0].drawOrder = off
    picture.material.blendType = BLEND_NORMAL
    picture.material.depthWrite = false
    picture.material.opacity = 0
    picture.material.update()
    return picture
  }
  const message = over(litPicture(app, 'Laptop message', paper, flat(card.halfX, -card.half, card.half), [0, back, up]), midUp, 1.6)
  message.material.opacityMap = message.material.emissiveMap
  message.material.opacityMapChannel = 'a'
  message.material.update()
  const squares = Object.assign(document.createElement('canvas'), { width: 32, height: 32 }), ink = squares.getContext('2d')!
  for (let i = 0; i < 4; i++) {
    ink.fillStyle = i === 0 || i === 3 ? '#f6f4ee' : '#14161b'
    ink.fillRect(i % 2 * 16, (i >> 1) * 16, 16, 16)
  }
  const bandHigh = 10, bandHalf = (x1 - x0) / 2 - rim, repeats = bandHalf * 2 / bandHigh
  const bands = [rim + bandHigh / 2, high - rim - bandHigh / 2].map(along => {
    const band = over(litPicture(app, 'Laptop flag', squares, flat(bandHalf, -bandHigh / 2, bandHigh / 2), [0, back, up]), along, 1.1)
    band.material.emissiveMap!.addressU = ADDRESS_REPEAT
    band.material.emissiveMapTiling.set(repeats, 1)
    band.material.update()
    band.refresh()
    return band
  })
  paintMessage(pen, { kind: 'go' })
  message.refresh()

  let from = -Infinity, was = 0
  return {
    show(what: LineMessage, now: number) {
      paintMessage(pen, what)
      message.refresh()
      from = now
    },
    /** `now` in seconds. `seen` is false while the desk has faded. */
    step(now: number, seen: boolean) {
      node.enabled = seen
      const { shown, size } = messageAt(now - from), on = seen && shown > 0
      for (const { node: part } of [message, ...bands]) part.enabled = on
      if (!shown && !was) return
      was = shown
      // The work behind it dims.
      const light = 1 - .55 * shown
      desktop.emissive = new Color(light, light, light)
      desktop.update()
      message.node.setLocalScale(size, size, size)
      message.material.opacity = shown
      message.material.update()
      bands.forEach(({ material }, i) => {
        material.opacity = shown
        material.emissiveMapOffset.set((i ? -1 : 1) * now * .9 % 1, 0)
        material.update()
      })
    },
  }
}
