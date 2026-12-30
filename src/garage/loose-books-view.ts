// What the loose books look like. They are drawn by the game and not in Blender, so that a track can have them without its light being
// baked again: each is a few boxes, and all their covers are on one small picture that is painted here.
import { ADDRESS_CLAMP_TO_EDGE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { isLooseBook } from './loose-books.ts'

/** A cover: what it says, its colours, and which picture is on it. */
type Cover = { title: string[]; back: string; ink: string; art: 'moon' | 'waves' | 'peaks' | 'rings' | 'boat' | 'stripes' | 'squares' | 'sun'; small?: string }
export type Library = Cover[]

/** A track's own shelf: `Book.0` wears the first cover, and so on round. */
export const libraries: Record<string, Library> = {
  living: [
    { title: ['THE LAST', 'EMBER'], back: '#7a2f2a', ink: '#f2d9a8', art: 'sun', small: 'a winter mystery' },
    { title: ['SMALL', 'HOURS'], back: '#22364f', ink: '#e9dfc4', art: 'moon', small: 'stories' },
    { title: ['OVER THE', 'FELLS'], back: '#4f6b57', ink: '#f0e6c8', art: 'peaks', small: 'forty walks' },
    { title: ['NOCTURNES'], back: '#d8cbb0', ink: '#3a3440', art: 'rings', small: 'for piano' },
    { title: ['KNIT ONE'], back: '#c98a3c', ink: '#3b2b25', art: 'stripes', small: 'twelve patterns' },
    { title: ['TIDE', 'TABLE'], back: '#3f7f8a', ink: '#f4ead2', art: 'waves', small: 'a novel' },
    { title: ['PATCH', 'WORK'], back: '#8a4f63', ink: '#f3dfc8', art: 'squares' },
  ],
  office: [
    { title: ['INBOX', 'ZERO'], back: '#2f5f94', ink: '#f4f1e6', art: 'stripes', small: 'and other myths' },
    { title: ['HOW TO', 'MEET LESS'], back: '#e0a83a', ink: '#26282d', art: 'rings' },
    { title: ['GRID'], back: '#26282d', ink: '#e8e4da', art: 'squares', small: 'design quarterly' },
    { title: ['QUARTERLY', 'PEAKS'], back: '#4f9a63', ink: '#f4f1e6', art: 'peaks', small: 'report' },
    { title: ['OUT OF', 'OFFICE'], back: '#d9674a', ink: '#fbeed6', art: 'sun', small: 'a novel' },
    { title: ['NIGHT', 'SHIFT'], back: '#4a4184', ink: '#efe3c2', art: 'moon' },
    { title: ['PLAIN', 'SAILING'], back: '#cfd6d8', ink: '#27465a', art: 'boat', small: 'manual, 2nd ed.' },
  ],
  nursery: [
    { title: ['GOODNIGHT', 'BOAT'], back: '#6f9fc2', ink: '#fff6e2', art: 'boat' },
    { title: ['ONE', 'YELLOW SUN'], back: '#f0cf7e', ink: '#a8503f', art: 'sun' },
    { title: ['BLOCKS!'], back: '#d9745f', ink: '#fff1d4', art: 'squares' },
    { title: ['SPLASH'], back: '#5d8f7f', ink: '#fff6e2', art: 'waves' },
    { title: ['ROUND', 'AND ROUND'], back: '#a99bd0', ink: '#fff6e2', art: 'rings' },
    { title: ['HUSH NOW', 'MOON'], back: '#4a4184', ink: '#f8e8bf', art: 'moon' },
  ],
  'games-room': [
    { title: ['HOW TO', 'WIN'], back: '#b23a2e', ink: '#f6ead0', art: 'rings', small: 'rules inside' },
    { title: ['PIXEL', 'MONTHLY'], back: '#22252d', ink: '#7fd6c2', art: 'squares', small: 'issue 88' },
    { title: ['CUE'], back: '#1f6b4f', ink: '#f2e6c4', art: 'stripes', small: 'the snooker annual' },
    { title: ['QUEST', 'BOOK'], back: '#5b3f7f', ink: '#f0cf7e', art: 'peaks', small: 'part one' },
    { title: ['MOON', 'BASE 9'], back: '#1d2f55', ink: '#f3efe2', art: 'moon', small: 'comic' },
    { title: ['HIGH', 'SCORE'], back: '#e39a35', ink: '#2a2320', art: 'sun' },
  ],
  beach: [
    { title: ['SALT'], back: '#2f7f95', ink: '#f7efd9', art: 'waves', small: 'a novel' },
    { title: ['LONG', 'WEEKEND'], back: '#e58a5a', ink: '#fff3da', art: 'sun' },
    { title: ['ADRIFT'], back: '#efe3c8', ink: '#33566b', art: 'boat', small: 'a thriller' },
    { title: ['ROCK', 'POOLS'], back: '#4f8a72', ink: '#f7efd9', art: 'rings', small: 'pocket guide' },
    { title: ['DECK', 'CHAIR'], back: '#c8483c', ink: '#f7efd9', art: 'stripes', small: 'short stories' },
  ],
}

const wide = 256, tall = 384, across = 4
/** Paints a cover upright, with the wear of a book that has been read: rubbed corners, and a crease by the spine. */
function paint(ink: CanvasRenderingContext2D, { title, back, ink: line, art, small }: Cover, x0: number, y0: number) {
  ink.save()
  ink.beginPath(); ink.rect(x0, y0, wide, tall); ink.clip()
  ink.translate(x0, y0)
  ink.fillStyle = back
  ink.fillRect(0, 0, wide, tall)
  ink.fillStyle = ink.strokeStyle = line
  const middle = wide / 2 + 6, low = 262
  if (art === 'moon') { ink.beginPath(); ink.arc(middle, low, 62, 0, 7); ink.fill(); ink.fillStyle = back; ink.beginPath(); ink.arc(middle + 28, low - 16, 54, 0, 7); ink.fill(); ink.fillStyle = line; for (const [a, b] of [[58, 198], [204, 224], [70, 318], [190, 330]]) { ink.beginPath(); ink.arc(a, b, 4, 0, 7); ink.fill() } }
  if (art === 'sun') { ink.beginPath(); ink.arc(middle, low, 42, 0, 7); ink.fill(); ink.lineWidth = 9; for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; ink.beginPath(); ink.moveTo(middle + 56 * Math.cos(a), low + 56 * Math.sin(a)); ink.lineTo(middle + 80 * Math.cos(a), low + 80 * Math.sin(a)); ink.stroke() } }
  if (art === 'waves') { ink.lineWidth = 10; for (let k = 0; k < 5; k++) { ink.beginPath(); for (let x = 30; x <= 236; x += 4) ink.lineTo(x, low - 56 + k * 28 + 9 * Math.sin(x * .075 + k * 1.3)); ink.stroke() } }
  if (art === 'peaks') { for (const [a, h, s] of [[92, 104, .55], [170, 138, 1]]) { ink.globalAlpha = s; ink.beginPath(); ink.moveTo(a - 74, 336); ink.lineTo(a, 336 - h); ink.lineTo(a + 74, 336); ink.fill() } ink.globalAlpha = 1 }
  if (art === 'rings') { ink.lineWidth = 11; for (const r of [20, 46, 72]) { ink.beginPath(); ink.arc(middle, low, r, 0, 7); ink.stroke() } }
  if (art === 'boat') { ink.beginPath(); ink.moveTo(62, 286); ink.lineTo(210, 286); ink.lineTo(180, 324); ink.lineTo(92, 324); ink.fill(); ink.beginPath(); ink.moveTo(142, 272); ink.lineTo(142, 180); ink.lineTo(204, 272); ink.fill(); ink.beginPath(); ink.moveTo(130, 272); ink.lineTo(130, 200); ink.lineTo(84, 272); ink.fill() }
  if (art === 'stripes') for (let k = 0; k < 5; k++) ink.fillRect(38, low - 70 + k * 30, 190 - k * 30, 15)
  if (art === 'squares') for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i * 3 + j * 5 + (i & j)) % 3) ink.fillRect(46 + i * 46, low - 86 + j * 42, 36, 32)
  ink.fillStyle = line
  ink.textAlign = 'center'
  title.forEach((words, k) => {
    let size = 54
    do ink.font = `800 ${size -= 2}px "Arial Narrow", Arial, sans-serif`; while (ink.measureText(words).width > 200)
    ink.fillText(words, middle, 74 + k * 50 + (title.length === 1 ? 20 : 0))
  })
  if (small) { ink.font = '600 19px Arial, sans-serif'; ink.fillText(small, middle, 364) }
  ink.fillStyle = 'rgba(0,0,0,.20)'; ink.fillRect(16, 0, 3, tall)
  ink.fillStyle = 'rgba(255,255,255,.13)'; ink.fillRect(19, 0, 2, tall)
  ink.strokeStyle = 'rgba(255,255,255,.28)'; ink.lineWidth = 5; ink.strokeRect(0, 0, wide, tall)
  ink.restore()
}

