// Draws the long grass (long-grass.ts) in rough shapes, from wherever the page puts the camera: mostly just behind the car. Everything
// is a box, nothing throws a shadow and the far end is lost in haze, so a phone has little to draw. The mower is the shared rough one.
import {
  Application, BLEND_NORMAL, Color, DEVICETYPE_WEBGL2, Entity, FOG_LINEAR, GAMMA_SRGB, StandardMaterial, TONEMAP_NEUTRAL, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import type { GarageCarModel } from '../garage/cars.ts'
import { loadModel } from '../load-model.ts'
import { watchRenderer } from '../release-renderer.ts'
import { lawn, place, runLength, running, stripes, turnLength, unitsPerMetre } from './long-grass.ts'
import type { Thing } from './long-grass.ts'
import { roughMower } from './rough-mower.ts'

const metres = 1 / unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres
/** units: how tall the long grass stands beside the road, and how long each block of it is. Two greens by turns, to show the speed. */
const grassHeight = 85, block = 300
type Spot = [x: number, y: number, z: number]
export type RunPicture = {
  /** Where the car is and how it is turned, or nothing while it is out of sight. */
  car?: { x: number; y: number; z: number; heading: number; pitch?: number; roll?: number }
  eye: Spot; look: Spot
  /** Degrees across the narrower way of the screen. */
  fov: number
  /** units along the run that the mower has cut. */
  mown: number
  boosting: boolean; jetting: boolean
  /** s, for what turns by itself. */
  clock: number
}

export async function longGrassRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel, things: Thing[]) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false
  app.autoRender = false

  const sky = new Color(.62, .78, .7)
  app.scene.ambientLight = new Color(.62, .66, .62)
  app.scene.fog.type = FOG_LINEAR
  app.scene.fog.color = sky
  app.scene.fog.start = 2.4
  app.scene.fog.end = 6.2
  const sun = new Entity('Sun', app)
  sun.addComponent('light', { type: 'directional', color: new Color(1, .96, .86), intensity: 1.15, castShadows: false })
  sun.setEulerAngles(48, 35, 0)
  app.root.addChild(sun)
  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .03, farClip: 9, clearColor: sky, toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  app.root.addChild(camera)

  const paint = (r: number, g: number, b: number, { opacity = 1, lit = true } = {}) => {
    const material = new StandardMaterial()
    material.diffuse = new Color(r, g, b)
    material.useSkybox = false
    material.gloss = .2
    if (!lit) Object.assign(material, { useLighting: false, emissive: new Color(r, g, b) })
    if (opacity < 1) Object.assign(material, { opacity, blendType: BLEND_NORMAL, depthWrite: false })
    material.update()
    return material
  }
  // What never moves is drawn together, a few calls for all of it.
  const still = app.batcher?.addGroup('Lawn', false, 2000)
  /** A box in game units: `long` by `wide` by `tall`, its middle at x, y and its foot at z, turned to `heading`. */
  function box(material: StandardMaterial, [long, wide, tall]: Spot, [x, y, z]: Spot, { heading = 0, fixed = false, on = app.root as Entity } = {}) {
    const part = new Entity()
    part.addComponent('render', { type: 'box', material, castShadows: false, receiveShadows: false })
    part.setLocalScale(long * metres, tall * metres, wide * metres)
    part.setLocalPosition(x * metres, (z + tall / 2) * metres, y * metres)
    part.setLocalEulerAngles(0, -heading * deg, 0)
    if (fixed && still) part.render!.batchGroupId = still.id
    on.addChild(part)
    return part
  }

  // ---------------------------------------------------------------- the lawn
  const { legLength, stripe, half } = lawn, legs = stripes.length, { pitDepth, dropLength } = running, thick = pitDepth + 10
  const turf = paint(.2, .42, .14), mownTurf = paint(.42, .6, .2), tall = [paint(.13, .36, .1), paint(.17, .43, .12)], dark = paint(.1, .07, .05)
  /** A piece of one stripe: from `a` to `b` along it, and from `left` to `right` of its middle. */
  const piece = (material: StandardMaterial, leg: number, a: number, b: number, left: number, right: number, height: number, foot: number) => {
    const middle = place(leg * (legLength + turnLength) + (a + b) / 2, (left + right) / 2)
    return box(material, [b - a, right - left, height], [middle.x, middle.y, foot], { fixed: true })
  }
  for (let leg = 0; leg < legs; leg++) {
    // The ground, with the drops left out of it and a dark floor at the bottom of each.
    const drops = things.filter(thing => thing.leg === leg && thing.kind === 'drop').map(drop => ({ ...drop, a: drop.s - leg * (legLength + turnLength) }))
    let from = 0
    for (const drop of [...drops, undefined]) {
      const to = drop ? drop.a : legLength
      if (to > from) piece(turf, leg, from, to, -stripe / 2, stripe / 2, thick, -thick)
      if (!drop) break
      const far = drop.a + dropLength
      if (drop.from > -stripe / 2) piece(turf, leg, drop.a, far, -stripe / 2, Math.max(-half, drop.from), thick, -thick)
      if (drop.to < stripe / 2) piece(turf, leg, drop.a, far, Math.min(half, drop.to), stripe / 2, thick, -thick)
      // Dark all the way down: floor, far wall and sides, or from behind the car the far wall reads as more lawn.
      piece(dark, leg, drop.a, far, drop.from, drop.to, 4, -pitDepth - 4)
      piece(dark, leg, far - 3, far, drop.from, drop.to, pitDepth - 1, -pitDepth)
      piece(dark, leg, drop.a, far, drop.from, drop.from + 3, pitDepth - 1, -pitDepth)
      piece(dark, leg, drop.a, far, drop.to - 3, drop.to, pitDepth - 1, -pitDepth)
      from = far
    }
    // The long grass on both sides of the road.
    for (const side of [-1, 1]) for (let a = 0, i = leg; a < legLength; a += block, i++) {
      piece(tall[i % 2], leg, a, Math.min(legLength, a + block), side > 0 ? half : -stripe / 2, side > 0 ? stripe / 2 : -half, grassHeight, 0)
    }
  }
  // The lawn beyond the stripes, and at both ends where the turns are.
  const across = legs * stripe, middleY = (legs - 1) * stripe / 2
  box(turf, [1500, across + 1600, thick], [-750, middleY, -thick], { fixed: true })
  box(turf, [1500, across + 1600, thick], [legLength + 750, middleY, -thick], { fixed: true })
  for (const side of [-1, 1]) box(turf, [legLength, 800, thick], [legLength / 2, middleY + side * (across / 2 + 400), -thick], { fixed: true })
  // The way out, at the end of the last stripe: two posts and a board.
  const end = place(runLength), post = paint(.9, .9, .86)
  for (const side of [-1, 1]) box(post, [14, 14, 150], [end.x, end.y + side * (half + 10), 0], { fixed: true })
  box(paint(.95, .75, .05), [10, half * 2 + 34, 34], [end.x, end.y, 150], { fixed: true })

  // What the mower has cut: one lighter strip a stripe, which grows as it comes.
  const cut = Array.from({ length: legs }, () => box(mownTurf, [1, 272, 1.5], [0, 0, 0]))

  // ---------------------------------------------------------------- what stands on it
  const clay = paint(.72, .36, .2), soil = paint(.3, .2, .12), steel = paint(.6, .62, .64), warning = paint(.98, .8, .08), red = paint(.86, .12, .08), ring = paint(1, .85, .2, { opacity: .55, lit: false })
  const shown = things.map(thing => {
    const at = place(thing.s, (thing.from + thing.to) / 2), wide = thing.to - thing.from, node = new Entity(thing.kind)
    node.setLocalPosition(at.x * metres, 0, at.y * metres)
    node.setLocalEulerAngles(0, -at.heading * deg, 0)
    app.root.addChild(node)
    const part = (material: StandardMaterial, size: Spot, spot: Spot) => box(material, size, spot, { on: node })
    let spins: Entity | undefined
    if (thing.kind === 'pot') {
      part(clay, [52, 52, 50], [0, 0, 0])
      part(clay, [64, 64, 12], [0, 0, 50])
      part(soil, [50, 50, 3], [0, 0, 61])
    } else if (thing.kind === 'mound') {
      part(soil, [60, 62, 14], [0, 0, 0])
      part(soil, [36, 38, 12], [0, 0, 14])
    } else if (thing.kind === 'rake') {
      part(red, [9, wide, 9], [0, 0, 5])
      for (let tooth = -wide / 2 + 8; tooth < wide / 2; tooth += 16) part(steel, [5, 4, 14], [8, tooth, 0])
    } else if (thing.kind === 'drop') {
      // A yellow board on each lip, so that the drop is seen coming.
      part(warning, [16, wide, 3], [-8, 0, 0])
      part(warning, [16, wide, 3], [dropLength + 8, 0, 0])
    } else {
      part(ring, [50, 50, 1.5], [0, 0, 1])
      spins = new Entity()
      node.addChild(spins)
      box(red, [16, 22, 30], [0, 0, 16], { on: spins })
      box(post, [18, 8, 8], [0, 0, 40], { on: spins })
    }
    return { thing, node, spins, down: false }
  })
  still && app.batcher?.generate([still.id])

  // ---------------------------------------------------------------- the car
  const car = new Entity('Car', app), shade = box(paint(0, 0, 0, { opacity: .32, lit: false }), [44, 26, 1], [0, 0, 0])
  const flame = box(paint(1, .6, .1, { lit: false }), [14, 8, 5], [-27, 0, 5], { on: car }), jets = box(paint(.5, .8, 1, { lit: false }), [26, 22, 6], [0, 0, -8], { on: car })
  app.root.addChild(car)
  type Kit = { instantiateRenderEntity(): Entity }
  let body: Entity | undefined, painted: StandardMaterial[] = []
  async function setCar(model: GarageCarModel) {
    const kit = await loadModel<Kit>(app, model.name, model.model), next = kit.instantiateRenderEntity(), copies = new Map<StandardMaterial, StandardMaterial>()
    next.setLocalScale(carScale, carScale, carScale)
    for (const render of next.findComponents('render') as RenderComponent[]) {
      render.castShadows = false
      for (const instance of render.meshInstances ?? []) {
        const from = instance.material as StandardMaterial, material = copies.get(from) ?? from.clone()
        if (!copies.has(from)) {
          copies.set(from, material)
          if (material.name === 'Paint') material.diffuse = new Color((model.tint >> 16 & 255) / 255, (model.tint >> 8 & 255) / 255, (model.tint & 255) / 255)
          material.useSkybox = false
          material.update()
        }
        instance.material = material
      }
    }
    body?.destroy()
    painted.forEach(material => material.destroy())
    painted = [...copies.values()]
    car.addChild(body = next)
  }
  await setCar(chosen)

  const mower = roughMower(app, metres)
  const eye = new Vec3(), look = new Vec3()
  let width = 0, height = 0

  function draw({ car: pose, eye: from, look: at, fov, mown, boosting, jetting, clock }: RunPicture) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    car.enabled = shade.enabled = !!pose
    if (pose) {
      car.setPosition(pose.x * metres, pose.z * metres, pose.y * metres)
      car.setEulerAngles((pose.roll ?? 0) * deg, -pose.heading * deg, (pose.pitch ?? 0) * deg)
      // Its shadow stays on the ground under it and shrinks as it rises, which is how a jump is read.
      const small = Math.max(.35, 1 - Math.max(0, pose.z) / 160)
      shade.enabled = pose.z > -10
      shade.setLocalScale(44 * small * metres, metres, 26 * small * metres)
      shade.setLocalPosition(pose.x * metres, 1.2 * metres, pose.y * metres)
      shade.setLocalEulerAngles(0, -pose.heading * deg, 0)
    }
    flame.enabled = boosting
    jets.enabled = jetting
    for (const each of shown) {
      const { thing, node, spins } = each
      if (thing.kind === 'jet') {
        node.enabled = !thing.done
        spins?.setLocalEulerAngles(0, clock * 140, 0)
        spins?.setLocalPosition(0, (6 + Math.sin(clock * 4) * 4) * metres, 0)
      } else if (thing.hit !== each.down) {
        // Knocked over, or stood up again for another try.
        each.down = thing.hit
        node.setLocalScale(1, thing.hit ? .25 : 1, 1)
      }
    }
    for (const [leg, strip] of cut.entries()) {
      const start = leg * (legLength + turnLength), done = Math.max(0, Math.min(legLength, mown - start))
      strip.enabled = done > 1
      if (!strip.enabled) continue
      const middle = place(start + done / 2)
      strip.setLocalScale(done * metres, 1.5 * metres, 272 * metres)
      strip.setLocalPosition(middle.x * metres, .75 * metres, middle.y * metres)
    }
    // Across the narrower way of the screen, so that the whole road is in view on a phone held upright.
    camera.camera!.horizontalFov = w < h
    camera.camera!.fov = fov
    camera.setPosition(eye.set(from[0] * metres, from[2] * metres, from[1] * metres))
    camera.lookAt(look.set(at[0] * metres, at[2] * metres, at[1] * metres))
    app.render()
  }
  return { app, draw, setCar, mower }
}
