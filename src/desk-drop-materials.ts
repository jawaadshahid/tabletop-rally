import { ADDRESS_REPEAT, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_SRGBA8, Texture } from 'playcanvas'
import type { GraphicsDevice } from 'playcanvas'

export type DeskMaterial = 'wood' | 'laminate' | 'paint' | 'felt' | 'paper' | 'canvas'

function grainNoise(u: number, v: number, columns: number, rows: number) {
  const x = u * columns, y = v * rows
  const left = Math.floor(x), top = Math.floor(y)
  const value = (i: number, j: number) => {
    const row = (j % rows + rows) % rows
    const mixed = Math.imul(i % columns + 127, 0x45d9f3b) ^ Math.imul(row + 71, 0x119de1f3)
    return (Math.imul(mixed ^ mixed >>> 16, 0x45d9f3b) >>> 0) / 4294967296
  }
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const tx = smooth(x - left), ty = smooth(y - top)
  const a = value(left, top) * (1 - tx) + value(left + 1, top) * tx
  const b = value(left, top + 1) * (1 - tx) + value(left + 1, top + 1) * tx
  return a * (1 - ty) + b * ty - .5
}

export function deskTexture(device: GraphicsDevice, kind: DeskMaterial) {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  let seed = 32817
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 - .5
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * Math.PI * 2 / size, v = y * Math.PI * 2 / size
    const fleck = random()
    const grain = Math.sin(v * 16 + .33 * Math.sin(u * 2 + v * 3))
    const weave = Math.sin(u * 16) * Math.sin(v * 16)
    const tone = kind === 'wood'
      ? 239 + 24 * grainNoise(x / size, y / size, 3, 31) +
        14 * grainNoise(x / size, y / size + .009 * Math.sin(u * 2), 4, 53) + 8 * fleck
      : {
        laminate: 242 + 25 * fleck + 4 * Math.cos(u * 3 + v * 2),
        paint: 242 + 12 * fleck + 5 * Math.sin(u * 7) * Math.cos(v * 9),
        felt: 232 + 35 * fleck + 8 * weave,
        paper: 249 + 9 * fleck + 3 * grain,
        canvas: 233 + 23 * fleck + 13 * weave,
      }[kind]
    const index = (y * size + x) * 4
    data[index] = data[index + 1] = data[index + 2] = Math.min(255, tone)
    data[index + 3] = 255
  }
  return new Texture(device, { name: 'Desk Drop ' + kind, width: size, height: size, format: PIXELFORMAT_SRGBA8,
    levels: [data], addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT, minFilter: FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: FILTER_LINEAR, mipmaps: true, anisotropy: 4 })
}
