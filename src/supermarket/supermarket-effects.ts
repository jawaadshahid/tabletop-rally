// What moves in the Supermarket: models from art/supermarket/moving.py, the checkout's belt, and cold air, spray and a few lights, which
// are pictures that grow and shrink with the hazards' clock (hazards.ts). Nothing here is simulated, and nothing touches a car.
import { ADDRESS_REPEAT, BLEND_ADDITIVEALPHA, BLEND_NORMAL, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import { soft } from '../kitchen/fire.ts'
import type { Sketch } from '../living/sketch.ts'
import { beltAt, lidAt, lidPlace, mistAt, orangesAt, trolleyAt } from './hazards.ts'
import type { SupermarketClock, SupermarketHazards } from './hazards.ts'
import { condensation, glazier } from './glass.ts'
import { supermarket } from './supermarket-course.ts'

type Thing = (name: string, g: string | undefined, ...parts: [string | StandardMaterial, (sketch: Sketch) => void][]) => Entity
type Place = (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void
type Seen = { x: number; y: number; z: number }
const metres = 1 / supermarket.track.unitsPerMetre
const clamp = (v: number) => Math.max(0, Math.min(1, v))
/** A number between 0 and 1 that is always the same for the same `n`. */
const chance = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }

/** Something that shines by itself, or is see-through. */
function shine(c: string, opacity = 1, adds = false) {
  const material = new StandardMaterial()
  material.diffuse = new Color(0, 0, 0)
  material.emissive = new Color().fromString(c)
  material.useLighting = material.useSkybox = false
  material.opacity = opacity
  if (opacity < 1) {
    material.blendType = adds ? BLEND_ADDITIVEALPHA : BLEND_NORMAL
    material.depthWrite = false
  }
  material.update()
  return material
}
function fade(material: StandardMaterial, opacity: number) {
  if (Math.abs(material.opacity - opacity) < .004) return
  material.opacity = opacity
  material.update()
}

/** The belt's rubber: black, with the fine ribs of its weave, a few scuffs, and the join where its ends were welded. It repeats along u. */
function beltPicture(app: AppBase) {
  const w = 512, h = 128, pixels = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w, v = j / h
    const rib = .5 + .5 * Math.sin(u * Math.PI * 2 * 96), grain = chance(i * 7.31 + j * 3.17) - .5, scuff = Math.max(0, chance(Math.floor(u * 37) * 5.1 + Math.floor(v * 9) * 1.7) - .93) * 6
    const join = Math.abs(u - .5) < .006 ? .1 : Math.abs(u - .5 - v * .012) < .0025 ? -.05 : 0, wear = .035 * Math.exp(-(((v - .5) / .22) ** 2))
    const light = .085 + .022 * rib + .02 * grain + .05 * scuff + join + wear
    pixels.set([light, light * 1.02, light * 1.05].map(c => Math.round(255 * clamp(c))).concat(255), (j * w + i) * 4)
  }
  return new Texture(app.graphicsDevice, { name: 'Checkout belt', width: w, height: h, format: PIXELFORMAT_RGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR,
    addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT, anisotropy: 8, levels: [pixels] })
}

