// The Garden's light, for whatever draws a piece of it: its sun, the sky that things mirror, and the material of all that grows there.
import {
  CULLFACE_NONE, Color, EnvLighting, PIXELFORMAT_RGBA8, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, Texture,
} from 'playcanvas'
import type { GraphicsDevice } from 'playcanvas'
import envUrl from '../assets/garden/garden-env.webp?url&no-inline'
import { download } from '../download.ts'
import { changeShader } from '../garage/room-light.ts'

/** The sun of late afternoon and the sky's light: as SUN, SUN_COLOUR and SKY in build_garden_art.py, whose bounced light is baked. */
export const sunPower = 2.5, sunColour = new Color(1, .934, .839)

/** A light breeze: what grows sways, the more the higher it stands over its own ground (the fourth number of its colour, 1 at .25 m), and
 *  gusts run over the garden, so that no two plants move as one. */
const breeze = [
  { chunk: 'transformVS', from: 'vec4 getPosition() {', to: `
    uniform float windTime;
    vec4 getPosition() {` },
  { chunk: 'transformVS', from: 'dPositionW = posW.xyz;', to: `
      vec2 stands = posW.xz;
      float gust = .55 + .45 * sin(dot(stands, vec2(1.9, 1.3)) - windTime * .85) * sin(dot(stands, vec2(-.8, 1.7)) - windTime * .53 + 1.0);
      float flutter = sin(dot(stands, vec2(31.0, 23.0)) + windTime * 4.7) * .28 + sin(dot(stands, vec2(-17.0, 41.0)) - windTime * 6.1) * .16;
      float bends = vertex_color.a * (.0085 * gust * (1.0 + .5 * sin(dot(stands, vec2(5.0, 7.0)) - windTime * 2.1)) + .0045 * flutter * (.4 + gust));
      posW.xz += bends * vec2(-.80, .60);
      dPositionW = posW.xyz;` },
] as const

/** For what grows. It is already lit: the colour of each corner is what is seen, at half its brightness so that a white petal in the sun fits
 *  in. It wants the time in seconds as its `windTime`. */
export function leafyMaterial(device: GraphicsDevice) {
  const leafy = new StandardMaterial()
  leafy.useLighting = leafy.useSkybox = false
  leafy.diffuse = Color.BLACK
  leafy.emissive = Color.WHITE
  leafy.emissiveIntensity = 2
  leafy.emissiveVertexColor = leafy.vertexColorGamma = true
  leafy.cull = CULLFACE_NONE
  changeShader(device, leafy, breeze)
  leafy.update()
  return leafy
}

/** The sky, for what mirrors it. */
export async function gardenSky(device: GraphicsDevice) {
  const picture = await createImageBitmap(await download(envUrl), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const panorama = new Texture(device, { width: picture.width, height: picture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(picture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 128 }), reflections = EnvLighting.generateAtlas(lighting, { size: 512 })
  lighting.destroy()
  panorama.destroy()
  return reflections
}
