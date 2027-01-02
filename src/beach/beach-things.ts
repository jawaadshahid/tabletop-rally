// What moves on the Beach, each a small model from art/beach/build_beach_things.py: the beach ball, the shore crab, the herring gull, a
// razor clam's hole and the flag on the sandcastle; and what flies (beach-spray.ts) and the jellyfish (beach-jelly.ts). Where each is, and when, is what hazards.ts says.
import { CULLFACE_NONE, Color, Entity, MeshInstance, Quat, StandardMaterial, Vec3 } from 'playcanvas'
import type { Application, Mesh, RenderComponent, Texture } from 'playcanvas'
import { loadModel } from '../load-model.ts'
import thingsUrl from '../assets/beach/beach-things.glb?url'
import '../model-decoder.ts'
import { beach } from './beach-course.ts'
import { beachJelly } from './beach-jelly.ts'
import { beachSpray } from './beach-spray.ts'
import { ballAt, crabAt, gullAims, gullAt, gullEvery, gustAt, squirtAt } from './hazards.ts'
import type { BeachClock } from './hazards.ts'
import type { Sketch } from './sketch.ts'

type Kit = {
  app: Application
  sky: Texture
  thing(name: string, ...parts: [string, (sketch: Sketch) => void][]): Entity
  place(entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number): void
  seeThrough(node: Entity, opacity: number): void
}
type Kit3 = { instantiateRenderEntity(): Entity }
const { hazards: spec, track } = beach, metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI
const smooth = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** The gull's own measure, as G in build_beach_things.py: its body is 30 of these long. */
const G = .0095
/** How far in front of its feet a gull's bill comes down, in metres: it stands this far from what it is after. */
const gullReach = 36 * G

