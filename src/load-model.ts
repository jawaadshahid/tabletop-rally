import { Asset } from 'playcanvas'
import type { AppBase, Entity } from 'playcanvas'
import { download } from './download.ts'

/** A model file, ready to be copied into a scene. A room model also needs model-decoder.ts. */
export async function loadModel<Kit = { instantiateRenderEntity(): Entity }>(app: AppBase, name: string, url: string) {
  const contents = await (await download(url)).arrayBuffer()
  const asset = new Asset(name, 'container', { url, contents } as { url: string })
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
