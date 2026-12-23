// How the baked shed takes its light. Three things the engine does not do by itself:
// - reads the lightmap's compact brightness scale (save_light in art/garage/export_garage.py)
// - lets relief maps catch the light: the lightmap was baked on smooth faces, so without this a dent or a wood grain
//   shows only in reflections. The light is taken to come from the window, and from overhead.
// - dims reflections where little light arrives, so dark corners do not shine.
import { ShaderChunks } from 'playcanvas'
import type { GraphicsDevice, StandardMaterial } from 'playcanvas'

// save_light in export_garage.py stores log2(1 + light * levels) / log2(1 + top * levels).
export const lightLevels = 40, lightTop = 10
// The middle of the window, in metres (x, up, z).
const windowAt = [.3, 1.45, -3.2]
const relief = .85

/** The engine's lines this replaces. test/garage.test.mjs checks they are still there. */
export const roomLines = [
  {
    chunk: 'lightmapPS', from: 'void getLightMap() {', to: `
    vec3 storedLight(vec3 stored) { return (exp2(stored * ${Math.log2(1 + lightTop * lightLevels).toFixed(6)}) - 1.0) / ${lightLevels.toFixed(1)}; }
    float lightArriving = 1.0;
    void getLightMap() {`,
  },
  // Read as plain numbers: the engine would take the picture for sRGB colours.
  { chunk: 'lightmapPS', from: 'dLightmap *= {STD_LIGHT_TEXTURE_DECODE}(', to: 'dLightmap *= (' },
  {
    chunk: 'lightmapPS', from: '#ifdef STD_LIGHT_VERTEX', to: `
      dLightmap = storedLight(dLightmap);
      lightArriving = dot(dLightmap, vec3(.3, .6, .1));
      #ifdef LIT_NEEDS_NORMAL
        vec3 fromWindow = vec3(${windowAt.map(v => v.toFixed(2)).join(', ')}) - vPositionW;
        vec3 fromLight = normalize(normalize(fromWindow) + vec3(0.0, .55, 0.0));
        float smoothFace = .35 + max(0.0, dot(normalize(vNormalW), fromLight));
        float roughFace = .35 + max(0.0, dot(dNormalW, fromLight));
        dLightmap *= mix(1.0, clamp(roughFace / smoothFace, .35, 1.9), ${relief.toFixed(2)});
      #endif
      #ifdef STD_LIGHT_VERTEX`,
  },
  {
    chunk: 'reflectionEnvPS', from: 'dReflection += vec4(calcReflection(reflDir, gloss), material_reflectivity);',
    to: 'dReflection += vec4(calcReflection(reflDir, gloss) * clamp(.12 + lightArriving * 1.6, 0.0, 1.0), material_reflectivity);',
  },
] as const

type Line = { readonly chunk: string; readonly from: string; readonly to: string }

/** Swap lines of the engine's shader for our own, for one material. */
export function changeShader(device: GraphicsDevice, material: StandardMaterial, lines: readonly Line[]) {
  const chunks = material.getShaderChunks('glsl'), engine = ShaderChunks.get(device, 'glsl')
  for (const { chunk, from, to } of lines) {
    const text = chunks.get(chunk) ?? engine.get(chunk) ?? ''
    if (!text.includes(from)) throw new Error(`The engine's ${chunk} no longer has "${from}"`)
    chunks.set(chunk, text.replace(from, () => to))
  }
  material.shaderChunksVersion = '2.24'
}

/** Set up a material of the baked shed. Call once its lightmap is on. */
export function litByTheRoom(device: GraphicsDevice, material: StandardMaterial) {
  changeShader(device, material, roomLines)
}
