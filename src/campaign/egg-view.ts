// Draws the Kitchen's egg (egg.ts): a hen's egg on its side on the car's roof, turned on a wheel from its outline, with its speckles, and
// its cracks as they come, painted in code; the two halves of its shell, and the yolk in its white, where it breaks or is fried.
import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, Quat, StandardMaterial, Texture, Vec3, calculateNormals,
} from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageCar } from '../garage/garage-physics.ts'
import { eggRadius, eggSize, roofs } from './egg-shape.ts'
import { eggs } from './egg.ts'
import type { EggNow } from './egg.ts'

const { abs, cos, exp, floor, max, min, sin, PI } = Math
const deg = 180 / PI, around = 40, half = eggSize.wide / 2
const chance = (i: number) => { const v = sin(i * 127.1 + 311.7) * 43758.5453; return v - floor(v) }
const ease = (t: number) => 1 - (1 - max(0, min(1, t))) ** 3

/** Where the shell parts, along the egg, this far round it: a jagged line near the middle, where the last crack ran. */
const parts = (turn: number) => { const t = turn / (2 * PI) * 12, k = floor(t), at = (i: number) => (i % 2 ? 1 : -1) * (.8 + 1.5 * chance((i + 12) % 12 + 3)); return -1 + at(k) + (at(k + 1) - at(k)) * (t - k) }

type Shape = { positions: number[]; uvs: number[]; order: number[]; normals?: number[] }
/** The shell from one end, `from`, to the other or to where it parts. `inside` is its lining, a little smaller and seen from within. */
function shell(from: -1 | 1, whole: boolean, inside = false): Shape {
  const rings = whole ? 30 : 16, k = inside ? .955 : 1, positions: number[] = [], uvs: number[] = [], order: number[] = [], normals: number[] = [], end = from * eggSize.long / 2
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= around; j++) {
    // Closer together towards the end, where it curves most.
    const turn = j / around * 2 * PI, t = i / rings, u = whole ? (1 - cos(PI * t)) / 2 : 1 - cos(PI / 2 * t), x = end + ((whole ? -end : parts(turn)) - end) * u, r = eggRadius(x)
    const slope = abs(x) > eggSize.long / 2 - .02 ? -1e3 * Math.sign(x) : (eggRadius(x + .01) - eggRadius(x - .01)) / .02, l = Math.hypot(1, slope) * (inside ? -1 : 1)
    positions.push(x * k, r * k * cos(turn), r * k * sin(turn))
    normals.push(-slope / l, cos(turn) / l, sin(turn) / l)
    uvs.push(j / around, .5 + x / eggSize.long)
    if (i < rings && j < around) { const a = i * (around + 1) + j, b = a + around + 1; order.push(...(from < 0) !== inside ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1]) }
  }
  return { positions, uvs, order, normals }
}
/** A puddle: round, but nowhere quite, and highest in the middle. `wide` is how far out it goes, and `edge` how rounded its rim is. */
function puddle(wide: number, high: number, uneven: number, edge: number): Shape {
  const rings = 10, positions: number[] = [0, high, 0], uvs = [.5, .5], order: number[] = []
  for (let i = 1; i <= rings; i++) for (let j = 0; j < around; j++) {
    const a = j / around * 2 * PI, t = i / rings, r = wide * t * (1 + uneven * t * (sin(a * 2 + 1) * .5 + sin(a * 3 + 2.4) * .45 + sin(a * 5 + .6) * .28))
    positions.push(r * cos(a), high * (1 - t ** edge) ** (1 / 2), r * sin(a))
    uvs.push(.5 + .5 * t * cos(a), .5 + .5 * t * sin(a))
    const own = 1 + (i - 1) * around + j, next = 1 + (i - 1) * around + (j + 1) % around
    if (i === 1) order.push(0, next, own)
    else order.push(own - around, next - around, own, next - around, next, own)
  }
  return { positions, uvs, order }
}

/** The shell's picture, round it and along it from the blunt end: brown, a little paler towards the ends, clouded and speckled. Then the
 *  cracks: the first all the way round, so that it shows however the egg has rolled; then wide open, with the yolk behind it, and more. */
