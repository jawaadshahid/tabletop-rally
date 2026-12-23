// True colours for the cars. The shed's tone mapping (AgX) suits a dusty garage but pales anything bright: red turns
// salmon and orange turns peach. So cars are marked in the picture's alpha channel, which nothing else uses, and the
// marked pixels mostly get a different curve, Khronos PBR Neutral, which was made to show products in their real
// colours. Nothing else in the shed is marked, so nothing else changes.
import { PIXELFORMAT_RGBA16F, ShaderChunks } from 'playcanvas'
import type { CameraFrame, GraphicsDevice, StandardMaterial } from 'playcanvas'

const film = .1                         // how much of the shed's own curve a car keeps, so it still sits in the scene
// AgX alone leaves the shed looking hazy, so its result is pushed away from middle grey: its "punchy" look, but milder.
const contrast = 1.17, richness = 1.08
const exposure = .68                    // this curve is brighter than the shed's: full light would flatten white paint

/** The engine's lines this replaces. test/garage.test.mjs checks they are still there. */
export const engineLines = [
  {
    chunk: 'composePS', from: 'void main() {', to: `
    vec3 trueColour(vec3 color) {
      float least = min(color.r, min(color.g, color.b));
      color -= least < .08 ? least - 6.25 * least * least : .04;
      float peak = max(color.r, max(color.g, color.b));
      if (peak < .76) return color;
      float squeezed = 1.0 - .0576 / (peak - .52);
      return mix(vec3(squeezed), color * squeezed / peak, 1.0 / (.15 * (peak - squeezed) + 1.0));
    }
    vec3 shedColour(vec3 color) {
      vec3 toned = pow(max(toneMap(color), vec3(0.0)) / .18, vec3(${contrast.toFixed(2)})) * .18;
      return clamp(mix(vec3(dot(toned, vec3(.2126, .7152, .0722))), toned, ${richness.toFixed(2)}), 0.0, 1.0);
    }
    void main() {`,
  },
  {
    chunk: 'composePS', from: 'result = toneMap(max(vec3(0.0), result));',
    to: `result = max(vec3(0.0), result);
      result = mix(trueColour(result * ${exposure.toFixed(2)}), shedColour(result), mix(${film.toFixed(2)}, 1.0, clamp(scene.a, 0.0, 1.0)));`,
  },
  { chunk: 'composePS', from: 'gl_FragColor = vec4(result, scene.a);', to: 'gl_FragColor = vec4(result, 1.0);' },
] as const

/** Teach the tone mapping about marked pixels. Call before the frame first draws. */
export function allowTrueColours(device: GraphicsDevice, frame: CameraFrame) {
  const chunks = ShaderChunks.get(device, 'glsl')
  for (const { chunk, from, to } of engineLines) chunks.set(chunk, chunks.get(chunk)!.replace(from, to))
  // The usual, smaller format has no alpha.
  frame.rendering.renderFormats = [PIXELFORMAT_RGBA16F, ...frame.rendering.renderFormats]
}

/** Mark everything drawn with this solid material as part of a car. */
export function trueColour(material: StandardMaterial) {
  material.getShaderChunks('glsl').set('outputAlphaPS', '\n    gl_FragColor.a = 0.0;\n')
  material.shaderChunksVersion = '2.24'
}
