// Draws whoever is asleep: reads what art/bedroom/export_sleeper.py wrote out of sleeper.blend, and bends it by where sleeper.ts and `armAt` say their joints are, so that what a car hits is
// what is seen. It is one skin from the head to the finger tips, so nothing comes apart however they lie.
import { ADDRESS_CLAMP_TO_EDGE, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, GraphNode, Mat4, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, Quat, SEMANTIC_BLENDINDICES, SEMANTIC_BLENDWEIGHT, Skin, SkinInstance, StandardMaterial, TYPE_FLOAT32, TYPE_UINT8, Texture, Vec3 } from 'playcanvas'
import type { AppBase, GraphicsDevice } from 'playcanvas'
import { changeShader } from '../garage/room-light.ts'
import { hemPlaces } from './duvet-view.ts'
import type { armAt } from './hazards.ts'
import { framesOf, joints } from './sleeper.ts'
import type { SleeperPose, SleeperSpec } from './sleeper.ts'

export type Look = { look: 'skin' | 'hair' | 'shirt'; corners: number; indices: number; low: [number, number, number]; size: number }
const names = ['chest', 'head', 'upperArm', 'foreArm', 'hand', 'shoulder'], deg = 180 / Math.PI

/** The file: how long its heading is, the heading (JSON), then for each look its corners (0 to 65535 across `size`), the ways they face, colours, joints and
 *  their shares, places on the picture, and triangles; each starts on a fourth byte. */
export function readBody(file: ArrayBuffer, names: readonly string[]) {
  const length = new DataView(file).getUint32(0, true), heading = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as { joints: [string, number[]][]; looks: Look[] }
  if (heading.joints.map(j => j[0]).join() !== names.join()) throw new Error('The sleeper was modelled with other joints')
  let at = 4 + length
  const next = <T extends { byteLength: number }>(Kind: new (file: ArrayBuffer, at: number, count: number) => T, count: number) => { const part = new Kind(file, at, count); at += Math.ceil(part.byteLength / 4) * 4; return part }
  return { rest: heading.joints.map(j => j[1]), looks: heading.looks.map(({ look, corners: n, indices, low, size }) => {
    const whole = next(Uint16Array, n * 3), faces = next(Int8Array, n * 3), tint = next(Uint8Array, n * 3), bones = next(Uint8Array, n * 4), shares = next(Uint8Array, n * 4), laid = next(Uint16Array, n * 2), order = next(Uint16Array, indices)
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), colours = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [0, 1, 2].map(k => whole[i * 3 + k] / 65535 * size + low[k])
      positions.set([x, z, -y], i * 3)
      normals.set([faces[i * 3] / 127, faces[i * 3 + 2] / 127, -faces[i * 3 + 1] / 127], i * 3)
      colours.set([tint[i * 3], tint[i * 3 + 1], tint[i * 3 + 2], 255], i * 4)
    }
    return { look, positions, normals, colours, uvs: Float32Array.from(laid, (v, i) => i % 2 ? 1 - v / 65535 : v / 65535), bones: Uint8Array.from(bones), shares: Float32Array.from(shares, v => v / 255), order }
  }) }
}

/** What lies under the duvet is left out, or an elbow would show through it wherever the cloth was laid a hair too low. */
const underDuvet = [{ chunk: 'opacityPS', from: 'void getOpacity() {', to: `
    uniform float hemLine[${hemPlaces}];
    uniform vec3 hemFrom;
    void getOpacity() {
      float hemAt = clamp((vPositionW.x - hemFrom.x) * hemFrom.y, 0.0, ${(hemPlaces - 1).toFixed(1)});
      int hemI = int(min(hemAt, ${(hemPlaces - 2).toFixed(1)}));
      if (vPositionW.z > mix(hemLine[hemI], hemLine[hemI + 1], hemAt - float(hemI)) + hemFrom.z) discard;` }] as const

