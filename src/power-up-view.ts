// Draws a room's power-ups (power-ups.ts) on any track: the toy capsules hovering over the road, the oil left on it, and a ring under a
// car that is carrying something. One layer for every track, so they look the same in each room.
import { BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { capsuleHover, slickRadius } from './power-ups.ts'
import type { PowerUpMotion } from './power-ups.ts'

type Point = { x: number; y: number; z: number }
type Colour = readonly [r: number, g: number, b: number]

const capsuleRadius = 17             // units: wider than a car, to be seen from well back
// Colours no room is painted in, so a capsule stands out on wood, tile, grass and carpet alike.
const amber: Colour = [255, 226, 40], cream: Colour = [255, 40, 170], band: Colour = [24, 16, 30]
const white: Colour = [255, 255, 255], dark: Colour = [16, 10, 24]
const oil: Colour = [14, 11, 20], sheen: Colour = [92, 70, 140]
const stickyGreen: Colour = [70, 230, 140], catchBlue: Colour = [90, 170, 255]
const popFor = 450, returnFor = 320  // ms: a taken capsule bursts, and one that is back grows in
const around = 20, rim = Array.from({ length: around + 1 }, (_, i) => [Math.cos(i * 2 * Math.PI / around), Math.sin(i * 2 * Math.PI / around)])

// A ball in two halves, as from a toy machine: yellow below, pink above, a dark seam between. Lit by nothing, so the shading is painted
// on: lighter towards the top.
function capsuleMesh(app: AppBase) {
  const rings = 10, positions: number[] = [], colours: number[] = [], indices: number[] = []
  for (let ring = 0; ring <= rings; ring++) {
    const up = Math.cos(ring * Math.PI / rings), out = Math.sin(ring * Math.PI / rings)
    const base = Math.abs(up) < .09 ? band : up > 0 ? cream : amber, light = .82 + .18 * (up + 1) / 2
    for (let i = 0; i <= around; i++) {
      positions.push(out * rim[i][0], up, out * rim[i][1])
      colours.push(base[0] * light, base[1] * light, base[2] * light, 255)
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < around; i++) {
      const a = ring * (around + 1) + i, b = a + around + 1
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  const mesh = new Mesh(app.graphicsDevice)
  mesh.setPositions(positions)
  mesh.setColors32(new Uint8Array(colours.map(Math.round)))
  mesh.setIndices(indices)
  mesh.update()
  return mesh
}

type Road = { pose(sample: number): Point }
type Ground = { support(x: number, y: number, z: number): { height: number } | undefined }

/** `road` is the track's road and `world` what a car stands on there; `scale` turns the track's units into the scene's. Gives back what to
 *  call before every frame is drawn: with what the room says of its power-ups, if it has any, and where the cars are, by slot. */
export function powerUpView(app: AppBase, road: Road, world: Ground, scale: number) {
  // The road's own height can sit a little under what is seen there. A capsule stands on what a car would.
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
  const ball = capsuleMesh(app)
  const balls: Entity[] = []
  function capsule(i: number) {
    if (balls[i]) return balls[i]
    const node = balls[i] = new Entity('Power-up capsule', app)
    node.addComponent('render', { meshInstances: [new MeshInstance(ball, solid)], castShadows: false })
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
  const flat = new Entity('Power-up glows, oil and rings', app)
  flat.enabled = false
  app.root.addChild(flat)
  const capacity = 9000, positions = new Float32Array(capacity * 3), colours = new Uint8Array(capacity * 4)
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
  /** A flat ring round p from one radius to another, each with its own strength. `wobble` makes the outline uneven. */
  function ring(p: Point, lift: number, inner: number, outer: number, colour: Colour, innerAlpha: number, outerAlpha: number, wobble = 0) {
    const uneven = (i: number) => 1 + wobble * (Math.sin(i * 1.9 + p.x) * .5 + Math.sin(i * .7 + p.y) * .5)
    for (let i = 0; i < around; i++) {
      const a = uneven(i % around), b = uneven((i + 1) % around)
      const [ax, ay] = rim[i], [bx, by] = rim[i + 1]
      if (inner > 0) {
        vertex(p, ax * inner * a, ay * inner * a, lift, colour, innerAlpha)
        vertex(p, ax * outer * a, ay * outer * a, lift, colour, outerAlpha)
        vertex(p, bx * outer * b, by * outer * b, lift, colour, outerAlpha)
        vertex(p, ax * inner * a, ay * inner * a, lift, colour, innerAlpha)
        vertex(p, bx * outer * b, by * outer * b, lift, colour, outerAlpha)
        vertex(p, bx * inner * b, by * inner * b, lift, colour, innerAlpha)
      } else {
        vertex(p, 0, 0, lift, colour, innerAlpha)
        vertex(p, ax * outer * a, ay * outer * a, lift, colour, outerAlpha)
        vertex(p, bx * outer * b, by * outer * b, lift, colour, outerAlpha)
      }
    }
  }

  /** A ring of alternating pink and white pieces, turned by `turn` radians. */
  function dashes(p: Point, lift: number, inner: number, outer: number, turn: number, alpha: number) {
    const pieces = 12
    for (let piece = 0; piece < pieces; piece++) {
      const colour = piece % 2 ? white : cream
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
  let places: Point[] = [], placed = ''
  let was = 0, warmed = 0
  const taken: number[] = [], back: number[] = []

  return (pick: PowerUpMotion | undefined, cars: (Point | undefined)[]) => {
    const now = performance.now(), seconds = now / 1000
    count = 0
    // The first frames, behind the loading screen, draw a speck of each under a car, so that neither shader is first built in a race.
    const warming = warmed < 4 ? cars.find(car => !!car) : undefined
    if (warming) {
      warmed++
      const node = capsule(0)
      node.enabled = true
      node.setLocalScale(1e-4, 1e-4, 1e-4)
      node.setPosition(warming.x * scale, warming.z * scale, warming.y * scale)
      ring(warming, .1, 0, .01, amber, .01, 0)
    } else if (!pick) {
      for (const node of balls) node.enabled = false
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
      for (let i = Math.max(places.length, warming ? 1 : 0); i < balls.length; i++) balls[i].enabled = false
      for (const [i, place] of places.entries()) {
        const ready = !!(pick.ready >> i & 1), node = capsule(i)
        const grown = ready ? Math.min(1, (now - (back[i] ?? -Infinity)) / returnFor) : 0
        const burst = ready ? 1 : (now - (taken[i] ?? -Infinity)) / popFor
        if (ready) {
          const size = capsuleRadius * scale * (.25 + .75 * grown) * (1 + .1 * Math.sin(seconds * 5 + i))
          node.enabled = true
          node.setLocalScale(size, size, size)
          node.setPosition(place.x * scale, (place.z + capsuleRadius + 5 + 3 * Math.sin(seconds * 2.4 + i * 1.7)) * scale, place.y * scale)
          // On its side, so that from above the two halves are seen to turn.
          node.setLocalEulerAngles(90, (seconds * 110 + i * 60) % 360, 0)
          // Its glow on the road, and a ring about as wide as the reach of a car that takes it.
          const pulse = .5 + .5 * Math.sin(seconds * 4 + i)
          // A dark plate under everything, so that the bright parts show on a pale floor as well as on a dark one.
          ring(place, .7, 0, 34, dark, .5 * grown, .5 * grown)
          ring(place, .7, 34, 40, dark, .5 * grown, 0)
          ring(place, .74, 0, 26, amber, (.5 + .2 * pulse) * grown, .25 * grown)
          // A striped ring that turns, and one that spreads outward again and again.
          dashes(place, .78, 27, 33, seconds * 1.6 + i, grown)
          const wave = (seconds * .9 + i * .37) % 1
          ring(place, .8, 30 + 34 * wave, 34 + 34 * wave, cream, 0, .75 * (1 - wave) * grown)
        } else {
          if (!warming || i) node.enabled = false
          // Just taken: a ring flies outward where it was.
          if (burst < 1) ring(place, capsuleHover * (1 - burst * .6), 6 + 40 * burst, 12 + 46 * burst, white, 0, .9 * (1 - burst))
        }
      }
      for (const [x, y, z, left] of pick.slicks ?? []) {
        const at = { x, y, z }, strength = Math.min(1, left / 2)
        ring(at, .64, 0, slickRadius * .72, oil, .86 * strength, .86 * strength, .1)
        ring(at, .64, slickRadius * .72, slickRadius, oil, .86 * strength, 0, .1)
        // A streak of colour, as oil has in the light.
        ring({ x: x - 3, y: y + 2, z }, .68, slickRadius * .3, slickRadius * .5, sheen, .0, .3 * strength, .2)
      }
      for (const [slot, [sticky, caught]] of Object.entries(pick.held ?? {})) {
        const car = cars[Number(slot)]
        if (!car) continue
        const beat = .55 + .25 * Math.sin(seconds * 7)
        // Sticky tyres about to run out blink.
        if (sticky && (sticky > 2 || seconds * 4 % 1 < .6)) ring(car, .8, 15, 18.5, stickyGreen, beat, beat)
        if (caught) ring(car, .9, 21, 23.5, catchBlue, .7, .7)
      }
    }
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