export async function beachThings({ app, place, thing, seeThrough }: Kit) {
  const { squirts, gull, crab, ball, flag } = spec
  const kit = await loadModel<Kit3>(app, 'Beach things', thingsUrl)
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
  const shiny = painted.clone()                           // the ball's skin, a wet shell
  shiny.gloss = .8
  shiny.specular = new Color(.16, .16, .16)
  shiny.update()
  /** One of the models: standing for itself, or as a part of `parent`. Its place there is in the model's own measures (x ahead,
   *  y to its left, z up, in metres); `mirrored` turns a left part into the right one. */
  function made(name: string, material = painted, parent?: Entity, at: [number, number, number] = [0, 0, 0], mirrored = false) {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(meshes.get(name)!, material)], castShadows: true })
    ;(parent ?? app.root).addChild(node)
    node.setLocalPosition(at[0], at[2], -at[1])
    if (mirrored) node.setLocalScale(1, 1, -1)
    return node
  }
  const spray = beachSpray(app), jelly = beachJelly(app)

  // ---- The beach ball. It rolls the way it goes.
  const football = made('ball', shiny), rolled = new Quat(), more = new Quat(), axis = new Vec3()
  let ballX = ball.from.x, ballY = ball.from.y

  // ---- The crab. It walks sideways over the rocks and back, and is always there: its model looks along x. Its legs go in two sets, one
  // lifting as the other pushes, as far as it has walked, so that its feet do not skate; its claws go up at each end before it sets out.
  const c = crab.radius * metres, crabPath = Math.hypot(crab.to.x - crab.from.x, crab.to.y - crab.from.y), crabStride = 22
  const nipper = new Entity('Crab', app)
  app.root.addChild(nipper)
  made('crab', painted, nipper)
  const legs = [made('crab.legs.a', painted, nipper), made('crab.legs.b', painted, nipper)]
  const claws = [made('crab.claw', painted, nipper, [c * .34, c * .62, c * .2]), made('crab.claw', painted, nipper, [c * .34, -c * .62, c * .2], true)]

  // ---- The gull. Its feet are where it stands; its body tips about its hips, and its neck reaches from its shoulders to wherever
  // its head has to be for the bill to come down on the spot.
  const bird = new Entity('Gull', app)
  app.root.addChild(bird)
  const hips = new Entity('Gull hips', app)
  bird.addChild(hips)
  hips.setLocalPosition(0, 13.5 * G, 0)
  made('gull.body', painted, hips, [0, 0, -13.5 * G])
  const folded = [made('gull.fold', painted, hips, [0, 0, -13.5 * G]), made('gull.fold', painted, hips, [0, 0, -13.5 * G], true)]
  const wings = [made('gull.wing', painted, hips, [5 * G, 5.5 * G, 7 * G]), made('gull.wing', painted, hips, [5 * G, -5.5 * G, 7 * G], true)]
  const feet = [made('gull.leg', painted, bird, [-1 * G, 3 * G, 13.6 * G]), made('gull.leg', painted, bird, [-1 * G, -3 * G, 13.6 * G], true)]
  const neck = made('gull.neck', painted, bird), head = made('gull.head', painted, bird)
  const mid = gull.spots.reduce((sum, s) => sum + s.y, 0) / gull.spots.length
  /** Where it stands to reach a spot, and which way it looks then: from behind the towel for the half of the road nearer the dune,
   *  from the front for the other. */
  const stands = (i: number) => {
    const s = gull.spots[i] ?? gull.spots[0], behind = s.y < mid
    return { x: s.x, y: s.y + (behind ? -1 : 1) * gullReach / metres, z: s.z, heading: behind ? Math.PI / 2 : -Math.PI / 2 }
  }
  const turned = (from: number, to: number, t: number) => from + (((to - from + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) * t

  // The shadow of what is coming: soft, and it draws in on the spot as the bird takes aim, so a driver knows where not to be.
  const aimed = Array.from({ length: 18 }, (_, i) => 54 - i * 2.3).map(r => {
    const node = thing('Gull aim', ['#1c1208', s => { for (let k = 0; k < 40; k++) s.face([0, 0, 0], [r * Math.cos(k * Math.PI / 20), r * Math.sin(k * Math.PI / 20), 0], [r * Math.cos((k + 1) * Math.PI / 20), r * Math.sin((k + 1) * Math.PI / 20), 0]) }])
    seeThrough(node, .085)
    return node
  })

  // ---- A razor clam's keyhole in the wet sand, where it will squirt next, and the flag on the sandcastle's keep.
  const keyhole = made('clam')
  const stick = made('flag'), paper = made('flag.paper', painted, stick, [0, 0, .122])

  /** `cars` by driver's place, with gaps. */
  return (clock: BeachClock, cars: readonly ({ x: number; y: number; z: number; heading: number } | undefined)[]) => {
    const { time } = clock
    spray(clock, time)
    jelly(clock, cars)

    const b = ballAt(spec, clock), dx = b.x - ballX, dy = b.y - ballY, far = Math.hypot(dx, dy)
    ballX = b.x
    ballY = b.y
    if (far > .01 && far < 60) rolled.copy(more.setFromAxisAngle(axis.set(dy / far, 0, -dx / far), -far / ball.radius * deg).mul(rolled))
    place(football, b.x, b.y, b.z)
    football.setRotation(rolled)

    const k = crabAt(crab, time), step = Math.sin(k.part * crabPath / crabStride * 2 * Math.PI) + Math.sin(time * 2 * Math.PI) * .1
    place(nipper, k.x, k.y, k.z + Math.abs(step) * .6, k.heading)
    legs[0].setLocalEulerAngles(step * 13, 0, 0)
    legs[1].setLocalEulerAngles(-step * 13, 0, 0)
    for (const [i, claw] of claws.entries()) {
      const side = i ? -1 : 1, snap = k.claws > .9 ? Math.max(0, Math.sin(time * 19)) * 10 : 0
      claw.setLocalEulerAngles(0, side * (18 * k.claws - 6), 10 + k.claws * 62 + snap)
    }

    // The gull: for the first part of its turn it goes from where it last pecked to where it will next, on foot along the towel's
    // edge, or with a hop and a flap over the road; then it looks, draws back, and strikes.
    const g = gullAt(time), t = time % gullEvery, from = stands(clock.gull[1] < 0 ? clock.gull[0] : clock.gull[1]), to = stands(clock.gull[0])
    const going = smooth(t / gullAims), gone = Math.hypot(to.x - from.x, to.y - from.y) * metres, over = from.heading !== to.heading
    const moving = going > 0 && going < 1 && gone > .02
    const way = Math.atan2(to.y - from.y, to.x - from.x), facing = moving && !over ? turned(turned(from.heading, way, smooth(going / .18)), to.heading, smooth((going - .82) / .18)) : turned(from.heading, to.heading, going)
    const hop = moving && over ? Math.sin(Math.PI * going) : 0, paces = moving && !over ? gone * going / .11 : 0, pace = Math.sin(paces * Math.PI)
    // As it strikes it throws itself forward over its feet.
    const lunge = (1.5 * g.aim + 6 * g.down) * G / metres
    place(bird, mix(from.x, to.x, going) + lunge * Math.cos(facing), mix(from.y, to.y, going) + lunge * Math.sin(facing), to.z + hop * .26 / metres + Math.abs(pace) * 1.2, facing)
    const flap = hop > 0 ? Math.sin(time * 30) : 0, spread = smooth(hop * 3)
    for (const [i, wing] of wings.entries()) {
      wing.enabled = spread > .02
      wing.setLocalScale(1, 1, i ? -spread : spread)
      wing.setLocalEulerAngles((i ? -1 : 1) * (12 + 38 * flap), 0, 0)
    }
    for (const fold of folded) fold.enabled = spread <= .02
    for (const [i, foot] of feet.entries()) foot.setLocalEulerAngles(0, 0, hop > 0 ? -35 * spread : (i ? -1 : 1) * pace * 24 - Math.atan2(lunge * metres, 13.6 * G) * deg)
    // Its body tips forward as it reaches, and nods as it walks.
    const lean = 6 + 12 * g.aim + 26 * g.down + (moving && !over ? 3 * Math.cos(paces * 2 * Math.PI) : 0) - 10 * spread
    hips.setLocalEulerAngles(0, 0, -lean)
    const a = lean / deg, shoulder = { x: (13 * Math.cos(a) + 9.5 * Math.sin(a)) * G, z: (13.5 - 13 * Math.sin(a) + 9.5 * Math.cos(a)) * G }
    // Where the tip of its bill is, ahead of its feet and above the ground, and how far its head is tipped down: at ease, drawn
    // back over the spot, and on it.
    const nod = moving && !over ? .6 * G * Math.cos(paces * 2 * Math.PI) : 0
    const ahead = gullReach - lunge * metres, tipX = mix(mix(30 * G + nod * 3, ahead - 5 * G, g.aim), ahead, g.down), tipZ = mix(mix(31.5 * G, 19 * G, g.aim), 1.2 * G, g.down)
    const tipped = mix(mix(4, 62, g.aim), 78, g.down) / deg
    const skull = { x: tipX - 13.8 * G * Math.cos(tipped) + 2.3 * G * Math.sin(tipped), z: tipZ + 13.8 * G * Math.sin(tipped) + 2.3 * G * Math.cos(tipped) }
    const reach = Math.hypot(skull.x - shoulder.x, skull.z - shoulder.z), up = Math.atan2(skull.z - shoulder.z, skull.x - shoulder.x)
    neck.setLocalPosition(shoulder.x, shoulder.z, 0)
    neck.setLocalEulerAngles(0, 0, up * deg)
    neck.setLocalScale(Math.max(.5, reach / (10 * G)), 1, 1)
    head.setLocalPosition(skull.x, skull.z, 0)
    head.setLocalEulerAngles(0, 0, -tipped * deg)

    const chip = gull.spots[clock.gull[0]] ?? gull.spots[0], close = smooth(t / gullAims) * .35 + .65 * g.aim * (1 - .35 * g.down)
    for (const [i, node] of aimed.entries()) {
      node.enabled = close > .03 && g.since < .5
      place(node, chip.x, chip.y, chip.z + 24 + i * .1)   // clear of the towel's folds
      node.setLocalScale(.5 + .6 * (2 - close) * .8, 1, .5 + .6 * (2 - close) * .8)
    }

    const clam = squirtAt(time), hole = squirts[clock.squirts[0]] ?? squirts[0]
    keyhole.enabled = clam.warn > .02
    place(keyhole, hole.x, hole.y, hole.z + .4, hole.x * .01)
    const size = .6 + .4 * clam.warn + (clam.jet > 0 ? .25 : 0)
    keyhole.setLocalScale(size, 1, size)

    // The flag points down the wind, and shivers; with no wind it only stirs.
    const gust = gustAt(time), shiver = Math.sin(time * 23) * .5 + Math.sin(time * 37.1) * .3
    place(stick, flag.x, flag.y, flag.z, 0, 0, 0)
    paper.setLocalEulerAngles(0, 90 + shiver * (4 + 22 * gust.blows) + (1 - gust.warn) * 55 * Math.sin(time * .7), 0)
  }
}
