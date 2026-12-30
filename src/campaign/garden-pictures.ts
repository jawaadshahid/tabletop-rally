// A few of the Garden's own pictures (its grass, soil, bark and stone) without the Garden: they are cut out of its room model, which the next
// page wants as well, so nothing is downloaded twice and none of its shapes are unpacked.
import { ADDRESS_REPEAT, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_SRGBA8, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import roomUrl from '../assets/garden/garden-room.glb?url'
import { download } from '../download.ts'
// Not for the pictures, but whatever names a packed model brings its decoder (test/packed-models.test.mjs).
import '../model-decoder.ts'

export async function gardenPictures<Name extends string>(app: AppBase, names: readonly Name[]) {
  const file = await (await download(roomUrl)).arrayBuffer(), long = new DataView(file).getUint32(12, true)
  const model = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, long))) as { images: { name: string; mimeType: string; bufferView: number }[]; bufferViews: { byteOffset?: number; byteLength: number }[] }
  const pictures = await Promise.all(names.map(async name => {
    const image = model.images.find(each => each.name === name)
    if (!image) throw new Error('The Garden has no picture of ' + name)
    const { byteOffset = 0, byteLength } = model.bufferViews[image.bufferView]
    const picture = await createImageBitmap(new Blob([new Uint8Array(file, 28 + long + byteOffset, byteLength)], { type: image.mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const texture = new Texture(app.graphicsDevice, { name, width: picture.width, height: picture.height, format: PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8,
      minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT })
    texture.setSource(picture)
    return [name, texture]
  }))
  return Object.fromEntries(pictures) as Record<Name, Texture>
}
