// The Garden's hazards in plain shapes, and rough grass, leaves and bees to see how fast it can all be drawn. Every swarm, band of
// ants and patch of grass is one mesh. Grass stays lower than a car, and no leaf is put where it would hide the road from the camera.
import { CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, Quat, StandardMaterial, Vec3 } from 'playcanvas'
import type { Application } from 'playcanvas'
import { cameraPitch } from '../isometric.ts'
import { garden } from './garden-course.ts'
import { finished } from './garden-look.ts'
import { antsAt, ballAt, beesWarn, frogAt, jetAt, jetHalf, moleAt, pigeonAt, pigeonEvery, pigeonLands, plankOf, plankSlope, sprinklerRound, wetFor } from './hazards.ts'
import type { GardenClock } from './hazards.ts'
import { Sketch } from './sketch.ts'
import type { Point } from './sketch.ts'

type Kit = {
  app: Application
  thing(name: string, g: string | undefined, ...parts: [string, (sketch: Sketch) => void][]): Entity
  place(entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number): void
  seeThrough(node: Entity, opacity: number): void
}
const { hazards: spec, edges, track } = garden, { points } = track, n = points.length, metres = 1 / track.unitsPerMetre
const plain = { x: 0, y: 0, heading: 0 }

/** A row of numbers that looks random, and is the same each time. */
function dice(seed: number) {
  let r = seed
  return () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
}
/** Another spot from the middle of a point of the road, `off` to the right. */
function beside(i: number, off: number): [number, number] {
  const a = points[(i - 1 + n) % n], b = points[(i + 1) % n], p = points[i % n], l = Math.hypot(b[0] - a[0], b[1] - a[1])
  return [p[0] - (b[1] - a[1]) / l * off, p[1] + (b[0] - a[0]) / l * off]
}