export function bodyPicture(device: GraphicsDevice, from: ImageBitmap) {
  const t = new Texture(device, { name: 'Sleeper', width: from.width, height: from.height, format: PIXELFORMAT_SRGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, anisotropy: 8 })
  t.setSource(from)
  return t
}
export function bodyLook(look: Look['look'], picture: Texture, hairs: Texture, weave?: StandardMaterial) {
  const m = new StandardMaterial()
  m.name = 'Sleeper ' + look
  m.useMetalness = true
  m.metalness = 0
  if (look === 'hair') { m.diffuseVertexColor = m.vertexColorGamma = true; m.gloss = .2; m.specularityFactor = .3; m.cull = CULLFACE_NONE; m.diffuseMap = m.opacityMap = hairs; m.opacityMapChannel = 'a'; m.alphaTest = .36 } else { m.diffuseMap = picture; m.diffuse = new Color(.75, .77, .81) }
  // Skin lets a little light through: it is never quite dark, and warm where it is.
  if (look === 'skin') Object.assign(m, { gloss: .36, useSheen: true, sheen: new Color(.16, .08, .06), sheenGloss: .35, emissive: new Color(.48, .43, .42), emissiveMap: picture })
  if (look === 'shirt') { m.gloss = .10; m.cull = CULLFACE_NONE; if (weave?.normalMap) { m.normalMap = weave.normalMap; m.normalMapTiling.set(26, 13); m.bumpiness = .5 } }
  m.alphaTest ||= .02                                               // so that the shadow it casts leaves the same out: a shadow asks only how see-through a thing is
  return m
}
export function bodyMeshes(device: GraphicsDevice, looks: ReturnType<typeof readBody>['looks'], skin: Skin, bones: GraphNode[], material: (look: Look['look']) => StandardMaterial) {
  return looks.map(part => {
    const mesh = new Mesh(device), n = part.positions.length / 3
    mesh.setPositions(part.positions)
    mesh.setNormals(part.normals)
    mesh.setUvs(0, part.uvs)
    mesh.setColors32(part.colours)
    mesh.setVertexStream(SEMANTIC_BLENDINDICES, part.bones, 4, n, TYPE_UINT8)
    mesh.setVertexStream(SEMANTIC_BLENDWEIGHT, part.shares, 4, n, TYPE_FLOAT32)
    mesh.setIndices(part.order)
    mesh.update()
    mesh.skin = skin
    const instance = new MeshInstance(mesh, material(part.look)), bent = new SkinInstance(skin)
    bent.bones = bones
    instance.skinInstance = bent
    // They reach out of any box drawn round them as they were modelled.
    instance.setCustomAabb(new BoundingBox(new Vec3(), new Vec3(1, 1, 1)))
    instance.cull = false
    return instance
  })
}

