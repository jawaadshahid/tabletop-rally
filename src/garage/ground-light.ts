// The light baked into the shed, for the things that move in it. The lightmap itself lives on the graphics card, so
// ground_light in art/garage/export_garage.py also saves a small map of it: how bright the ground is every 2.5 cm. It
// holds two: what a car on the floor stands on, and what one on the bench or a plank does. With it a car goes dark as it
// drives into the shade of a tyre, and its own shadow fades there.
import { lightLevels, lightTop } from './room-light.ts'

export type Colour = [number, number, number]
/** The baked light at a point on the ground, in game units: linear RGB, as the shed itself shows it. */
export type GroundLight = (x: number, y: number, z: number) => Colour

// As in ground_light: the floor it covers and the height, in metres, from which a car is on the upper map.
export const groundMap = { width: 8.4, depth: 6.4, upper: .30 }

/** Bright light is eased, as an eye does it. The shed's own shader does the same (room-light.ts). */
export function easeGlare(light: Colour): Colour {
  const glare = Math.max(...light)
  if (glare <= .8) return light
  const less = (.8 + (glare - .8) / (1 + (glare - .8) * .55)) / glare
  return [light[0] * less, light[1] * less, light[2] * less]
}

export const brightness = ([r, g, b]: Readonly<Colour>) => .3 * r + .6 * g + .1 * b

/** Reads the map. `pixels` is RGBA, the floor's map above the upper one. */
export function groundLight(pixels: ArrayLike<number>, width: number, height: number, unitsPerMetre: number): GroundLight {
  const rows = height / 2, top = Math.log2(1 + lightTop * lightLevels)
  const light = new Float32Array(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    light.set(easeGlare([0, 1, 2].map(k => (2 ** (pixels[i * 4 + k] / 255 * top) - 1) / lightLevels) as Colour), i * 3)
  }
  return (x, y, z) => {
    const u = Math.max(0, Math.min(width - 1.001, (x / unitsPerMetre / groundMap.width + .5) * width - .5))
    const v = Math.max(0, Math.min(rows - 1.001, (y / unitsPerMetre / groundMap.depth + .5) * rows - .5))
    const column = Math.floor(u), row = Math.floor(v), fx = u - column, fy = v - row
    const first = ((z / unitsPerMetre > groundMap.upper ? rows : 0) + row) * width + column
    const mixed = (k: number) => (light[first * 3 + k] * (1 - fx) + light[first * 3 + 3 + k] * fx) * (1 - fy)
      + (light[(first + width) * 3 + k] * (1 - fx) + light[(first + width) * 3 + 3 + k] * fx) * fy
    return [mixed(0), mixed(1), mixed(2)]
  }
}

/** How much of the sun reaches a spot this bright, 1 where the floor is as bright as usual. */
export const sunReaching = (bright: number, usual: number) => Math.max(.10, Math.min(1.1, 1 - (1 - bright / usual) / .68))

// Whichever chunk the engine puts first declares it.
const declared = '#ifndef SUN_HERE\n#define SUN_HERE\nuniform float sunHere;\n#endif\n'
/** Lets one light fall more or less on each thing: `sunHere` is set for each mesh instance. */
export const sunLines = [
  { chunk: 'lightDiffuseLambertPS', from: 'float getLightDiffuse(', to: declared + 'float getLightDiffuse(' },
  { chunk: 'lightDiffuseLambertPS', from: 'return max(dot(worldNormal, -lightDirNorm), 0.0);', to: 'return sunHere * max(dot(worldNormal, -lightDirNorm), 0.0);' },
  { chunk: 'lightSpecularGGXPS', from: 'float calcLightSpecular(float gloss', to: declared + 'float calcLightSpecular(float gloss' },
  { chunk: 'lightSpecularGGXPS', from: 'return calcLightSpecular(gloss, worldNormal, viewDir, h, lightDirNorm);',
    to: 'return sunHere * calcLightSpecular(gloss, worldNormal, viewDir, h, lightDirNorm);' },
] as const
