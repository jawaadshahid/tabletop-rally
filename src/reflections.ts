import { ADDRESS_CLAMP_TO_EDGE, EnvLighting, PIXELFORMAT_RGBA16F, Texture, reprojectTexture } from 'playcanvas'
import type { GraphicsDevice } from 'playcanvas'

let whenDrawn: ((device: GraphicsDevice) => void) | undefined
/** Calls back as soon as a room's reflections have been asked for. For load-times.ts. */
export function onReflections(heard: typeof whenDrawn) {
  whenDrawn = heard
}

/** What everything in a room reflects, from its panorama, which is 1024 dots round. The engine would look at the panorama 1024 times for each
 *  dot of the copy it works from. That copy is as fine as the panorama, so 16 looks the same and saves half the work. */
export function roomReflections(device: GraphicsDevice, panorama: Texture) {
  const size = 256
  let lighting: Texture
  if (device.textureHalfFloatRenderable) {
    lighting = new Texture(device, { name: 'Room all round', cubemap: true, width: size, height: size, format: PIXELFORMAT_RGBA16F, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, mipmaps: true })
    reprojectTexture(panorama, lighting, { numSamples: 16 })
  } else lighting = EnvLighting.generateLightingSource(panorama, { size })
  const reflections = EnvLighting.generateAtlas(lighting, { size: 1024 })
  whenDrawn?.(device)
  lighting.destroy()
  return reflections
}