export function gardenThings({ app, thing, place, seeThrough }: Kit) {
  const { sprinkler, ball, moles, ants, frog, seesaw, trampoline, bees } = spec
  const show = !new URLSearchParams(location.search).has('bare')
  const fan = (r: number, from: number, to: number, z = 0) => (s: Sketch) => {
    const steps = Math.max(1, Math.ceil(Math.abs(to - from) / .1)), at = (k: number, reach: number): Point => { const a = from + (to - from) * k / steps; return [reach * Math.cos(a), reach * Math.sin(a), z] }
    for (let k = 0; k < steps; k++) s.face(at(k, 22), at(k, r), at(k + 1, r), at(k + 1, 22))
  }
  const disc = (r: number, inner = 0) => (s: Sketch) => {
    for (let k = 0; k < 24; k++) {
      const at = (i: number, reach: number): Point => [reach * Math.cos(i * Math.PI / 12), reach * Math.sin(i * Math.PI / 12), 0]
      s.face(at(k, inner), at(k, r), at(k + 1, r), at(k + 1, inner))
    }
  }
  const lump = (x: number, y: number, z: number, r: number, flat = 1) => (s: Sketch) => {
    const own = new Sketch()
    own.ball(r)
    for (let i = 0; i < own.positions.length; i += 3) s.positions.push(own.positions[i] + x * metres, own.positions[i + 1] * flat + z * metres, own.positions[i + 2] + y * metres)
    s.normals.push(...own.normals)
  }

  // ---- The sprinkler: its jet, and the wet ground it leaves, darkest where it has just been.
  const jet = thing('Jet', undefined, ['#dff4ff', fan(sprinkler.reach, -jetHalf, jetHalf)]), core = thing('Jet core', undefined, ['#ffffff', fan(sprinkler.reach * .92, -jetHalf * .4, jetHalf * .4)])
  seeThrough(jet, .6)
  seeThrough(core, .85)
  const wedges = 6, turn = wetFor / sprinklerRound * 2 * Math.PI, wet = Array.from({ length: wedges }, (_, i) => {
    const node = thing('Wet', undefined, ['#123f58', fan(sprinkler.reach, -turn * (i + 1) / wedges, -turn * i / wedges)])
    seeThrough(node, .72 * (1 - i / wedges) ** .8)
    return node
  })

  // ---- The ball, invented: white with blue dots.
  const r = ball.radius, dots = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [.6, .6, .55], [-.6, .6, -.55], [.6, -.6, -.55], [-.6, -.6, .55]]
  const football = thing('Ball', undefined, ['#fbfbf5', s => s.ball(r)], ['#2f6fb5', s => { for (const [x, y, z] of dots) { const l = Math.hypot(x, y, z); lump(x / l * r * .8, y / l * r * .8, z / l * r * .8, r * .32)(s) } }])
  const petals = thing('Petals', undefined, ...['#ffd84d', '#ff7aa8', '#ffffff'].map((c, k): [string, (s: Sketch) => void] => [c, s => {
    const random = dice(k + 5)
    for (let i = 0; i < 12; i++) { const a = random() * 6.28, d = 20 + random() * 60, x = d * Math.cos(a), y = d * Math.sin(a), z = random() * 40; s.face([x - 4, y - 3, z], [x + 4, y - 3, z + 2], [x + 4, y + 3, z], [x - 4, y + 3, z + 2]) }
  }]))
  const rolled = new Quat(), more = new Quat(), axis = new Vec3()
  let ballX = ball.from.x, ballY = ball.from.y

  // ---- The moles' three marked spots.
  const hills = moles.map(mole => {
    place(thing('Mole spot', undefined, ['#6b4930', disc(36)]), mole.x, mole.y, mole.z + 1.1)
    return thing('Molehill', undefined, ['#7a5236', lump(0, 0, 0, 31, .8)], ['#3b3431', lump(0, 0, 20, 13)], ['#f0a0a0', lump(9, 9, 26, 4)])
  })

  // ---- Ants, each band with a leaf it holds up.
  const bands = ants.map((_, k) => thing('Ants', undefined, ['#c4512c', s => {
    const random = dice(k + 3)
    for (let i = 0; i < 9; i++) { const x = (random() - .5) * 44, y = (random() - .5) * 40; for (const [dx, size] of [[-4, 3.4], [0, 2.4], [4, 2.8]]) lump(x + dx, y, 3.5, size)(s) }
  }], ['#8fd04e', s => { s.box({ ...plain, heading: .4, z0: 13, z1: 14.5, halfX: 17, halfY: 9 }); s.box({ ...plain, x: -14, y: 12, heading: 1.2, z0: 10, z1: 11.5, halfX: 8, halfY: 5 }) }]))

  // ---- The frog, its throat, and where on the boards it is about to land.
  const toad = thing('Frog', undefined, ['#4f9e3d', s => { lump(0, 0, 11, 17, .7)(s); lump(11, 0, 13, 10, .8)(s); for (const y of [-1, 1]) lump(-9, y * 14, 6, 9, .6)(s) }], ['#f4f1d0', s => { for (const y of [-1, 1]) lump(13, y * 7, 21, 4)(s) }], ['#15171c', s => { for (const y of [-1, 1]) lump(16, y * 7.5, 22, 2)(s) }])
  const throat = thing('Throat', undefined, ['#f6e58a', s => s.ball(11)]), landing = thing('Landing', undefined, ['#ffe14d', disc(26, 20)])

  // ---- The seesaw, and the pigeon and its shadow over the far end.
  const plank = plankOf(seesaw), half = plank.half / Math.cos(Math.atan(plank.steep)), way = Math.atan2(plank.uy, plank.ux)
  const board = thing('Seesaw', undefined, ['#d9483b', s => s.box({ ...plain, z0: -7, z1: 0, halfX: half, halfY: seesaw.half })], ['#ffffff', s => { for (const x of [-1, 1]) s.box({ ...plain, x: x * half * .55, z0: 0, z1: .5, halfX: 5, halfY: seesaw.half }) }])
  place(thing('Seesaw stand', undefined, ['#2b2f38', s => s.box({ ...plain, z0: 0, z1: plank.z - 8, halfX: 12, halfY: seesaw.half * .8 })]), plank.x, plank.y, 0, way)
  const pigeon = thing('Pigeon', undefined, ['#8d97a5', s => { lump(0, 0, 17, 17, .8)(s); lump(-20, 0, 15, 9, .4)(s); lump(13, 0, 31, 8)(s) }], ['#5f6b7c', s => { for (const y of [-1, 1]) s.box({ ...plain, x: -4, y: y * 21, z0: 19, z1: 21, halfX: 11, halfY: 13 }) }], ['#e08a3c', lump(22, 0, 31, 3)])
  const shadow = thing('Pigeon shadow', undefined, ['#0c120c', disc(40)])
  seeThrough(shadow, .5)

  // ---- The bees: one swarm of three spinning clouds; and the netting that keeps them out.
  const cloud = (seed: number) => (s: Sketch) => { const random = dice(seed); for (let i = 0; i < 16; i++) { const a = random() * 6.28, d = 19 + random() * 17; lump(d * Math.cos(a), d * Math.sin(a), random() * 26, 2.7)(s) } }
  const swarm = [1, 2, 3].map(k => thing('Bees', undefined, [k === 2 ? '#3a2a12' : '#ffc72e', cloud(k * 7)]))
  const hive = thing('Hive', undefined, ['#d9a23c', s => { lump(0, 0, 0, 24, 1.1)(s); lump(0, 0, 18, 17)(s); lump(0, 0, -16, 18)(s) }], ['#3a2412', lump(-20, 8, -4, 7)])
  {
    const { shelter: [from, to], side, inner } = bees, middle = (i: number) => (inner + edges[i]) / 2, wide = (edges[from] - inner) / 2
    for (let i = from; i <= to; i += 5) {
      const [x, y] = beside(i, side * middle(i)), p = points[i + 1], q = points[i], a = Math.atan2(p[1] - q[1], p[0] - q[0]) + Math.PI / 2
      place(thing('Hoop', undefined, ['#e9efe6', s => { s.box({ ...plain, z0: 34, z1: 36, halfX: wide + 2, halfY: 1.4 }); for (const e of [-1, 1]) s.box({ ...plain, x: e * (wide + 1), z0: 0, z1: 35, halfX: 1.4, halfY: 1.4 }) }]), x, y, 0, a)
    }
    const film = thing('Netting', undefined, ['#ffffff', s => { for (let i = from; i < to; i++) s.face([...beside(i, side * inner), 35], [...beside(i, side * edges[i]), 35], [...beside(i + 1, side * edges[i + 1]), 35], [...beside(i + 1, side * inner), 35]) }])
    seeThrough(film, .16)
  }
  const rim = thing('Trampoline rim', undefined, ['#3f7fbf', s => { for (let k = 0; k < 28; k++) { const at = (i: number, by: number): Point => [by * trampoline.halfX * Math.cos(i * Math.PI / 14), by * trampoline.halfY * Math.sin(i * Math.PI / 14), 0]; s.face(at(k, .93), at(k, 1.03), at(k + 1, 1.03), at(k + 1, .93)) } }])
  place(rim, trampoline.x, trampoline.y, trampoline.z + .5)

  if (show) { grass(app); leaves(app) }

  let clockWas = 0
  return (clock: GardenClock, near: { x: number; y: number }) => {
    const { time } = clock, passed = Math.min(.1, Math.max(0, time - clockWas)), way0 = jetAt(spec, time), tick = Math.floor(time * 7) % 2
    clockWas = time
    // The jet comes in pulses, one for each tick.
    place(jet, sprinkler.x, sprinkler.y, 15 + tick * 2, way0)
    place(core, sprinkler.x, sprinkler.y, 18 + tick * 3, way0 + (tick - .5) * .03)
    wet.forEach((node, i) => place(node, sprinkler.x, sprinkler.y, 1.3 + i * .05, way0))

    const b = ballAt(spec, clock), dx = b.x - ballX, dy = b.y - ballY, far = Math.hypot(dx, dy)
    ballX = b.x
    ballY = b.y
    if (far > .01 && far < 60) rolled.copy(more.setFromAxisAngle(axis.set(dy / far, 0, -dx / far), -far / r * 180 / Math.PI).mul(rolled))
    place(football, b.x, b.y, b.z)
    football.setRotation(rolled)
    petals.enabled = clock.ball.scored < 1.6
    if (petals.enabled) {
      const s = .4 + clock.ball.scored * 1.1
      place(petals, ball.goal.x - 60, ball.goal.y + 70, 40 + 60 * clock.ball.scored * (1.4 - clock.ball.scored), clock.ball.scored * 2)
      petals.setLocalScale(s, s, s)
    }

    moles.forEach((mole, i) => {
      const { bulge, up } = moleAt(i, moles.length, time), hill = hills[i], shake = bulge && !up ? Math.sin(time * 60) * 2.5 : 0
      hill.enabled = bulge > 0 || up > .02
      if (!hill.enabled) return
      place(hill, mole.x + shake, mole.y, mole.z - 3 - 27 * (1 - Math.max(up, bulge * .38)) * .6, .8)
      const s = Math.max(up, .75 * bulge)
      hill.setLocalScale(s, Math.max(up, bulge * .45), s)
    })

    ants.forEach((line, i) => {
      const band = antsAt(line, i, time), heading = Math.atan2(line.to[1] - line.from[1], line.to[0] - line.from[0]), close = Math.hypot(near.x - band.x, near.y - band.y)
      // They scatter from under a car.
      const spread = 1 + .7 * Math.max(0, 1 - close / 60)
      place(bands[i], band.x + (band.waiting ? 26 * Math.cos(heading) : 0), band.y + (band.waiting ? 26 * Math.sin(heading) : 0), band.z + (band.waiting ? 5 + 5 * Math.sin(time * 16) : Math.abs(Math.sin(time * 18)) * 1.5), heading + (band.waiting ? Math.sin(time * 9) * .5 : 0))
      bands[i].setLocalScale(spread, 1, spread)
    })

    const f = frogAt(frog, time)
    place(toad, f.x, f.y, f.z, f.heading)
    throat.enabled = f.puff > .02
    place(throat, f.x + 15 * Math.cos(f.heading), f.y + 15 * Math.sin(f.heading), f.z + 8, f.heading)
    const puff = f.puff * (.85 + .15 * Math.sin(time * 14))
    throat.setLocalScale(puff, puff, puff)
    landing.enabled = f.puff > .1
    place(landing, f.next.x, f.next.y, frog.z + 1.2)
    landing.setLocalScale(puff, 1, puff)

    const slope = plankSlope(plank.steep, clock.tilt), bird = pigeonAt(time), end = plank.half * .86
    place(board, plank.x, plank.y, plank.z, way, Math.atan(slope))
    const endX = plank.x + plank.ux * end, endY = plank.y + plank.uy * end, endZ = plank.z + end * slope
    pigeon.enabled = bird.up < .99
    place(pigeon, endX - 90 * bird.up, endY - 60 * bird.up, endZ + 420 * bird.up, way + 1.3, 0, bird.sits ? 0 : Math.sin(time * 26) * .3)
    shadow.enabled = bird.shadow > .05
    // It flies in over the road, so its shadow starts at the end the cars come to and runs up the plank.
    const reached = bird.up > 0 && time % pigeonEvery < pigeonLands ? plank.half * (-1.05 + 1.91 * bird.shadow ** 2.5) : end, size0 = .55 + .45 * bird.shadow
    place(shadow, plank.x + plank.ux * reached, plank.y + plank.uy * reached, Math.max(1.5, plank.z + reached * slope + 1.5), way, Math.atan(slope))
    shadow.setLocalScale(size0, 1, size0)

    const { mood, since, x, y, z } = clock.bees, cross = mood === 'warn' ? since / beesWarn : 0
    place(hive, bees.hive.x + Math.sin(time * 55) * 4 * cross, bees.hive.y, bees.hive.z, .3, 0, Math.sin(time * 48) * .25 * cross)
    const size = mood === 'home' ? .35 : mood === 'warn' ? .4 + .8 * cross : mood === 'return' ? .7 : 1.15
    swarm.forEach((node, i) => {
      place(node, x + 5 * Math.sin(time * 7 + i * 2), y + 5 * Math.cos(time * 6 + i * 2), z - 8 + 4 * Math.sin(time * 9 + i), time * (i - 1.2) * 5)
      node.setLocalScale(size, size, size)
    })
  }
}

