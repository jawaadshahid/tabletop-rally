// The pressure washer's water: a jet of droplets and mist across the lane, and the wet patch it leaves.
// Everything is a function of the seconds since it was set off, so nothing here needs its own state.
import { ADDRESS_CLAMP_TO_EDGE, BLEND_NORMAL, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { inside } from './warm-up.ts'
import { washerJet, washerWarn, wetness } from './garage-physics.ts'
import type { GarageWasher, GarageWater } from './garage-physics.ts'

const drops = 620, mist = 150, count = drops + mist
const nozzleHeight = .043     // metres
const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }

/** An unlit see-through material that takes its colour and strength from the mesh. */
export function plain(name: string) {
  const m = new StandardMaterial()
  m.name = name
  m.useLighting = m.useSkybox = m.depthWrite = false
  m.diffuse = Color.BLACK
  m.emissive = Color.WHITE
  m.emissiveVertexColor = m.opacityVertexColor = true
  m.opacityVertexColorChannel = 'a'
  m.blendType = BLEND_NORMAL
  m.cull = CULLFACE_NONE
  m.update()
  return m
}

/** A soft round dot, so drops have no corners and mist or dust runs together. */
export function softDot(app: AppBase) {
  const size = 32, dot = new Uint8Array(size * size * 4).fill(255)
  for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) {
    const r = Math.hypot(u - 15.5, v - 15.5) / 15.5
    dot[(v * size + u) * 4 + 3] = r >= 1 ? 0 : Math.round(255 * (1 - r * r) ** 2)
  }
  return new Texture(app.graphicsDevice, { name: 'Soft dot', width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true,
    addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, levels: [dot] })
}

export function washerSpray(app: AppBase, washer: GarageWasher, scale: number) {
  const node = (name: string, mesh: Mesh, material: StandardMaterial) => {
    const entity = new Entity(name, app)
    entity.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
    entity.enabled = false
    app.root.addChild(entity)
    return entity
  }
  const soft = softDot(app)
  const { jet } = washer
  const x0 = (jet.x - jet.halfX) * scale, y0 = jet.y * scale, reach = 2 * jet.halfX * scale

  // The wet patch: a lobed sheet that darkens the concrete, with a paler sheen where the window catches it.
  const rings = 6, around = 48
  const patch = new Mesh(app.graphicsDevice)
  const flat: number[] = [], shade: number[] = [], faces: number[] = []
  for (let r = 0; r <= rings; r++) for (let k = 0; k < around; k++) {
    const a = 2 * Math.PI * k / around, t = r / rings
    const lobe = 1 + .10 * Math.sin(3 * a + 1) + .07 * Math.sin(7 * a) + .04 * Math.sin(13 * a + 2)
    flat.push(x0 + reach * (.53 + .52 * t * lobe * Math.cos(a)), .0022, y0 + jet.halfY * 1.9 * scale * t * lobe * Math.sin(a))
    const sheen = Math.max(0, Math.sin(3 * a + 7 * t) - .55) * (t > .2 && t < .85 ? 22 : 0)
    shade.push(4 + sheen, 5 + sheen, 6 + sheen, r === rings ? 0 : r === rings - 1 ? 120 : 150)
    if (r < rings) {
      const b = r * around + (k + 1) % around, c = r * around + k
      faces.push(c, c + around, b, b, c + around, b + around)
    }
  }
  patch.setPositions(flat)
  patch.setColors32(shade)
  patch.setIndices(faces)
  patch.update()
  const wetMaterial = plain('Washer wet floor')
  const wetNode = node('Washer wet floor', patch, wetMaterial)

  const spray = new Mesh(app.graphicsDevice)
  spray.clear(true, false, count * 6)
  const positions = new Float32Array(count * 18), colours = new Uint8Array(count * 24)
  spray.setPositions(positions)
  spray.setColors32(colours)
  spray.setUvs(0, Array.from({ length: count }, () => [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]).flat())
  spray.update()
  const water = plain('Washer spray')
  water.opacityMap = soft
  water.opacityMapChannel = 'a'
  water.update()
  const sprayNode = node('Washer spray', spray, water)
  // The sheet covers the whole lane whatever the first frame held, so it is never culled by an empty box.
  sprayNode.render!.meshInstances[0].cull = false

  return (water: GarageWater, brightness: number) => {
    const wet = wetness(water)
    wetNode.enabled = wet > 0
    if (wet) {
      wetMaterial.opacity = inside(Math.sqrt(wet))
      wetMaterial.update()
    }
    const t = water.clock, spitting = t < washerWarn
    sprayNode.enabled = t < washerWarn + washerJet + .35
    if (!sprayNode.enabled) return
    for (let i = 0; i < count; i++) {
      const fog = i >= drops, life = fog ? .34 : .16
      const cycle = t / life + hash(i, 1), age = cycle - Math.floor(cycle), born = t - age * life, n = Math.floor(cycle) + i * 7
      const strong = born >= washerWarn && born < washerWarn + washerJet
      // Before the jet comes the nozzle only spits a few drops a hand's width out.
      const weak = spitting && born > 0 && !fog && i % 9 === 0
      let alpha = 0, x = 0, y = 0, z = 0, long = 0, wide = 0
      if (strong || weak) {
        const far = weak ? .22 : 1, spread = (hash(n, 2) - .5) * 2
        const start = fog ? .55 + .4 * hash(n, 3) : 0
        const along = fog ? start + .16 * age : age * (.9 + .15 * hash(n, 3))
        x = x0 + reach * far * along
        y = y0 + spread * (.006 + (fog ? .085 : .058) * along * (fog ? 1 + age : 1))
        z = nozzleHeight * (1 - .75 * along * along) + (fog ? .05 * age * hash(n, 4) : (hash(n, 4) - .5) * .02 * along)
        long = fog ? .022 + .045 * age : weak ? .006 : .016 + .022 * hash(n, 5)
        wide = fog ? long : .0022 + .0040 * along
        alpha = fog ? 62 * (1 - age) * Math.min(1, age * 6) : 200 * (1 - .5 * along)
      }
      // Two flat triangles lying level: the camera looks almost straight down.
      const corners = [[-long, -wide], [long, -wide], [-long, wide], [-long, wide], [long, -wide], [long, wide]]
      const level = Math.max(.004, z)
      for (let k = 0; k < 6; k++) {
        positions.set([x + corners[k][0], level, y + corners[k][1]], (i * 6 + k) * 3)
        colours.set([225 * brightness, 236 * brightness, 245 * brightness, alpha], (i * 6 + k) * 4)
      }
    }
    spray.setPositions(positions)
    spray.setColors32(colours)
    spray.update()
  }
}
