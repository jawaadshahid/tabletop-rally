// What moves in the Kitchen: models from art/kitchen/build_kitchen_things.py, and fire, steam and puddles, which are a few pictures and
// see-through shapes that grow and shrink with the hazards' clock (hazards.ts). Nothing here is simulated, and nothing touches a car.
import { BLEND_ADDITIVEALPHA, BLEND_NORMAL, Color, Entity, Mat4, Quat, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { cameraPitch } from '../isometric.ts'
import { burnerAt, carrotAt, hoodAt, iceAt, kettleAt, kitchenCycle, knifeAt, toastAt } from './hazards.ts'
import type { KitchenClock, KitchenHazards } from './hazards.ts'
import { hobFire, soft } from './fire.ts'
import { soapPool } from './soap.ts'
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

/** The same, with its far end up the screen: what stands upright, and leans by turning about its own middle. */
const towards = new Vec3(Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.SQRT1_2)
const upScreen = new Vec3().copy(Vec3.UP).sub(towards.clone().mulScalar(towards.y)).normalize(), acrossScreen = new Vec3().cross(towards, upScreen)
const upright = new Quat().setFromMat4(new Mat4().set([acrossScreen.x, acrossScreen.y, acrossScreen.z, 0, towards.x, towards.y, towards.z, 0, upScreen.x, upScreen.y, upScreen.z, 0, 0, 0, 0, 1]))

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
  const { hood, bottle, ice, pin, kettle, toaster, knife, carrot } = spec
  const grow = (node: Entity, x: number, y = x, up = x) => node.setLocalScale(Math.max(.001, x), Math.max(.001, up), Math.max(.001, y))

  // The hob: sparks, then blue gas with a dim red glow round it, which turns bright when it burns (fire.ts).
  const top = shapes.find(s => s.n === 'Hob')
  if (top?.k !== 'box') throw new Error('There is no hob')
  const fires = hobFire(app, spec.burners, metres, top.y + top.halfY + 11)

  // The hood: its lamp warns. What shows the air is what it carries: dried herbs and onion skins that were left lying tremble, lift off and
  // tumble up into it, and steam off the pan and the worktop is drawn out into wisps, faster and thinner the higher it gets.
  const { material: lampGlow, make: glowing } = soft(app, 'glow', '#ffcf80', metres), lamp = glowing('Hood lamp', 250, 90)
  const { make: wisp } = soft(app, 'wisp', '#e6edef', metres), wisps = Array.from({ length: 16 }, (_, i) => wisp('Drawn steam ' + i, 38, 66))
  const scattered = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }
  /** Under the middle of the hood, at its filter. */
  const mouth = { x: hood.x - 25, y: hood.y - 45, high: 460 }
  /** How far over the worktop things lie there: on the board's slope, and past it in the roasting tin. */
  const boardAt = (x: number) => x > hood.foot && x < hood.lip - 14 ? 46 * (x - hood.foot) / (hood.lip - 14 - hood.foot) : x < hood.foot ? 0 : 2.6
  const herbs = Array.from({ length: 24 }, (_, i) => {
    const skin = i % 3 === 0, long = (skin ? 7.5 : 5.5) + 3.5 * scattered(i, 1), wide = long * ((skin ? .6 : .34) + .2 * scattered(i, 2)), fold = skin ? 3.2 : 1.6
    const node = thing('Dried herbs ' + i, undefined, [skin ? ['#e3b173', '#efd9ae'][i % 2] : ['#6f9440', '#93a94a', '#557838'][i % 5 % 3], s => {
      // A dry leaf, pointed at both ends, or a torn flake of skin: curled, and seen from both sides.
      const n = 8, rim = Array.from({ length: n }, (_, k): [number, number, number] => {
        const a = k * 2 * Math.PI / n, torn = skin ? .72 + .4 * scattered(i, 10 + k) : 1, across = Math.sin(a)
        return [long * torn * Math.cos(a), wide * torn * across * (skin ? 1 : Math.abs(across)), .4 + fold * across * across]
      })
      for (let k = 0; k < n; k++) {
        s.face([0, 0, .4], rim[k], rim[(k + 1) % n])
        s.face([0, 0, .4], rim[(k + 1) % n], rim[k])
      }
    }])
    const x = hood.x + (scattered(i, 3) * 1.5 - .85) * hood.halfX, y = hood.y + (scattered(i, 4) * 1.5 - .8) * hood.halfY
    return { node, x, y, z: hood.z + boardAt(x) + .8, turn: scattered(i, 5) * 6.28, late: scattered(i, 6) * .9, takes: 1.15 + .5 * scattered(i, 7) }
  })

  // The bottle on its side, in the pool that has run out of it. Neither ever moves.
  place(model('washing-up'), bottle.x, bottle.y, bottle.z)
  soapPool(app, metres, bottle)
  for (let i = 0; i < 9; i++) {                     // bubbles, along the edge of the pool
    const a = i * 2.4 + 1, node = model('bubbles')
    place(node, bottle.x + 50 * Math.cos(a), bottle.y - 16 + 92 * Math.sin(a), bottle.z + 1.2, i)
    grow(node, .4 + .3 * (i % 3) / 2)
  }

  const boxes = (name: string) => shapes.filter(s => s.n === name).flatMap(s => s.k === 'sheet' ? [] : [s])
  const [bag] = boxes('Shopping bag'), [pot] = boxes('Kettle')
  const bagNode = model('bag'), potNode = model('kettle'), lid = model('kettle_lid')
  const wets = Array.from({ length: 5 }, (_, i) => thing('Melted ice ' + i, undefined, [wet('#8fc7de', .5), s => spilt(s, i, ice.wet)]))

  // The knife, and where it will come down: a red line across its half of the board while it is up.
  const blade = model('knife'), cutGlow = shine('#ff5a3c', .4), cutMark = thing('Where the knife falls', 'table', [cutGlow, s => s.face([-knife.halfX - 1, -knife.halfY, 0], [knife.halfX + 1, -knife.halfY, 0], [knife.halfX + 1, knife.halfY, 0], [-knife.halfX - 1, knife.halfY, 0])])

  // The carrot, whole and after each chop.
  const stumps = Array.from({ length: 7 }, (_, i) => model('carrot_' + i))
  const roller = model('rolling_pin')

  // Steam: soft white puffs that face the camera, which never turns.
  const { material: steam, make: puff } = soft(app, 'puff', '#d3e2ec', metres), puffs = Array.from({ length: 16 }, (_, i) => puff('Steam ' + i, 17, 17))
  const slotGlow = shine('#ff6a1c', .02), slots = thing('Toaster slots', undefined, [slotGlow, s => { for (const x of [-22, 22]) s.box({ x, y: 0, heading: 0, z0: 0, z1: .7, halfX: 9, halfY: toaster.halfY * .8 }) }])
  place(slots, toaster.x, toaster.y, toaster.z + .5)
  const lever = model('lever'), slices = [model('toast'), model('toast')]

  // Two small lights without shadows, for what moves; the room's own light is baked. Only those near a car in view shine. The others are
  // dark and not off: with one light more or fewer the engine builds its shaders again, which stops the game.
  const lightOf = (name: string, c: [number, number, number], x: number, y: number, z: number, range: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'omni', color: new Color(...c), intensity: 0, range: range * metres, castShadows: false })
    app.root.addChild(node)
    node.setPosition(x * metres, z * metres, y * metres)
    return node
  }
  const [, middle] = spec.burners, hobLight = lightOf('Fire light', [1, .30, .1], middle.x, middle.y + 60, middle.z + 130, 420)
  const { make: smoky } = soft(app, 'puff', '#aaa39b', metres), smoke = Array.from({ length: 14 }, (_, i) => smoky('Smoke ' + i, 17, 17))
  const { material: chill, make: cool } = soft(app, 'puff', '#d6ecf7', metres), mist = Array.from({ length: 9 }, (_, i) => cool('Cold air ' + i, 26, 26))
  chill.opacity = .26
  chill.update()
  const [fridge] = kitchen.clears, cold = lightOf('Fridge light', [.55, .8, 1], fridge.x, -1190, 930, 520)

  let ran = 0
  /** `cars`: those whose view this is. `cooked`: those that are being toasted, and how far, 0 to 1. */
  function draw(clock: KitchenClock, cars: { x: number; y: number }[], cooked: { x: number; y: number; z: number; done: number }[] = []) {
    const { time } = clock, tick = time * 60
    ran++
    let fire = 0
    for (const i of spec.burners.keys()) {
      const now = burnerAt(i, time)
      fire = Math.max(fire, now.flame)
      fires(i, now, time)
    }
    const near = (x: number, y: number, r: number) => cars.some(car => Math.hypot(car.x - x, car.y - y) < r)
    hobLight.light!.intensity = near(middle.x, middle.y, 900) ? 1.6 * fire : 0
    cold.light!.intensity = near(fridge.x, fridge.y, 900) ? .45 : 0

    // Smoke, as off burnt toast, curls up off each car that is toasted, thicker the blacker it gets.
    for (const [i, node] of smoke.entries()) {
      const car = cooked.length ? cooked[i % cooked.length] : undefined, on = (time * .95 + i / smoke.length) % 1
      node.enabled = !!car && car.done > .12
      if (!car || !node.enabled) continue
      const a = i * 2.4, out = 9 * scattered(i, 3)
      node.setPosition((car.x + out * Math.cos(a) + 16 * on * Math.sin(4 * on + time * 1.3 + i * .4)) * metres, (car.z + 14 + 130 * on) * metres, (car.y + out * Math.sin(a)) * metres)
      node.setRotation(facing)
      node.rotateLocal(0, i * 71 + 90 * on, 0)
      grow(node, .3 + 1.2 * on)
      node.render!.meshInstances[0].setParameter('material_opacity', .34 * Math.min(1, 1.6 * car.done) * Math.min(1, 6 * on, 1.5 * (1 - on)))
    }

    const pull = hoodAt(time)
    fade(lampGlow, .05 + .9 * Math.max(pull, time % 8 > 2 && time % 8 < 3.6 && time * 5 % 1 < .5 ? .6 : 0))
    place(lamp, hood.x, hood.y - hood.halfY + 40, 1.6 * kitchen.track.unitsPerMetre - 4)
    /** Where something is that the hood draws in, `on` 0 to 1 of its way up: slowly along the worktop at first, then up, faster and faster. */
    const drawn = (x: number, y: number, on: number, swirl: number) => {
      const near = 1 - .7 * on ** 1.5, a = swirl * on * on, cos = Math.cos(a), sin = Math.sin(a), dx = (x - mouth.x) * near, dy = (y - mouth.y) * near
      return [mouth.x + dx * cos - dy * sin, mouth.y + dy * cos + dx * sin, mouth.high * (.4 * on + .6 * on * on)] as const
    }
    const t = time % 8
    for (const [i, node] of wisps.entries()) {
      const on = (time * .8 + i / wisps.length) % 1, seen = pull * Math.min(1, 5 * on, 2.6 * (1 - on))
      node.enabled = seen > .02
      if (!node.enabled) continue
      // Every third one comes off the frying pan, and the others off the worktop, all round.
      const pan = spec.burners[2], a = i * 2.4, out = .2 + .6 * scattered(i, 8)
      const x = i % 3 ? hood.x + hood.halfX * out * Math.cos(a) : pan.x + 12 * Math.cos(a), y = i % 3 ? hood.y + hood.halfY * out * Math.sin(a) : pan.y + 12 * Math.sin(a), swirl = i % 2 ? .5 : -.4
      const here = drawn(x, y, on, swirl), next = drawn(x, y, on + .04, swirl)
      node.setPosition(here[0] * metres, (hood.z + 16 + boardAt(here[0]) * (1 - on) + here[2]) * metres, here[1] * metres)
      // Drawn out along the way it goes, as seen.
      const [vx, vy, vz] = [next[0] - here[0], next[1] - here[1], next[2] - here[2] + 5], across = vx * acrossScreen.x + vy * acrossScreen.z, up = vx * upScreen.x + vz * upScreen.y + vy * upScreen.z
      node.setRotation(upright)
      node.rotateLocal(0, Math.atan2(across, up) * 180 / Math.PI + 7 * Math.sin(time * 2.1 + i), 0)
      node.setLocalScale(1.15 - .5 * on, 1, .6 + .9 * on)
      node.render!.meshInstances[0].setParameter('material_opacity', .6 * seen)
    }
    for (const { node, x, y, z, turn, late, takes } of herbs) {
      // Lying there; trembling as the fan winds up; then up they go, one after another, until it stops and the next few settle.
      const flown = (t - 2.75 - late) / takes, trip = Math.floor(flown), on = flown - trip, flies = flown > 0 && 2.75 + late + trip * takes < 6.3
      const back = t < 2.75 + late ? 1 : flies ? Math.min(1, 6 * on, 5 * (1 - on)) : Math.min(1, Math.max(0, t - 7))
      node.enabled = back > .02
      if (!node.enabled) continue
      grow(node, back)
      if (!flies) {
        const shake = t < 4 ? Math.min(1, pull * 6) : 0
        place(node, x + shake * .8 * Math.sin(tick * .9 + turn), y + shake * .8 * Math.cos(tick * 1.1 + turn), z + shake * 1.2 * Math.abs(Math.sin(tick * .6 + turn)), turn + .25 * shake * Math.sin(tick * .5))
        continue
      }
      const at = drawn(x, y, on, turn > 3 ? .8 : -.7)
      place(node, at[0] + 7 * on * Math.sin(7 * on + turn), at[1] + 7 * on * Math.cos(6 * on + turn), z * (1 - on) + hood.z * on + at[2], turn + 7 * on, 9 * on * Math.sin(turn + 1), 11 * on)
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

    const x = pin.x + clock.pin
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
    // The carrot is pushed on a slice while the knife is up, and what the knife cuts off flies.
    const left = carrotAt(time)
    for (const [i, node] of stumps.entries()) node.enabled = i === left.cuts
    place(stumps[left.cuts], carrot.x - left.feed * carrot.slice, carrot.y + 70 * (1 - left.here), carrot.z, 0, 0, 4 * (1 - left.here))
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