type Paint = readonly [number, number, number]
/** One mesh of loose triangles with a colour each, seen from both sides. */
function loose(app: Application, name: string, material: StandardMaterial, positions: number[], colours: number[], castShadows: boolean) {
  const mesh = new Mesh(app.graphicsDevice), normals = new Array<number>(positions.length)
  for (let i = 0; i < normals.length; i += 3) { normals[i] = 0; normals[i + 1] = 1; normals[i + 2] = 0 }
  mesh.setPositions(positions)
  mesh.setNormals(normals)
  mesh.setColors32(colours)
  mesh.update()
  const node = new Entity(name, app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows })
  app.root.addChild(node)
}
function painted() {
  const material = new StandardMaterial()
  material.diffuse = new Color(1, 1, 1)
  material.diffuseVertexColor = true
  material.useSkybox = false
  material.specular = new Color(0, 0, 0)
  material.cull = CULLFACE_NONE
  material.update()
  return material
}
const paint = (colours: number[], c: Paint, light: number) => colours.push(c[0] * light, c[1] * light, c[2] * light, 255)

/** Tufts where the grass is long, thinning out away from the road, in patches of a metre that are only drawn while in the picture. */
function grass(app: Application) {
  const random = dice(11), patches = new Map<string, { at: number[]; c: number[] }>(), size = track.unitsPerMetre, greens: Paint[] = [[96, 148, 62], [120, 168, 72], [82, 132, 58]]
  const kinds = new Map<number, boolean>()
  const lawn = (i: number) => { if (!kinds.has(i)) kinds.set(i, Math.abs(points[i][2]) < 2); return kinds.get(i)! }
  let tufts = 0
  for (let i = 0; i < n; i++) {
    if (!lawn(i)) continue
    for (const side of [-1, 1]) for (let k = 0; k < 13; k++) {
      // Most of it in the verge, some behind the edging.
      const out = random() ** 1.6 * 130 - 20, [x, y] = beside(i, side * (edges[i] + out + (out > 2 ? 34 : 0)))
      const px = x + (random() - .5) * 22, py = y + (random() - .5) * 22
      if (out > 2 && points.some((p, j) => Math.abs(p[2]) < 60 && Math.hypot(p[0] - px, p[1] - py) < edges[j] + 32)) continue
      if (out <= 2 && !verges(i)) continue
      if (!onLawn(px, py) || finished(px, py)) continue
      const key = Math.floor(px / size) + ',' + Math.floor(py / size), patch = patches.get(key) ?? { at: [], c: [] }, green = greens[Math.floor(random() * 3)]
      patches.set(key, patch)
      tufts++
      for (let b = 0; b < 4; b++) {
        const a = random() * 6.28, tall = (out > 2 ? 13 : 9) + random() * 5, lean = 3 + random() * 6, w = 1.3, bx = px + Math.cos(a) * 2.5, by = py + Math.sin(a) * 2.5
        for (const [vx, vy, vz, light] of [[bx - Math.sin(a) * w, by + Math.cos(a) * w, 0, .62], [bx + Math.sin(a) * w, by - Math.cos(a) * w, 0, .62], [bx + Math.cos(a) * lean, by + Math.sin(a) * lean, tall, 1.12]]) {
          patch.at.push(vx * metres, vz * metres, vy * metres)
          paint(patch.c, green, light)
        }
      }
    }
  }
  const material = painted()
  for (const { at, c } of patches.values()) loose(app, 'Grass', material, at, c, false)
  app.graphicsDevice.canvas.dataset.tufts = String(tufts)
}
const lawnFaces = garden.shapes.flatMap(s => s.k === 'sheet' && s.n === 'grass' ? [s.p] : []), longFaces = new Set(garden.shapes.flatMap(s => s.k === 'sheet' && s.n === 'longgrass' ? s.p.map(p => p.slice(0, 2).join()) : []))
const onLawn = (x: number, y: number) => lawnFaces.some(p => x > p[0][0] && x < p[2][0] && y > p[0][1] && y < p[2][1])
/** Is there long grass beside this point of the road? */
const verges = (i: number) => [-1, 1].some(side => longFaces.has(beside(i, side * (edges[i] - 24)).map(v => Math.round(v * 100) / 100).join()))