function paint(cracks: number) {
  const size = 512, canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!
  canvas.width = canvas.height = size
  const base = pen.createLinearGradient(0, 0, 0, size)
  for (const [at, colour] of [[0, '#ecccae'], [.3, '#ddb28c'], [.62, '#dcb088'], [1, '#eed0b4']] as const) base.addColorStop(at, colour)
  pen.fillStyle = base
  pen.fillRect(0, 0, size, size)
  // Drawn again a turn to either side, so that it meets itself round the back.
  const each = (x: number, draw: (x: number) => void) => { for (const turn of [-size, 0, size]) draw(x + turn) }
  for (let i = 0; i < 70; i++) each(chance(i) * size, x => {
    const y = chance(i + .3) * size, r = 24 + 60 * chance(i + .6), cloud = pen.createRadialGradient(x, y, 0, x, y, r), tone = i % 2 ? '255,232,206' : '170,104,60'
    cloud.addColorStop(0, `rgba(${tone},.13)`)
    cloud.addColorStop(1, `rgba(${tone},0)`)
    pen.fillStyle = cloud
    pen.fillRect(x - r, y - r, 2 * r, 2 * r)
  })
  for (let i = 0; i < 620; i++) each(chance(i + .11) * size, x => {
    // More of them at the blunt end, as on a real one.
    const y = chance(i + .47) ** 1.5 * size, r = .7 + 2.5 * chance(i + .83) ** 4
    pen.fillStyle = i % 4 ? `rgba(122,66,32,${.16 + .34 * chance(i + .2)})` : 'rgba(255,240,222,.4)'
    pen.beginPath(); pen.ellipse(x, y, r, r * .8, 0, 0, 7); pen.fill()
  })
  type Line = [number, number][]
  const line = (points: Line, wide: number, colour: string) => {
    pen.strokeStyle = colour; pen.lineWidth = wide; pen.lineJoin = 'miter'; pen.lineCap = 'round'
    for (const turn of [-size, 0, size]) { pen.beginPath(); points.forEach(([x, y], i) => i ? pen.lineTo(x + turn, y) : pen.moveTo(x + turn, y)); pen.stroke() }
  }
  const round: Line = Array.from({ length: 73 }, (_, j) => [j / 72 * size, (.5 + parts(j / 72 * 2 * PI) / eggSize.long) * size])
  const branches = (many: number, seed: number): Line[] => Array.from({ length: many }, (_, i) => {
    let [x, y] = round[Math.round((i + .5) / many * 72)], way = (i % 2 ? 1 : -1) * (1.1 + .5 * chance(seed + i))
    return [[x, y], ...Array.from({ length: 4 }, (_, k): [number, number] => { way += (chance(seed + i * 7 + k) - .5) * 1; return [x += 26 * cos(way), y += 30 * sin(way)] })]
  })
  if (cracks === 1) { line(round, 15, 'rgba(255,240,222,.75)'); line(round, 9, '#3d2312'); for (const each of branches(7, 31)) line(each, 6, '#3d2312') }
  if (cracks === 2) {
    for (const each of branches(11, 50)) { line(each, 11, 'rgba(255,240,222,.6)'); line(each, 7, '#3d2312') }
    line(round, 40, '#3d2312'); line(round, 30, '#fff3d6'); line(round, 20, '#ffab1c')
  }
  return canvas
}
/** Dark in the middle and nothing at the edge: what the egg does to the light under it. */
function shade() {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!, soft = (canvas.width = canvas.height = 64, pen.createRadialGradient(32, 32, 0, 32, 32, 32))
  for (const [at, dark] of [[0, 1], [.45, .86], [.72, .4], [1, 0]]) soft.addColorStop(at, `rgba(0,0,0,${dark})`)
  pen.fillStyle = soft
  pen.fillRect(0, 0, 64, 64)
  return canvas
}

