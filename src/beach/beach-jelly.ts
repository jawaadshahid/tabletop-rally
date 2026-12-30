// The Beach's jellyfish: a bell of clear jelly with its canals and four violet rings showing in it, frilled arms and a fringe under that,
// and long tentacles that lie on the sand, rise when it is about to grab, and wind round whoever it has hold of. All of it lets the sand
// and the water show through, most where it is looked straight into and least at its edges, as jelly does. Its shape is worked out
// afresh for each picture. Where it is, and when, is what hazards.ts says.
import { BLEND_PREMULTIPLIED, BLEND_NORMAL, CULLFACE_NONE, DITHER_BAYER8, Entity, LAYERID_IMMEDIATE, Mesh, MeshInstance, SEMANTIC_NORMAL, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, StandardMaterial, calculateNormals } from 'playcanvas'
import type { Application } from 'playcanvas'
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { beach } from './beach-course.ts'
import { jellyAt, waveEvery } from './hazards.ts'
import type { BeachClock } from './hazards.ts'

type Point = [number, number, number]
type Pose = { x: number; y: number; z: number; heading: number }
const { hazards: spec, track } = beach, { radius, reach } = spec.jelly, metres = 1 / track.unitsPerMetre
const many = 12, joints = 30, sides = 8        // tentacles, and the rings of corners each is made of
const perCar = 3                               // tentacles that wind round each car it holds
const fringe = 56, fringeJoints = 6            // the fine short ones all round its hem
const frills = 4, frillJoints = 26             // the ruffled arms under its middle
const sun = track.toSun as number[], bright = Math.hypot(...sun), toSun = sun.map(v => (v / bright).toFixed(4)).join(', ')
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

const vertex = /* glsl */`
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  attribute vec2 aSkin;
  uniform mat4 matrix_model;
  uniform mat4 matrix_viewProjection;
  varying vec3 vAt;
  varying vec3 vFace;
  varying vec2 vSkin;
  void main(void) {
    vec4 at = matrix_model * vec4(aPosition, 1.0);
    vAt = at.xyz;
    vFace = aNormal;
    vSkin = aSkin;
    gl_Position = matrix_viewProjection * at;
  }
`
// vSkin: for the bell, how far round it is and how far down from the crown; for the rest, how far round and along a limb.
const fragment = (body: string) => /* glsl */`
  precision highp float;
  uniform vec3 view_position;
  uniform float uTime;
  uniform float uBusy;        // 1 while it has hold of somebody
  uniform float uShown;       // how much of it is out of the water
  varying vec3 vAt;
  varying vec3 vFace;
  varying vec2 vSkin;
  float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main(void) {
    vec3 face = normalize(vFace), look = normalize(view_position - vAt), sun = vec3(${toSun});
    float square = dot(face, look);
    if (square < 0.0) discard;                                    // the far side of it
    float edge = pow(1.0 - square, 2.0);                          // jelly is thickest to look through at its edges
    float lit = .62 + .38 * dot(face, sun), through = pow(max(0.0, dot(-face, sun) * .5 + .5), 2.0);
    vec3 colour;
    float alpha;
    ${body}
    colour *= lit + .35 * through;
    // Wet: the sun in it, small and hard, and a pale breath of sky at its edges.
    vec3 halfway = normalize(look + sun);
    float shine = pow(max(0.0, dot(face, halfway)), GLOSS) * SHINE, sky = pow(1.0 - square, 4.0) * .35;
    colour = mix(colour, vec3(.90, .95, 1.0), sky);
    alpha = clamp(alpha + sky * .4, 0.0, 1.0) * uShown;
    shine *= uShown;
    gl_FragColor = vec4(colour * alpha + vec3(1.0, .98, .94) * shine, min(1.0, alpha + shine));
  }
`
const bellLook = `
    float round = vSkin.x * 6.2831853, down = vSkin.y;
    // Sixteen canals run from its middle to its hem, forking on the way, never quite straight.
    float bent = round + .05 * sin(down * 11.0 + floor(round * 2.546) * 1.7);
    float one = abs(sin(bent * 8.0)), fork = abs(sin(bent * 16.0 + 1.5708 * (1.0 - smoothstep(.45, .8, down))));
    float canals = (1.0 - smoothstep(.04, .20 + .08 * down, one)) * smoothstep(.16, .4, down) * .8 + (1.0 - smoothstep(.04, .28, fork)) * smoothstep(.5, .85, down) * .45;
    float hem = smoothstep(.80, .97, down), cloud = noise(vec2(cos(round), sin(round)) * down * 5.0 + 9.0) * .6 + noise(vec2(cos(round), sin(round)) * down * 13.0) * .4;
    // Fine pale grains lie in its skin.
    float grains = smoothstep(.80, .95, noise(vec2(cos(round), sin(round)) * down * 46.0)) * .35;
    colour = mix(vec3(.80, .80, .93), vec3(.92, .66, .82), smoothstep(.2, 1.0, down) * .8 + .2 * cloud);
    colour = mix(colour, vec3(.72, .30, .60), clamp(canals * .75 + hem * .55, 0.0, 1.0));
    colour += grains * .3;
    alpha = .30 + .12 * cloud + .55 * edge + .34 * canals + .34 * hem + .25 * grains + .06 * uBusy;`
