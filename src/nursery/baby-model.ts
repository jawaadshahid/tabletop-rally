// Draws the baby: reads what art/nursery/baby.py wrote, and bends it by the joints that baby-rig.ts gives.
import { BoundingBox, CULLFACE_NONE, Color, Entity, GraphNode, Mat4, Mesh, MeshInstance, SEMANTIC_BLENDINDICES, SEMANTIC_BLENDWEIGHT, Skin, SkinInstance, StandardMaterial, TYPE_FLOAT32, TYPE_UINT8, Vec3 } from 'playcanvas'
import type { Application } from 'playcanvas'
import type { BabyLife, BabySpec } from './baby.ts'
import { babyRig, boneNames, restAt } from './baby-rig.ts'
import type { Holding } from './baby-rig.ts'

type Look = { look: 'suit' | 'skin' | 'eye'; corners: number; indices: number; low: [number, number, number]; size: number }
const metre = 545

/** The file: how long its heading is, the heading (JSON), then for each look its corners (0 to 65535 across `size`), the ways they
 *  face, colours, joints and their shares, where the knitting lies (the sleepsuit's only), and triangles; each starts on a fourth byte. */
function read(file: ArrayBuffer) {
  const bytes = new DataView(file), length = bytes.getUint32(0, true), heading = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as { bones: [string, string | null, number[]][]; looks: Look[] }
  if (heading.bones.map(b => b[0]).join() !== boneNames.join()) throw new Error('The baby was modelled with other joints')
  let at = 4 + length
  const next = <T extends { byteLength: number }>(Kind: new (file: ArrayBuffer, at: number, count: number) => T, count: number) => { const part = new Kind(file, at, count); at += Math.ceil(part.byteLength / 4) * 4; return part }
  return heading.looks.map(look => {
    const n = look.corners, whole = next(Uint16Array, n * 3), faces = next(Int8Array, n * 3), tint = next(Uint8Array, n * 3), joints = next(Uint8Array, n * 4), shares = next(Uint8Array, n * 4)
    const laid = look.look === 'suit' ? next(Int16Array, n * 2) : undefined, order = next(Uint16Array, look.indices)
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), colours = new Uint8Array(n * 4), uvs = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [0, 1, 2].map(k => whole[i * 3 + k] / 65535 * look.size + look.low[k])
      // The engine's up is y, and its z comes towards the player.
      positions.set([x, z, -y], i * 3)
      normals.set([faces[i * 3] / 127, faces[i * 3 + 2] / 127, -faces[i * 3 + 1] / 127], i * 3)
      colours.set([tint[i * 3], tint[i * 3 + 1], tint[i * 3 + 2], 255], i * 4)
      if (laid) uvs.set([laid[i * 2] / 2048, laid[i * 2 + 1] / 2048], i * 2)
    }
    return { look: look.look, positions, normals, colours, uvs, joints: new Float32Array(joints), shares: Float32Array.from(shares, v => v / 255), order }
  })
}

export function babyModel(app: Application, file: ArrayBuffer, knit: StandardMaterial | undefined, seeThrough: (solid: StandardMaterial) => StandardMaterial) {
  const device = app.graphicsDevice, root = new Entity('Baby', app)
  app.root.addChild(root)
  const bones = boneNames.map(name => { const node = new GraphNode(name); root.addChild(node); return node })
  const skin = new Skin(device, restAt.map(([x, y, z]) => new Mat4().setTranslate(-x, -z, y)), boneNames)
  const material = (look: Look['look']) => {
    const m = new StandardMaterial()
    m.name = 'Baby ' + look
    m.diffuseVertexColor = m.vertexColorGamma = m.useMetalness = true
    m.metalness = 0
    if (look === 'suit') {
      m.gloss = .12
      if (knit) { m.diffuseMap = knit.diffuseMap; m.normalMap = knit.normalMap; m.bumpiness = .8 }
    } else if (look === 'skin') {
      // Skin lets a little light through: it is never quite dark, and warm where it is.
      Object.assign(m, { gloss: .46, useSheen: true, sheen: new Color(.20, .11, .08), sheenGloss: .35, emissive: new Color(.030, .012, .008), cull: CULLFACE_NONE })
    } else m.gloss = .93
    m.update()
    return m
  }
  const parts = read(file).map(part => {
    const mesh = new Mesh(device), n = part.positions.length / 3
    mesh.setPositions(part.positions)
    mesh.setNormals(part.normals)
    mesh.setUvs(0, part.uvs)
    mesh.setColors32(part.colours)
    mesh.setVertexStream(SEMANTIC_BLENDINDICES, Uint8Array.from(part.joints), 4, n, TYPE_UINT8)
    mesh.setVertexStream(SEMANTIC_BLENDWEIGHT, part.shares, 4, n, TYPE_FLOAT32)
    mesh.setIndices(part.order)
    mesh.update()
    mesh.skin = skin
    const solid = material(part.look), instance = new MeshInstance(mesh, solid), bent = new SkinInstance(skin)
    bent.bones = bones
    instance.skinInstance = bent
    // It reaches out of any box drawn round it as it was modelled.
    instance.setCustomAabb(new BoundingBox(new Vec3(), new Vec3(1.1, 1.1, 1.1)))
    instance.cull = false
    return { instance, solid, glass: seeThrough(solid) }
  })
  root.addComponent('render', { meshInstances: parts.map(p => p.instance), castShadows: true })
  let rig: ReturnType<typeof babyRig> | undefined, whose: BabyLife | undefined, thin = 0, drawnAt = 0
  /** `faint` is how see-through it should be, 0 to 1, when a car is behind or under it. */
  function draw(spec: BabySpec, life: BabyLife, time: number, watching: Holding, holding: Holding | undefined, faint: number) {
    if (!rig || whose !== life) { rig = babyRig(spec, life); whose = life }
    const now = performance.now(), { at, turn } = rig.at(time, watching, holding)
    root.setPosition((spec.pen.x0 + spec.pen.x1) / 2 / metre, spec.floor / metre, (spec.pen.y0 + spec.pen.y1) / 2 / metre)
    for (let i = 0; i < bones.length; i++) {
      bones[i].setPosition(at[i][0], at[i][2], -at[i][1])
      const [x, y, z, w] = turn[i]
      bones[i].setRotation(x, z, -y, w)
    }
    const step = Math.min(1, (now - drawnAt) / 200)
    drawnAt = now
    thin = faint > thin ? Math.min(faint, thin + step) : Math.max(faint, thin - step)
    applyFade()
  }
  // Warm-up can draw the transparent materials without advancing the live fade or the rig.
  function applyFade(amount = thin) {
    for (const { instance, solid, glass } of parts) {
      instance.material = amount ? glass : solid
      instance.drawBucket = amount ? 101 : 127
      if (amount) instance.setParameter('material_opacity', 1 - amount)
      else instance.deleteParameter('material_opacity')
    }
    root.enabled = amount < .95
  }
  return { draw, applyFade }
}
