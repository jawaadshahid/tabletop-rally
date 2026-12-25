// What moves in the Kitchen: models from art/kitchen/build_kitchen_things.py, and fire, steam and puddles, which are a few pictures and
// see-through shapes that grow and shrink with the hazards' clock (hazards.ts). Nothing here is simulated, and nothing touches a car.
import { BLEND_ADDITIVEALPHA, BLEND_NORMAL, Color, Entity, Quat, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { cameraPitch } from '../isometric.ts'
import { burnerAt, hoodAt, iceAt, kettleAt, kitchenCycle, knifeAt, pinAt, soapAt, soapWarn, susanAt, susanTurn, toastAt } from './hazards.ts'
import type { KitchenClock, KitchenHazards } from './hazards.ts'
import { hobFire, soft } from './fire.ts'
import { kitchen } from './kitchen-course.ts'
import type { KitchenShape } from './kitchen-course.ts'
import type { Sketch } from './sketch.ts'

type Thing = (name: string, g: string | undefined, ...parts: [string | StandardMaterial, (sketch: Sketch) => void][]) => Entity
type Place = (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void
/** Shapes in the track file that shake, so they are drawn here and not with the rest. */
export const movingShapes = ['Kettle', 'Shopping bag']
const metres = 1 / kitchen.track.unitsPerMetre
/** Turns what lies flat to face the camera. */
const facing = new Quat().setFromDirections(Vec3.UP, new Vec3(Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.SQRT1_2))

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

/** Something wet: whatever is round it shines in it. */
function wet(c: string, opacity: number) {
  const material = new StandardMaterial()
  material.diffuse = new Color().fromString(c)
  material.useMetalness = true
  material.metalness = 0
  material.gloss = .94
  material.opacity = opacity
  material.blendType = BLEND_NORMAL
  material.depthWrite = false
  material.update()
  return material
}
/** A spill's outline, one unit across: round, but never quite. */
const spilt = (s: Sketch, seed: number, r = 100) => {
  const at = (i: number): [number, number, number] => {
    const a = i * Math.PI / 24, q = r * (1 + .07 * Math.sin(3 * a + seed) + .04 * Math.sin(5 * a + 2 * seed))
    return [q * Math.cos(a), q * Math.sin(a), .5]
  }
  for (let i = 0; i < 48; i++) s.face([0, 0, .5], at(i), at(i + 1))
}

export function kitchenEffects(app: AppBase, spec: KitchenHazards, shapes: KitchenShape[], { thing, model, place }: { thing: Thing; model: (name: string) => Entity; place: Place }) {
  const { hood, bottle, ice, susan, pin, kettle, toaster, knife } = spec
  const grow = (node: Entity, x: number, y = x, up = x) => node.setLocalScale(Math.max(.001, x), Math.max(.001, up), Math.max(.001, y))

  // The hob: sparks, then blue gas with a dim red glow round it, which turns bright when it burns (fire.ts).
  const top = shapes.find(s => s.n === 'Hob')
  if (top?.k !== 'box') throw new Error('There is no hob')
  const fires = hobFire(app, spec.burners, metres, top.y + top.halfY + 11)

  // The hood: its lamp warns, and streaks of air run up into it.
  const { material: lampGlow, make: glowing } = soft(app, 'glow', '#ffcf80', metres), lamp = glowing('Hood lamp', 250, 90)
  const { material: air, make: streak } = soft(app, 'streak', '#7fa9c4', metres), streaks = Array.from({ length: 12 }, (_, i) => streak('Air ' + i, 6, 62))

  // The bottle on its side: soft, so it goes flat when it is driven over, turns to where it squirts, and fills out again.
  const soap = model('washing-up')
  /** A splash, about 100 units each way: drops that ran together, seen as one outline, and a few that landed apart. */
  const splashed = (size: number, z: number, loose = true) => (s: Sketch) => {
    const run = [[0, 0, 70, 78], [-24, -46, 46, 46], [28, -34, 44, 52], [-36, 28, 46, 46], [38, 36, 48, 44], [4, 62, 44, 36]]
    const apart = [[-8, -104, 9, 11], [88, -6, 8, 11], [-92, -12, 7, 10], [72, -74, 10, 9], [-72, 80, 10, 9], [66, 92, 7, 7]]
    const rim = (a: number) => Math.max(...run.map(([x, y, rx, ry]) => {
      // Where a line from the middle at this angle leaves the drop.
      const ux = Math.cos(a) / rx, uy = Math.sin(a) / ry, px = x / rx, py = y / ry, q = ux * ux + uy * uy, h = ux * px + uy * py, d = h * h - q * (px * px + py * py - 1)
      return d > 0 ? (h + Math.sqrt(d)) / q : 0
    }))
    const round = (x: number, y: number, far: (a: number) => [number, number], n: number) => {
      const at = (i: number): [number, number, number] => { const a = i * 2 * Math.PI / n, [rx, ry] = far(a); return [(x + rx * Math.cos(a)) * size, (y + ry * Math.sin(a)) * size, z] }
      for (let i = 0; i < n; i++) s.face([x * size, y * size, z], at(i), at(i + 1))
    }
    round(0, 0, a => [rim(a), rim(a)], 72)
    if (loose) for (const [x, y, rx, ry] of apart) round(x, y, () => [rx, ry], 12)
  }
  // Thick liquid, like the Garage Shed's spilt paint: dark where it stands deepest at its rim, lighter and clearer in the middle, and
  // the window shining in it.
  const glint = (s: Sketch) => {
    for (const [x, y, long, wide, turn] of [[-22, -30, 56, 7, .5], [-40, 6, 26, 5, .5], [30, 34, 40, 6, .62], [48, -20, 18, 4, .62]]) {
      const cos = Math.cos(turn), sin = Math.sin(turn), at = (i: number): [number, number, number] => {
        const a = i * Math.PI / 8, u = long / 2 * Math.cos(a), v = wide * Math.sin(a) + .3 * long * Math.cos(a) ** 2 / 4
        return [x + u * cos - v * sin, y + u * sin + v * cos, 1.1]
      }
      for (let i = 0; i < 16; i++) s.face([x, y, 1.1], at(i), at(i + 1))
    }
  }
  const spill = thing('Soap puddle', undefined, [wet('#0d6b33', .86), splashed(1, .5)], [wet('#27b257', .62), splashed(.9, .7, false)], [wet('#6fe08f', .34), splashed(.62, .9, false)], [shine('#f2fff4', .5, true), glint])
  const drops = Array.from({ length: 22 }, () => model('soap_drop')), froth = Array.from({ length: 9 }, () => model('bubbles'))

  const boxes = (name: string) => shapes.filter(s => s.n === name).flatMap(s => s.k === 'sheet' ? [] : [s])
  const [bag] = boxes('Shopping bag'), [pot] = boxes('Kettle')
  const bagNode = model('bag'), potNode = model('kettle'), lid = model('kettle_lid')
  const wets = Array.from({ length: 5 }, (_, i) => thing('Melted ice ' + i, undefined, [wet('#8fc7de', .5), s => spilt(s, i, ice.wet)]))

  // The knife, and where it will come down: a red line across its half of the board while it is up.
  const blade = model('knife'), cutGlow = shine('#ff5a3c', .4), cutMark = thing('Where the knife falls', 'table', [cutGlow, s => s.face([-knife.halfX - 1, -knife.halfY, 0], [knife.halfX + 1, -knife.halfY, 0], [knife.halfX + 1, knife.halfY, 0], [-knife.halfX - 1, knife.halfY, 0])])

  // Its two woods show which way it turns; so do two arrows that flash first.
  const table = model('turntable')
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
  const roller = model('rolling_pin')

  // Steam: soft white puffs that face the camera, which never turns.
  const { material: steam, make: puff } = soft(app, 'puff', '#d3e2ec', metres), puffs = Array.from({ length: 16 }, (_, i) => puff('Steam ' + i, 17, 17))
  const slotGlow = shine('#ff6a1c', .02), slots = thing('Toaster slots', undefined, [slotGlow, s => { for (const x of [-22, 22]) s.box({ x, y: 0, heading: 0, z0: 0, z1: .7, halfX: 9, halfY: toaster.halfY * .8 }) }])
  place(slots, toaster.x, toaster.y, toaster.z + .5)
  const lever = model('lever'), slices = [model('toast'), model('toast')]

  // Two small lights without shadows, for what moves; the room's own light is baked. Only those near a car in view are ever on.
  const lightOf = (name: string, c: [number, number, number], x: number, y: number, z: number, range: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'omni', color: new Color(...c), intensity: 0, range: range * metres, castShadows: false })
    app.root.addChild(node)
    node.setPosition(x * metres, z * metres, y * metres)
    return node
  }
  const [, middle] = spec.burners, hobLight = lightOf('Fire light', [1, .30, .1], middle.x, middle.y + 60, middle.z + 130, 420)
  const { material: chill, make: cool } = soft(app, 'puff', '#d6ecf7', metres), mist = Array.from({ length: 9 }, (_, i) => cool('Cold air ' + i, 26, 26))
  chill.opacity = .26
  chill.update()
  const [fridge] = kitchen.clears, cold = lightOf('Fridge light', [.55, .8, 1], fridge.x, -1190, 930, 520)

  let ran = 0
  /** `cars`: those whose view this is. */
  function draw(clock: KitchenClock, cars: { x: number; y: number }[]) {
    const { time } = clock, tick = time * 60
    ran++
    let fire = 0
    for (const i of spec.burners.keys()) {
      const now = burnerAt(i, time)
      fire = Math.max(fire, now.flame)
      fires(i, now, time)
    }
    const near = (x: number, y: number, r: number) => cars.some(car => Math.hypot(car.x - x, car.y - y) < r)
    hobLight.enabled = near(middle.x, middle.y, 900)
    hobLight.light!.intensity = 1.6 * fire
    cold.enabled = near(fridge.x, fridge.y, 900)
    cold.light!.intensity = 1.1

    const pull = hoodAt(time)
    fade(lampGlow, .05 + .9 * Math.max(pull, time % 8 > 2 && time % 8 < 3.6 && time * 5 % 1 < .5 ? .6 : 0))
    place(lamp, hood.x, hood.y - hood.halfY + 40, 1.6 * kitchen.track.unitsPerMetre - 4)
    fade(air, Math.max(.01, .75 * pull))
    for (const [i, node] of streaks.entries()) {
      const on = (time * 1.7 + i * .37) % 1
      node.enabled = pull > .05
      // Up off the worktop and together, as the air goes; from above, what rises comes nearer.
      const aside = 1 - .45 * on
      place(node, hood.x + ((i * 5 % 12) / 5.5 - 1) * hood.halfX * .85 * aside, hood.y + ((i * 7 % 12) / 5.5 - 1) * hood.halfY * .8 * aside, hood.z + 6 + 260 * on * on)
      grow(node, 1, .45 + .9 * on, 1)
    }

    const since = clock.squirted, flat = since < 7 ? Math.min(1, since / soapWarn) : Math.max(0, 1 - (since - 7) / 2), puddle = soapAt(since)
    const slick = bottle.slicks[clock.aim], cap = bottle.halfY * .98
    // Its cap points back up the road, plan -y, until a car turns it: `swing` is the way to where it squirts.
    const swing = Math.max(-1.25, Math.min(1.25, Math.atan2(slick.x - bottle.x, bottle.y - slick.y))) * Math.min(1, flat * 1.4)
    place(soap, bottle.x, bottle.y, bottle.z, swing)
    grow(soap, 1 + .16 * flat, 1, 1 - .62 * flat)
    spill.enabled = puddle > .02
    place(spill, slick.x, slick.y, slick.z + .9)
    grow(spill, puddle * slick.rx / 88, puddle * slick.ry / 98, 1)
    // The jet: drops one after the other from the cap to all over the puddle.
    const from = [bottle.x + Math.sin(swing) * cap, bottle.y - Math.cos(swing) * cap]
    for (const [i, node] of drops.entries()) {
      const fly = (since - .06 - i * .016) / .34, a = i * 2.4, out = Math.sqrt((i + .5) / drops.length) * .85
      node.enabled = fly > 0 && fly < 1
      if (!node.enabled) continue
      const to = [slick.x + slick.rx * out * Math.cos(a), slick.y + slick.ry * out * Math.sin(a)]
      place(node, from[0] + (to[0] - from[0]) * fly, from[1] + (to[1] - from[1]) * fly, bottle.z + 9 + (54 + 14 * (i % 4)) * 4 * fly * (1 - fly) * .5, Math.atan2(to[1] - from[1], to[0] - from[0]), 1.2 - 2.4 * fly)
      grow(node, 1 + .5 * (i % 3) / 2)
    }
    for (const [i, node] of froth.entries()) {
      const a = i * 2.4 + 1, out = Math.sqrt((i + .5) / froth.length) * .8, bob = .85 + .15 * Math.sin(tick * .05 + i * 2)
      node.enabled = puddle > .3
      place(node, slick.x + slick.rx * out * Math.cos(a), slick.y + slick.ry * out * Math.sin(a), slick.z + 1.2, i)
      grow(node, puddle * bob * (.7 + .5 * (i % 3) / 2))
    }
    // Cold air lies along the back of the fridge and rolls off its lowest shelf: thin, low, and never over the road ahead.
    for (const [i, node] of mist.entries()) {
      node.enabled = cold.enabled
      if (!node.enabled) continue
      const on = (time / 6 + i * .137) % 1, roll = i % 3 === 0
      const x = roll ? .56 + .05 * (i % 2) : .2 + .84 * ((i * .37 + on * .1) % 1), y = roll ? 1.05 + .10 * on : .02 + .05 * on, z = roll ? 1.09 - .16 * on * on : 1.12 + .03 * on
      node.setPosition((x - 4.1), z, (y - 2.5))
      node.setRotation(facing)
      node.rotateLocal(0, i * 77 + 25 * on, 0)
      grow(node, (.9 + .9 * on) * Math.min(1, 5 * on, 3 * (1 - on)), (.6 + .5 * on) * Math.min(1, 5 * on, 3 * (1 - on)))
    }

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
    fade(steam, Math.max(.01, .95 * Math.max(jet, rumble * .6)))
    for (const [i, node] of puffs.entries()) {
      const on = (time * 2.1 + i / puffs.length) % 1, far = jet > .05
      node.enabled = far || rumble > .25 && i % 3 === 0
      const out = far ? 8 + on * kettle.long : 48 + 16 * on, aside = far ? (i % 3 - 1) * kettle.half * .6 * on : 0
      node.setPosition(((far ? kettle.x : pot.x) + out * cos - aside * sin) * metres, (pot.z0 + (far ? 66 - 40 * on : 72 + 60 * on)) * metres, (kettle.y + out * sin + aside * cos) * metres)
      node.setRotation(facing)
      node.rotateLocal(0, i * 77 + 40 * on, 0)
      grow(node, (far ? .55 + 1.9 * on : .4 + .7 * on) * Math.min(1, 4 * (1 - on)))
    }

    // The knife pivots on its point, which stays on the board: its handle lifts, it shakes, and it comes down.
    const chop = knifeAt(time)
    place(blade, knife.x, knife.y - knife.halfY, knife.z, Math.PI / 2 + (chop.warning ? .03 * Math.sin(tick * 1.3) * chop.up : 0), .42 * chop.up)
    cutMark.enabled = chop.up > .02
    place(cutMark, knife.x, knife.y, knife.z + .6)
    fade(cutGlow, .12 + .5 * chop.up * (chop.warning ? .6 + .4 * Math.sin(tick * .5) : 1))

    const { glow, up } = toastAt(time)
    fade(slotGlow, .02 + .95 * glow)
    place(lever, toaster.x + toaster.halfX * .3, toaster.y + toaster.halfY + 8, toaster.z - (glow > 0 ? 62 : 26))
    for (const [i, node] of slices.entries()) {
      node.enabled = up > 0
      place(node, toaster.x + (i ? 22 : -22), toaster.y, toaster.z + 46 * up)
    }
  }
  return { draw, iceSize: ({ time }: KitchenClock) => iceAt(time).size, cycle: kitchenCycle, get pictures() { return ran } }
}