const linear = (c: string) => { const { r, g, b } = new Color().fromString(c); return [r, g, b].map(v => v ** 2.2) as [number, number, number] }

/** Makes a node for each loose book of a track, by its name. `metres`: how many to one of the game's units. `finish` fits their material to the track's light. */
export function looseBooks(app: AppBase, track: { id: string; loose: { name: string; halfX: number; halfY: number; top: number }[] }, metres: number, finish?: (material: StandardMaterial) => void) {
  const books = track.loose.filter(item => isLooseBook(item.name)), covers = libraries[track.id], made = new Map<string, Entity>()
  if (!books.length || !covers) return made
  // One row more than the covers need holds a white patch, which everything plain is coloured on.
  const rows = Math.ceil(covers.length / across), canvas = document.createElement('canvas'), W = canvas.width = wide * across, H = canvas.height = tall * rows + 32
  const ink = canvas.getContext('2d')!
  ink.fillStyle = '#ffffff'
  ink.fillRect(0, 0, W, H)
  covers.forEach((cover, i) => paint(ink, cover, i % across * wide, Math.floor(i / across) * tall))
  const picture = new Texture(app.graphicsDevice, { name: 'Book covers', width: W, height: H, format: PIXELFORMAT_SRGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, anisotropy: 8 })
  picture.setSource(canvas)
  const material = new StandardMaterial()
  Object.assign(material, { name: 'Loose books', diffuseMap: picture, diffuseVertexColor: true, useMetalness: true, metalness: 0, gloss: .42 })
  finish?.(material)
  material.update()
  const plain = [.5, (H - 14) / H]
  for (const item of books) {
    const which = Number(item.name.split('.')[1]) % covers.length, { back } = covers[which]
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colours: number[] = [], indices: number[] = []
    /** A flat face, its corners as x, up and across; seen from the side its normal points to. */
    const face = (corners: number[][], normal: number[], colour: [number, number, number], at?: number[][]) => {
      const first = positions.length / 3
      corners.forEach((c, k) => { positions.push(...c); normals.push(...normal); uvs.push(...(at ? at[k] : plain)); colours.push(...colour, 1) })
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
    }
    const box = (x0: number, x1: number, u0: number, u1: number, y0: number, y1: number, c: [number, number, number], top?: number[][]) => {
      face([[x0, u1, y1], [x1, u1, y1], [x1, u1, y0], [x0, u1, y0]], [0, 1, 0], top ? [1, 1, 1] : c, top)
      face([[x0, u0, y1], [x1, u0, y1], [x1, u1, y1], [x0, u1, y1]], [0, 0, 1], c)
      face([[x1, u0, y0], [x0, u0, y0], [x0, u1, y0], [x1, u1, y0]], [0, 0, -1], c)
      face([[x1, u0, y1], [x1, u0, y0], [x1, u1, y0], [x1, u1, y1]], [1, 0, 0], c)
      face([[x0, u0, y0], [x0, u0, y1], [x0, u1, y1], [x0, u1, y0]], [-1, 0, 0], c)
    }
    const hx = item.halfX * metres, hy = item.halfY * metres, high = item.top * metres, board = Math.min(.0016, high * .1), lip = .0016
    const cloth = linear(back), shade = cloth.map(v => v * .8) as [number, number, number]
    // Its spine is along -y, which is up the screen; the top of the cover is towards +x.
    const u0 = which % across * wide / W, u1 = u0 + wide / W, v0 = Math.floor(which / across) * tall / H, v1 = v0 + tall / H, e = .002
    box(-hx + lip, hx - lip, board, high - board, -hy + .002, hy - lip, linear('#eadfc6'))
    for (const t of [.3, .55, .78]) box(-hx + lip - .0002, hx - lip + .0002, high * t, high * t + .0005, -hy + .002, hy - lip + .0002, linear('#cdbf9f'))      // its leaves
    box(-hx, hx, 0, board, -hy, hy, shade)
    box(-hx, hx, high - board, high, -hy, hy, cloth, [[u1 - e, v1 - e], [u1 - e, v0 + e], [u0 + e, v0 + e], [u0 + e, v1 - e]])
    box(-hx, hx, 0, high - .0002, -hy, -hy + .0024, shade)
    const mesh = new Mesh(app.graphicsDevice)
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.setColors(colours, 4)
    mesh.setIndices(indices)
    mesh.update()
    const node = new Entity(item.name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: true })
    app.root.addChild(node)
    made.set(item.name, node)
  }
  return made
}
