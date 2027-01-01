// Draws the baby: reads what art/nursery/baby.py wrote, and bends it by the joints that baby-rig.ts gives.
import { ADDRESS_CLAMP_TO_EDGE, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, GraphNode, Mat4, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, SEMANTIC_BLENDINDICES, SEMANTIC_BLENDWEIGHT, Skin, SkinInstance, StandardMaterial, Texture, TYPE_FLOAT32, TYPE_UINT8, Vec3 } from 'playcanvas'
import type { Application } from 'playcanvas'
import type { BabyLife, BabySpec } from './baby.ts'
import { about, add, babyRig, boneNames, mul, restAt, turned } from './baby-rig.ts'
import type { Holding, V } from './baby-rig.ts'

type Look = { look: 'suit' | 'skin' | 'eye'; corners: number; indices: number; low: [number, number, number]; size: number }
const metre = 545
/** Where its mouth is from the joint of its head, m: ahead of it and up. */
const mouth = [.118, .046, 0] as const

/** The file: how long its heading is, the heading (JSON), then for each look its corners (0 to 65535 across `size`), the ways they
 *  face, colours, joints and their shares, where the knitting lies (the sleepsuit's) or where on its picture (its skin's), and triangles; each starts on a fourth byte. */
function read(file: ArrayBuffer) {
  const bytes = new DataView(file), length = bytes.getUint32(0, true), heading = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as { bones: [string, string | null, number[]][]; looks: Look[] }
  if (heading.bones.map(b => b[0]).join() !== boneNames.join()) throw new Error('The baby was modelled with other joints')
  let at = 4 + length
  const next = <T extends { byteLength: number }>(Kind: new (file: ArrayBuffer, at: number, count: number) => T, count: number) => { const part = new Kind(file, at, count); at += Math.ceil(part.byteLength / 4) * 4; return part }
  return heading.looks.map(look => {
    const n = look.corners, whole = next(Uint16Array, n * 3), faces = next(Int8Array, n * 3), tint = next(Uint8Array, n * 3), joints = next(Uint8Array, n * 4), shares = next(Uint8Array, n * 4)
    const laid = look.look !== 'eye' ? next(Int16Array, n * 2) : undefined, order = next(Uint16Array, look.indices), fine = look.look === 'suit' ? 2048 : 32767
    // Where hair grows its skin does not shine: the fourth of each corner's colours is how much it may.
    const dull = look.look === 'skin' ? next(Uint8Array, n) : undefined
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), colours = new Uint8Array(n * 4), uvs = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [0, 1, 2].map(k => whole[i * 3 + k] / 65535 * look.size + look.low[k])
      // The engine's up is y, and its z comes towards the player.
      positions.set([x, z, -y], i * 3)
      normals.set([faces[i * 3] / 127, faces[i * 3 + 2] / 127, -faces[i * 3 + 1] / 127], i * 3)
      colours.set([tint[i * 3], tint[i * 3 + 1], tint[i * 3 + 2], dull ? 255 - dull[i] : 255], i * 4)
      // The picture is stored from its top row down, and the file counts up it from the bottom.
      if (laid) uvs.set(look.look === 'suit' ? [laid[i * 2] / fine, laid[i * 2 + 1] / fine] : [laid[i * 2] / fine, 1 - laid[i * 2 + 1] / fine], i * 2)
    }
    return { look: look.look, positions, normals, colours, uvs, joints: new Float32Array(joints), shares: Float32Array.from(shares, v => v / 255), order }
  })
}

