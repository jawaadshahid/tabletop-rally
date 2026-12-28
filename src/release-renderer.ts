import type { AppBase, Texture } from 'playcanvas'

type Device = AppBase['graphicsDevice'] & { gl: WebGL2RenderingContext; textures: Iterable<Texture> }
type Kept = { _levels: unknown[]; _needsUpload: boolean }
/** Every track that holds graphics memory on this page. */
const running = new Set<AppBase>()
const isPicture = (source: unknown): source is ImageBitmap => typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap

/** Shut a track's renderer down and give back its memory now, not when the browser next tidies up: a phone has no room for two tracks. */
export function releaseRenderer(app: AppBase) {
  running.delete(app)
  const device = app.graphicsDevice as Device
  const { canvas, gl } = device, context = gl.getExtension('WEBGL_lose_context')
  // The decoded pictures are kept beside the graphics card's copies.
  const pictures = [...device.textures].map(texture => texture.getSource() as unknown)
  try {
    app.destroy()
  } finally {
    for (const picture of pictures) if (isPicture(picture)) picture.close()
    // Destroying the app frees only what it kept track of. This lets go of everything else the context holds.
    context?.loseContext()
    canvas.width = canvas.height = 1
    canvas.remove()
  }
}

const reloadedAt = 'rally-graphics-reload', soon = 30_000, patience = 4000
/** Call this as soon as a track's renderer exists. Safari keeps a page that has been left whole, in case somebody goes back to it, so the
 *  next track would load beside this one: it is let go as the page is left. And if the phone takes the graphics away, somebody is told. */
export function watchRenderer(app: AppBase) {
  running.add(app)
  const { canvas } = app.graphicsDevice
  let waiting: ReturnType<typeof setTimeout> | undefined
  canvas.addEventListener('webglcontextlost', () => {
    if (!running.has(app)) return
    waiting = setTimeout(() => { if (running.has(app)) dispatchEvent(new Event('graphicslost')) }, patience)
  })
  // The pictures are gone (forgetPictures), so the track has to load again. Not over and over, though, if the phone keeps running out.
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(waiting)
    if (!running.has(app)) return
    let last = 0
    try { last = Number(sessionStorage.getItem(reloadedAt)); sessionStorage.setItem(reloadedAt, String(Date.now())) } catch { /* private browsing */ }
    if (Date.now() - last < soon) dispatchEvent(new Event('graphicslost'))
    else location.reload()
  })
}
/** Once everything has been drawn, the graphics card has its own copy of each picture. The decoded ones are as big again: let them go. */
export function forgetPictures(app: AppBase) {
  for (const texture of (app.graphicsDevice as Device).textures) {
    const kept = texture as unknown as Kept, picture = kept._levels?.[0]
    if (kept._needsUpload || !isPicture(picture)) continue
    kept._levels = [null]
    picture.close()
  }
}

if (typeof addEventListener === 'function') {
  let left = false
  addEventListener('pagehide', () => {
    for (const app of [...running]) {
      left = true
      try { releaseRenderer(app) } catch (error) { console.error(error) }
    }
  })
  // Back again by the browser's own button: there is nothing left to show, so it starts afresh.
  addEventListener('pageshow', event => { if (event.persisted && left) location.reload() })
}
