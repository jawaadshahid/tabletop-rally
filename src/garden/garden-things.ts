// What moves in the Garden, each a small model from art/garden/build_garden_things.py, and the water and shadows that go with it. Every
// swarm and every band of ants is one mesh.
import { Asset, CULLFACE_NONE, Color, Entity, MeshInstance, Quat, StandardMaterial, Vec3 } from 'playcanvas'
import type { Application, Mesh, RenderComponent, Texture } from 'playcanvas'
import thingsUrl from '../assets/garden/garden-things.glb?url'
import { garden } from './garden-course.ts'
import { antsAt, ballAt, beesWarn, frogAt, jetAt, jetHalf, moleAt, pigeonAt, pigeonEvery, pigeonLands, plankOf, plankSlope, sprinklerRound, wetFor } from './hazards.ts'
import type { GardenClock } from './hazards.ts'
import { Sketch } from './sketch.ts'
import type { Point } from './sketch.ts'

type Kit = {
  app: Application
  sky: Texture
  thing(name: string, ...parts: [string, (sketch: Sketch) => void][]): Entity
  place(entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number): void
  seeThrough(node: Entity, opacity: number): void
}
const { hazards: spec, track } = garden, metres = 1 / track.unitsPerMetre

/** A row of numbers that looks random, and is the same each time. */
function dice(seed: number) {
  let r = seed
  return () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
}
type Kit3 = { instantiateRenderEntity(): Entity }

