// Draws the long grass (long-grass.ts), from wherever the page puts the camera: mostly just behind the car. It is a corner of the Garden, and
// made of the Garden: its pictures of mown grass, soil, bark and stone, its sun and sky, its grass, the logs and stones along its road, the
// bunting of last summer's final and its own mower. What never moves is put together into a few pieces, so a phone has little to draw.
import {
  Application, BLEND_NORMAL, CULLFACE_NONE, Color, DEVICETYPE_WEBGL2, Entity, GAMMA_SRGB, Mesh, MeshInstance, Quat, SHADOW_PCF3_32F, StandardMaterial, TONEMAP_NEUTRAL, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import { gardenSky, leafyMaterial, sunColour, sunPower } from '../garden/garden-light.ts'
import type { GarageCourse } from '../garage/garage-physics.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { softDot } from '../garage/washer-spray.ts'
import { loadModel } from '../load-model.ts'
import { watchRenderer } from '../release-renderer.ts'
import { finalDay } from './final-day.ts'
import { gardenPictures } from './garden-pictures.ts'
import { edging, finish, hive, inGarden, nineAt, onLawn } from './finish-place.ts'
import { finishView, mownGreens } from './finish-view.ts'
import { lawn, place, running, stripes, turnLength, unitsPerMetre } from './long-grass.ts'
import type { Thing } from './long-grass.ts'
import { lostNine } from './lost-nine.ts'
import { realMower } from './real-mower.ts'
import { skyDome, wildGrass } from './wild-grass.ts'
import type { Colour } from './wild-grass.ts'

const metres = 1 / unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, { PI, cos, sin, min, max, abs, hypot } = Math
type Spot = [x: number, y: number, z: number]
type Pose = { x: number; y: number; z: number; heading: number; pitch?: number; roll?: number }
export type RunPicture = {
  /** Where the car is and how it is turned, or nothing while it is out of sight. */
  car?: Pose
  eye: Spot; look: Spot
  /** Degrees across the narrower way of the screen. */
  fov: number
  /** units along the run that the mower has cut. */
  mown: number
  /** How far over the banner is, 0 to 1, and how much of the rope is on, and how much steam there is. */
  knocked: number; roped: boolean; steams: number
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
  const [pictures, sky] = await Promise.all([gardenPictures(app, ['mown', 'lawn', 'soil', 'bark', 'sawn', 'rock', 'brick', 'plaster', 'gravel']), gardenSky(device)])

  app.scene.ambientLight = new Color(.71, .76, .82)
  const sun = new Entity('Sun', app)
  sun.addComponent('light', { type: 'directional', color: sunColour, intensity: sunPower, castShadows: true, shadowType: SHADOW_PCF3_32F, shadowResolution: 2048, shadowDistance: 3.6, shadowBias: .05, normalOffsetBias: .01 })
  // As low as the Garden's, and from the side that it comes from where the run comes out (finish-place.ts), but more from the side of the
  // road, so that what stands on it throws its shadow across.
  sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(-.42, .66, .46).normalize()))
  app.root.addChild(sun)
  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .03, farClip: 24, clearColor: new Color(.93, .84, .62), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  app.root.addChild(camera)

  let seed = 11
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = <T,>(all: readonly T[]) => all[Math.floor(random() * all.length)]
  const colourOf = (hex: number) => new Color((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255)
  const material = (more: object) => {
    const made = new StandardMaterial()
    Object.assign(made, { useSkybox: false, gloss: .2, specular: new Color(.03, .03, .03), ...more })
    made.update()
    return made
  }
  const flat = (hex: number, more: object = {}) => material({ useLighting: false, diffuse: Color.BLACK, emissive: colourOf(hex), ...more })
  const add = (mesh: Mesh, of: StandardMaterial, { on = app.root as Entity, casts = false, takes = true } = {}) => {
    const node = new Entity('Lawn', app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, of)], castShadows: casts, receiveShadows: takes })
    on.addChild(node)
    return node
  }

  /** Faces for the sun to light: in units, with a colour for each corner. */
  function shape() {
    const at: number[] = [], up: number[] = [], uv: number[] = [], tint: number[] = [], order: number[] = []
    const corner = (p: readonly number[], n: readonly number[], u: number, v: number, c: Colour) => {
      at.push(p[0] * metres, p[2] * metres, p[1] * metres)
      up.push(n[0], n[2], n[1])
      uv.push(u, v)
      tint.push(...c, 1)
      return at.length / 3 - 1
    }
    /** A sheet of rows of corners. */
    const sheet = (rows: number, columns: number, of: (row: number, column: number) => [number[], number[], number, number, Colour]) => {
      const first = at.length / 3
      for (let i = 0; i < rows; i++) for (let k = 0; k < columns; k++) corner(...of(i, k))
      for (let i = 0; i + 1 < rows; i++) for (let k = 0; k + 1 < columns; k++) { const a = first + i * columns + k; order.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns) }
    }
    return {
      sheet,
      /** Level, from corner to corner, the picture `tile` units wide. `colours` go with x0 y0, x1 y0, x0 y1 and x1 y1. */
      level(x0: number, x1: number, y0: number, y1: number, z: number, tile: number, colours: Colour[]) {
        sheet(2, 2, (i, k) => { const x = k ? x1 : x0, y = i ? y1 : y0; return [[x, y, z], [0, 0, 1], x / tile, y / tile, colours[i * 2 + k]] })
      },
      mesh() {
        const mesh = new Mesh(device)
        mesh.setPositions(at)
        mesh.setNormals(up)
        mesh.setUvs(0, uv)
        mesh.setColors(tint)
        mesh.setIndices(order)
        mesh.update()
        return mesh
      },
    }
  }
  const grey = (v: number): Colour => [v, v, v], all = (c: Colour) => [c, c, c, c]
  const looks = Object.fromEntries(Object.entries(pictures).map(([name, diffuseMap]) => [name, material({ diffuseMap, diffuseVertexColor: true, cull: CULLFACE_NONE })])) as Record<keyof typeof pictures, StandardMaterial>
  const plain = material({ diffuseVertexColor: true, cull: CULLFACE_NONE }), chalked = material({ diffuseVertexColor: true, cull: CULLFACE_NONE, opacity: .86, blendType: BLEND_NORMAL, depthWrite: false })

  // ---------------------------------------------------------------- the lawn
  const { legLength, stripe, half } = lawn, legs = stripes.length, { pitDepth, dropLength } = running, across = legs * stripe, middleY = (legs - 1) * stripe / 2, reach = 1600
  const road = half + 13, { growth, heap, greens, straw, flowers } = wildGrass(app, metres, random), leafy = leafyMaterial(device)
  /** Where `along` a stripe and `side` of its middle is. */
  const on = (leg: number, along: number, side: number) => { const { x, y } = place(leg * (legLength + turnLength) + along, side); return [x, y] as const }
  const drops = things.filter(({ kind }) => kind === 'drop').map(drop => {
    const a = drop.s - drop.leg * (legLength + turnLength), [x0, y0] = on(drop.leg, a, drop.from <= -half ? -road : drop.from), [x1, y1] = on(drop.leg, a + dropLength, drop.to >= half ? road : drop.to)
    return { x0: min(x0, x1), x1: max(x0, x1), y0: min(y0, y1), y1: max(y0, y1) }
  })
  {
    const mown = shape(), wild = shape(), soil = shape(), chalk = shape(), gravel = shape()
    // In the two greens of a lawn that is mown one way and then the other. A drop is left out of it, whatever part of a square that takes.
    const lay = (x0: number, x1: number, y0: number, y1: number, colours: Colour[]) => {
      const hole = drops.find(drop => drop.x0 < x1 - .1 && drop.x1 > x0 + .1 && drop.y0 < y1 - .1 && drop.y1 > y0 + .1)
      if (!hole) return mown.level(x0, x1, y0, y1, 0, 215, colours)
      const xs = [x0, ...[hole.x0, hole.x1].filter(x => x > x0 && x < x1), x1], ys = [y0, ...[hole.y0, hole.y1].filter(y => y > y0 && y < y1), y1]
      for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k + 1 < ys.length; k++) {
        const x = (xs[i] + xs[i + 1]) / 2, y = (ys[k] + ys[k + 1]) / 2
        if (x < hole.x0 || x > hole.x1 || y < hole.y0 || y > hole.y1) mown.level(xs[i], xs[i + 1], ys[k], ys[k + 1], 0, 215, colours)
      }
    }
    const { pale, deep } = mownGreens
    for (let leg = 0; leg < legs; leg++) {
      const y = leg * stripe
      for (let x = 0, i = leg; x < legLength; x += 120, i++) {
        const c = i % 2 ? pale : deep, edge = c.map(v => v * .6)
        lay(x, x + 120, y - half * .75, y + half * .75, all(c))
        lay(x, x + 120, y - road, y - half * .75, [edge, edge, c, c])
        lay(x, x + 120, y + half * .75, y + road, [c, c, edge, edge])
      }
      // Marked out with the chalk of a playing field, which wears.
      for (const side of [-1, 1]) for (let x = 0; x < legLength; x += 48) if (random() > .06 && !drops.some(drop => x + 48 > drop.x0 && x < drop.x1 && abs(y + side * (half - 3)) > 0 && y + side * half > drop.y0 - 6 && y + side * half < drop.y1 + 6)) chalk.level(x, x + 48, y + side * (half - 3) - 2.4, y + side * (half - 3) + 2.4, .5, 400, all(grey(.62 + .2 * random())))
      // Between the stripes, and outside them.
      wild.level(0, legLength, y + road, y + stripe - road, -.3, 300, all(grey(.36)))
    }
    wild.level(0, legLength, -reach, -road, -.3, 300, all(grey(.36)))
    wild.level(0, legLength, (legs - 1) * stripe + road, middleY + reach + 500, -.3, 300, all(grey(.36)))
    const rough = (x: number, y: number) => x < -300 && y >= 270 && y < 1320
    // Open lawn at both ends, where the turns are.
    for (const [from, to] of [[-900, 0], [legLength, legLength + 900]]) for (let x = from; x < to; x += 150) for (let y = -480, i = x / 150; y < middleY * 2 + 480; y += 150, i++) if (!rough(x, y)) mown.level(x, x + 150, y, y + 150, 0, 215, all(abs(i) % 2 ? pale : deep))
    // But for where the run comes out: a bend of the Garden's gravel, with the Garden's rough grass round it.
    wild.level(-900, -300, 270, 1320, -.3, 300, all(grey(.5)))
    gravel.sheet(40, 3, (i, k) => { const { x, y } = inGarden(300 + i * 17, (k - 1) * (finish.half + 4)), at = onLawn({ x, y, heading: 0 }); return [[at.x, at.y, .3], [0, 0, 1], x / 218, y / 218, [.8, .76, .7]] })
    for (const [from, to] of [[-2600, -900], [legLength + 900, legLength + 2600]]) wild.level(from, to, -reach, middleY + reach + 500, -.4, 300, all(grey(.36)))
    for (const [from, to] of [[-900, 0], [legLength, legLength + 900]]) for (const [y0, y1] of [[-reach, -480], [middleY * 2 + 480, middleY + reach + 500]]) wild.level(from, to, y0, y1, -.4, 300, all(grey(.36)))
    // The drops: cut into the soil, dark at the bottom, with a chalk line at each lip so that they are seen coming.
    for (const { x0, x1, y0, y1 } of drops) {
      const top: Colour = [.95, .85, .75], low: Colour = [.16, .13, .11], n = 8
      const wall = (a: readonly number[], b: readonly number[], facing: number[]) => soil.sheet(4, n + 1, (i, k) => {
        const t = k / n, down = i / 3, rough = i && i < 3 && k && k < n ? (random() - .5) * 9 : 0, x = a[0] + (b[0] - a[0]) * t + facing[0] * (rough + down * 5), y = a[1] + (b[1] - a[1]) * t + facing[1] * (rough + down * 5)
        return [[x, y, -down * pitDepth], [facing[0] * .6, facing[1] * .6, .5], (x + y) / 190, -down * pitDepth / 190, top.map((v, c) => v + (low[c] - v) * down ** .7)]
      })
      wall([x0, y0], [x0, y1], [1, 0]); wall([x1, y0], [x1, y1], [-1, 0]); wall([x0, y0], [x1, y0], [0, 1]); wall([x0, y1], [x1, y1], [0, -1])
      soil.level(x0, x1, y0, y1, -pitDepth, 190, all(low))
      for (const x of [x0 - 11, x1 + 3]) for (let y = y0; y < y1 - 1; y += 16) chalk.level(x, x + 8, y, min(y1, y + 13), .6, 400, all(grey(.95)))
    }
    add(mown.mesh(), looks.mown)
    add(wild.mesh(), looks.lawn)
    add(soil.mesh(), looks.soil)
    add(gravel.mesh(), looks.gravel)
    add(chalk.mesh(), chalked)
  }

  // ---------------------------------------------------------------- what lies along the road, as in the rest of the Garden: logs, stones, bricks and sawn stumps
  {
    const bark = shape(), sawn = shape(), rock = shape(), brick = shape()
    const log = (x: number, y: number, long: number, r: number, turn: number) => {
      const c = cos(turn), s = sin(turn), tone = .75 + .3 * random(), to = (along: number, a: number, wide = r) => [x + c * along - s * cos(a) * wide, y + s * along + c * cos(a) * wide, r * .85 + sin(a) * wide]
      bark.sheet(2, 15, (i, k) => { const a = k / 14 * 2 * PI; return [to((i - .5) * long, a), [-s * cos(a), c * cos(a), sin(a)], (i - .5) * long / 90, k / 14 * 2 * PI * r / 90, grey(tone)] })
      for (const end of [-1, 1]) sawn.sheet(2, 15, (i, k) => { const a = k / 14 * 2 * PI; return [to(end * (long / 2 + .2), a, i ? r : 0), [c * end, s * end, .2], .5 + (i ? .48 * cos(a) : 0), .5 + (i ? .48 * sin(a) : 0), grey(.95)] })
    }
    const stump = (x: number, y: number, high: number, r: number) => {
      const tone = .7 + .3 * random()
      bark.sheet(2, 15, (i, k) => { const a = k / 14 * 2 * PI; return [[x + cos(a) * r, y + sin(a) * r, i * high], [cos(a), sin(a), 0], k / 14 * 2 * PI * r / 90, i * high / 90, grey(tone * (i ? 1 : .5))] })
      sawn.sheet(2, 15, (i, k) => { const a = k / 14 * 2 * PI; return [[x + cos(a) * r * i, y + sin(a) * r * i, high], [0, 0, 1], .5 + i * .48 * cos(a), .5 + i * .48 * sin(a), grey(1)] })
    }
    const stone = (x: number, y: number, r: number, tones = [[.62, .64, .66], [.95, .9, .82], [.78, .74, .68], [.5, .5, .53]]) => {
      const tone = pick(tones), long = 1 + .5 * random(), turn = random() * PI, c = cos(turn), s = sin(turn), knobs = [random() * 6, random() * 6]
      rock.sheet(7, 13, (i, k) => {
        const a = k / 12 * 2 * PI, up = i / 6 * PI / 2, wide = cos(up) * r * (1 + .1 * sin(a * 2 + knobs[0]) + .06 * sin(a * 3 + knobs[1])), u = cos(a) * wide * long, v = sin(a) * wide, n = [cos(a) * cos(up) / long, sin(a) * cos(up)]
        return [[x + c * u - s * v, y + s * u + c * v, sin(up) * r * .72 - 1], [c * n[0] - s * n[1], s * n[0] + c * n[1], sin(up)], a * r / 110, up * r / 110, tone.map(t => t * (i ? 1 : .45))]
      })
    }
    const bricks = (x: number, y: number, turn: number) => {
      const c = cos(turn), s = sin(turn), tone = grey(.8 + .3 * random()), [l, w, h] = [31, 14.5, 21]
      const face = (o: number[], a: number[], b: number[], n: number[]) => brick.sheet(2, 2, (i, k) => { const p = [0, 1, 2].map(d => o[d] + a[d] * k + b[d] * i); return [[x + c * p[0] - s * p[1], y + s * p[0] + c * p[1], p[2]], [c * n[0] - s * n[1], s * n[0] + c * n[1], n[2]], hypot(a[0], a[1]) * k / 115, hypot(...b) * i / 115, tone.map(v => v * (p[2] < 1 ? .5 : 1))] })
      face([-l, -w, h], [2 * l, 0, 0], [0, 2 * w, 0], [0, 0, 1])
      for (const d of [-1, 1]) { face([-l, d * w, 0], [2 * l, 0, 0], [0, 0, h], [0, d, 0]); face([d * l, -w, 0], [0, 2 * w, 0], [0, 0, h], [d, 0, 0]) }
    }
    const edge = (x: number, y: number, turn: number) => {
      const kind = random(), skew = turn + (random() - .5) * .24
      if (kind < .36) log(x, y, 92 + 46 * random(), 12 + 4 * random(), skew)
      else if (kind < .56) { stone(x - 24 * cos(turn), y - 24 * sin(turn), 20 + 8 * random()); stone(x + 26 * cos(turn), y + 26 * sin(turn), 17 + 11 * random()) }
      else if (kind < .72) { bricks(x - 32 * cos(turn), y - 32 * sin(turn), skew); bricks(x + 33 * cos(turn), y + 33 * sin(turn), skew + .1 * random()) }
      else if (kind < .86) { stump(x - 20 * cos(turn), y - 20 * sin(turn), 24 + 22 * random(), 16 + 4 * random()); stone(x + 24 * cos(turn), y + 24 * sin(turn), 16 + 8 * random()) }
      else stone(x, y, 24 + 8 * random())
    }
    for (let row = -1; row < legs; row++) for (let x = 60; x < legLength - 40; x += 138) if (random() < .82) edge(x + 24 * random(), (row + .5) * stripe + (random() - .5) * 26, 0)
    // Round the far side of each turn, and behind Nine.
    for (const [x, way] of [[-820, 1], [legLength + 820, -1]]) for (let y = -420; y < middleY * 2 + 460; y += 138) edge(x + way * 20 * random(), y, PI / 2)
    // Along the gravel, where the Garden has them. What the rest of the lawn is made of by chance stays as it was.
    const kept = seed, greys = [[.26, .28, .31], [.34, .34, .35], [.44, .41, .37]]
    for (const [gx, gy, long, turn, what] of edging) {
      const { x, y } = onLawn({ x: gx, y: gy, heading: 0 }), c = cos(turn), s = sin(turn)
      if (what === 'log') log(x, y, long * 2, long > 30 ? 15 : 11, turn)
      else if (what === 'stones') { stone(x - 27 * c, y - 27 * s, 25, greys); stone(x + 28 * c, y + 28 * s, 22, greys) }
      else if (what === 'bricks') { bricks(x - 32 * c, y - 32 * s, turn); bricks(x + 33 * c, y + 33 * s, turn + .05) }
      else if (what === 'stump') stump(x, y, 26, 13)
      else stone(x, y, long + 3, greys)
    }
    seed = kept
    for (const [mesh, of] of [[bark, looks.bark], [sawn, looks.sawn], [rock, looks.rock], [brick, looks.brick]] as const) add(mesh.mesh(), of, { casts: true })
  }

  // ---------------------------------------------------------------- what grows
  {
    // In lengths that are left out when they are not in view.
    const long = 600, inHole = (x: number, y: number) => drops.some(drop => x > drop.x0 && x < drop.x1 && y > drop.y0 && y < drop.y1)
    for (let x = 0; x < legLength; x += long) {
      for (let row = -1; row < legs; row++) {
        const grass = growth(), outside = row < 0 || row === legs - 1, way = row < 0 ? -1 : 1, foot = row < 0 ? -road : row * stripe + road, wide = stripe - 2 * road
        for (let i = 0; i < (outside ? 1700 : 620); i++) {
          const deep = outside ? random() ** 1.9 : random(), at = x + random() * long, y = outside ? foot + way * deep * 560 : foot + deep * wide, near = outside ? deep * 560 : min(deep, 1 - deep) * wide, front = near < 9
          const high = (outside ? 52 + 74 * random() : 34 + 40 * random()) * (front ? .4 + .4 * random() : 1), sun = (front ? .5 : .62) + .38 * random()
          const tip = grass.blade(at, y, high, 2.6 + 2.6 * random() + (outside ? deep * 9 : 0), random() < .18 ? pick(straw) : pick(greens), sun, undefined, outside && deep > .5 ? 1 : outside && deep > .15 ? 2 : 3)
          if ((!outside || deep < .5) && random() < .045) grass.bloom(tip, ...pick(flowers))
        }
        // Short grass over the edge of what is mown, so that the road has no hard side.
        for (const [y, out] of outside ? [[foot, way]] : [[foot, 1], [foot + wide, -1]]) for (let i = 0; i < 260; i++) grass.blade(x + random() * long, y + out * (4 - 12 * random() ** 2), 7 + 13 * random(), 2 + random(), pick(greens), .72, undefined, 2)
        add(grass.mesh(), leafy, { takes: false })
      }
    }
    // The rough grass round the gravel.
    const kept = seed, tufts = growth(), middle = Array.from({ length: 50 }, (_, i) => onLawn(inGarden(i * 20)))
    for (let i = 0; i < 6400; i++) {
      const x = -900 + 600 * random(), y = 270 + 1050 * random(), off = min(...middle.map(at => hypot(at.x - x, at.y - y)))
      if (off > finish.half + 8) tufts.blade(x, y, 9 + 19 * random(), 2.4 + 2 * random(), pick(greens), .8 + .5 * random(), undefined, 2)
    }
    add(tufts.mesh(), leafy, { takes: false })
    seed = kept
    const lips = growth()
    for (const { x0, x1, y0, y1 } of drops) for (let i = 0; i < 90; i++) {
      const k = i % 4, t = random(), x = k < 2 ? (k ? x1 + 2 * random() : x0 - 2 * random()) : x0 + t * (x1 - x0), y = k < 2 ? y0 + t * (y1 - y0) : k === 2 ? y0 : y1
      if (k < 2 || !inHole(x, y + (k === 2 ? -4 : 4))) lips.blade(x, y, 5 + 7 * random(), 2, pick(greens), .7, 6 + 6 * random(), 2)
    }
    add(lips.mesh(), leafy, { takes: false })
    // Long grass round the open ends, and a hedge and trees round it all.
    const trees = growth(), round = new Entity('Round about', app), leaves = heap(trees)
    round.setLocalPosition(0, 0, middleY * metres)
    app.root.addChild(round)
    for (let i = 0; i < 5200; i++) {
      const end = i % 2, out = random() ** 1.6 * 700, x = end ? legLength + 850 + out : -850 - out, y = (random() - .5) * (across + 1500)
      trees.blade(x, y, 60 + 80 * random(), 4 + 5 * random() + out * .02, random() < .2 ? pick(straw) : pick(greens), .85, undefined, out > 300 ? 1 : 2)
    }
    for (let i = 0; i < 2400; i++) trees.blade((random() - .5) * (legLength + 1800) + legLength / 2, (i % 2 ? 1 : -1) * (across / 2 + 380 + 300 * random()), 90 + 70 * random(), 24 + 18 * random(), random() < .3 ? pick(straw) : pick(greens), .85, undefined, 1)
    for (const side of [-1, 1]) for (let x = -1700; x < legLength + 1700; x += 200) leaves(x + 90 * random(), side * (across / 2 + 760 + 150 * random()), 200 + 90 * random(), (random() < .25 ? 430 : 240) + 90 * random(), .35)
    for (const x of [-1750, legLength + 1750]) for (let y = -980; y < 1000; y += 165) leaves(x + 120 * random(), y, 190 + 90 * random(), 240 + 210 * random(), .45)
    add(trees.mesh(), leafy, { on: round, takes: false })
  }
  const dome = skyDome(app, metres, app.root as Entity)
  // It is palest towards the sun.
  dome.setLocalEulerAngles(0, 180, 0)
  // Bunting down both sides of it, as for last summer's final.
  const gap = 24, points = Math.floor(legLength / gap)
  finalDay(app, metres, { n: points, finishSample: 0, pose: (k: number) => ({ x: k * gap, y: middleY, z: 0, heading: 0 }) } as unknown as GarageCourse, [points, points], { finish: false, off: across / 2 + 14 })

  /** A simple part on a node, in units. */
  function part(of: StandardMaterial, type: 'box' | 'cylinder' | 'cone' | 'sphere', [long, wide, tall]: Spot, [x, y, z]: Spot, host: Entity, turn: Spot = [0, 0, 0], casts = true) {
    const node = new Entity(type, app)
    node.addComponent('render', { type, material: of, castShadows: casts, receiveShadows: true })
    node.setLocalScale(long * metres, tall * metres, wide * metres)
    node.setLocalPosition(x * metres, z * metres, y * metres)
    node.setLocalEulerAngles(...turn)
    host.addChild(node)
    return node
  }
  const solid = (hex: number, more: object = {}) => { const c = colourOf(hex); return material({ diffuse: new Color(c.r * .8, c.g * .8, c.b * .8), gloss: .35, ...more }) }

  // The finish: the banner over the end of the last stripe, and the lawn beyond it, out to the gravel.
  const out = finishView(app, metres, { put: onLawn, mown: looks.mown, chalk: chalked, leafy })
  // The bees' hive that stands by that bend of the Garden: a straw one, on a post.
  {
    const { x, y } = onLawn({ ...hive, heading: 0 }), straw = solid(0xf0b957)
    part(solid(0x8a5f38), 'box', [24, 24, hive.high - 40], [x, y, (hive.high - 40) / 2], app.root as Entity)
    part(solid(0x8a5f38), 'box', [62, 62, 8], [x, y, hive.high - 38], app.root as Entity)
    for (const [wide, up] of [[52, 0], [50, 11], [42, 22], [28, 31]]) part(straw, 'sphere', [wide, wide, 22], [x, y, hive.high - 24 + up], app.root as Entity)
  }

  // What the mower has cut: paler, and it grows as it comes.
  const cutLook = flat(0xdcf08a, { opacity: .2, blendType: BLEND_NORMAL, depthWrite: false })
  const cut = Array.from({ length: legs }, () => part(cutLook, 'box', [1, 272, .6], [0, 0, 1], app.root as Entity, [0, 0, 0], false))

  // ---------------------------------------------------------------- what stands on it
  const clay = shape(), mound = shape(), planted = growth()
  {
    const profile = [[.62, 0], [.88, 1.42], [1.04, 1.42], [1.06, 1.78], [.93, 1.78], [.9, 1.6], [0, 1.62]], r = 31
    clay.sheet(profile.length - 1, 25, (i, k) => { const a = k / 24 * 2 * PI, [w, h] = profile[i], lean = i > 3 ? -.6 : .15; return [[cos(a) * w * r, sin(a) * w * r, h * r], [cos(a), sin(a), lean], a * r / 190, h * r / 190, i > 4 ? [.24, .15, .1] : [.66, .27, .14].map(v => v * (i ? 1 : .55))] })
    mound.sheet(2, 25, (i, k) => { const a = k / 24 * 2 * PI; return [[cos(a) * i * r * .92, sin(a) * i * r * .92, 1.6 * r + (1 - i) * 4], [0, 0, 1], cos(a) * i * .2, sin(a) * i * .2, grey(.7)] })
    for (let i = 0; i < 120; i++) {
      const a = random() * 6.283, away = r * .8 * Math.sqrt(random()), tip = planted.blade(cos(a) * away, sin(a) * away, r * (.5 + 1.0 * random()), 4 + 3 * random(), pick(greens), .85, r * .5 * random())
      if (i % 4 === 0) planted.bloom(tip, ...flowers[0])
    }
  }
  const pot = clay.mesh(), potSoil = mound.mesh(), bouquet = planted.mesh()
  // A mole's hill: crumbled soil, with clods round it.
  const hills = [0, 1, 2].map(kind => {
    const hill = shape(), lumps = [random() * 6, random() * 6, random() * 6]
    hill.sheet(8, 21, (i, k) => {
      const a = k % 20 / 20 * 2 * PI, t = i / 7, wide = 34 * t * (1 + .12 * sin(a * 2 + lumps[0]) + .08 * sin(a * 5 + lumps[1])), high = 27 * (1 - t * t) ** 1.3, bump = i && i < 7 ? sin(i * 4.1 + k % 20 * 2.7 + kind) * 2.2 : 0
      return [[cos(a) * wide, sin(a) * wide, high + bump - .5], [cos(a) * t + .3 * sin(k % 20 * 3 + i), sin(a) * t + .3 * cos(k % 20 * 5 + i * 2), 1.1 - t * .6], cos(a) * wide / 150, sin(a) * wide / 150, grey((1.15 - .5 * t) * (.85 + .3 * random()))]
    })
    for (let n = 0; n < 16; n++) {
      const a = random() * 6.283, d = 28 + 16 * random(), r = 2.5 + 4 * random(), x = cos(a) * d, y = sin(a) * d
      hill.sheet(4, 7, (i, k) => { const b = k % 6 / 6 * 2 * PI, up = i / 3 * PI / 2; return [[x + cos(b) * cos(up) * r, y + sin(b) * cos(up) * r, sin(up) * r * .8], [cos(b) * cos(up), sin(b) * cos(up), sin(up)], b, up, grey(.95)] })
    }
    return hill.mesh()
  })
  const red = solid(0xc2322a, { gloss: .6 }), steel = solid(0xb9bec4, { gloss: .7 }), white = solid(0xf3ede0, { gloss: .5 }), handle = solid(0xd6b27a), dot = softDot(app)
  const glow = (hex: number, opacity: number) => flat(hex, { opacityMap: dot, opacityMapChannel: 'a', opacity, blendType: BLEND_NORMAL, depthWrite: false, cull: CULLFACE_NONE })
  const facing = new Mesh(device)
  facing.setPositions([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0])
  facing.setNormals([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
  facing.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
  facing.setIndices([0, 1, 2, 0, 2, 3])
  facing.update()
  const golden = glow(0xffd34d, .85)
  const shown = things.map((thing, i) => {
    const at = place(thing.s, (thing.from + thing.to) / 2), wide = thing.to - thing.from, node = new Entity(thing.kind, app), body = new Entity('Body', app)
    node.setLocalPosition(at.x * metres, 0, at.y * metres)
    node.setLocalEulerAngles(0, -at.heading * deg, 0)
    app.root.addChild(node)
    node.addChild(body)
    let spins: Entity | undefined
    if (thing.kind === 'pot') {
      add(pot, plain, { on: body, casts: true })
      add(potSoil, looks.soil, { on: body })
      add(bouquet, leafy, { on: body, takes: false }).setLocalPosition(0, 1.62 * 31 * metres, 0)
      body.setLocalEulerAngles(0, i * 77, 0)
    } else if (thing.kind === 'mound') add(hills[i % 3], looks.soil, { on: body, casts: true }).setLocalEulerAngles(0, i * 101, 0)
    else if (thing.kind === 'rake') {
      // A garden rake that was put down teeth up.
      const long = wide - 26, foot = i % 2 ? 1 : -1
      part(handle, 'cylinder', [8, 8, long], [0, foot * -13, 6], body, [90, 0, 0])
      part(red, 'cylinder', [10, 10, 26], [0, foot * (long / 2 - 24), 6], body, [90, 0, 0])
      part(red, 'box', [66, 7, 7], [0, foot * (wide / 2 - 8), 6], body)
      for (let k = 0; k < 9; k++) part(steel, 'cone', [3.6, 3.6, 17], [(k - 4) * 7.6, foot * (wide / 2 - 8), 17], body, [0, 0, 0], false)
    } else if (thing.kind === 'jet') {
      const shine = add(facing, golden, { on: node, takes: false })
      shine.setLocalEulerAngles(-90, 0, 0)
      shine.setLocalPosition(0, 1.5 * metres, 0)
      shine.setLocalScale(84 * metres, 84 * metres, 1)
      spins = new Entity('Rockets', app)
      node.addChild(spins)
      for (const side of [-1, 1]) { part(white, 'cylinder', [14, 14, 30], [0, side * 9, 22], spins); part(red, 'cone', [14, 14, 13], [0, side * 9, 43], spins); part(steel, 'cone', [13, 13, 9], [0, side * 9, 6], spins); part(red, 'box', [2.4, 9, 13], [0, side * 19, 13], spins) }
      part(red, 'cylinder', [14.6, 32, 6], [0, 0, 24], spins)
    }
    return { thing, node, body, spins, down: false }
  })

  // ---------------------------------------------------------------- the cars
  type Kit = { instantiateRenderEntity(): Entity }
  function garage(name: string) {
    const car = new Entity(name, app), shade = add(facing, glow(0x0a1004, .55), { takes: false })
    app.root.addChild(car)
    let body: Entity | undefined, painted: StandardMaterial[] = []
    async function dress(model: GarageCarModel) {
      const kit = await loadModel<Kit>(app, model.name, model.model), next = kit.instantiateRenderEntity(), copies = new Map<StandardMaterial, StandardMaterial>()
      next.setLocalScale(carScale, carScale, carScale)
      for (const render of next.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) {
        const from = instance.material as StandardMaterial, own = copies.get(from) ?? from.clone()
        if (!copies.has(from)) {
          copies.set(from, own)
          if (own.name === 'Paint') own.diffuse = colourOf(model.tint)
          Object.assign(own, { envAtlas: sky, reflectivity: .5 })
          own.update()
        }
        instance.material = own
      }
      body?.destroy()
      painted.forEach(each => each.destroy())
      painted = [...copies.values()]
      car.addChild(body = next)
    }
    function stand(pose?: Pose) {
      car.enabled = shade.enabled = !!pose
      if (!pose) return
      car.setPosition(pose.x * metres, pose.z * metres, pose.y * metres)
      car.setEulerAngles((pose.roll ?? 0) * deg, -pose.heading * deg, (pose.pitch ?? 0) * deg)
      // Its shade stays on the ground under it and shrinks as it rises, which is how a jump is read.
      const small = max(.35, 1 - max(0, pose.z) / 160)
      shade.enabled = pose.z > -10
      shade.setLocalScale(74 * small * metres, 46 * small * metres, 1)
      shade.setLocalPosition(pose.x * metres, 1.4 * metres, pose.y * metres)
      shade.setLocalEulerAngles(-90, 0, 0)
      shade.rotate(0, -pose.heading * deg, 0)
    }
    return { car, dress, stand }
  }
  const mine = garage('Car')
  await mine.dress(chosen)
  // Where he stopped a year ago, with the wheel that came off beside him.
  const nine = await lostNine(app, metres), leans = add(facing, glow(0x0a1004, .5), { takes: false })
  const lost = onLawn(nineAt()), c0 = cos(lost.heading), s0 = sin(lost.heading)
  nine.place({ ...lost, z: 0 })
  nine.wheel({ x: lost.x - c0 * 34 - s0 * 27, y: lost.y - s0 * 34 + c0 * 27, z: 0, heading: lost.heading + .5 })
  leans.setLocalScale(74 * metres, 46 * metres, 1)
  leans.setLocalPosition(lost.x * metres, 1.6 * metres, lost.y * metres)
  leans.setLocalEulerAngles(-90, 0, 0)
  leans.rotate(0, -lost.heading * deg, 0)
  // The rope he is towed on, once the car has stopped in front of him: as thing-view.ts has it.
  const rope = part(solid(0xf0dfb4), 'box', [1, 2.6, 2.6], [0, 0, 7], app.root as Entity)
  // Steam from under Nine's bonnet: it is going nowhere by itself.
  const greys = [glow(0xb8b2a6, .4), glow(0xe6e2d8, .34)], steam = Array.from({ length: 10 }, (_, i) => ({ node: add(facing, greys[i % 2], { takes: false }), aside: random() - .5 }))
  const flames = [glow(0xff8a1e, .9), glow(0xffe08a, .95), glow(0x7fc4ff, .8)].map(of => add(facing, of, { takes: false }))

  const mower = await realMower(app, metres), eye = new Vec3(), look = new Vec3()
  let width = 0, height = 0

  function draw({ car: pose, eye: from, look: at, fov, mown, knocked, roped, steams, boosting, jetting, clock }: RunPicture) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    // Across the narrower way of the screen, so that the whole road is in view on a phone held upright.
    camera.camera!.horizontalFov = w < h
    camera.camera!.fov = fov
    camera.setPosition(eye.set(from[0] * metres, max(4, from[2]) * metres, from[1] * metres))
    camera.lookAt(look.set(at[0] * metres, at[2] * metres, at[1] * metres), abs(from[0] - at[0]) + abs(from[1] - at[1]) < 1 ? Vec3.RIGHT : Vec3.UP)
    dome.setPosition(camera.getPosition())
    leafy.setParameter('windTime', clock % 3600)
    const turned = camera.getRotation(), puff = (node: Entity, x: number, y: number, z: number, size: number) => { node.setPosition(x * metres, z * metres, y * metres); node.setRotation(turned); node.setLocalScale(size * metres, size * metres, 1) }

    out.knock(knocked)
    mine.stand(pose)
    rope.enabled = roped && !!pose
    if (roped && pose) {
      const x0 = pose.x - cos(pose.heading) * 19, y0 = pose.y - sin(pose.heading) * 19, x1 = lost.x + c0 * 19, y1 = lost.y + s0 * 19
      rope.setLocalScale(hypot(x1 - x0, y1 - y0) * metres, 2.6 * metres, 2.6 * metres)
      rope.setLocalPosition((x0 + x1) / 2 * metres, 7 * metres, (y0 + y1) / 2 * metres)
      rope.setLocalEulerAngles(0, -Math.atan2(y1 - y0, x1 - x0) * deg, 0)
    }
    // Fire from its tail on boost, and from under it on a jet pack.
    flames[0].enabled = flames[1].enabled = !!pose && (boosting || jetting)
    flames[2].enabled = !!pose && jetting
    if (pose && (boosting || jetting)) {
      const c = cos(pose.heading), s = sin(pose.heading), flicker = 1 + .25 * sin(clock * 57), back = jetting ? 8 : 25
      puff(flames[0], pose.x - c * (back + 5), pose.y - s * (back + 5), pose.z + (jetting ? -12 : 6), 26 * flicker)
      puff(flames[1], pose.x - c * back, pose.y - s * back, pose.z + (jetting ? -6 : 6), 14 * flicker)
      if (jetting) puff(flames[2], pose.x, pose.y, pose.z - 4, 30 * flicker)
    }
    for (const [i, { node, aside }] of steam.entries()) {
      const age = (clock * .4 + i / steam.length) % 1
      puff(node, lost.x + c0 * 14 + 26 * age, lost.y + s0 * 14 + aside * 40 * age, 16 + 105 * age, steams * (14 + 60 * age) * min(1, age * 6) * (1 - age ** 5))
    }
    for (const each of shown) {
      const { thing, node, body, spins } = each
      if (thing.kind === 'jet') {
        node.enabled = !thing.done
        spins?.setLocalEulerAngles(0, clock * 140, 0)
        spins?.setLocalPosition(0, (6 + sin(clock * 4) * 4) * metres, 0)
      } else if (thing.hit !== each.down) {
        // Knocked over, or stood up again for another try.
        each.down = thing.hit
        if (thing.kind === 'pot') { body.setLocalEulerAngles(thing.hit ? 14 : 0, 0, thing.hit ? -96 : 0); body.setLocalPosition(thing.hit ? 30 * metres : 0, thing.hit ? 30 * metres : 0, 0) }
        else body.setLocalScale(1, thing.hit ? .3 : 1, 1)
      }
    }
    for (const [leg, strip] of cut.entries()) {
      const start = leg * (legLength + turnLength), done = max(0, min(legLength, mown - start))
      strip.enabled = done > 1
      if (!strip.enabled) continue
      const middle = place(start + done / 2)
      strip.setLocalScale(done * metres, .6 * metres, 272 * metres)
      strip.setLocalPosition(middle.x * metres, 1 * metres, middle.y * metres)
    }
    app.render()
  }
  return { app, draw, setCar: mine.dress, mower }
}
