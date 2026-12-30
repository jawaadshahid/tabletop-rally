// What moves in the Living Room: models from art/living/build_living_things.py, and the fire, its embers and a few lights, which are
// pictures and shapes that grow and shrink with the hazards' clock (hazards.ts). Nothing here is simulated, and nothing touches a car.
import { BLEND_ADDITIVEALPHA, BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { cameraPitch } from '../isometric.ts'
import { lit, painted, soft } from '../kitchen/fire.ts'
import { bassAt, bookAt, bookWay, emberAt, emberEvery, emberWay, footrestAt, keyUnder, pendulumAt, recordTurns, vacuumAt } from './hazards.ts'
import type { LivingClock, LivingHazards } from './hazards.ts'
import { emberChip, sparkField } from './embers.ts'
import { living } from './living-course.ts'
import type { Sketch } from './sketch.ts'

type Thing = (name: string, g: string | undefined, ...parts: [string | StandardMaterial, (sketch: Sketch) => void][]) => Entity
type Place = (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void
type Seen = { x: number; y: number; z: number }
const metres = 1 / living.track.unitsPerMetre
const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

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

const frames = 12
/** How much fire there is at one spot of a wood fire's flames, `u` across and `v` up, at a moment of their round (0 to 1, and the
 *  round closes on itself). Tongues of three heights sway, and rising curls of air eat into them until their tips tear off. */
export function flameAt(u: number, v: number, round: number) {
  const t = round * 2 * Math.PI, x = u - .5
  const curl = .5 * Math.sin(13 * x + 9 * v - t) + .3 * Math.sin(-21 * x + 15 * v - 2 * t + 1.7) + .2 * Math.sin(34 * x + 26 * v - 3 * t + .6)
  let most = 0
  for (const [at, tall, wide, turn] of [[-.17, .62, .19, 0], [.03, .94, .23, 2.1], [.2, .54, .16, 4.2]]) {
    const high = tall * (.88 + .12 * Math.sin(t + turn)), h = v / high
    if (h >= 1.12) continue
    const sway = at * (1 - .55 * h) + .09 * h * Math.sin(3.4 * v - t + turn) + .04 * h * Math.sin(9 * v - 2 * t + turn)
    const half = wide * Math.min(1, .55 + 2.2 * h) * Math.max(.02, 1 - h / 1.12) ** .85
    most = Math.max(most, 1 - Math.abs(x - sway) / half + curl * (.12 + .5 * h))
  }
  return clamp(most) * smooth(0, .07, v) * (1 - smooth(.86, 1, v)) * smooth(0, .06, u) * smooth(0, .06, 1 - u)
}
/** Its frames side by side: white-yellow low at the heart, orange round it, thin red at the edges and the tips. */
const flamePicture = (app: AppBase) => painted(app, 'Wood fire', 80 * frames, 128, false, (u, v) => {
  const k = Math.min(frames - 1, Math.floor(u * frames)), fire = flameAt(u * frames - k, v, k / frames), heat = fire * (1.15 - .75 * v)
  return [1, .2 + .72 * smooth(.12, .85, heat), .02 + .5 * smooth(.55, 1, heat), smooth(0, .42, fire) * (.92 - .35 * v)]
})
/** The engine's right and up as the camera sees them: the camera never turns. */
const right = new Vec3(Math.SQRT1_2, 0, -Math.SQRT1_2)
const rise = new Vec3(-Math.SQRT1_2 * Math.sin(cameraPitch) * .45, .85 + Math.cos(cameraPitch) * .45, -Math.SQRT1_2 * Math.sin(cameraPitch) * .45)

export function livingEffects(app: AppBase, spec: LivingHazards, { thing, model, place }: { thing: Thing; model: (name: string) => Entity; place: Place }) {
  const { vacuum, embers, books, footrest, piano, speaker, record, clock: longcase } = spec
  const grow = (node: Entity, x: number, y = x, up = x) => node.setLocalScale(Math.max(.001, x), Math.max(.001, up), Math.max(.001, y))

  // The robot vacuum, and its lamp, which is green until it is about to cross the road.
  const robot = model('vacuum')
  const { material: beam, make: glowing } = soft(app, 'glow', '#ff5a3c', metres), warning = glowing('Vacuum lamp', vacuum.radius * 1.5, vacuum.radius * 1.5)

  // The record, turning on its deck. It plays the room's song, and goes as fast as the driver hears it (record-player.ts).
  const disc = model('record'), arm = model('arm'), reach = Math.atan2(record.needle.y - record.arm.y, record.needle.x - record.arm.x)
  let turned = 0, sung = 0, lifted = 0

  // The footrest, hinged at the chair's front, and a red glow on it while its lever shakes.
  const rest = model('footrest')
  const restGlow = shine('#ff5a3c', .3), restMark = thing('Footrest warning', undefined, [restGlow, s => s.face([-footrest.halfX, -footrest.halfY, 0], [footrest.halfX, -footrest.halfY, 0], [footrest.halfX, footrest.halfY, 0], [-footrest.halfX, footrest.halfY, 0])])
  place(restMark, footrest.x, footrest.y, footrest.z + 16)

  // The books: the one whose turn it is, and the one before it, which lies there until the next has landed. Under each that is about to
  // come down a shadow gathers on the floor.
  const volumes = [0, 1].map(() => [0, 1, 2].map(k => model('book_' + k)))
  const { material: dark, make: shadowy } = soft(app, 'puff', '#120d0a', metres), shade = shadowy('Book shadow', books.halfX * 1.7, books.halfY * 1.9)
  const markGlow = shine('#ff5a3c', .4), mark = thing('Where the book falls', undefined, [markGlow, s => s.face([-books.halfX, -books.halfY, 0], [books.halfX, -books.halfY, 0], [books.halfX, books.halfY, 0], [-books.halfX, books.halfY, 0])])

  // The fire: flames that stand in the grate and face the camera, the ember on its way, and its glow where it lies.
  const flames = lit(flamePicture(app), new Color(1, 1, 1), BLEND_ADDITIVEALPHA)
  flames.update()
  const tongues = Array.from({ length: 5 }, (_, i) => Array.from({ length: frames }, (_, k) => {
    const mesh = new Mesh(app.graphicsDevice), w = (i % 2 ? 58 : 70) * metres, h = (i % 2 ? 130 : 165) * metres, node = new Entity('Flame ' + i, app)
    mesh.setPositions([[-w, 0], [w, 0], [w, h], [-w, h]].flatMap(([a, b]) => [right.x * a + rise.x * b, rise.y * b, right.z * a + rise.z * b]))
    mesh.setUvs(0, [k / frames, 1, (k + 1) / frames, 1, (k + 1) / frames, 0, k / frames, 0])
    mesh.setIndices([0, 1, 2, 0, 2, 3])
    mesh.update()
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, flames)], castShadows: false })
    app.root.addChild(node)
    node.setPosition((embers.from.x - 30 + 14 * (i % 2)) * metres, (embers.from.z - 45) * metres, (embers.from.y + (i - 2) * 62) * metres)
    return node
  }))
  const { material: hot, make: glow } = soft(app, 'glow', '#ff6a1c', metres), coalGlow = glow('Ember glow', embers.radius * 2.3, embers.radius * 2.3), hearthGlow = glow('Hearth glow', 230, 330)
  const chip = emberChip(app, metres), sparks = sparkField(app, metres), scorch = shadowy('Ember scorch', 21, 17)
  place(hearthGlow, embers.from.x + 150, embers.from.y, embers.spots[0].z + 1.5)

  // The clock's pendulum, behind its glass.
  const bob = model('pendulum')

  // The speaker: its big cone pumps, and a row of lights climbs before the bass comes in.
  const cone = model('cone'), front = speaker.y + speaker.halfY, lamps = Array.from({ length: 6 }, (_, i) => {
    const material = shine(i < 4 ? '#3fd06a' : i < 5 ? '#e8b83a' : '#ff5a3c', 1)
    const node = thing('Hi-fi light ' + i, undefined, [material, s => s.box({ x: 0, y: 0, z0: 0, z1: 14, halfX: 8, halfY: 1.5, heading: 0 })])
    place(node, speaker.x - speaker.halfX + 45 + i * 22, front + 2.5, speaker.z - 62)
    return { node, material }
  })

  // The piano's white keys: each goes down under a car.
  const ivories = Array.from({ length: piano.keys }, (_, i) => ({ node: model('key'), down: 0, x: piano.x + (i + .5) * piano.key }))

  // Lights without shadows, for what moves; the room's own light is baked. They are dark, never off: with one light more or fewer
  // the engine builds its shaders again, which stops the game.
  const lightOf = (name: string, c: [number, number, number], x: number, y: number, z: number, range: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'omni', color: new Color(...c), intensity: 0, range: range * metres, castShadows: false })
    app.root.addChild(node)
    node.setPosition(x * metres, z * metres, y * metres)
    return node
  }
  const fireLight = lightOf('Fire light', [1, .42, .14], embers.from.x + 120, embers.from.y, embers.from.z + 90, 900)

  let seenAt = -1
  /** `cars`: those whose view this is. `all`: every car there is, for the keys. `spin`: how fast the record plays (record-player.ts). */
  function draw(clock: LivingClock, cars: Seen[], all: Seen[] = cars, spin = { pace: 1 }) {
    const { time } = clock, tick = time * 60, passed = seenAt < 0 ? 0 : Math.min(.1, Math.abs(time - seenAt))
    seenAt = time
    const near = (x: number, y: number, r: number) => cars.some(car => Math.hypot(car.x - x, car.y - y) < r)

    const at = vacuumAt(vacuum, time, clock.parked), ahead = vacuumAt(vacuum, time + 1.2, clock.parked)
    place(robot, at.x, at.y, 0, at.heading)
    // Its lamp turns red, and shines on the floor ahead of it, as it comes up to the tape.
    const crossing = Math.abs(ahead.vy) > Math.abs(ahead.vx) || Math.abs(at.vy) > Math.abs(at.vx)
    fade(beam, crossing ? .32 + .2 * Math.sin(tick * .5) : 0)
    warning.enabled = crossing
    place(warning, at.x + Math.cos(at.heading) * vacuum.radius, at.y + Math.sin(at.heading) * vacuum.radius, 1.6)

    turned = (turned + recordTurns * passed * spin.pace) % (2 * Math.PI)
    sung += passed * spin.pace
    place(disc, record.x, record.y, record.z, turned)
    // The arm creeps inwards as the song goes by, and lifts out of the way of a car on the record.
    const above = all.some(car => Math.abs(car.z - record.z) < 60 && Math.hypot(car.x - record.x, car.y - record.y) < record.radius + 70)
    lifted += ((above ? 1 : 0) - lifted) * (1 - Math.exp(-(above ? 16 : 5) * passed))
    place(arm, record.arm.x, record.arm.y, record.arm.z, reach + .1 * ((sung / 88) % 1) + .012 * lifted, .17 * lifted)

    const kick = footrestAt(time), shake = kick.warn ? .03 * kick.warn * Math.sin(tick * 1.3) : 0
    place(rest, footrest.hinge, footrest.y, footrest.z, Math.PI, kick.up * 1.05 + Math.max(0, shake))
    restMark.enabled = kick.warn > 0 && kick.up < .05
    fade(restGlow, .12 + .3 * kick.warn * (.6 + .4 * Math.sin(tick * .6)))

    // The book whose turn it is: out of its shelf, down, and then lying there. The one before lies there until this one is down.
    const turn = bookAt(time), spot = books.spots[clock.books[0]] ?? books.spots[0], old = books.spots[clock.books[1]]
    const way = bookWay(books, spot, turn)
    for (const [set, list] of volumes.entries()) for (const [k, node] of list.entries()) {
      const which = set === 0 ? clock.books[0] : clock.books[1]
      node.enabled = which >= 0 && which % 3 === k && (set === 0 || !!old && !turn.lies)
      if (!node.enabled) continue
      if (set === 1) {
        place(node, old.x, old.y, old.z, .2 + which)
        grow(node, 1 - smooth(.55, 1, turn.out))
      } else if (turn.lies) place(node, spot.x, spot.y, spot.z + Math.max(0, 6 * (1 - turn.since * 9)), .2 + which)
      else {
        place(node, way.x + (turn.fall ? 0 : 1.2 * Math.sin(tick * 1.1) * turn.out), way.y, way.z, .2 * turn.fall + which * turn.fall, 0, way.turn)
        grow(node, 1)
      }
      if (set === 0) grow(node, 1)
    }
    const coming = !turn.lies
    shade.enabled = mark.enabled = coming
    if (coming) {
      place(shade, spot.x, spot.y, spot.z + 1.8)
      grow(shade, .5 + .5 * turn.out)
      fade(dark, .2 + .5 * turn.out)
      place(mark, spot.x, spot.y, spot.z + 2.2, .2 + clock.books[0])
      fade(markGlow, .1 + .32 * turn.out * (.6 + .4 * Math.sin(tick * .55)))
    }

    // The fire flickers, and burns up before it spits. Its glow on the hearth wavers gently: a few slow waves that never
    // line up, not a strobe.
    const fire = emberAt(time), landing = embers.spots[clock.embers[0]] ?? embers.spots[0], watched = near(embers.from.x, embers.from.y, 1500)
    for (const [i, set] of tongues.entries()) {
      const frame = Math.floor(time * (13 + i % 3) + i * 5) % frames, tall = .82 + .1 * Math.sin(time * 2.9 + i * 2.1) + .06 * Math.sin(time * 5.3 + i) + .45 * fire.flare * (i === 2 ? 1 : .5)
      for (const [k, node] of set.entries()) {
        node.enabled = k === frame
        if (node.enabled) node.setLocalScale(.95 + .06 * Math.sin(time * 2.3 + i), tall, .95 + .06 * Math.sin(time * 2.3 + i))
      }
    }
    fade(hot, 1)
    hearthGlow.render!.meshInstances[0].setParameter('material_opacity', .24 + .035 * Math.sin(time * 5.3) + .022 * Math.sin(time * 11.7) + .012 * Math.sin(time * 19.3) + .12 * fire.flare)
    fireLight.light!.intensity = watched ? 1.1 + .1 * Math.sin(time * 5.3) + .06 * Math.sin(time * 11.7) + .3 * fire.flare : 0
    // The ember: a chip of burning wood that tumbles out over the bar, bounces where it lands and goes out there.
    const round = Math.floor(time / emberEvery)
    chip.node.enabled = watched && fire.out
    coalGlow.enabled = scorch.enabled = chip.node.enabled && fire.fly >= 1
    if (chip.node.enabled) {
      const settled = clamp(fire.since / .42), hop = fire.since > 0 ? (fire.since < .24 ? 15 * Math.sin(Math.PI * fire.since / .24) : fire.since < .4 ? 4 * Math.sin(Math.PI * (fire.since - .24) / .16) : 0) : 0
      const p = fire.fly < 1 ? emberWay(embers, landing, fire.fly) : landing, spin = (1 - settled) * (fire.since - .42)
      place(chip.node, p.x, p.y, p.z + 6 + hop, round * 2.4 + 5 * spin, 13 * spin, 9 * spin)
      // It breathes while it burns, then cools: white-orange, red, and at last a grey crust.
      const breath = .86 + .09 * Math.sin(time * 6.1) + .05 * Math.sin(time * 14.3)
      chip.burn(fire.fly < 1 ? 1.15 : fire.glow * breath + .35 * Math.max(0, 1 - fire.since * 4), fire.fly < 1 ? 0 : 1 - fire.glow)
      if (coalGlow.enabled) {
        place(coalGlow, landing.x, landing.y, landing.z + 2)
        coalGlow.render!.meshInstances[0].setParameter('material_opacity', .7 * fire.glow * breath)
        place(scorch, landing.x, landing.y, landing.z + 1.4)
        scorch.render!.meshInstances[0].setParameter('material_opacity', .5 * clamp(fire.since * 5) * clamp((emberEvery - 1.25 - fire.since) * 4))
      }
    }
    sparks.draw(watched, time, round, fire, fly => emberWay(embers, landing, fly), landing, embers.from)

    place(bob, longcase.x, longcase.y, longcase.z + 300, 0, pendulumAt(time))

    const bass = bassAt(time)
    place(cone, speaker.x, front + 1.5 + 5 * bass.thump, speaker.z * .42)
    for (const [i, { node }] of lamps.entries()) node.enabled = bass.on ? i < 2 + Math.round(4 * bass.thump) : i < Math.floor(6 * bass.lights)

    // A key under a car is down; it comes up again as soon as the car is off it.
    const pressed = new Set(all.map(car => keyUnder(spec, car)))
    for (const [i, ivory] of ivories.entries()) {
      ivory.down = pressed.has(i) ? Math.min(1, ivory.down + passed * 30) : Math.max(0, ivory.down - passed * 12)
      place(ivory.node, ivory.x, (piano.y0 + piano.y1) / 2 + 1.1, piano.z - 3.2 * ivory.down)
    }
  }
  return { draw }
}