export function babyModel(app: Application, file: ArrayBuffer, painted: ImageBitmap, knit: StandardMaterial | undefined, seeThrough: (solid: StandardMaterial) => StandardMaterial) {
  const device = app.graphicsDevice, root = new Entity('Baby', app)
  app.root.addChild(root)
  const bones = boneNames.map(name => { const node = new GraphNode(name); root.addChild(node); return node })
  const skin = new Skin(device, restAt.map(([x, y, z]) => new Mat4().setTranslate(-x, -z, y)), boneNames)
  // Its skin's picture: its face, ears and scalp as they were painted. What is only coloured by corner lies on a white band of it.
  const picture = new Texture(device, { name: 'Baby skin', width: painted.width, height: painted.height, format: PIXELFORMAT_SRGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, anisotropy: 8 })
  picture.setSource(painted)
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
      Object.assign(m, { gloss: .46, useSheen: true, sheen: new Color(.20, .11, .08), sheenGloss: .35, emissive: new Color(.030, .012, .008), cull: CULLFACE_NONE, diffuseMap: picture, glossVertexColor: true, glossVertexColorChannel: 'a', sheenVertexColor: true, sheenVertexColorChannel: 'aaa' })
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
  /** Its dummy, in its mouth: only the campaign's baby has one. */
  let dummy: Entity | undefined
  function suck(on: boolean) {
    if (!on) { if (dummy) dummy.enabled = false; return }
    if (!dummy) {
      dummy = new Entity('Dummy', app)
      const plastic = (r: number, g: number, b: number) => { const m = new StandardMaterial(); m.diffuse = new Color(r, g, b); m.gloss = .8; m.update(); return m }
      const blue = plastic(.18, .55, .9), white = plastic(.95, .95, .92)
      const piece = (type: 'cylinder' | 'sphere' | 'torus', material: StandardMaterial, size: number[], at: number[], turn = [0, 0, 0]) => { const node = new Entity(type, app); node.addComponent('render', { type, material }); node.setLocalScale(size[0], size[1], size[2]); node.setLocalPosition(at[0], at[1], at[2]); node.setLocalEulerAngles(turn[0], turn[1], turn[2]); dummy!.addChild(node) }
      // Along x, out of the mouth: the shield, its boss and the ring that hangs from it.
      piece('sphere', blue, [.016, .046, .068], [0, 0, 0])
      piece('sphere', white, [.020, .024, .024], [.008, 0, 0])
      piece('torus', white, [.040, .034, .040], [.016, -.014, 0], [0, 0, 78])
      bones[boneNames.indexOf('head')].addChild(dummy)
      dummy.setLocalPosition(...mouth)
    }
    dummy.enabled = true
  }
  let rig: ReturnType<typeof babyRig> | undefined, whose: BabyLife | undefined, thin = 0, drawnAt = 0
  /** `faint` is how see-through it should be, 0 to 1, when a car is behind or under it. */
  /** `tip` tips all of it head down, by so many radians, about a spot under its middle (units) and across the way it faces: for the campaign's baby, going over the side of its crib. */
  function draw(spec: BabySpec, life: BabyLife, time: number, watching: Holding, holding: Holding | undefined, faint: number, lift = 0, tip?: { by: number; x: number; y: number; z: number; heading: number }) {
    if (!rig || whose !== life) { rig = babyRig(spec, life); whose = life }
    const now = performance.now(), { at, turn } = rig.at(time, watching, holding)
    root.setPosition((spec.pen.x0 + spec.pen.x1) / 2 / metre, spec.floor / metre, (spec.pen.y0 + spec.pen.y1) / 2 / metre)
    // The joints are given with y the other way round from the room's.
    const over = tip?.by ? about([Math.sin(tip.heading), Math.cos(tip.heading), 0], tip.by) : undefined, hub: V = tip ? [tip.x / metre, -tip.y / metre, tip.z / metre] : [0, 0, 0]
    for (let i = 0; i < bones.length; i++) {
      const spot = over ? add(hub, turned(over, add(at[i], hub, -1))) : at[i], [x, y, z, w] = over ? mul(over, turn[i]) : turn[i]
      bones[i].setPosition(spot[0], spot[2] + lift, -spot[1])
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
  return { draw, applyFade, suck }
}
