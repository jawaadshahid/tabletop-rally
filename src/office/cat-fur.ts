// The cat's coat: its body drawn a few more times, each a little further out and with fewer hairs left, so that it has a
// soft edge and its hairs lie towards the tail. Shorter on the face and the paws.
import { Color, Entity, MeshInstance } from 'playcanvas'
import type { Application, RenderComponent, StandardMaterial } from 'playcanvas'
import { changeShader } from '../garage/room-light.ts'

const coats = 7

/** Changes to the engine's shader. Everything is measured on the cat as it was sculpted, in metres. */
const furLines = [
  { chunk: 'litUserDeclarationVS', from: '', to: 'uniform float fur_out;\nvarying vec3 vFur;\n' },
  {
    chunk: 'litUserMainEndVS', from: '', to: `
      vFur = vertex_position.xyz;
      float furTail = max(smoothstep(-.185, -.215, vFur.x), smoothstep(.095, .120, vFur.z));
      float furLong = .0052 * mix(.18, 1.0, smoothstep(.024, .062, distance(vFur, vec3(.226, .150, 0.0)))) * mix(.25, 1.0, max(furTail, smoothstep(.040, .085, vFur.y))) * mix(1.0, .22, smoothstep(.190, .212, vFur.y) * smoothstep(.100, .130, vFur.x));
      vec3 furTip = vFur + vertex_normal * furLong * fur_out + vec3(-.85, -.25, 0.0) * furLong * fur_out * fur_out;
      vec4 furAt = dModelMatrix * vec4(getLocalPosition(furTip), 1.0);
      vPositionW = furAt.xyz;
      gl_Position = matrix_viewProjection * furAt;`,
  },
  {
    chunk: 'litUserDeclarationPS', from: '', to: `
      uniform float fur_out;
      varying vec3 vFur;
      float furHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float furNoise(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(furHash(i), furHash(i + vec3(1, 0, 0)), f.x), mix(furHash(i + vec3(0, 1, 0)), furHash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(furHash(i + vec3(0, 0, 1)), furHash(i + vec3(1, 0, 1)), f.x), mix(furHash(i + vec3(0, 1, 1)), furHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }\n`,
  },
  {
    chunk: 'opacityPS', from: 'dAlpha = material_opacity;', to: `
      float tuft = furNoise(vFur * vec3(95.0, 300.0, 300.0) + 9.0);
      float strand = .62 * furNoise(vFur * vec3(190.0, 760.0, 760.0) + 40.0) + .38 * tuft;
      float bare = mix(.30, .74, fur_out);
      dAlpha = smoothstep(bare - .17, bare + .17, strand);`,
  },
] as const

/** Grow it on everything of `cat` that is made of fur. Returns the materials it is made of. */
export function growFur(app: Application, cat: Entity): StandardMaterial[] {
  const hairs: StandardMaterial[] = []
  for (const render of cat.findComponents('render') as RenderComponent[]) {
    const skins = (render.meshInstances ?? []).filter(i => i.material?.name === 'Fur')
    if (!skins.length) continue
    const shells: MeshInstance[] = []
    for (let k = 1; k <= coats; k++) {
      const out = k / coats, light = .70 + .32 * out                // the roots lie in the shade of the tips
      for (const skin of skins) {
        const hair = (skin.material as StandardMaterial).clone()
        hair.diffuse = new Color(light, light, light)
        changeShader(app.graphicsDevice, hair, furLines)
        hair.setParameter('fur_out', out)
        hair.alphaToCoverage = true
        hair.alphaTest = .02
        hair.update()
        hairs.push(hair)
        const shell = new MeshInstance(skin.mesh!, hair, skin.node)
        shell.skinInstance = skin.skinInstance
        shells.push(shell)
      }
    }
    const coat = new Entity('Coat', app)
    coat.addComponent('render', { castShadows: false })
    coat.render!.meshInstances = shells
    render.entity.addChild(coat)
  }
  return hairs
}
