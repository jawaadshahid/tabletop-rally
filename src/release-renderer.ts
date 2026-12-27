import type { AppBase, Texture } from 'playcanvas'

/** Shut a track's renderer down and give back its memory now, not when the browser next tidies up: a phone has no room for two tracks. */
export function releaseRenderer(app: AppBase) {
  const device = app.graphicsDevice as typeof app.graphicsDevice & { gl: WebGL2RenderingContext; textures: Iterable<Texture> }
  const { canvas, gl } = device, context = gl.getExtension('WEBGL_lose_context')
  // The decoded pictures are kept beside the graphics card's copies.
  const pictures = [...device.textures].map(texture => texture.getSource() as unknown)
  try {
    app.destroy()
  } finally {
    for (const picture of pictures) if (typeof ImageBitmap !== 'undefined' && picture instanceof ImageBitmap) picture.close()
    // Destroying the app frees only what it kept track of. This lets go of everything else the context holds.
    context?.loseContext()
    canvas.width = canvas.height = 1
    canvas.remove()
  }
}