export function sleeperModel(app: AppBase, spec: SleeperSpec, bed: { x0: number; x1: number }, hem: Float32Array, bedHigh: number, pillowHigh: number, metres: number, file: ArrayBuffer, painted: ImageBitmap, strands: ImageBitmap, weave?: StandardMaterial) {
  const device = app.graphicsDevice, root = new Entity('Sleeper', app), { rest, looks } = readBody(file, names)
  app.root.addChild(root)
  const bones = names.map(name => { const node = new GraphNode(name); root.addChild(node); return node })
  const skin = new Skin(device, rest.map(([x, y, z]) => new Mat4().setTranslate(-x, -z, y)), names)
  const picture = bodyPicture(device, painted), hairs = bodyPicture(device, strands)
  const material = (look: Look['look']) => { const m = bodyLook(look, picture, hairs, weave); changeShader(device, m, underDuvet); m.update(); return m }
  const hemFrom = new Float32Array([bed.x0 * metres, (hemPlaces - 1) / ((bed.x1 - bed.x0) * metres), 0]), drawn: { instance: MeshInstance }[] = []
  const instances = bodyMeshes(device, looks, skin, bones, material)
  root.addComponent('render', { castShadows: true, meshInstances: instances })
  for (const instance of instances) drawn.push({ instance })

  const base = new Quat().setFromAxisAngle(Vec3.UP, -90), roll = new Quat(), nod = new Quat(), turned = new Quat(), at = new Vec3(), off = new Vec3(), mat = new Mat4()
  const engine = (v: { x: number; y: number; z: number }, to: Vec3) => to.set(v.x, v.z, v.y)
  const along = new Vec3(), up = new Vec3(), across = new Vec3()
  /** A bone that was modelled along the engine's -z, with its outside up, laid from one spot to another. */
  function lay(bone: GraphNode, from: Vec3, way: Vec3, outside: Vec3) {
    along.copy(way).normalize()
    up.copy(outside).sub(off.copy(along).mulScalar(outside.dot(along)))
    if (up.length() < 1e-3) up.copy(Vec3.UP)
    up.normalize()
    across.cross(along, up)
    // Its own x, y and z axes as they lie now: z runs against the arm.
    mat.data.set([across.x, across.y, across.z, 0, up.x, up.y, up.z, 0, -along.x, -along.y, -along.z, 0, 0, 0, 0, 1])
    bone.setPosition(from.x * metres, from.y * metres, from.z * metres)
    bone.setRotation(turned.setFromMat4(mat))
  }
  const shoulder = new Vec3(), elbow = new Vec3(), wrist = new Vec3(), way = new Vec3(), bend = new Vec3(), flat = new Vec3()
  /** `breath` runs from -1 to 1, and `twitch` is how hard they are stirring, 0 to 1. */
  function draw(pose: SleeperPose, arm: ReturnType<typeof armAt>, breath: number, twitch: number) {
    const { head, spot, chest: chestAt } = framesOf(spec, pose, pillowHigh, arm.leans)
    // The chest: about the line of their spine.
    roll.setFromAxisAngle(Vec3.BACK, -(chestAt.turn + twitch * .03) * deg).mul(base)
    const [cx, cy, cz] = rest[0], c = spot([cx, cy, cz])
    bones[0].setPosition(c.x * metres, (c.z + bedHigh + breath * .8) * metres, c.y * metres)
    bones[0].setRotation(roll)
    const swell = 1 + .012 * breath
    bones[0].setLocalScale(1, swell, swell)
    // The head: turned a little further, its chin a little down, about where it lies on the pillow.
    roll.setFromAxisAngle(Vec3.BACK, -(head.turn + twitch * .06) * deg).mul(base).mul(nod.setFromAxisAngle(Vec3.BACK, -11 - .5 * breath))
    const [hx, hy, hz] = rest[1]
    roll.transformVector(at.set(hx, hz - joints.face, -hy), at)
    bones[1].setPosition(head.x * metres + at.x, (head.z + bedHigh) * metres + at.y, head.y * metres + at.z)
    bones[1].setRotation(roll)
    engine(arm.shoulder, shoulder); engine(arm.elbow, elbow); engine(arm.wrist, wrist); engine(arm.bend, bend)
    hemFrom[2] = 16 * metres                                      // the arm too: it comes out from under the duvet's top edge, not up through it
    for (const { instance } of drawn) { instance.setParameter('hemLine[0]', hem); instance.setParameter('hemFrom', hemFrom) }
    lay(bones[2], shoulder, way.sub2(elbow, shoulder), bend)
    lay(bones[3], elbow, way.sub2(wrist, elbow), bend)
    bones[5].setPosition(bones[2].getPosition())
    bones[5].setRotation(turned.slerp(bones[0].getRotation(), bones[2].getRotation(), .5))
    // The hand goes on along the arm, and flattens as it comes down.
    way.sub2(wrist, elbow).normalize()
    flat.set(way.x, 0, way.z).normalize()
    way.lerp(way, flat, Math.max(0, (arm.reach - .6) / .4, 1 - arm.reach * 5))
    lay(bones[4], wrist, way, bend.lerp(bend, Vec3.UP, Math.min(1, arm.reach * 1.5)))
  }
  return { node: root, draw }
}
