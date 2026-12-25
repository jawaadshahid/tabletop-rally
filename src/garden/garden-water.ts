// The sprinkler's water: one mesh of drops and one of wet grass, both worked out on the graphics chip from the garden's clock alone, so
// everyone in a room sees the same. The jet, how far it reaches and how the ground dries are those of hazards.ts, which decides what
// they do to a car.
import { BLEND_PREMULTIPLIED, BoundingBox, CULLFACE_NONE, Entity, Mesh, MeshInstance, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, Vec3 } from 'playcanvas'
import type { Application } from 'playcanvas'
import { garden } from './garden-course.ts'
import { jetAt, jetHalf, sprinklerRound, wetFor } from './hazards.ts'

const { sprinkler } = garden.hazards, metres = 1 / garden.track.unitsPerMetre
/** Beats of the striker each second: every time it swings through the jet, it throws some of it aside. */
export const strikes = 3.5
/** Where the water leaves the nozzle: from the middle, and up. */
const nozzle = 25, nozzleHigh = 57, arch = 58

const shared = /* glsl */`
  #define ROUND ${(2 * Math.PI / sprinklerRound).toFixed(5)}
  #define REACH ${(sprinkler.reach * metres).toFixed(5)}
  #define UNIT ${metres.toFixed(7)}
  uniform float uTime;
  uniform float uJet;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`