const organLook = `
    colour = mix(vec3(.58, .22, .62), vec3(.80, .44, .76), noise(vec2(vSkin.x * 4.0, vSkin.y * 22.0)));
    alpha = (.55 + .2 * edge) * smoothstep(0.0, .08, vSkin.y) * smoothstep(1.0, .92, vSkin.y);`
const armLook = `
    float along = vSkin.y, grain = noise(vec2(vSkin.x * 9.0, along * 120.0));
    // Clear, with a darker thread down its middle and rings of stinging cells that crowd together towards the tip.
    float thread = smoothstep(.72, .98, square), rings = smoothstep(.45, .95, sin(along * along * 150.0 + along * 60.0) * .5 + .5);
    colour = mix(vec3(.90, .60, .76), vec3(.95, .84, .90), smoothstep(.2, 1.0, along));
    colour = mix(colour, vec3(.60, .20, .52), thread * .55 * (1.0 - .6 * along));
    colour = mix(colour, vec3(.80, .34, .62), rings * .34) + .08 * (grain - .5);
    alpha = .36 + .34 * edge + .22 * thread * (1.0 - along) + .12 * rings + .12 * uBusy;
    // They grow out of its underside: no end shows there.
    alpha *= smoothstep(0.0, .14, along);`
const frillLook = `
    float ruffle = abs(vSkin.x * 2.0 - 1.0);
    colour = mix(vec3(.86, .62, .78), vec3(.97, .90, .95), ruffle);
    alpha = (.26 + .30 * ruffle * ruffle + .2 * edge) * (1.0 - .5 * vSkin.y);`

/** Joins rings of corners, each `round` long, into a skin. Open ones, such as a ribbon, are not joined back to their start. */
function skin(order: number[], first: number, rings: number, round: number, open = false) {
  for (let j = 0; j + 1 < rings; j++) for (let k = 0; k < round - (open ? 1 : 0); k++) {
    const a = first + j * round + k, b = first + j * round + (k + 1) % round
    order.push(a, a + round, b, b, a + round, b + round)
  }
}