export function supermarketEffects(app: AppBase, spec: SupermarketHazards, { thing, model, place, doors }: { thing: Thing; model: (name: string) => Entity; place: Place; doors: readonly { x: number; y: number; z1: number; halfX: number; halfY: number }[] }) {
  const { trolley, oranges, lids, belt, scanner, lamp, mist, cold } = spec
  const grow = (node: Entity, x: number, y = x, up = x) => node.setLocalScale(Math.max(.001, x), Math.max(.001, up), Math.max(.001, y))
  const dim = (node: Entity, opacity: number) => node.render!.meshInstances[0].setParameter('material_opacity', opacity)

  // The runaway trolley.
  const cart = model('trolley')
  // Soft shadows that keep small things on the floor: the sun's own are too fine for an orange.
  const { make: shadowy } = soft(app, 'puff', '#1c1610', metres)
  const cartShade = shadowy('Trolley shadow', trolley.halfLong * 1.45, trolley.halfWide * 1.75), wheelShade = [0, 1, 2, 3].map(i => shadowy('Castor shadow ' + i, trolley.wheel * 1.5, trolley.wheel * 1.1))

  // The oranges that roll, and the red mark on the floor where each will come.
  const fruit = oranges.lanes.map(() => model('orange')), fruitShade = oranges.lanes.map((_, i) => shadowy('Orange shadow ' + i, oranges.radius * 1.5, oranges.radius * 1.5))
  const laneGlow = shine('#ff5a3c', .3), lanes = oranges.lanes.map((y, i) => {
    const node = thing('Orange lane ' + i, undefined, [laneGlow, s => s.face([oranges.x0 + 40, -oranges.radius, 0], [oranges.x1, -oranges.radius, 0], [oranges.x1, oranges.radius, 0], [oranges.x0 + 40, oranges.radius, 0])])
    place(node, 0, y, oranges.z + 1.4)
    return node
  })

  // The freezers' lids, and the cold that comes out from under the one that is about to slide.
  const panes = Array.from({ length: 2 * lids.bays }, () => model('lid')), pane = glazier(app), settle = condensation(lids.bays)
  const glazed = panes.map((node, i) => {
    for (const render of node.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) if (instance.material?.name === 'frost') instance.visible = false
    const glass = pane('Lid glass', lids.long * metres - .012, lids.deep * metres - .012, false, i * .37)
    glass.node.setLocalPosition(0, -.0005, 0)
    node.addChild(glass.node)
    return glass
  })
  // The tall freezers' doors, a hair in front of the panes in the model.
  for (const [i, door] of doors.entries()) {
    const high = door.z1 * metres - .29, { node, mist } = pane('Freezer glass', 2 * door.halfX * metres - .1, high, true, i * .53 + .2)
    node.setPosition(door.x * metres, .15 + high / 2, (door.y + door.halfY) * metres - .008)
    app.root.addChild(node)
    mist(.10, .12, .12, .16)
  }
  const { make: chill } = soft(app, 'puff', '#c4e6f7', metres), breath = Array.from({ length: 14 }, (_, i) => chill('Freezer breath ' + i, 46, 46))
  const lidGlow = shine('#ff5a3c', .3), lidMark = thing('Lid warning', undefined, [lidGlow, s => s.face([-lids.long / 2, -lids.deep / 2, 0], [lids.long / 2, -lids.deep / 2, 0], [lids.long / 2, lids.deep / 2, 0], [-lids.long / 2, lids.deep / 2, 0])])

  // The hole itself keeps a red edge for as long as it is one, and it is dark down there.
  const rim = shine('#ff3b22', .95), lidRim = thing('Lid rim', undefined, [rim, s => {
    const x = lids.long / 2, y = lids.deep / 2, w = 7
    for (const [a, b, c, d] of [[-x, -y, x, -y + w], [-x, y - w, x, y], [-x, -y, -x + w, y], [x - w, -y, x, y]]) s.face([a, b, 0], [c, b, 0], [c, d, 0], [a, d, 0])
  }])
  const gloom = shine('#04121c', .4), lidGloom = thing('Lid gloom', undefined, [gloom, s => s.face([-lids.long / 2, -lids.deep / 2, 0], [lids.long / 2, -lids.deep / 2, 0], [lids.long / 2, lids.deep / 2, 0], [-lids.long / 2, lids.deep / 2, 0])])

  // The belt: one face whose picture runs along it.
  const rubber = new StandardMaterial(), weave = beltPicture(app)
  rubber.diffuseMap = weave
  rubber.diffuseMapTiling.set(belt.halfX * 2 * metres / .62, 1)
  rubber.useMetalness = true
  rubber.metalness = 0
  rubber.gloss = .32
  rubber.update()
  {
    const mesh = new Mesh(app.graphicsDevice), x = belt.halfX * metres, y = belt.halfY * metres, node = new Entity('Belt', app)
    mesh.setPositions([-x, 0, -y, x, 0, -y, x, 0, y, -x, 0, y])
    mesh.setNormals([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])
    mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
    mesh.setIndices([0, 2, 1, 0, 3, 2])
    mesh.update()
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, rubber)], castShadows: false })
    app.root.addChild(node)
    node.setPosition(belt.x * metres, (belt.z + .6) * metres, belt.y * metres)
  }
  const shopping = belt.items.map((_, i) => model('shopping_' + i)), beltShade = belt.items.map((item, i) => shadowy('Shopping shadow ' + i, item.radius * 1.5, item.radius * 1.5))

  // The scanner's red light under its glass, and the lamp on its pole: green, and red for a moment after each beep.
  const beam = shine('#ff2a1c', .8, true), lines = [-.5, 0, .5].map((turn, i) => {
    const long = Math.min(scanner.halfX, scanner.halfY) * .36, node = thing('Scanner beam ' + i, undefined, [beam, s => s.face([-1.1, -long, 0], [1.1, -long, 0], [1.1, long, 0], [-1.1, long, 0])])
    place(node, scanner.x, scanner.y, scanner.z + 1.6, turn)
    return node
  })
  const go = shine('#42e07a'), stop = shine('#ff4a36'), lampShape = (s: Sketch) => s.can(0, 0, 0, 34, 15, 16)
  const green = thing('Lane lamp', undefined, [go, lampShape]), redLamp = thing('Lane lamp red', undefined, [stop, lampShape])
  for (const node of [green, redLamp]) place(node, lamp.x, lamp.y, lamp.z)
  const { make: glowing } = soft(app, 'glow', '#ff3a2a', metres), scanGlow = glowing('Scanner glow', scanner.halfX * .62, scanner.halfY * .7)
  place(scanGlow, scanner.x, scanner.y, scanner.z + 1.3)

  // The sprays over the fruit: fine puffs that fall, and a sheen on the floor in front while it is wet.
  const { make: spray } = soft(app, 'puff', '#f4fbff', metres), drops = Array.from({ length: 48 }, (_, i) => i % 4 ? spray('Spray ' + i, 62, 7) : spray('Spray ' + i, 70, 50))
  const damp = shine('#eef8ff', .8), beads = thing('Drops on the floor', undefined, [damp, s => { for (let i = 0; i < 70; i++) { const r = 1.6 + 3.4 * chance(i + 40); s.can((chance(i) - .5) * 1.8 * mist.floor.halfX, (chance(i + 200) - .5) * 1.8 * mist.floor.halfY, 0, r, .3, 7) } }])
  place(beads, mist.floor.x, mist.floor.y, mist.floor.z + 1.8)
  const { make: sheen } = soft(app, 'puff', '#2b1d12', metres), wetFloor = sheen('Wet floor', mist.floor.halfX * 1.6, mist.floor.halfY * 1.12)
  place(wetFloor, mist.floor.x, mist.floor.y, mist.floor.z + 1.3)

  // Cold air creeping out along the foot of the freezers.
  const { make: frosty } = soft(app, 'puff', '#dff2fa', metres), creep = Array.from({ length: 13 }, (_, i) => frosty('Cold air ' + i, 120, 46))

  // The strip lights overhead, in the polish of the floor: each lies where the eye would see it if the floor were a mirror, so they slide
  // past as the camera moves, and everything that stands on the floor covers them. The same lights as in art/supermarket/fixtures.py.
  const { make: gleam } = soft(app, 'glow', '#f4f8ff', metres), tall = 3.4, room = { x: 4.6, y: 3.5 }
  const strips = [1.15, 3.05, 4.9, 6.4].flatMap(y => [1.6, 4.6, 7.6].map(x => ({ x: x - room.x, y: y - room.y, node: gleam('Strip in the floor', 2.0 / metres, .34 / metres) })))
  const planks = (x: number, y: number) => x < 1.62 - room.x && y > 1.42 - room.y && y < 5.48 - room.y

  let beeped = -9, lastScan = false
  /** `cars`: those whose view this is. `all`: every car there is. */
  function draw(clock: SupermarketClock, cars: Seen[], all: Seen[] = cars) {
    const { time } = clock, tick = time * 60

    const at = trolleyAt(trolley, time)
    place(cart, at.x, at.y, 0, at.heading)
    place(cartShade, at.x, at.y, 1.6, at.heading)
    dim(cartShade, .42)
    for (const [i, node] of wheelShade.entries()) {
      const a = (i & 1 ? 1 : -1) * trolley.halfLong, b = (i & 2 ? 1 : -1) * trolley.halfWide, cos = Math.cos(at.heading), sin = Math.sin(at.heading)
      place(node, at.x + a * cos - b * sin, at.y + a * sin + b * cos, 1.8, at.heading)
      dim(node, .7)
    }

    const volley = orangesAt(oranges, time)
    for (const [i, node] of fruit.entries()) {
      const orange = volley.rolling[i], near = volley.coming[i]
      node.enabled = !!near || !!orange && orange.left > .02
      fruitShade[i].enabled = !!orange && node.enabled
      if (near) { place(node, near.x, near.y, near.z, 0, -near.turned); grow(node, 1) }
      if (!orange || !node.enabled) continue
      place(fruitShade[i], orange.x + 5, orange.y - 3, oranges.z + 1.2)
      grow(fruitShade[i], orange.left * (1 + orange.z / 200))
      dim(fruitShade[i], .55 * Math.max(.2, 1 - orange.z / 250))
      place(node, orange.x, orange.y, orange.z, 0, -orange.turned)
      grow(node, orange.left)
    }
    for (const node of lanes) node.enabled = volley.warn > 0
    fade(laneGlow, .06 + .26 * volley.warn * (.6 + .4 * Math.sin(tick * .6)))

    const turn = lidAt(time), [now] = clock.lids
    for (const [i, node] of panes.entries()) {
      const lid = lidPlace(lids, i), mine = i === now, shake = mine && turn.warn < 1 ? 1.6 * turn.warn * Math.sin(tick * 1.7) : 0
      // The one that slides rides up over its neighbour.
      place(node, lid.x + (mine ? lid.way * lids.slide * turn.open : 0) + shake, lid.y, lid.z + (mine ? 5 * Math.min(1, turn.open * 6) : 0))
    }
    for (const [i, { mist, left, right, beads }] of settle(time, now).entries()) glazed[i].mist(mist, left, right, beads)
    const open = lidPlace(lids, Math.max(0, now)), cold_ = now >= 0 ? Math.max(turn.warn < 1 ? turn.warn * .7 : 0, turn.open) : 0
    lidMark.enabled = now >= 0 && turn.warn > 0 && turn.open < .98 && turn.since < 2
    if (lidMark.enabled) {
      place(lidMark, open.x, open.y, open.z + 7)
      fade(lidGlow, .14 + .4 * turn.warn * (.6 + .4 * Math.sin(tick * .6)))
    }
    lidRim.enabled = lidGloom.enabled = now >= 0 && (turn.warn > .3 && turn.since < 2 || turn.open > .02)
    if (lidRim.enabled) {
      place(lidRim, open.x, open.y, open.z + 10)
      place(lidGloom, open.x, open.y, open.z - 12)
      fade(rim, turn.open > .02 ? .95 : .3 + .6 * +(Math.sin(tick * .6) > 0))
      fade(gloom, .02 + .42 * turn.open)
    }
    for (const [i, node] of breath.entries()) {
      const on = (time * .7 + i / breath.length) % 1
      node.enabled = cold_ > .02
      if (!node.enabled) continue
      place(node, open.x + (chance(i) - .5) * 2.1 * open.halfX + 30 * on * (chance(i + 3) - .5), open.y + (chance(i + 9) - .5) * 2 * open.halfY + 40 * on, open.z + 6 + 60 * on * (1 - on))
      grow(node, .6 + 1.6 * on)
      dim(node, .62 * cold_ * Math.min(1, 6 * on, 1.4 * (1 - on)))
    }

    const run = beltAt(belt, time)
    rubber.diffuseMapOffset.set(-run.moved * metres / .62, 0)
    rubber.update()
    for (const [i, node] of shopping.entries()) {
      const item = run.items[i]
      // Set down by one hand and picked up by another, off the picture: it comes down onto the belt, and goes up from its end.
      const down = clamp(item.along / .07), up = clamp((item.along - .95) / .05), high = 190 * (1 - down) ** 2 + 170 * up * up
      place(node, item.x, item.y, item.z + high, i * 1.9 + .5 * (1 - down) - .6 * up)
      grow(node, Math.min(1, down * 5, (1 - up) * 4))
      beltShade[i].enabled = high < 150
      place(beltShade[i], item.x + 4, item.y - 3, item.z + 1.4)
      dim(beltShade[i], .6 * (1 - high / 190))
    }
    // The scanner beeps for each thing off the belt, and for a car.
    const scanning = run.items.some(item => item.beeps) || all.some(car => Math.abs(car.z - scanner.z) < 12 && Math.abs(car.x - scanner.x) < scanner.halfX && Math.abs(car.y - scanner.y) < scanner.halfY)
    if (scanning && !lastScan) beeped = time
    lastScan = scanning
    const since = (time - beeped + 24) % 24, flash = since < .35
    green.enabled = !flash
    redLamp.enabled = flash
    for (const [i, node] of lines.entries()) node.enabled = Math.floor(time * 30 + i) % 3 !== 0
    fade(beam, flash ? 1 : .5 + .2 * Math.sin(tick * .9))
    dim(scanGlow, flash ? .7 : .16 + .05 * Math.sin(tick * .5))

    const sprays = mistAt(time)
    for (const [i, node] of drops.entries()) {
      const on = (time * 1.3 + i / drops.length) % 1
      node.enabled = sprays.on > .02
      if (!node.enabled) continue
      // Twelve nozzles, four things from each: three streaks that fan out as they fall, and a faint cloud of what is finer. Falling is
      // towards the foot of the picture, which is the way that the streaks lie.
      const nozzle = Math.floor(i / 4), fan = (i % 4) - 2, fall = 430 * on * (.5 + .5 * on)
      place(node, mist.x - 30 + 60 * on + (i % 4 ? 26 * fan * on : 0), mist.y + ((nozzle + .5) / 6 - 1) * mist.halfY + (i % 4 ? -26 * fan * on : 0), mist.z + 120 - fall, Math.PI / 4)
      grow(node, i % 4 ? .5 + .9 * on : .5 + 1.5 * on)
      dim(node, (i % 4 ? .95 : .5) * sprays.on * Math.min(1, 6 * on, 1.8 * (1 - on)))
    }
    wetFloor.enabled = sprays.wet > .02
    if (wetFloor.enabled) dim(wetFloor, .62 * sprays.wet)
    beads.enabled = wetFloor.enabled
    fade(damp, .02 + .72 * sprays.wet)

    for (const [i, node] of creep.entries()) {
      const on = (time / 6 + i / creep.length) % 1, along = cold.x0 + (cold.x1 - cold.x0) * (i + .5) / creep.length
      place(node, along + 40 * Math.sin(time * .5 + i * 1.3), cold.y + 20 + 150 * on, cold.z + 6 + 10 * on)
      grow(node, .7 + .8 * on, .6 + .9 * on)
      dim(node, .34 * Math.min(1, 5 * on, 1.5 * (1 - on)))
    }
  }
  /** Once the camera stands where it will: in metres, y up. */
  function shines(eye: { x: number; y: number; z: number }) {
    const t = eye.y / (eye.y + tall)
    for (const { x, y, node } of strips) {
      const fx = eye.x + (x - eye.x) * t, fy = eye.z + (y - eye.z) * t, edge = Math.min(room.x - Math.abs(fx) - 1.2 * t, room.y - Math.abs(fy) - .2 * t) / .25
      node.enabled = edge > 0
      if (!node.enabled) continue
      node.setPosition(fx, .0028, fy)
      node.setLocalScale(t, 1, t)
      dim(node, (planks(fx, fy) ? .08 : .17) * clamp(edge))
    }
  }
  return { draw, shines }
}