/** `carries` is the name of the entity that the player's car is drawn as: on its roof, the egg goes wherever that does. */
export function eggView(app: AppBase, metres: number, carries: string) {
  const { graphicsDevice: device } = app, root = new Entity('Egg', app), car = app.root.findByName(carries) as Entity
  app.root.addChild(root)
  function meshOf({ positions, uvs, order, normals }: Shape) {
    const mesh = new Mesh(device), at = positions.map(v => v * metres)
    mesh.setPositions(at)
    mesh.setNormals(normals ?? calculateNormals(at, order))
    mesh.setUvs(0, uvs)
    mesh.setIndices(order)
    mesh.update()
    return mesh
  }
  function picture(source: HTMLCanvasElement) {
    const texture = new Texture(device, { name: 'Egg', width: source.width, height: source.height, format: PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 4, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(source)
    return texture
  }
  /** `lit` is how much of its colour shows where no light falls: the sun is behind it on most of the road, and the hob's fires are red. */
  function skin(colour: [number, number, number], gloss: number, shine: number, lit: number, more: Partial<StandardMaterial> = {}) {
    const material = new StandardMaterial()
    Object.assign(material, { diffuse: new Color(...colour), emissive: new Color(...colour.map(v => v * lit) as [number, number, number]), specular: new Color(shine, shine, shine), gloss, useSkybox: false, ...more })
    material.update()
    return material
  }
  const shells = [0, 1, 2].map(cracks => { const map = picture(paint(cracks)); return skin([.72, .72, .72], .5, .15, .92, { diffuseMap: map, emissiveMap: map }) })
  const lining = skin([.54, .52, .47], .3, .05, 1.3), white = skin([.42, .42, .4], .88, .5, 1.9), clear = skin([.4, .39, .33], .9, .5, 1.3, { opacity: .42, blendType: BLEND_NORMAL, depthWrite: false }), crisp = skin([.72, .55, .33], .5, .1, .15), yolk = skin([.66, .45, .045], .9, .5, 1.25)
  const dark = skin([0, 0, 0], 0, 0, 0, { useLighting: false, opacityMap: picture(shade()), opacityMapChannel: 'a', opacity: .5, blendType: BLEND_NORMAL, depthWrite: false, cull: CULLFACE_NONE })
  function made(name: string, mesh: Mesh, material: StandardMaterial, on: Entity, shadows = false) {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: shadows, receiveShadows: !shadows && material !== dark })
    on.addChild(node)
    return node
  }
  const egg = made('Egg shell', meshOf(shell(-1, true)), shells[0], root, true), under = made('Egg shade', meshOf({ positions: [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], uvs: [0, 0, 1, 0, 1, 1, 0, 1], order: [0, 2, 1, 0, 3, 2] }), dark, root)
  const spill = new Entity('Egg broken', app), halves = ([-1, 1] as const).map(from => { const node = made('Egg half', meshOf(shell(from, false)), shells[0], spill, true); made('Egg lining', meshOf(shell(from, false, true)), lining, node); return node })
  root.addChild(spill)
  const pool = made('Egg clear', meshOf(puddle(33, .5, .3, 6)), clear, spill), body = made('Egg white', meshOf(puddle(23, 1.7, .22, 5)), white, spill), rim = made('Egg crisp', meshOf(puddle(23.9, 1.1, .22, 9)), crisp, spill), ball = made('Egg yolk', meshOf(puddle(8.6, 6.2, 0, 2)), yolk, spill)
  /** Crumbs of shell, lying about in the white. */
  const crumbs = made('Egg crumbs', meshOf((() => {
    const positions: number[] = [], uvs: number[] = [], order: number[] = []
    for (let i = 0; i < 9; i++) { const a = i * 2.4, out = 15 + 15 * chance(i), size = 1.2 + 1.7 * chance(i + .5); for (let k = 0; k < 3; k++) { const b = a * 3 + k * 2.1 + chance(i * 3 + k); positions.push(out * cos(a) + size * cos(b), 2 + .9 * chance(i + k * .3), out * sin(a) + size * sin(b)); uvs.push(chance(i), .4 + .1 * k) } order.push(i * 3, i * 3 + 2, i * 3 + 1) }
    return { positions, uvs, order }
  })()), skin([.56, .44, .32], .4, .1, 1.2, { cull: CULLFACE_NONE }), spill)

  const turn = new Quat(), tip = new Quat(), yaw = new Quat()
  const hold = (node: Entity, x: number, y: number, z: number) => node.setLocalPosition(x * metres, y * metres, z * metres)
  /** Out in the room: where its underside is, which way its pointed end is, and how far it has gone over and rolled. */
  function loose(x: number, y: number, z: number, heading: number, over: number, roll: number) {
    if (egg.parent !== root) egg.reparent(root)
    hold(egg, x, z + half, y)
    egg.setLocalRotation(yaw.setFromAxisAngle(Vec3.UP, -heading * deg).mul(tip.setFromAxisAngle(Vec3.BACK, over * deg)).mul(turn.setFromAxisAngle(Vec3.RIGHT, roll * deg)))
  }
  /** Broken, `age` s ago: what was in it runs out, and the halves of the shell hop aside, rock and lie still. In the pan there is no shell. */
  function broken({ x, y, z }: { x: number; y: number; z: number }, heading: number, age: number, fried: boolean) {
    const size = fried ? .6 : 1, out = ease(age / .28), wobble = exp(-7 * age) * sin(age * 32)
    spill.enabled = true
    hold(spill, x, z + .7, y)
    spill.setLocalEulerAngles(0, -heading * deg, 0)
    pool.enabled = crumbs.enabled = !fried
    rim.enabled = fried
    for (const node of [body, rim, crumbs]) node.setLocalScale(size * (.35 + .65 * out), size, size * (.35 + .65 * out))
    const far = .3 + .7 * ease(age / .8)
    pool.setLocalScale(far, 1, far)
    hold(ball, 2.5 * size, .9 * size, -2 * size)
    ball.setLocalScale(size * (1 + .16 * wobble), size * (1 - .3 * wobble), size * (1 + .16 * wobble))
    for (const [i, node] of halves.entries()) {
      node.enabled = !fried
      // One lands on its end like a cup, and the other on its side with its mouth half open.
      const way = i ? 1 : -1, t = min(1, age / .5), hop = 4 * 17 * t * (1 - t), rest = i ? 38 : 66, rock = 15 * exp(-2.6 * max(0, age - .5)) * sin(age * 13) * t
      hold(node, way * (4 + 20 * ease(age / .6)), half + 2.6 * sin(rest / deg) * t + hop, way * 13 * ease(age / .6))
      node.setLocalRotation(yaw.setFromAxisAngle(Vec3.UP, way * 35 * t).mul(tip.setFromAxisAngle(Vec3.BACK, -way * (rest * t + 200 * t * (1 - t)) + rock)))
    }
  }
  let shown = -1, warm = 3
  return (now: EggNow | undefined, pose: GarageCar, model: string) => {
    root.enabled = !!now
    if (!now) { if (egg.parent !== root) egg.reparent(root); return }
    const { state, after, cracks, along, across, roll, rock, hop, path, pan } = now, [place, high] = roofs[model] ?? roofs.coupe, skinned = min(2, cracks)
    if (shown !== skinned) { shown = skinned; egg.render!.meshInstances[0].material = shells[skinned] }
    spill.enabled = under.enabled = false
    egg.enabled = true
    if (state === 'riding' && pose.phase !== 'crashed') {
      // On the car's own model, so that it leans, bounces and tips with it.
      if (egg.parent !== car) { egg.reparent(car); under.reparent(car) }
      hold(egg, place + along, high + half + hop + .8 * abs(rock), across)
      egg.setLocalRotation(yaw.setFromAxisAngle(Vec3.UP, -across * 2.4).mul(tip.setFromAxisAngle(Vec3.BACK, rock * deg)).mul(turn.setFromAxisAngle(Vec3.RIGHT, roll * deg)))
      under.enabled = true
      const spread = 1 + hop * .05
      hold(under, place + along - .8, high + .25, across)
      under.setLocalScale(eggSize.long * .46 * spread, 1, half * .92 * spread)
      // Everything that is seen when it breaks is drawn twice out of sight under the car, so that nothing has to be made ready just then.
      if (warm > 0) { warm--; broken({ x: pose.x, y: pose.y, z: pose.z - 24 }, 0, 1, warm === 1) }
      return
    }
    if (under.parent !== root) under.reparent(root)
    // A car that goes over throws it up, and it comes down on the roof again when the car is back on its wheels.
    if (state === 'riding') {
      const { clock = 0, fade = 1 } = pose.wreck ?? {}
      loose(pose.x, pose.y, pose.z + (pose.lift ?? 0) + high + 15 * ease(clock / .25) + 5 * abs(sin(clock * 7)), pose.heading, -clock * 5, clock * 3)
      egg.enabled = fade > .3
      return
    }
    if (state === 'broken') {
      const lands = (path.length - 1) / 120, at = path[min(path.length - 1, floor(after * 120))], end = path.at(-1)!, way = Math.atan2(end.y - path[0].y, end.x - path[0].x)
      if (after < lands) {
        loose(at.x, at.y, at.z, way, -after * 11, after * 5)
        under.enabled = true
        const drop = at.z - end.z, spread = half * (1 + drop * .012)
        hold(under, at.x, end.z + .6, at.y)
        under.setLocalScale(spread, 1, spread)
      } else { egg.enabled = false; broken(end, way, after - lands, false) }
      return
    }
    // Over the burner's ring and into the pan, where it is fried beside the one that is in there.
    const u = after / eggs.flies, top = pan.z + 22, from = pose.z + (pose.lift ?? 0) + high, far = Math.hypot(pose.x - pan.x, pose.y - pan.y) || 1, x = pan.x + 13 * (pose.x - pan.x) / far, y = pan.y + 13 * (pose.y - pan.y) / far
    if (u < 1) loose(pose.x + (x - pose.x) * u, pose.y + (y - pose.y) * u, from + (top - from) * u + 70 * sin(PI * u), pose.heading, -u * 9, roll)
    else { egg.enabled = false; broken({ x, y, z: top }, 1, after - eggs.flies, true) }
  }
}