export function beachJelly(app: Application) {
  const device = app.graphicsDevice, home = new Entity('Jellyfish', app), materials: ShaderMaterial[] = []
  app.root.addChild(home)
  // What it throws on the sand is a thin shadow, full of holes too small to see. The clear parts are drawn after everything else, in the
  // order they are made here, so that the water shows through them.
  const shade = new StandardMaterial()
  shade.opacity = .5
  shade.blendType = BLEND_NORMAL
  shade.opacityShadowDither = DITHER_BAYER8
  shade.cull = CULLFACE_NONE
  shade.depthWrite = false
  shade.redWrite = shade.greenWrite = shade.blueWrite = shade.alphaWrite = false
  shade.update()
  /** `skins` holds two numbers for each corner: see the shaders. */
  function part(name: string, body: string, skins: number[], order: number[], gloss: number, shine: number, shadow: boolean) {
    const mesh = new Mesh(device), corners = skins.length / 2, positions = new Float32Array(corners * 3), normals = new Float32Array(corners * 3)
    mesh.clear(true, false, corners, order.length)
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setUvs(0, skins)
    mesh.setIndices(order)
    mesh.update()
    const material = new ShaderMaterial({ uniqueName: name.replaceAll(' ', ''), vertexGLSL: vertex, fragmentGLSL: fragment(body).replace('GLOSS', gloss.toFixed(1)).replace('SHINE', shine.toFixed(2)),
      attributes: { aPosition: SEMANTIC_POSITION, aNormal: SEMANTIC_NORMAL, aSkin: SEMANTIC_TEXCOORD0 } })
    material.blendType = BLEND_PREMULTIPLIED
    material.depthWrite = false
    material.cull = CULLFACE_NONE
    material.update()
    materials.push(material)
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false, layers: [LAYERID_IMMEDIATE] })
    home.addChild(node)
    if (shadow) {
      const dark = new Entity(name + ' shadow', app)
      dark.addComponent('render', { meshInstances: [new MeshInstance(mesh, shade)], castShadows: true, receiveShadows: false })
      home.addChild(dark)
    }
    return { positions, normals, order, show() {
      mesh.setPositions(positions)
      mesh.setNormals(normals)
      mesh.update()
    } }
  }
  type Part = ReturnType<typeof part>
  /** Limbs of the same make: `count` of them, each `long` rings of `round` corners. */
  function limbs(count: number, long: number, round: number, open = false) {
    const skins: number[] = [], order: number[] = []
    for (let i = 0; i < count; i++) {
      skin(order, i * long * round, long, round, open)
      for (let j = 0; j < long; j++) for (let k = 0; k < round; k++) skins.push(k / (open ? round - 1 : round), j / (long - 1))
    }
    return [skins, order] as const
  }
  /** Lays a round skin along a line of points, `thick` at each, as limb `i` of a part. In units of the plan; the engine's y is up. */
  function tube({ positions, normals }: Part, i: number, round: number, line: readonly Point[], thick: (part: number) => number) {
    let n = i * line.length * round * 3
    for (const [j, p] of line.entries()) {
      const a = line[Math.max(0, j - 1)], b = line[Math.min(line.length - 1, j + 1)]
      const along = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, d = [(b[0] - a[0]) / along, (b[1] - a[1]) / along, (b[2] - a[2]) / along]
      const flat = Math.hypot(d[0], d[1]), side = flat > .01 ? [-d[1] / flat, d[0] / flat, 0] : [1, 0, 0]
      const over = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]], wide = thick(j / (line.length - 1))
      for (let k = 0; k < round; k++, n += 3) {
        const c = Math.cos(k * 2 * Math.PI / round), s = Math.sin(k * 2 * Math.PI / round)
        const x = side[0] * c + over[0] * s, y = side[1] * c + over[1] * s, z = side[2] * c + over[2] * s
        positions[n] = (p[0] + x * wide) * metres
        positions[n + 1] = Math.max(.2, p[2] + z * wide) * metres
        positions[n + 2] = (p[1] + y * wide) * metres
        normals[n] = x
        normals[n + 1] = z
        normals[n + 2] = y
      }
    }
  }

  const arms = part('Jellyfish tentacles', armLook, ...limbs(many, joints, sides), 60, .55, true)
  const hems = part('Jellyfish fringe', armLook, ...limbs(fringe, fringeJoints, 4), 40, .25, false)
  const ruffles = part('Jellyfish arms', frillLook, ...limbs(frills, frillJoints, 5, true), 30, .2, false)
  const ringJoints = 18, rings = part('Jellyfish rings', organLook, ...limbs(4, ringJoints, 6), 30, .1, false)
  const round = 96, tall = 16, bell = part('Jellyfish bell', bellLook, ...limbs(1, tall, round), 90, .85, true)

  const grips = Array.from({ length: many }, () => ({ held: 0, slot: -1 }))
  let last = 0
  /** `cars` by driver's place, as `clock.held` counts them. */
  return (clock: BeachClock, cars: readonly (Pose | undefined)[]) => {
    const it = jellyAt(spec, clock.time, clock.jelly, clock.creep), passed = Math.min(.1, Math.max(0, clock.time - last)), { time } = clock
    last = clock.time
    home.enabled = it.out > .02
    if (!home.enabled) {
      for (const grip of grips) grip.held = 0
      return
    }
    home.setPosition(it.x * metres, (it.z - (1 - it.out) * radius * .8) * metres, it.y * metres)
    for (const material of materials) {
      material.setParameter('uTime', time)
      material.setParameter('uBusy', clock.held ? 1 : 0)
      material.setParameter('uShown', it.out)
    }

    // It breathes: its hem draws in and its crown rises, faster and harder when it has hold of somebody. And it quakes, being jelly.
    const busy = clock.held ? 1 : it.up, beat = Math.sin(time * Math.PI * (clock.held ? 5 : 2)), squeeze = 1 - .05 * beat * (.5 + busy), high = 1 + .1 * beat * (.5 + busy) + .25 * busy
    const sway = Math.max(-1, Math.min(1, -it.vy / 300)), quake = .012 + .02 * busy + .02 * Math.abs(sway)
    /** Its rim, this far round: in soft lobes. */
    const rim = (a: number) => radius * squeeze * (1 + .022 * Math.cos(a * 16) + .02 * Math.sin(a * 2 + 1 + time * 2) + quake * Math.sin(a * 3 - time * 9))
    let n = 0
    for (let j = 0; j < tall; j++) {
      // From the crown out over the shoulder, then down and a little under at the hem.
      const s = j / (tall - 1), a = s * 1.86, out = Math.sin(Math.min(a, 1.86)) * (1 + .03 * s), up = .1 + .66 * Math.max(-.13, Math.cos(a)) ** (a < 1.5 ? .8 : 1)
      for (let k = 0; k < round; k++, n += 3) {
        const b = k * 2 * Math.PI / round, r = mix(radius * squeeze, rim(b), s) * Math.max(.001, out)
        const lift = radius * up * high * (1 + quake * Math.sin(s * 9 - time * 11 + b)) + .8 * s * s * Math.cos(b * 16)
        bell.positions[n] = (r * Math.cos(b)) * metres
        bell.positions[n + 1] = Math.max(.4, lift) * metres
        bell.positions[n + 2] = (r * Math.sin(b) + sway * (1 - s) * 5) * metres
      }
    }
    bell.normals.set(calculateNormals(bell.positions as unknown as number[], bell.order))
    // Outwards, whichever way its skin is wound.
    if (bell.normals[1] < 0) for (let k = 0; k < bell.normals.length; k++) bell.normals[k] *= -1
    bell.show()

    for (let ring = 0; ring < 4; ring++) {
      const a = ring * Math.PI / 2 + .4
      tube(rings, ring, 6, Array.from({ length: ringJoints }, (_, j): Point => {
        const b = a - 2.4 + j * 4.8 / (ringJoints - 1), r = radius * squeeze
        return [r * (.33 * Math.cos(a) + .19 * Math.cos(b)), r * (.33 * Math.sin(a) + .19 * Math.sin(b)) + sway * 3, radius * .46 * high]
      }), s => radius * (.03 + .045 * Math.sin(Math.PI * s)))
    }
    rings.show()

    for (let i = 0; i < fringe; i++) {
      const a = (i + .5) * 2 * Math.PI / fringe, long = radius * (.22 + .12 * Math.sin(i * 7.3)), from = rim(a) * .97
      tube(hems, i, 4, Array.from({ length: fringeJoints }, (_, j): Point => {
        const s = j / (fringeJoints - 1), bend = a + .16 * s * Math.sin(time * 3 + i * 1.7 - s * 3), r = from + long * s
        return [r * Math.cos(bend), r * Math.sin(bend) + sway * long * s * .8, mix(4, 1, s)]
      }), s => mix(1, .35, s))
    }
    hems.show()

    // The ruffled arms trail out from under it, the way the water has gone.
    n = 0
    for (let i = 0; i < frills; i++) {
      const a = i * Math.PI / 2 + 1.1 + .15 * Math.sin(time * 1.3 + i)
      for (let j = 0; j < frillJoints; j++) {
        const s = j / (frillJoints - 1), far = radius * (.15 + 1.5 * s), way = a + .5 * s * Math.sin(time * 1.7 + i * 2 - s * 4), wide = radius * .17 * Math.sin(Math.PI * Math.min(1, .12 + s * .9)) + .6
        for (let k = 0; k < 5; k++, n += 3) {
          const across = (k / 4 - .5) * 2, wave = Math.sin(s * 34 + time * 4 + i + across * 1.3) * Math.abs(across)
          ruffles.positions[n] = (far * Math.cos(way) - Math.sin(way) * across * wide * (1 + .25 * wave)) * metres
          ruffles.positions[n + 1] = (5 + 3.4 * wave * Math.min(1, s * 4)) * metres
          ruffles.positions[n + 2] = (far * Math.sin(way) + Math.cos(way) * across * wide * (1 + .25 * wave) + sway * far * .3) * metres
          ruffles.normals[n] = -Math.sin(way) * across * wave * .7
          ruffles.normals[n + 1] = 1
          ruffles.normals[n + 2] = Math.cos(way) * across * wave * .7
        }
      }
    }
    ruffles.show()

    // Whoever it has hold of gets the free tentacles that point most nearly at them.
    const wanted = new Map<number, { slot: number; turn: number }>()
    for (const [slot, car] of cars.entries()) {
      if (!car || !(clock.held >> slot & 1)) continue
      const way = Math.atan2(car.y - it.y, car.x - it.x)
      const nearest = grips.map((_, i) => ({ i, off: Math.abs(turned(i * 2 * Math.PI / many - way)) })).filter(({ i }) => !wanted.has(i)).sort((a, b) => a.off - b.off).slice(0, perCar)
      for (const [turn, { i }] of nearest.entries()) wanted.set(i, { slot, turn })
    }
    const t = time % waveEvery
    for (const [i, grip] of grips.entries()) {
      const want = wanted.get(i), root = i * 2 * Math.PI / many, cos = Math.cos(root), sin = Math.sin(root)
      if (want) grip.slot = want.slot
      grip.held = Math.max(0, Math.min(1, grip.held + (want ? 9 : -5) * passed))
      const car = cars[grip.slot], held = car ? grip.held : 0, long = (radius + reach) * (.86 + .14 * Math.sin(i * 5.1)) - radius * .8
      // As the sea moves it, its tentacles trail behind.
      const trail = Math.max(-1, Math.min(1, -it.vy / 300)) * (1 - it.up) * .8
      const line = Array.from({ length: joints }, (_, j): Point => {
        const s = j / (joints - 1), wave = Math.sin(s * 7 - t * (3 + 4 * it.up) + i * 2.3) * long * .1 * s
        // Up, they arch over and their tips feel about; down, they lie in curls on the sand.
        const far = radius * .8 + long * s * (1 - .12 * it.up), lift = it.up * (Math.sin(Math.min(1, s * 1.15) * Math.PI * .8) * 40 + 12 * s * Math.sin(t * 6 + i * 1.9))
        const free: Point = [far * cos - wave * sin, far * sin + wave * cos + trail * long * s, 3 + Math.max(0, lift)]
        if (!held || !car) return free
        // Out to the car, and then once round its body and over it.
        const dx = car.x - it.x, dy = car.y - it.y, turn = want?.turn ?? i % perCar, spin = turn % 2 ? -1 : 1, across = [.15, -.65, .75][turn] * carHalfLength
        const c = Math.cos(car.heading), d = Math.sin(car.heading), towards = Math.sign(dx * d - dy * c) || 1
        const round = (Math.max(0, s - .5) / .5) * Math.PI * 1.5, side = towards * Math.cos(round) * (carHalfWidth + 3), up = car.z + 5 + Math.sin(round) * 17
        const at: Point = [dx + c * (across + spin * round * 2) - d * side, dy + d * (across + spin * round * 2) + c * side, Math.max(2, up)]
        const from: Point = [radius * .8 * cos, radius * .8 * sin, 8], u = Math.min(1, s / .5), taut = Math.sin(u * Math.PI)
        const pulled: Point = s >= .5 ? at : [mix(from[0], at[0], u) - dy * .06 * taut * spin, mix(from[1], at[1], u) + dx * .06 * taut * spin, mix(from[2], at[2], u) + taut * (12 + 3 * Math.sin(time * 31 + i))]
        return [mix(free[0], pulled[0], held), mix(free[1], pulled[1], held), mix(free[2], pulled[2], held)]
      })
      tube(arms, i, sides, line, s => mix(4.4, 1.2, s ** .7) * Math.min(1, .35 + s * 5) * (1 + .06 * Math.sin(s * 31 - time * 3)))
    }
    arms.show()
  }
}
