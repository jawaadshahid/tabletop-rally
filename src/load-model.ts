import { Asset } from 'playcanvas'
import type { AppBase, Entity } from 'playcanvas'
import { download } from './download.ts'

type Pictures = { textures: Asset[] }

/** A model file, ready to be copied into a scene. A room model also needs model-decoder.ts. `lender` is another file whose pictures this
 *  one uses: a picture that it only names, as garage-pictures.glb#steel, is the lender's own, kept in graphics memory once. */
export async function loadModel<Kit = { instantiateRenderEntity(): Entity }>(app: AppBase, name: string, url: string, lender?: Promise<unknown>) {
  const contents = await (await download(url)).arrayBuffer()
  const borrow = lender && { image: { processAsync(image: { uri?: string }, done: (error: unknown, picture?: Asset) => void) {
    const wanted = image.uri?.split('#')[1]
    if (!wanted) return done(null)
    lender.then(kit => {
      // The engine puts a number after each picture's name.
      const picture = (kit as Pictures).textures.find(texture => texture.name.replace(/-\d+$/, '') === wanted)
      done(picture ? null : new Error(name + ' has no picture ' + wanted), picture)
    }, done)
  } } }
  const asset = new Asset(name, 'container', { url, contents } as { url: string }, undefined, borrow as object | undefined)
  app.assets.add(asset)
  return new Promise<Kit>((resolve, reject) => {
    asset.once('load', () => {
      // The engine has unpacked it by now, and would otherwise keep the whole file as well.
      if (asset.file) (asset.file as { contents?: ArrayBuffer }).contents = undefined
      resolve(asset.resource as unknown as Kit)
    })
    asset.once('error', reject)
    app.assets.load(asset)
  })
}
