// Draws a room's power-ups (power-ups.ts) on any track: the toys hovering over the road in a shaft of light with sparkles rising from it,
// the oil poured on it (oil-streaks.ts), and a ring under a car that is carrying something. One layer for every track, so they look the same in each room.
import { BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageBox } from './garage/garage-physics.ts'
import { cameraPitch } from './isometric.ts'
import { powerUpModels } from './power-up-models.ts'
import { oilStreaks } from './oil-streaks.ts'
import { jetSmoke } from './jet-smoke.ts'
import { capsuleHover, pickRing, unpackLoads, hornReach, powerUpKinds } from './power-ups.ts'
import type { PowerUpKind, PowerUpMotion } from './power-ups.ts'

type Point = { x: number; y: number; z: number }
type Colour = readonly [r: number, g: number, b: number]

const toySize = 1.35                 // how much bigger than drawn (power-up-models.ts) they stand on the road
const middle = 32                    // units from the road to a toy's middle: its lowest corner clears the road as it turns
const white: Colour = [255, 255, 255], dark: Colour = [16, 10, 24]
const catchBlue: Colour = [90, 170, 255]
/** The light each stands in. The safety catch matches the ring under a car that carries it. */
const glows: Record<PowerUpKind, Colour> = { slick: [176, 84, 255], battery: [255, 206, 30], catch: catchBlue, jets: [255, 92, 56], horn: [60, 232, 140] }
const popFor = 450, returnFor = 320  // ms: one just taken bursts, and one that is back grows in
const blastFor = 480                 // ms the rings of a horn are seen
const beamHigh = 190, sparkles = 12  // units, and how many rise from each
const around = 20, rim = Array.from({ length: around + 1 }, (_, i) => [Math.cos(i * 2 * Math.PI / around), Math.sin(i * 2 * Math.PI / around)])
const pale = ([r, g, b]: Colour, by: number): Colour => [r + (255 - r) * by, g + (255 - g) * by, b + (255 - b) * by]

/** Something a car can drive beneath that goes see-through while it does. Those with the same `g` fade together. */
export type Fading = Pick<GarageBox, 'x' | 'y' | 'z0' | 'z1' | 'halfX' | 'halfY' | 'heading'> & { g?: string }
const toCamera = [Math.cos(cameraPitch) * Math.SQRT1_2, Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch)] as const
/** Does it stand between the car and the camera? The same measure by which every room fades it. */
function hides(b: Fading, car: Point) {
  const cos = Math.cos(b.heading), sin = Math.sin(b.heading), dx = car.x - b.x, dy = car.y - b.y
  const from = [dx * cos + dy * sin, dy * cos - dx * sin, car.z + 14 - (b.z0 + b.z1) / 2]
  const way = [toCamera[0] * cos + toCamera[1] * sin, toCamera[1] * cos - toCamera[0] * sin, toCamera[2]]
  const size = [b.halfX + 16, b.halfY + 16, (b.z1 - b.z0) / 2]
  let near = 0, far = Infinity
  for (let i = 0; i < 3; i++) {
    const a = (-size[i] - from[i]) / way[i], c = (size[i] - from[i]) / way[i]
    near = Math.max(near, Math.min(a, c))
    far = Math.min(far, Math.max(a, c))
  }
  return near < far
}
/** Those of a room's shapes that it fades: see the room's own renderer. */
export const roofsOf = (shapes: readonly { k?: string; roof?: boolean }[]) => shapes.filter(s => s.roof && s.k === 'box') as unknown as Fading[]
const levels = 60 // units: further below than this, a car is on another level
/** Which of a room's power-ups are on something that has gone see-through, so that they go with it: seen through a faded table they would
 *  look as if they stood on the road beneath. Not while a car in the view is up there with them. */
export function goneWith(roofs: readonly Fading[]) {
  const standsOn = ({ x, y, z }: Point) => roofs.find(b => {
    const cos = Math.cos(b.heading), sin = Math.sin(b.heading), dx = x - b.x, dy = y - b.y
    return Math.abs(z - b.z1) < 20 && Math.abs(dx * cos + dy * sin) < b.halfX + 5 && Math.abs(dy * cos - dx * sin) < b.halfY + 5
  })
  return (p: Point, watched: readonly Point[]) => {
    if (!watched.length || watched.some(car => car.z > p.z - levels)) return false
    const on = standsOn(p)
    return !!on && roofs.some(b => (b === on || !!b.g && b.g === on.g) && watched.some(car => hides(b, car)))
  }
}