// Each drop is a thin quad drawn along the way it flies. aCorner: which corner, and what kind of drop; aSeed: four numbers of its own.
const dropsVertex = /* glsl */`
  attribute vec3 aCorner;
  attribute vec4 aSeed;
  uniform mat4 matrix_viewProjection;
  uniform vec3 view_position;
  uniform vec3 uFoot;
  varying vec2 vAt;
  varying vec3 vLook;
  ${shared}
  vec3 out3(float angle, float r, float high) { return uFoot + vec3(cos(angle) * r, high, sin(angle) * r); }
  vec3 flight(float t, float range, float angle) {
    float from = ${nozzle.toFixed(1)} * UNIT;
    return out3(angle, from + (REACH * range - from) * t, (${nozzleHigh.toFixed(1)} * (1.0 - t) + 1.5 + 4.0 * ${arch.toFixed(1)} * range * t * (1.0 - t)) * UNIT);
  }
  void main(void) {
    float kind = aCorner.z, wide, shine = 1.0, alpha;
    vec3 head, tail;
    if (kind < .5) {                                     // the stream as it leaves the nozzle, still whole, with ripples running along it
      float t = aSeed.x, t2 = t + .012;
      head = flight(t2, 1.0, uJet); tail = flight(t, 1.0, uJet);
      float ripple = sin(t * 90.0 - uTime * 41.0) * .5 + sin(t * 53.0 - uTime * 29.0) * .5;
      wide = (1.5 + 3.2 * t + ripple * (.3 + 2.2 * t)) * UNIT;
      float beat = fract((uTime - t * .5) * ${strikes.toFixed(2)});
      alpha = (1.0 - smoothstep(.16, .46, t)) * (beat < .2 ? .45 : .95);
      shine = .5 + .5 * ripple;
    } else if (kind < 1.5) {                             // drops on their way
      float range = 1.0 - .62 * aSeed.y * aSeed.y, takes = .5 * sqrt(range), turn = uTime / takes + aSeed.x, t = fract(turn), again = floor(turn);
      float side = (hash(aSeed.z * 91.7 + again) + hash(aSeed.w * 57.3 + again) - 1.0), born = uTime - t * takes, beat = fract(born * ${strikes.toFixed(2)});
      float angle = uJet + side * ${jetHalf.toFixed(4)} * (.22 + 1.05 * t * t);
      if (beat < .22 && aSeed.w > .35) {                 // the striker is in the jet: this one is thrown aside
        angle -= .25 + .75 * hash(aSeed.x * 33.1 + again); range *= .30 + .25 * aSeed.z;
      }
      vec3 stray = vec3(0.0, (hash(aSeed.y * 19.9 + again) - .5) * 34.0 * t * UNIT, 0.0);
      head = flight(t, range, angle) + stray;
      tail = flight(max(0.0, t - (.014 + .034 * aSeed.z) / range), range, angle) + stray;
      wide = (.50 + 1.25 * aSeed.z * aSeed.z * aSeed.z + .45 * t) * UNIT;
      alpha = smoothstep(.02, .22, t) * (.35 + .6 * aSeed.w);
    } else if (kind < 2.5) {                             // splashes, where they come down
      float takes = .16 + .16 * aSeed.y, turn = uTime / takes + aSeed.x, t = fract(turn), again = floor(turn);
      float r = REACH * sqrt(mix(.20, 1.0, hash(aSeed.z * 71.3 + again))), side = hash(aSeed.w * 37.7 + again) + hash(aSeed.x * 83.1 + again) - 1.0;
      float angle = uJet - ROUND * t * takes + side * ${(jetHalf * 1.2).toFixed(4)}, off = (hash(aSeed.y * 45.1 + again) * 6.283);
      vec3 at = out3(angle, r, 1.6 * UNIT), way = vec3(cos(off) * 13.0, 0.0, sin(off) * 13.0) * UNIT;
      head = at + way * t + vec3(0.0, 46.0 * t * (1.0 - t) * UNIT, 0.0);
      float before = max(0.0, t - .16);
      tail = at + way * before + vec3(0.0, 46.0 * before * (1.0 - before) * UNIT, 0.0);
      wide = (.55 + .6 * aSeed.z) * UNIT;
      alpha = (1.0 - t * t) * .8;
    } else {                                             // fine mist, which hangs behind the jet for a moment
      float takes = .9 + .6 * aSeed.y, turn = uTime / takes + aSeed.x, t = fract(turn), again = floor(turn);
      float r = REACH * mix(.3, 1.0, hash(aSeed.z * 23.7 + again)), side = hash(aSeed.w * 61.1 + again) - .5;
      float angle = uJet - ROUND * t * takes * .75 + side * ${(jetHalf * 1.3).toFixed(4)}, part = r / REACH;
      head = out3(angle, r + 12.0 * t * UNIT, (10.0 + 130.0 * part * (1.0 - part) * (1.0 - .6 * t)) * UNIT);
      tail = head - vec3(.0001, 0.0, 0.0);
      wide = (22.0 + 26.0 * t) * UNIT;
      alpha = .11 * sin(t * 3.1416);
    }
    vec3 look = normalize(view_position - head), along = head - tail;
    along -= look * dot(along, look);
    along = normalize(along + vec3(1e-6, 0.0, 0.0));
    vec3 across = cross(along, look);
    float ends = kind < .5 ? 0.0 : wide;
    vec3 at = (aCorner.x > 0.0 ? head + along * ends : tail - along * ends) + across * aCorner.y * wide;
    vAt = aCorner.xy;
    vLook = vec3(kind, alpha, shine);
    gl_Position = matrix_viewProjection * vec4(at, 1.0);
  }
`
const dropsFragment = /* glsl */`
  varying vec2 vAt;
  varying vec3 vLook;
  void main(void) {
    float side = abs(vAt.y), a;
    vec3 colour;
    if (vLook.x < .5) {                                  // clear in the middle, bright where it bends the light
      float edge = smoothstep(1.0, .72, side), gleam = exp(-pow((vAt.y + .3) * 4.5, 2.0));
      a = edge * (.36 + .30 * smoothstep(.3, .9, side) + .34 * gleam * vLook.z);
      colour = mix(vec3(.62, .75, .80), vec3(1.0, .995, .97), max(gleam, .35 * smoothstep(.4, .9, side)));
    } else if (vLook.x < 2.5) {                          // brighter at its head than at its tail
      float body = 1.0 - side * side, along = vAt.x * .5 + .5;
      a = body * body * smoothstep(0.0, .55, along) * smoothstep(1.0, .86, along);
      colour = mix(vec3(.80, .89, .93), vec3(1.0, 1.0, .98), body * along);
    } else {
      a = pow(max(0.0, 1.0 - dot(vAt, vAt)), 1.6);
      colour = vec3(.93, .96, .96);
    }
    a *= vLook.y;
    gl_FragColor = vec4(colour * a, a);
  }
`
const wetVertex = /* glsl */`
  attribute vec3 aCorner;
  uniform mat4 matrix_viewProjection;
  uniform vec3 uFoot;
  varying vec2 vAt;
  void main(void) { vAt = aCorner.xz; gl_Position = matrix_viewProjection * vec4(uFoot + aCorner, 1.0); }
`
const wetFragment = /* glsl */`
  varying vec2 vAt;
  ${shared}
  float cloud(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main(void) {
    vec2 at = vAt / UNIT;
    float r = length(vAt) / REACH, rough = cloud(at / 34.0) * .55 + cloud(at / 11.0) * .3 + cloud(at / 3.6) * .15;
    float behind = fract((uJet - atan(vAt.y, vAt.x)) / 6.283185 + (rough - .5) * .006) * ${sprinklerRound.toFixed(1)};
    float damp = clamp(1.25 * (1.0 - behind / ${wetFor.toFixed(2)}), 0.0, 1.0) * smoothstep(0.0, .24, behind + (rough - .5) * .26);
    damp *= smoothstep(1.02, .90, r + (rough - .5) * .14) * smoothstep(.07, .17, r + (rough - .5) * .1);
    damp = smoothstep(rough * .55, rough * .55 + .5, damp);                       // it dries in patches, not all at once
    if (damp < .01) discard;
    vec2 cell = floor(at / 4.2), in4 = fract(at / 4.2) - .5;                       // beads on the blades, which catch the sun in turn
    float luck = hash(cell + 7.0), bead = 0.0;
    if (luck > .80) {
      vec2 off = (vec2(hash(cell + 3.1), hash(cell + 9.7)) - .5) * .6;
      float twinkle = .45 + .55 * sin(uTime * (3.0 + 5.0 * luck) + luck * 90.0);
      bead = smoothstep(.20, .04, length(in4 - off)) * twinkle * smoothstep(.35, .9, damp);
    }
    float sheen = .035 * smoothstep(.6, .9, cloud(at / 5.0 + 40.0)) * damp, dark = .46 * damp;
    gl_FragColor = vec4(vec3(.045, .155, .0) * dark + vec3(.95, 1.0, .92) * (bead * .85 + sheen), dark + bead * .55);
  }
`

