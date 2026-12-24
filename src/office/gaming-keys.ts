// The light in the gaming keyboard: it shines up round every cap and through the letters on them, and its colours drift slowly
// from end to end. The caps themselves are in the room's model (key() in art/office/build_office_art.py).
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_ADDITIVEALPHA, BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { Application } from 'playcanvas'
import type { OfficeShape } from './office-course.ts'

type Box = Extract<OfficeShape, { k: 'box' }>
const shifted: Record<string, string> = Object.fromEntries([...'`1234567890-=[]\\;\',./'].map((k, i) => [k, '~!@#$%^&*()_+{}|:"<>?'[i]]))
const colourEvery = 1.5                         // widths of the keyboard from one red to the next
const driftSeconds = 24

export function gamingKeys(app: Application, board: Box, keys: Box[], metres: number) {
  const device = app.graphicsDevice, left = board.x - board.halfX, back = board.y - board.halfY, wide = 2 * board.halfX, deep = 2 * board.halfY
  const picture = (canvas: HTMLCanvasElement, around: number) => {
    const texture = new Texture(device, { name: 'Gaming keys', width: canvas.width, height: canvas.height, format: PIXELFORMAT_RGBA8, mipmaps: true, anisotropy: 8, addressU: around, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(canvas)
    return texture
  }
  const blank = (width: number, height: number) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    return { canvas, pen: canvas.getContext('2d')! }
  }

  // Every colour in turn, none of them pure.
  const hues = blank(256, 4)
  for (let i = 0; i < 256; i++) {
    const [r, g, b] = [0, 1, 2].map(k => .5 + .5 * Math.cos(2 * Math.PI * (i / 256 + k / 3)))
    hues.pen.fillStyle = `rgb(${[.14 + .80 * r, .12 + .62 * g, .20 + .80 * b].map(v => Math.round(v * 255)).join(' ')})`
    hues.pen.fillRect(i, 0, 1, 4)
  }
  const colours = picture(hues.canvas, ADDRESS_REPEAT), hueAt = (x: number) => (x - left) / wide / colourEvery

  // What the keys say.
  const { canvas, pen } = blank(1536, Math.round(1536 * deep / wide)), scale = canvas.width / wide
  pen.fillStyle = '#ffffff'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  for (const key of keys) {
    const says = key.says ?? '', x = (key.x - left) * scale, y = (key.y - back) * scale - 2, high = 2 * key.halfY * scale, over = shifted[says], arrow = '\u25b6\u25bc\u25c0\u25b2'.indexOf(says)
    const put = (words: string, size: number, dx: number, dy: number) => {
      pen.font = `600 ${high * size}px "Avenir Next", "Helvetica Neue", Arial, sans-serif`
      pen.fillText(words, x + dx * high, y + dy * high)
    }
    if (says === 'SPACE') continue
    if (says && arrow >= 0) {
      const turn = arrow * Math.PI / 2, size = high * .115
      pen.beginPath()
      for (const [a, b] of [[1, 0], [-.8, -1], [-.8, 1]]) pen.lineTo(x + (a * Math.cos(turn) - b * Math.sin(turn)) * size, y + (a * Math.sin(turn) + b * Math.cos(turn)) * size)
      pen.fill()
    } else if (over) {
      put(over, .25, 0, -.16)
      put(says, .27, 0, .15)
    } else if (says.length === 1) put(says, .36, 0, 0)
    else for (const [i, part] of says.split(' ').entries()) put(part, says.includes(' ') ? .185 : .20, 0, says.includes(' ') ? i * .21 - .10 : 0)
  }

  const lit: StandardMaterial[] = [], node = new Entity('Gaming keyboard light', app)
  const add = (name: string, material: StandardMaterial, corners: number[], more: (mesh: Mesh) => void) => {
    const mesh = new Mesh(device), quads = corners.length / 12
    mesh.setPositions(corners)
    mesh.setNormals(Array.from({ length: corners.length / 3 }, () => [0, 1, 0]).flat())
    more(mesh)
    mesh.setIndices(Array.from({ length: quads }, (_, i) => [0, 1, 2, 0, 2, 3].map(k => i * 4 + k)).flat())
    mesh.update()
    const part = new Entity(name, app)
    part.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
    node.addChild(part)
    material.emissiveMap = colours
    material.depthWrite = false
    material.cull = 0
    material.update()
    lit.push(material)
  }

  // Letters: white plastic with a light behind it.
  const letters = new StandardMaterial(), at: number[] = [], uvs: number[] = [], hue: number[] = []
  for (const { x, y, halfX, halfY, z1, says } of keys) {
    if (says === 'SPACE') continue
    for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const [px, py] = [x + a * (halfX - 1), y + b * (halfY - 1)]
      at.push(px * metres, (z1 + .10) * metres, py * metres)
      uvs.push((px - left) / wide, (py - back) / deep)
      hue.push(hueAt(x), .5)
    }
  }
  letters.diffuse = new Color(.62, .62, .62)
  letters.opacityMap = picture(canvas, ADDRESS_CLAMP_TO_EDGE)
  letters.opacityMapChannel = 'a'
  letters.emissiveMapUv = 1
  letters.emissive = new Color(.8, .8, .8)
  letters.gloss = .3
  letters.blendType = BLEND_NORMAL
  add('Lit letters', letters, at, mesh => { mesh.setUvs(0, uvs); mesh.setUvs(1, hue) })

  // The light round the caps: brightest where they meet the plate, gone two thirds of the way up their sides and a little way out.
  const glow = new StandardMaterial(), spots: number[] = [], where: number[] = [], strong: number[] = []
  const low = board.z0 + (board.z1 - board.z0) * .0128 / .018 + .15
  for (const { x, y, halfX, halfY, z1 } of keys) {
    const up = low + (z1 - low) * .72, corner = (k: number, out: number, z: number) => {
      const [a, b] = [[-1, 1], [1, 1], [1, -1], [-1, -1]][k % 4], px = x + a * (halfX + out), py = y + b * (halfY + out)
      spots.push(px * metres, z * metres, py * metres)
      where.push(hueAt(px), .5)
    }
    for (let k = 0; k < 4; k++) {
      for (const [out, z, light] of [[-1.05, up, 0], [.12, low, 155]]) {
        corner(k + (light ? 1 : 0), out, z)
        corner(k + (light ? 0 : 1), out, z)
        strong.push(light, light, light, 255, light, light, light, 255)
      }
      for (const [out, light] of [[.12, 170], [3.6, 0]]) {
        corner(k + (light ? 0 : 1), out, low)
        corner(k + (light ? 1 : 0), out, low)
        strong.push(light, light, light, 255, light, light, light, 255)
      }
    }
  }
  glow.useLighting = glow.useSkybox = false
  glow.diffuse = Color.BLACK
  glow.emissive = Color.WHITE
  glow.emissiveVertexColor = true
  glow.blendType = BLEND_ADDITIVEALPHA
  add('Light round the caps', glow, spots, mesh => { mesh.setUvs(0, where); mesh.setColors32(strong) })
  app.root.addChild(node)
  // From the start, or the engine builds another shader when they first move.
  for (const material of lit) {
    material.emissiveMapOffset.set(.5, 0)
    material.update()
  }
  return {
    node,
    step(seconds: number) {
      for (const material of lit) {
        material.emissiveMapOffset.set(1 - seconds / driftSeconds % 1, 0)
        material.update()
      }
    },
  }
}