/** The tree's leaves, in clumps, left out wherever they would come between the camera and the road. */
function leaves(app: Application) {
  const random = dice(29), at: number[] = [], c: number[] = [], greens: Paint[] = [[74, 122, 52], [98, 148, 60], [120, 164, 74]], trunk = garden.shapes.find(s => s.n === 'Tree trunk')
  if (!trunk || trunk.k !== 'can') return
  // How far over the plan something shifts in the picture for each unit it is higher than the road.
  const lean = Math.cos(cameraPitch) / Math.sin(cameraPitch) * Math.SQRT1_2
  let count = 0
  for (let k = 0; k < 90; k++) {
    const a = random() * 6.28, d = 60 + random() ** .7 * 640, x = trunk.x + d * Math.cos(a), y = trunk.y + d * Math.sin(a), z = 760 + random() * 170, green = greens[Math.floor(random() * 3)]
    if (points.some((p, i) => p[2] < z && Math.hypot(x - (z - p[2]) * lean - p[0], y - (z - p[2]) * lean - p[1]) < edges[i] + 95)) continue
    for (let l = 0; l < 60; l++) {
      const lx = x + (random() - .5) * 130, ly = y + (random() - .5) * 130, lz = z + (random() - .5) * 60, way = random() * 6.28, long = 13 + random() * 9, w = long * .42, droop = (random() - .5) * 12, light = .75 + random() * .5
      const tip: Point = [lx + Math.cos(way) * long, ly + Math.sin(way) * long, lz + droop], end: Point = [lx - Math.cos(way) * long, ly - Math.sin(way) * long, lz - droop]
      const left: Point = [lx - Math.sin(way) * w, ly + Math.cos(way) * w, lz + 3], right: Point = [lx + Math.sin(way) * w, ly - Math.cos(way) * w, lz + 3]
      for (const [px, py, pz] of [tip, left, end, tip, end, right]) { at.push(px * metres, pz * metres, py * metres); paint(c, green, light) }
      count++
    }
  }
  loose(app, 'Leaves', painted(), at, c.map(v => Math.min(255, v)), true)
  app.graphicsDevice.canvas.dataset.leaves = String(count)
}
