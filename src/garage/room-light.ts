// How the baked shed takes its light. Three things the engine does not do by itself:
// - reads the lightmap's compact brightness scale (save_light in art/garage/export_garage.py)
// - lets relief maps catch the light: the lightmap was baked on smooth faces, so without this a dent or a wood grain
//   shows only in reflections. The light is taken to come from the way of the key light, "Key" in build_garage_blend.py.
// - dims reflections where little light arrives, so dark corners do not shine, and on dull surfaces, over which the
//   panorama's tube lights would spread a grey haze.
import { BoundingBox, CUBEPROJ_BOX, ShaderChunks, Vec3 } from 'playcanvas'
import type { GraphicsDevice, StandardMaterial } from 'playcanvas'

// save_light in export_garage.py stores log2(1 + light * levels) / log2(1 + top * levels).
export const lightLevels = 40, lightTop = 10
// The middle of the window, in metres (x, up, z), and the way to the key light, raised a little for the light from above.
const windowAt = [.3, 1.45, -3.2]
const toKey = [.20, .72, -.66]
const relief = .85
// The two strip lights on the ceiling, as in render_env in export_garage.py.
const tubes = { height: 2.30, middle: -.3, half: 2.3, at: [.75, -1.35], glow: 45 }
// The panorama was taken from here, and the ceiling and walls stand this far from it: with that, the lights slide over
// a puddle as the car goes by, instead of travelling along with it.
const room = new BoundingBox(new Vec3(.2, .35, .3), new Vec3(4.2, 2.1, 3.3))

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
      // The bench under the window gets ten times the light of the floor. Ease off above ordinary brightness, as an eye does.
      float glare = max(dLightmap.r, max(dLightmap.g, dLightmap.b));
      if (glare > .8) dLightmap *= (.8 + (glare - .8) / (1.0 + (glare - .8) * .55)) / glare;
      // Even the darkest corner keeps a little light, or the inside of a tyre is a black hole on the screen.
      dLightmap += vec3(.020, .019, .018) * exp(-glare / .05);
      lightArriving = dot(dLightmap, vec3(.3, .6, .1));
      #ifdef LIT_NEEDS_NORMAL
        vec3 fromLight = vec3(${toKey.map(v => v.toFixed(2)).join(', ')});
        float smoothFace = .35 + max(0.0, dot(normalize(vNormalW), fromLight));
        float roughFace = .35 + max(0.0, dot(dNormalW, fromLight));
        dLightmap *= mix(1.0, clamp(roughFace / smoothFace, .35, 1.9), ${relief.toFixed(2)});
      #endif
      #ifdef STD_LIGHT_VERTEX`,
  },
  {
    chunk: 'reflectionEnvPS', from: 'dReflection += vec4(calcReflection(reflDir, gloss), material_reflectivity);',
    to: `
      // A liquid takes only the room's dim shapes from the panorama, blurred: its lamps come from lampsMirrored,
      // and the panorama's own show up in a mirror as blocks.
      // They are looked up from where the liquid lies, not from the middle of the shed, so they shift across a puddle.
      float wet = smoothstep(.85, .92, gloss);
      vec3 lookedAt = vPositionW + reflDir * ((${tubes.height.toFixed(2)} - vPositionW.y) / max(reflDir.y, .15));
      vec3 mirrored = calcReflection(normalize(mix(reflDir, normalize(lookedAt - vec3(0.0, .6, 0.0)), wet)), min(gloss, .72)) * mix(mix(.16, .85, smoothstep(.35, .80, gloss)), .11, smoothstep(.87, .93, gloss));
      mirrored += lampsMirrored(reflDir, gloss) * smoothstep(.70, .88, gloss);
      dReflection += vec4(mirrored * clamp(.10 + lightArriving * 1.6, 0.0, 1.0), material_reflectivity);`,
  },
  {
    chunk: 'reflectionEnvPS', from: 'void addReflection(vec3 reflDir, float gloss) {', to: `
      // A liquid is a mirror, and the panorama is too coarse for one. So the two ceiling tubes and the window are found
      // exactly: where the reflected ray meets the ceiling or the back wall, and how far that is from a lamp.
      vec3 lampsMirrored(vec3 ray, float gloss) {
        vec3 seen = vec3(0.0);
        // On a thin bar the ray swings right round within a pixel or two: spread the lamp over them, or it is a broken hairline.
        float spread = .004 + (1.0 - gloss) * .35 + min(.8, 1.2 * length(fwidth(ray)));
        if (ray.y > .05) {
          float far = (${tubes.height.toFixed(2)} - vPositionW.y) / ray.y;
          vec2 at = vPositionW.xz + ray.xz * far;
          float blur = .012 + spread * far;
          float along = max(abs(at.x - ${tubes.middle.toFixed(2)}) - ${tubes.half.toFixed(2)}, 0.0);
          vec2 across = max(abs(vec2(at.y) - vec2(${tubes.at.map(v => v.toFixed(2)).join(', ')})) - .022, 0.0);
          vec2 off = length(vec2(along, 0.0)) + across;
          vec2 glow = 1.0 - smoothstep(vec2(0.0), vec2(blur), off);
          seen += vec3(.95, .97, 1.0) * ${tubes.glow.toFixed(1)} * (glow.x + glow.y) * .022 / (.022 + blur * .5);
        }
        if (ray.z < -.05) {
          float far = (${windowAt[2].toFixed(2)} - vPositionW.z) / ray.z;
          vec2 at = vPositionW.xy + ray.xy * far - vec2(${windowAt[0].toFixed(2)}, ${windowAt[1].toFixed(2)});
          float blur = .01 + spread * far;
          vec2 pane = 1.0 - smoothstep(vec2(.90, .45) - blur, vec2(.90, .45) + blur, abs(at));
          float bars = smoothstep(.015, .03 + blur, abs(abs(at.x) - .30));
          seen += vec3(.80, .90, 1.0) * 7.0 * pane.x * pane.y * bars;
        }
        return seen;
      }
      void addReflection(vec3 reflDir, float gloss) {`,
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
  material.cubeMapProjection = CUBEPROJ_BOX
  material.cubeMapProjectionBox = room
}
