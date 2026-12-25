// What moves in the Kitchen preview, in plain shapes: fire, steam and puddles are a few see-through solids that grow and shrink
// with the hazards' clock (hazards.ts). Nothing here is simulated, and nothing here touches a car.
import { BLEND_ADDITIVEALPHA, BLEND_NORMAL, Color, Entity, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { burnerAt, hoodAt, iceAt, kettleAt, kitchenCycle, pinAt, soapAt, soapWarn, susanAt, susanTurn, toastAt } from './hazards.ts'
import type { KitchenClock, KitchenHazards } from './hazards.ts'
import { kitchen } from './kitchen-course.ts'
import type { KitchenShape } from './kitchen-course.ts'
import type { Sketch } from './sketch.ts'

type Thing = (name: string, g: string | undefined, ...parts: [string | StandardMaterial, (sketch: Sketch) => void][]) => Entity
type Place = (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void
/** Shapes in the track file that shake, so they are drawn here and not with the rest. */
export const movingShapes = ['Kettle', 'Shopping bag']
const metres = 1 / kitchen.track.unitsPerMetre
const none = { x: 0, y: 0, heading: 0 }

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

export function kitchenEffects(app: AppBase, spec: KitchenHazards, shapes: KitchenShape[], thing: Thing, place: Place) {
  const { hood, bottle, ice, susan, pin, kettle, toaster } = spec
  const grow = (node: Entity, x: number, y = x, up = x) => node.setLocalScale(Math.max(.001, x), Math.max(.001, up), Math.max(.001, y))

  // The hob: a ring as wide as the fire will reach glows first; then the flames stand up inside it.
  const burners = spec.burners.map((b, i) => {
    const glow = shine('#ff4a12', .01), hot = shine('#ff7a1a', .8, true), core = shine('#ffd65a', .85, true)
    const ring = thing('Burner glow ' + i, undefined, [glow, s => s.can(0, 0, 0, .6, b.reach, 40)])
    place(ring, b.x, b.y, b.z + 1)
    const flames = [0, 1].map(k => {
      const node = thing('Flames ' + i, undefined, [hot, s => {
        for (let j = k; j < 18; j += 2) { const a = j * Math.PI / 9, r = b.pan + (b.reach - b.pan) * (j % 4 < 2 ? .72 : .38); s.flame(r * Math.cos(a), r * Math.sin(a), 13, 50 + 12 * (j % 3)) }
      }], [core, s => {
        for (let j = k; j < 18; j += 2) { const a = j * Math.PI / 9, r = b.pan + (b.reach - b.pan) * (j % 4 < 2 ? .72 : .38); s.flame(r * Math.cos(a), r * Math.sin(a), 7, 28 + 6 * (j % 3)) }
      }])
      place(node, b.x, b.y, b.z + 1)
      return node
    })
    return { ring, glow, flames }
  })

  // The hood: its lamp warns, and streaks of air run up into it.
  const lampGlow = shine('#ffe2a0', .05), lamp = thing('Hood lamp', undefined, [lampGlow, s => s.box({ ...none, z0: 0, z1: 2, halfX: 120, halfY: 18 })])
  place(lamp, hood.x, 40, 0)
  const air = shine('#5f93b5', .3), streaks = Array.from({ length: 9 }, (_, i) => thing('Air ' + i, undefined, [air, s => s.box({ ...none, z0: 0, z1: 2, halfX: 2.2, halfY: 34 })]))

  // The bottle on its side: soft, so it goes flat when it is driven over, and fills out again.
  const soap = thing('Washing-up liquid', undefined, ['#37b46b', s => s.box({ ...none, z0: 0, z1: 14, halfX: bottle.halfX, halfY: bottle.halfY * .8 })],
    ['#f4f1e6', s => s.box({ x: 0, y: bottle.halfY * .95, heading: 0, z0: 3, z1: 11, halfX: 8, halfY: 9 })])
  place(soap, bottle.x, bottle.y, bottle.z)
  const spill = thing('Soap puddle', undefined, [shine('#58d58c', .7), s => s.can(0, 0, 0, .5, 100, 32)])
  place(spill, bottle.puddle.x, bottle.puddle.y, bottle.puddle.z + .9)

  const boxes = (name: string) => shapes.filter(s => s.n === name).flatMap(s => s.k === 'sheet' ? [] : [s])
  const [bag] = boxes('Shopping bag'), [pot] = boxes('Kettle')
  const bagNode = thing('Shopping bag', undefined, [bag.c, s => s.box({ ...bag, x: 0, y: 0, z0: 0, z1: bag.z1 - bag.z0 })])
  const potNode = thing('Kettle', undefined, [pot.c, s => s.can(0, 0, 0, pot.z1 - pot.z0, pot.halfX)], ['#30343c', s => s.box({ x: pot.halfX, y: 0, heading: 0, z0: 62, z1: 76, halfX: 12, halfY: 8 })])
  const lid = thing('Kettle lid', undefined, ['#30343c', s => s.can(0, 0, 0, 10, pot.halfX * .6)])
  const wets = Array.from({ length: 5 }, (_, i) => thing('Melted ice ' + i, undefined, [shine('#7fc4e8', .55), s => s.can(0, 0, 0, .5, ice.wet, 24)]))

  // Slices of two colours show which way it turns; so do two arrows that flash first.
  const slice = (s: Sketch, odd: number) => {
    for (let i = odd; i < 12; i += 2) for (let k = 0; k < 3; k++) {
      const at = (j: number): [number, number, number] => [susan.radius * Math.cos((i + j / 3) * Math.PI / 6), susan.radius * Math.sin((i + j / 3) * Math.PI / 6), 1]
      s.face([0, 0, 1], at(k), at(k + 1))
    }
  }
  const table = thing('Lazy Susan', undefined, ['#d9a566', s => slice(s, 0)], ['#a86f3c', s => slice(s, 1)])
  const arrowGlow = shine('#fff4d0', .9), arrows = [1, -1].map(way => {
    const node = thing('Turning arrows', undefined, [arrowGlow, s => {
      for (const side of [1, -1]) {
        const x = side * susan.radius * .62, up = side * way
        const tip: [number, number, number] = [x, up * 34, 1.6], a: [number, number, number] = [x - 20, -up * 6, 1.6], b: [number, number, number] = [x + 20, -up * 6, 1.6]
        if (up > 0) s.face(a, b, tip)
        else s.face(b, a, tip)
      }
    }])
    place(node, susan.x, susan.y, susan.z)
    return node
  })
  const roller = thing('Rolling pin', undefined, ['#c98d4f', s => s.can(0, 0, -pin.half * .78, pin.half * .78, pin.radius, 16)], ['#8d5b2e', s => {
    s.can(0, 0, -pin.half, -pin.half * .78, pin.radius * .5, 10)
    s.can(0, 0, pin.half * .78, pin.half, pin.radius * .5, 10)
    s.box({ x: pin.radius * .9, y: 0, heading: 0, z0: -pin.half * .7, z1: pin.half * .7, halfX: 2, halfY: 2 })
  }])

  const steam = shine('#b9d3e2', .45), puffs = Array.from({ length: 12 }, (_, i) => thing('Steam ' + i, undefined, [steam, s => s.ball(10)]))
  const slotGlow = shine('#ff6a1c', .02), slots = thing('Toaster slots', undefined, [slotGlow, s => { for (const x of [-22, 22]) s.box({ x, y: 0, heading: 0, z0: 0, z1: .7, halfX: 9, halfY: toaster.halfY * .8 }) }])
  place(slots, toaster.x, toaster.y, toaster.z + .5)
  const lever = thing('Toaster lever', undefined, ['#f4f1e6', s => s.box({ ...none, z0: 0, z1: 9, halfX: 14, halfY: 8 })])
  const slices = [-1, 1].map(side => thing('Toast', undefined, ['#c98a45', s => s.box({ x: side * 22, y: 0, heading: 0, z0: -58, z1: 0, halfX: 6, halfY: toaster.halfY * .74 })]))

  // Two small lights without shadows, and only the one that is near the car is ever on.
  const lightOf = (name: string, c: [number, number, number], x: number, y: number, z: number, range: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'omni', color: new Color(...c), intensity: 0, range: range * metres, castShadows: false })
    app.root.addChild(node)
    node.setPosition(x * metres, z * metres, y * metres)
    return node
  }
  const [, middle] = spec.burners, hobLight = lightOf('Fire light', [1, .42, .1], middle.x, middle.y + 60, middle.z + 130, 420)
  const [fridge] = kitchen.clears, cold = lightOf('Fridge light', [.55, .8, 1], fridge.x, -1190, 930, 520)

  let ran = 0
  function draw(clock: KitchenClock, car: { x: number; y: number; z: number }) {
    const { time } = clock, tick = time * 60
    ran++
    let fire = 0
    for (const [i, { ring, glow, flames }] of burners.entries()) {
      const { glow: warm, flame } = burnerAt(i, time), clicking = warm > 0 && flame === 0
      fade(glow, warm ? (clicking && time * 9 % 1 < .4 ? .35 : .75) * warm : .01)
      ring.enabled = warm > 0
      fire = Math.max(fire, flame + .35 * warm)
      for (const [k, node] of flames.entries()) {
        node.enabled = flame > 0
        grow(node, 1, 1, flame * (1 + .24 * Math.sin(tick * (.5 + .13 * k) + 2 * k + i)))
      }
    }
    const near = (x: number, y: number, r: number) => Math.hypot(car.x - x, car.y - y) < r
    hobLight.enabled = near(middle.x, middle.y, 900)
    hobLight.light!.intensity = 3 * fire
    cold.enabled = near(fridge.x, fridge.y, 900)
    cold.light!.intensity = 1.6

    const pull = hoodAt(time)
    fade(lampGlow, .05 + .9 * Math.max(pull, time % 8 > 2 && time % 8 < 3.6 && time * 5 % 1 < .5 ? .6 : 0))
    place(lamp, hood.x, hood.y - hood.halfY + 40, 1.6 * kitchen.track.unitsPerMetre - 4)
    fade(air, .6 * pull)
    for (const [i, node] of streaks.entries()) {
      const on = (time * 1.7 + i * .29) % 1
      node.enabled = pull > .05
      place(node, hood.x + (i % 5 - 2) * hood.halfX * .4, hood.y + hood.halfY * (.9 - 1.6 * on), hood.z + 8 + 60 * on * on)
    }

    const flat = clock.squirted < 7 ? Math.min(1, clock.squirted / soapWarn) : Math.max(0, 1 - (clock.squirted - 7) / 2), puddle = soapAt(clock.squirted)
    grow(soap, 1 + .15 * flat, 1, 1 - .65 * flat)
    spill.enabled = puddle > .02
    grow(spill, puddle * bottle.puddle.rx / 100, puddle * bottle.puddle.ry / 100, 1)

    const melt = iceAt(time)
    place(bagNode, bag.x, bag.y, bag.z0, melt.shaking ? .05 * Math.sin(tick * 1.1) : 0, 0, melt.shaking ? .05 * Math.sin(tick * .9) : 0)
    for (const [i, node] of wets.entries()) {
      const at = clock.wet[i]
      node.enabled = !!at && melt.wet > .02
      if (!node.enabled) continue
      place(node, at[0], at[1], ice.z + .8 + i * .05)
      grow(node, .6 + .4 * melt.wet, .6 + .4 * melt.wet, 1)
    }

    const { warning, way } = susanAt(time)
    place(table, susan.x, susan.y, susan.z, susanTurn(time) + (warning ? .06 * Math.sin(tick * .8) : 0))
    for (const [i, node] of arrows.entries()) node.enabled = warning && way === (i ? -1 : 1) && time * 4 % 1 < .65
    const { x } = pinAt(pin, time)
    // Lying along the plan's y, and turned as far as it has rolled.
    roller.setPosition(x * metres, (pin.z + pin.radius) * metres, pin.y * metres)
    roller.setLocalEulerAngles(90, 0, 0)
    roller.rotateLocal(0, x / pin.radius * 180 / Math.PI, 0)

    const { rumble, jet, angle } = kettleAt(time), cos = Math.cos(angle), sin = Math.sin(angle), shake = rumble * 2.4
    place(potNode, pot.x + shake * Math.sin(tick * 1.3), pot.y + shake * Math.cos(tick * 1.7), pot.z0, angle)
    place(lid, pot.x, pot.y, pot.z1 + rumble * 9 * Math.abs(Math.sin(tick * .8)) + jet * 6, 0, rumble * .2 * Math.sin(tick))
    fade(steam, Math.max(.01, .5 * Math.max(jet, rumble * .6)))
    for (const [i, node] of puffs.entries()) {
      const on = (time * 2.1 + i / puffs.length) % 1, far = jet > .05
      node.enabled = far || rumble > .25 && i % 3 === 0
      const out = far ? 8 + on * kettle.long : 48 + 16 * on, aside = far ? (i % 3 - 1) * kettle.half * .6 * on : 0
      place(node, (far ? kettle.x : pot.x) + out * cos - aside * sin, kettle.y + out * sin + aside * cos, pot.z0 + (far ? 66 - 52 * on : 72 + 60 * on))
      grow(node, far ? .7 + 1.7 * on : .4 + .5 * on)
    }

    const { glow, up } = toastAt(time)
    fade(slotGlow, .02 + .95 * glow)
    place(lever, toaster.x + toaster.halfX * .3, toaster.y + toaster.halfY + 8, toaster.z - (glow > 0 ? 62 : 26))
    for (const node of slices) {
      node.enabled = up > 0
      place(node, toaster.x, toaster.y, toaster.z + 46 * up)
    }
  }
  return { draw, iceSize: ({ time }: KitchenClock) => iceAt(time).size, cycle: kitchenCycle, get pictures() { return ran } }
}