type Road = { pose(sample: number): Point }
type Ground = { support(x: number, y: number, z: number): { height: number } | undefined }

/** `road` is the track's road and `world` what a car stands on there; `scale` turns the track's units into the scene's.
 *  `gone` says whether what stands at a place has faded, table and all, for the cars this view is about. Gives back what to call before every
 *  frame is drawn: with what the room says of its power-ups, if it has any, where the cars are, by slot, and whose view it is, if one car's. */
export function powerUpView(app: AppBase, road: Road, world: Ground, scale: number, gone: (p: Point, watched: readonly Point[]) => boolean = () => false) {
  // The road's own height can sit a little under what is seen there. A power-up stands on what a car would.
  const pose = (sample: number) => {
    const { x, y, z } = road.pose(sample)
    return { x, y, z: world.support(x, y, z + 2)?.height ?? z }
  }
  const solid = new StandardMaterial()
  solid.useLighting = solid.useSkybox = false
  solid.diffuse = Color.BLACK
  solid.emissive = Color.WHITE
  solid.emissiveVertexColor = true
  solid.cull = CULLFACE_NONE
  solid.update()
  const meshes = powerUpKinds.map(kind => {
    const { positions, colours, indices } = powerUpModels[kind](), mesh = new Mesh(app.graphicsDevice)
    mesh.setPositions(positions)
    mesh.setColors32(new Uint8Array(colours))
    mesh.setIndices(indices)
    mesh.update()
    return mesh
  })
  const toys: Entity[] = []
  function toy(i: number) {
    if (toys[i]) return toys[i]
    const node = toys[i] = new Entity('Power-up', app)
    node.addComponent('render', { meshInstances: [new MeshInstance(meshes[0], solid)], castShadows: false })
    node.enabled = false
    app.root.addChild(node)
    return node
  }

  // Everything see-through goes into one mesh, rebuilt each frame, as the tyre marks are (drift-effects.ts): the same material, so the
  // same shader.
  const soft = new StandardMaterial()
  soft.useLighting = soft.useSkybox = soft.depthWrite = false
  soft.diffuse = Color.BLACK
  soft.emissive = Color.WHITE
  soft.emissiveVertexColor = soft.opacityVertexColor = true
  soft.opacityVertexColorChannel = 'a'
  soft.blendType = BLEND_NORMAL
  soft.cull = CULLFACE_NONE
  soft.update()
  const flat = new Entity('Power-up glows and rings', app)
  flat.enabled = false
  app.root.addChild(flat)
  const capacity = 46000, positions = new Float32Array(capacity * 3), colours = new Uint8Array(capacity * 4)
  const mesh = new Mesh(app.graphicsDevice)
  mesh.clear(true, false, capacity)
  let count = 0
  function vertex(p: Point, dx: number, dy: number, lift: number, [r, g, b]: Colour, alpha: number) {
    if (count >= capacity) return
    const i = count * 3, j = count * 4
    positions[i] = (p.x + dx) * scale
    positions[i + 1] = (p.z + lift) * scale
    positions[i + 2] = (p.y + dy) * scale
    colours[j] = r; colours[j + 1] = g; colours[j + 2] = b
    colours[j + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    count++
  }
  /** A flat ring round p from one radius to another, each with its own strength. */
  function ring(p: Point, lift: number, inner: number, outer: number, colour: Colour, innerAlpha: number, outerAlpha: number) {
    for (let i = 0; i < around; i++) {
      const [ax, ay] = rim[i], [bx, by] = rim[i + 1]
      if (inner > 0) {
        vertex(p, ax * inner, ay * inner, lift, colour, innerAlpha)
        vertex(p, ax * outer, ay * outer, lift, colour, outerAlpha)
        vertex(p, bx * outer, by * outer, lift, colour, outerAlpha)
        vertex(p, ax * inner, ay * inner, lift, colour, innerAlpha)
        vertex(p, bx * outer, by * outer, lift, colour, outerAlpha)
        vertex(p, bx * inner, by * inner, lift, colour, innerAlpha)
      } else {
        vertex(p, 0, 0, lift, colour, innerAlpha)
        vertex(p, ax * outer, ay * outer, lift, colour, outerAlpha)
        vertex(p, bx * outer, by * outer, lift, colour, outerAlpha)
      }
    }
  }

  /** A ring of alternating coloured and white pieces, turned by `turn` radians. */
  function dashes(p: Point, lift: number, inner: number, outer: number, turn: number, tint: Colour, alpha: number) {
    const pieces = 12
    for (let piece = 0; piece < pieces; piece++) {
      const colour = piece % 2 ? white : tint
      for (let part = 0; part < 2; part++) {
        const a = turn + (piece + part / 2) * 2 * Math.PI / pieces, b = turn + (piece + (part + 1) / 2) * 2 * Math.PI / pieces
        const ax = Math.cos(a), ay = Math.sin(a), bx = Math.cos(b), by = Math.sin(b)
        vertex(p, ax * inner, ay * inner, lift, colour, alpha)
        vertex(p, ax * outer, ay * outer, lift, colour, alpha)
        vertex(p, bx * outer, by * outer, lift, colour, alpha)
        vertex(p, ax * inner, ay * inner, lift, colour, alpha)
        vertex(p, bx * outer, by * outer, lift, colour, alpha)
        vertex(p, bx * inner, by * inner, lift, colour, alpha)
      }
    }
  }
  /** Light standing on the road, wider and fainter towards the top: the camera is so high that a straight shaft would hardly show.
   *  `back` leaves out the side towards the camera. */
  function shaft(p: Point, low: number, wide: number, from: number, to: number, colour: Colour, alpha: number, end: number, back = false) {
    for (let i = 0; i < around; i++) {
      const [ax, ay] = rim[i], [bx, by] = rim[i + 1]
      if (back && ax + ay + bx + by > 0) continue
      vertex(p, ax * low, ay * low, from, colour, alpha)
      vertex(p, ax * wide, ay * wide, to, colour, end)
      vertex(p, bx * wide, by * wide, to, colour, end)
      vertex(p, ax * low, ay * low, from, colour, alpha)
      vertex(p, bx * wide, by * wide, to, colour, end)
      vertex(p, bx * low, by * low, from, colour, alpha)
    }
  }
  /** Four-pointed sparkles, rising and drifting outwards, each twinkling in its own time. */
  function rising(p: Point, seconds: number, seed: number, tint: Colour, alpha: number) {
    for (let i = 0; i < sparkles; i++) {
      const own = (i * .618 + seed * .37) % 1, life = (seconds * (.34 + .2 * own) + own) % 1, turn = i * 2.4 + seed + life * .8
      const out = 18 + 18 * own + 30 * life, x = Math.cos(turn) * out, y = Math.sin(turn) * out, lift = 6 + (beamHigh - 10) * life
      const size = (3.4 + 3.6 * own) * (.65 + .35 * Math.sin(seconds * 9 + i * 2)), strength = alpha * Math.min(1, life * 8, (1 - life) * 2.5)
      const colour = i % 3 ? pale(tint, .6) : white
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const lx = dx * size, ly = dy * size, sx = dy * size * .24, sy = dx * size * .24
        vertex(p, x + lx, y + ly, lift, colour, strength)
        vertex(p, x + sx, y + sy, lift, colour, strength)
        vertex(p, x - lx, y - ly, lift, colour, strength)
        vertex(p, x + lx, y + ly, lift, colour, strength)
        vertex(p, x - lx, y - ly, lift, colour, strength)
        vertex(p, x - sx, y - sy, lift, colour, strength)
      }
    }
  }
  const smoke = jetSmoke((x, y, z) => world.support(x, y, z)?.height)
  let last = performance.now()
  const pour = oilStreaks(app, world, scale)
  /** A supercharged boost: two long flames behind the car, white to amber, flickering, over a glow on the road. */
  function blaze(car: Point & { heading?: number }, seconds: number) {
    const cos = Math.cos(car.heading ?? 0), sin = Math.sin(car.heading ?? 0), amber: Colour = [255, 158, 24]
    const at = (along: number, across: number) => [along * cos - across * sin, along * sin + across * cos] as const
    const tongue = (across: number, long: number, wide: number, colour: Colour, tip: Colour, alpha: number) => {
      const [ax, ay] = at(-17, across - wide), [bx, by] = at(-17, across + wide), [cx, cy] = at(-17 - long * .35, across - wide * 1.5), [dx, dy] = at(-17 - long * .35, across + wide * 1.5), [ex, ey] = at(-17 - long, across)
      vertex(car, ax, ay, 6, colour, alpha); vertex(car, bx, by, 6, colour, alpha); vertex(car, dx, dy, 6, tip, alpha * .8)
      vertex(car, ax, ay, 6, colour, alpha); vertex(car, dx, dy, 6, tip, alpha * .8); vertex(car, cx, cy, 6, tip, alpha * .8)
      vertex(car, cx, cy, 6, tip, alpha * .8); vertex(car, dx, dy, 6, tip, alpha * .8); vertex(car, ex, ey, 6, tip, 0)
    }
    for (const across of [-5, 5]) {
      const flicker = 1 + .22 * Math.sin(seconds * 47 + across) + .13 * Math.sin(seconds * 83)
      tongue(across, 62 * flicker, 4.2, amber, [255, 84, 16], .85)
      tongue(across, 34 * flicker, 2.2, white, [255, 236, 130], .95)
    }
    const [gx, gy] = at(-34, 0)
    ring({ x: car.x + gx, y: car.y + gy, z: car.z }, .9, 0, 40, amber, .3, 0)
  }
  /** The air horn's blast: rings racing out from the car to as far as it reaches. `age` runs from 0 to 1. */
  function blast(car: Point, age: number) {
    ring(car, .9, 0, hornReach * Math.min(1, age * 1.6), glows.horn, .05 * (1 - age), .3 * (1 - age))
    for (let i = 0; i < 4; i++) {
      const out = age * 1.6 - i * .16
      if (out <= 0 || out >= 1) continue
      const far = hornReach * out, wide = 9 + 9 * out, alpha = .95 * (1 - out) ** .6
      ring(car, 1, Math.max(0, far - wide - 3), far + 3, dark, 0, .3 * alpha)
      ring(car, 1.1, Math.max(0, far - wide), far, pale(glows.horn, .25), 0, alpha)
      ring(car, 1.1, far, far + 3, white, alpha, 0)
    }
  }
  const honks = new Map<number, number>()
  let places: Point[] = [], placed = ''
  let was = 0, warmed = 0
  const taken: number[] = [], back: number[] = []

  return (pick: PowerUpMotion | undefined, cars: (Point & { heading?: number } | undefined)[], mine?: number) => {
    const now = performance.now(), seconds = now / 1000
    count = 0
    const firing = new Map<number, Point & { heading?: number }>(), since = (now - last) / 1000
    last = now
    const own = mine === undefined ? undefined : cars[mine], watched = own ? [own] : cars.filter(car => !!car)
    // The first frames, behind the loading screen, draw a speck of each under a car, so that neither shader is first built in a race.
    const warming = warmed < 4 ? cars.find(car => !!car) : undefined
    if (warming) {
      warmed++
      const node = toy(0)
      node.enabled = true
      node.setLocalScale(1e-4, 1e-4, 1e-4)
      node.setPosition(warming.x * scale, warming.z * scale, warming.y * scale)
      ring(warming, .1, 0, .01, white, .01, 0)
    } else if (!pick) {
      for (const node of toys) node.enabled = false
    }
    if (pick) {
      const key = pick.spots.join()
      if (key !== placed) {
        placed = key
        places = pick.spots.map(pose)
        was = pick.ready
        taken.length = back.length = 0
      }
      for (let i = 0; i < places.length; i++) {
        const ready = !!(pick.ready >> i & 1)
        if (ready !== !!(was >> i & 1)) (ready ? back : taken)[i] = now
      }
      was = pick.ready
      for (let i = Math.max(places.length, warming ? 1 : 0); i < toys.length; i++) toys[i].enabled = false
      for (const [i, place] of places.entries()) {
        const ready = !!(pick.ready >> i & 1), node = toy(i), glow = glows[powerUpKinds[pick.holds[i]]]
        if (gone(place, watched)) {
          if (!warming || i) node.enabled = false
          continue
        }
        const grown = ready ? Math.min(1, (now - (back[i] ?? -Infinity)) / returnFor) : 0
        const burst = ready ? 1 : (now - (taken[i] ?? -Infinity)) / popFor
        if (ready) {
          const size = scale * toySize * (.25 + .75 * grown) * (1 + .05 * Math.sin(seconds * 3 + i))
          node.enabled = true
          node.render!.meshInstances[0].mesh = meshes[pick.holds[i]]
          node.setLocalScale(size, size, size)
          node.setPosition(place.x * scale, (place.z + middle + 3 * Math.sin(seconds * 2.4 + i * 1.7)) * scale, place.y * scale)
          node.setLocalEulerAngles(0, (seconds * 75 + i * 60) % 360, 0)
          const pulse = .5 + .5 * Math.sin(seconds * 4 + i)
          // A dark plate under everything, so that the bright parts show on a pale floor as well as on a dark one.
          ring(place, .7, 0, 43, dark, .55 * grown, .55 * grown)
          ring(place, .7, 43, 50, dark, .55 * grown, 0)
          // The pool its light makes on the road, and a ring about as wide as the reach of a car that takes it.
          ring(place, .74, 0, 36, glow, (.3 + .1 * pulse) * grown, .6 * grown)
          dashes(place, .78, pickRing - 6, pickRing, seconds * 1.2 + i, glow, grown)
          const wave = (seconds * .8 + i * .37) % 1
          ring(place, .8, 40 + 32 * wave, 44 + 32 * wave, glow, 0, .7 * (1 - wave) * grown)
          // The shaft: low down only its far side, so that nothing veils the toy, and brightest just above. A paler core stands on the toy.
          const lit = (.4 + .08 * pulse) * grown, high = beamHigh * grown
          shaft(place, 40, 50, 1, high * .35, glow, .1 * grown, lit, true)
          shaft(place, 50, 68, high * .35, high, glow, lit, 0)
          shaft(place, 26, 40, high * .35, high * .85, pale(glow, .6), .3 * grown, 0)
          rising(place, seconds, i, glow, grown)
        } else {
          if (!warming || i) node.enabled = false
          // Just taken: a ring flies outward where it was.
          if (burst < 1) ring(place, capsuleHover * (1 - burst * .6), 6 + 40 * burst, 12 + 46 * burst, pale(glow, .4), 0, .9 * (1 - burst))
        }
      }
      for (const [slot, [caught, carried, busy]] of Object.entries(pick.held ?? {})) {
        const car = cars[Number(slot)]
        if (!car) continue
        const beat = .55 + .25 * Math.sin(seconds * 7)
        if (caught) ring(car, .9, 21, 23.5, catchBlue, .7, .7)
        const [next] = unpackLoads(carried)
        if (next) ring(car, 1, 26, 28.5, glows[next], beat, beat)
        if (busy & 2) firing.set(Number(slot), car)
        if (busy & 4) blaze(car, seconds + Number(slot))
        if (!(busy & 8)) honks.delete(Number(slot))
        else if (!honks.has(Number(slot))) honks.set(Number(slot), now)
      }
      for (const [slot, from] of honks) {
        const car = cars[slot], age = (now - from) / blastFor
        if (!pick.held?.[slot]) honks.delete(slot)
        else if (car && age < 1 && !gone(car, watched)) blast(car, age)
      }
    } else honks.clear()
    smoke(firing, since, vertex)
    pour(pick, cars, p => gone(p, watched))
    if (!count) {
      flat.enabled = false
      return
    }
    mesh.setPositions(positions, 3, count)
    mesh.setColors32(colours, count)
    mesh.update()
    // PlayCanvas reads vertex colour support when constructing the instance.
    if (!flat.render) flat.addComponent('render', { meshInstances: [new MeshInstance(mesh, soft)], castShadows: false })
    flat.enabled = true
  }
}