/** Adds both to the scene; call what it gives back with the clock's time for each frame. */
export function gardenWater(app: Application) {
  const device = app.graphicsDevice, foot = [sprinkler.x * metres, sprinkler.z * metres, sprinkler.y * metres], reach = sprinkler.reach * metres
  function add(name: string, mesh: Mesh, material: ShaderMaterial, up: number) {
    material.blendType = BLEND_PREMULTIPLIED
    material.depthWrite = false
    material.cull = CULLFACE_NONE
    material.setParameter('uFoot', [foot[0], foot[1] + up, foot[2]])
    material.update()
    const node = new Entity(name, app), instance = new MeshInstance(mesh, material)
    node.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false })
    // The corners it holds are not places, so it is told where it will be seen.
    instance.setCustomAabb(new BoundingBox(new Vec3(foot[0], foot[1] + up + .1, foot[2]), new Vec3(reach * 1.08, .12, reach * 1.08)))
    app.root.addChild(node)
    return material
  }

  // The same drops each time: a row of numbers that only looks random.
  let r = 77
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const corners: number[] = [], seeds: number[] = [], order: number[] = []
  const quad = (kind: number, seed: () => number[]) => {
    const first = corners.length / 3, own = seed()
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corners.push(x, y, kind); seeds.push(...own) }
    order.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  const any = () => [random(), random(), random(), random()]
  for (let k = 0; k < 40; k++) quad(0, () => [k * .012, 0, 0, 0])
  for (let k = 0; k < 620; k++) quad(1, any)
  for (let k = 0; k < 300; k++) quad(2, any)
  for (let k = 0; k < 34; k++) quad(3, any)
  const drops = new Mesh(device)
  drops.setPositions(corners)
  drops.setUvs(0, seeds, 4)
  drops.setIndices(order)
  drops.update()

  const flat: number[] = [], around: number[] = [], sides = 40
  for (let k = 0; k < sides; k++) {
    const a = k / sides * 2 * Math.PI
    for (const by of [.05, 1.06]) flat.push(reach * by * Math.cos(a), 0, reach * by * Math.sin(a))
    const [a0, a1, b0, b1] = [2 * k, 2 * k + 1, 2 * ((k + 1) % sides), 2 * ((k + 1) % sides) + 1]
    around.push(a0, b0, a1, a1, b0, b1)
  }
  const ground = new Mesh(device)
  ground.setPositions(flat)
  ground.setIndices(around)
  ground.update()

  const parts = [
    add('Wet grass', ground, new ShaderMaterial({ uniqueName: 'GardenWet', vertexGLSL: wetVertex, fragmentGLSL: wetFragment, attributes: { aCorner: SEMANTIC_POSITION } }), 1.3 * metres),
    add('Spray', drops, new ShaderMaterial({ uniqueName: 'GardenSpray', vertexGLSL: dropsVertex, fragmentGLSL: dropsFragment, attributes: { aCorner: SEMANTIC_POSITION, aSeed: SEMANTIC_TEXCOORD0 } }), 0),
  ]
  return (time: number) => {
    const jet = jetAt(garden.hazards, time) % (2 * Math.PI)
    for (const material of parts) {
      material.setParameter('uTime', time % 600)          // small enough for the chip to count finely
      material.setParameter('uJet', jet)
    }
  }
}