export async function gardenThings({ app, thing, place, seeThrough, sky }: Kit) {
  const { sprinkler, ball, moles, ants, frog, seesaw, bees } = spec
  const kit = await new Promise<Kit3>((resolve, reject) => {
    const asset = new Asset('Garden things', 'container', { url: thingsUrl })
    app.assets.add(asset)
    asset.once('load', () => resolve(asset.resource as unknown as Kit3))
    asset.once('error', reject)
    app.assets.load(asset)
  })
  const meshes = new Map((kit.instantiateRenderEntity().findComponents('render') as RenderComponent[]).map(render => [render.entity.name, render.meshInstances[0].mesh as Mesh]))
  const painted = new StandardMaterial()
  painted.diffuse = Color.WHITE
  painted.diffuseVertexColor = true
  painted.useSkybox = false
  painted.gloss = .45
  painted.specular = new Color(.05, .05, .05)
  painted.cull = CULLFACE_NONE
  painted.twoSidedLighting = true
  painted.update()
  /** One of the models, standing for itself. */
  function made(name: string) {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(meshes.get(name)!, painted)], castShadows: true })
    app.root.addChild(node)
    return node
  }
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
  // ---- The sprinkler: its arms, the drops it throws, in two pictures that take turns, and the wet ground it leaves, darkest where it has just been.
  const arms = made('arms'), haze = thing('Haze', ['#e6f6ff', fan(sprinkler.reach, -jetHalf, jetHalf)])
  seeThrough(haze, .15)
  const drops = [0, 1].map(turn => {
    const node = thing('Drops', ['#f4fbff', s => {
      const random = dice(turn + 21)
      for (let k = 0; k < 150; k++) {
        const along = ((k % 15 + .5 * turn + random() * .4) / 15), a = (random() * 2 - 1) * jetHalf * (.5 + .5 * along), wide = .7 + .7 * along, long = 7 + 9 * (1 - along)
        const at = (r: number, side: number): Point => { const t = r / sprinkler.reach; return [r * Math.cos(a) - side * Math.sin(a), r * Math.sin(a) + side * Math.cos(a), 44 + 190 * t * (1 - t) - 42 * t] }
        const from = 24 + along * (sprinkler.reach - 50)
        s.face(at(from, -wide * .3), at(from + long, -wide), at(from + long, wide), at(from, wide * .3))
      }
    }])
    seeThrough(node, .62)
    return node
  })
  const wedges = 6, turn = wetFor / sprinklerRound * 2 * Math.PI, wet = Array.from({ length: wedges }, (_, i) => {
    const node = thing('Wet', ['#0a1207', fan(sprinkler.reach, -turn * (i + 1) / wedges, -turn * i / wedges)])
    seeThrough(node, .5 * (1 - i / wedges) ** .8)
    for (const { meshInstances } of node.findComponents('render') as RenderComponent[]) for (const { material } of meshInstances) {
      const shiny = material as StandardMaterial
      shiny.envAtlas = sky
      shiny.reflectivity = .16
      shiny.gloss = .9
      shiny.specular = new Color(.2, .2, .2)
      shiny.update()
    }
    return node
  })

  // ---- The ball, invented: white with blue dots.
  const r = ball.radius, football = made('ball')
  const petals = thing('Petals', ...['#ffd84d', '#ff7aa8', '#ffffff'].map((c, k): [string, (s: Sketch) => void] => [c, s => {
    const random = dice(k + 5)
    for (let i = 0; i < 12; i++) { const a = random() * 6.28, d = 20 + random() * 60, x = d * Math.cos(a), y = d * Math.sin(a), z = random() * 40; s.face([x - 4, y - 3, z], [x + 4, y - 3, z + 2], [x + 4, y + 3, z], [x - 4, y + 3, z + 2]) }
  }]))
  const rolled = new Quat(), more = new Quat(), axis = new Vec3()
  let ballX = ball.from.x, ballY = ball.from.y

  // ---- The moles take turns at their three spots.
  const hills = moles.map(() => made('mole'))

  // ---- Ants, each band with a leaf it holds up.
  const bands = ants.map(() => made('ants'))

  // ---- The frog, its throat, and where on the boards it is about to land.
  const toad = made('frog'), throat = made('throat'), landing = thing('Landing', ['#ffe14d', disc(26, 20)])

  // ---- The seesaw, and the pigeon and its shadow over the far end.
  const plank = plankOf(seesaw), way = Math.atan2(plank.uy, plank.ux), board = made('seesaw')
  place(made('stand'), plank.x, plank.y, 0, way)
  const pigeon = made('pigeon'), perched = made('perched'), shadow = thing('Pigeon shadow', ['#0c120c', disc(40)])
  seeThrough(shadow, .5)

  // ---- The bees, in one swarm of three spinning clouds, their nest, and three butterflies that only please the eye.
  const swarm = [1, 2, 3].map(k => made('bees.' + k)), hive = made('hive')
  const butterflies = [[-1090, 760, 170], [1530, -960, 150], [-560, -60, 160]].map(([x, y, z], i) => ({ x, y, z, i, wings: [1, -1].map(side => {
    const wing = made('wing.' + (i + 1))
    wing.setLocalScale(1, 1, side)
    return { wing, side }
  }) }))

  let clockWas = 0
  return (clock: GardenClock, cars: { x: number; y: number }[]) => {
    const { time } = clock, passed = Math.min(.1, Math.max(0, time - clockWas)), way0 = jetAt(spec, time), tick = Math.floor(time * 7) % 2
    clockWas = time
    // The jet comes in pulses, one for each tick.
    place(arms, sprinkler.x, sprinkler.y, sprinkler.z + 41, way0 + tick * .03)
    place(haze, sprinkler.x, sprinkler.y, 9, way0)
    drops.forEach((node, i) => { node.enabled = i === tick; if (i === tick) place(node, sprinkler.x, sprinkler.y, sprinkler.z, way0) })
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
      const band = antsAt(line, i, time), heading = Math.atan2(line.to[1] - line.from[1], line.to[0] - line.from[0]), close = Math.min(...cars.map(car => Math.hypot(car.x - band.x, car.y - band.y)))
      // They scatter from under a car.
      const spread = 1 + .7 * Math.max(0, 1 - close / 60)
      place(bands[i], band.x + (band.waiting ? 26 * Math.cos(heading) : 0), band.y + (band.waiting ? 26 * Math.sin(heading) : 0), band.z + (band.waiting ? 5 + 5 * Math.sin(time * 16) : Math.abs(Math.sin(time * 18)) * 1.5), heading + (band.waiting ? Math.sin(time * 9) * .5 : 0))
      bands[i].setLocalScale(spread, 1, spread)
    })

    const f = frogAt(frog, time)
    place(toad, f.x, f.y, f.z, f.heading)
    throat.enabled = f.puff > .02
    place(throat, f.x + 17 * Math.cos(f.heading), f.y + 17 * Math.sin(f.heading), f.z + 11, f.heading)
    const puff = f.puff * (.85 + .15 * Math.sin(time * 14))
    throat.setLocalScale(puff, puff, puff)
    landing.enabled = f.puff > .1
    place(landing, f.next.x, f.next.y, frog.z + 1.2)
    landing.setLocalScale(puff, 1, puff)

    const slope = plankSlope(plank.steep, clock.tilt), bird = pigeonAt(time), end = plank.half * .86
    place(board, plank.x, plank.y, plank.z, way, Math.atan(slope))
    const endX = plank.x + plank.ux * end, endY = plank.y + plank.uy * end, endZ = plank.z + end * slope
    pigeon.enabled = bird.up < .99 && !bird.sits
    perched.enabled = bird.sits
    for (const node of [pigeon, perched]) if (node.enabled) place(node, endX - 90 * bird.up, endY - 60 * bird.up, endZ + 420 * bird.up, way + 1.3, 0, bird.sits ? 0 : Math.sin(time * 26) * .35)
    shadow.enabled = bird.shadow > .05
    // It flies in over the road, so its shadow starts at the end the cars come to and runs up the plank.
    const reached = bird.up > 0 && time % pigeonEvery < pigeonLands ? plank.half * (-1.05 + 1.91 * bird.shadow ** 2.5) : end, size0 = .55 + .45 * bird.shadow
    place(shadow, plank.x + plank.ux * reached, plank.y + plank.uy * reached, Math.max(1.5, plank.z + reached * slope + 1.5), way, Math.atan(slope))
    shadow.setLocalScale(size0, 1, size0)

    const { mood, since, x, y, z } = clock.bees, cross = mood === 'warn' ? since / beesWarn : 0
    place(hive, bees.hive.x + Math.sin(time * 55) * 4 * cross, bees.hive.y, bees.hive.z - 9, 2.2, 0, Math.sin(time * 48) * .25 * cross)
    const size = mood === 'home' ? .95 : mood === 'warn' ? .95 + .5 * cross : mood === 'return' ? .9 : 1.15
    swarm.forEach((node, i) => {
      place(node, x + 5 * Math.sin(time * 7 + i * 2), y + 5 * Math.cos(time * 6 + i * 2), z - 8 + 4 * Math.sin(time * 9 + i), time * (i - 1.2) * 5)
      node.setLocalScale(size, size, size)
    })
    for (const { x: bx, y: by, z: bz, i, wings } of butterflies) {
      const t = time * 2 * Math.PI / 24, at = (v: number): Point => [bx + 150 * Math.sin(2 * v + i) + 40 * Math.sin(7 * v), by + 110 * Math.cos(3 * v + i * 2) + 30 * Math.sin(8 * v), bz + 30 * Math.sin(9 * v) + 8 * Math.sin(41 * v)]
      const [px, py, pz] = at(t), [qx, qy] = at(t + .02), flap = .25 + 1.0 * Math.abs(Math.sin(time * 11 + i))
      for (const { wing, side } of wings) place(wing, px, py, pz, Math.atan2(qy - py, qx - px), 0, side * flap)
    }
  }
}
