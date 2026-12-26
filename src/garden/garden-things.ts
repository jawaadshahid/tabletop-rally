// What moves in the Garden, each a small model from art/garden/build_garden_things.py, and the water and shadows that go with it. Every
// swarm and every band of ants is one mesh.
import { Asset, CULLFACE_NONE, Color, Entity, MeshInstance, Quat, StandardMaterial, Vec3 } from 'playcanvas'
import type { Application, Mesh, RenderComponent, Texture } from 'playcanvas'
import thingsUrl from '../assets/garden/garden-things.glb?url'
import { garden } from './garden-course.ts'
import { antsAt, ballAt, beesWarn, frogAt, jetAt, moleAt, moleEvery, pigeonAt, pigeonEvery, pigeonLands, plankOf, plankSlope } from './hazards.ts'
import { gardenWater, strikes } from './garden-water.ts'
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
  function made(name: string, material = painted) {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(meshes.get(name)!, material)], castShadows: true })
    app.root.addChild(node)
    return node
  }
  const disc = (r: number, inner = 0) => (s: Sketch) => {
    for (let k = 0; k < 24; k++) {
      const at = (i: number, reach: number): Point => [reach * Math.cos(i * Math.PI / 12), reach * Math.sin(i * Math.PI / 12), 0]
      s.face(at(k, inner), at(k, r), at(k + 1, r), at(k + 1, inner))
    }
  }
  // ---- The sprinkler: its brass head, the striker that swings through the jet, and its water (garden-water.ts).
  const brass = painted.clone()
  brass.envAtlas = sky
  brass.reflectivity = .32
  brass.gloss = .72
  brass.specular = new Color(.42, .32, .14)
  brass.update()
  const head = made('head', brass), striker = made('striker', brass), water = gardenWater(app)

  // ---- The ball, invented: white with blue dots.
  const r = ball.radius, football = made('ball')
  const petals = thing('Petals', ...['#ffd84d', '#ff7aa8', '#ffffff'].map((c, k): [string, (s: Sketch) => void] => [c, s => {
    const random = dice(k + 5)
    for (let i = 0; i < 12; i++) { const a = random() * 6.28, d = 20 + random() * 60, x = d * Math.cos(a), y = d * Math.sin(a), z = random() * 40; s.face([x - 4, y - 3, z], [x + 4, y - 3, z + 2], [x + 4, y + 3, z], [x - 4, y + 3, z + 2]) }
  }]))
  const rolled = new Quat(), more = new Quat(), axis = new Vec3()
  let ballX = ball.from.x, ballY = ball.from.y

  // ---- The mole, the hole it digs, and the one it has just left, which fills in again. Holes lie just over the sprinkler's wet
  // patch (`wetLies`), which would tint their dark.
  const faces = .8, wetLies = 1.6, ease = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }
  const [hole, hill, heave, clods, mole, left, filling] = ['molehole', 'molehill', 'heave', 'clods', 'mole', 'molehole', 'heave'].map(name => made(name))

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
    const { time } = clock, passed = Math.min(.1, Math.max(0, time - clockWas)), way0 = jetAt(spec, time)
    clockWas = time
    // The spring brings the striker back into the jet, which throws it out again at once.
    const beat = time * strikes % 1, swing = beat < .22 ? .12 * Math.sin(Math.PI * beat / .22) : Math.sin(Math.PI * (beat - .22) / .78)
    place(head, sprinkler.x, sprinkler.y, sprinkler.z + 38.5, way0)
    place(striker, sprinkler.x, sprinkler.y, sprinkler.z + 38.5, way0 - swing * .95)
    water(time)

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

    {
      const { x, y, z } = moles[clock.moles[0]]
      const { bulge, up, rising, since } = moleAt(time), warns = bulge > .01 && !up
      // The broken ground spreads from the middle as the soil begins to heave. Nothing here ever rises or sinks through the lawn: two
      // rough surfaces that pass through each other shimmer.
      const wide = since < 0 ? bulge : 1
      hole.enabled = wide > .01
      if (hole.enabled) {
        place(hole, x, y, z + wetLies, faces)
        hole.setLocalScale(wide, wide, wide)
      }
      // First the soil heaves and rocks, with nobody to be seen: slowly enough for a screen's 60 pictures a second to show it as one movement.
      const shake = warns ? Math.sin(time * 26) * bulge : 0, high = warns ? bulge * (.42 + .05 * Math.sin(time * 11)) : rising ? Math.max(.42, up) : up
      hill.enabled = high > .02
      if (hill.enabled) {
        place(hill, x + shake, y, z + wetLies, faces)
        const s = (.86 + .14 * high) * wide
        hill.setLocalScale(s, high, s)
      }
      // As it breaks through, that soil drops back into the hole round it.
      const dropped = since / .13
      heave.enabled = warns || dropped >= 0 && dropped < 1
      if (heave.enabled) {
        place(heave, x + shake, y - shake * .6, z + wetLies - 26 * Math.max(0, dropped) ** 1.5, faces)
        heave.setLocalScale(wide, (warns ? high : .42) * 1.25, wide)
      }
      // Then the mole shoots up through it, a little too far, and looks about with its nose going until it ducks down again.
      mole.enabled = up > .02
      if (mole.enabled) {
        const over = 5 * Math.sin(Math.PI * Math.min(1, Math.max(0, since - .15) / .3)), looks = Math.sin(Math.max(0, since - .5) * 3.6) * .30 * Math.min(1, up)
        const out = rising ? 1 - (1 - up) ** 2 : up
        place(mole, x, y, z - 42 * (1 - out) + over, faces + looks, .035 * Math.sin(time * 20) * up + .9 * (1 - out))
        // It keeps its hands and nose in until it is through the hole.
        const slim = .45 + .55 * out * out
        mole.setLocalScale(slim, 1, slim)
      }
      const flown = since / .55
      clods.enabled = flown > 0 && flown < 1
      if (clods.enabled) {
        place(clods, x, y, z + 14 + 150 * flown * (.72 - flown), faces + flown * .5)
        clods.setLocalScale(.7 + 1.5 * flown, 1 + .6 * flown, .7 + 1.5 * flown)
      }
    }
    // Soil fills the hole it has left from the middle out, and then the grass closes over it from the edge in.
    const old = moles[clock.moles[1]], t = time % moleEvery, full = ease((t - .3) / .9), closed = ease((t - 1.9) / 1.5), open = 1 - closed
    left.enabled = !!old && open > .01
    filling.enabled = left.enabled && full > .01
    if (left.enabled) {
      place(left, old.x, old.y, old.z + wetLies, faces)
      left.setLocalScale(open, open, open)
    }
    if (filling.enabled) {
      place(filling, old.x, old.y, old.z + wetLies, faces)
      filling.setLocalScale(full * open, .34 * (.6 + .4 * full) * open, full * open)
    }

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
