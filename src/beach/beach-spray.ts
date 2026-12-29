// What flies on the Beach: the spray a wave throws over the foot of the groyne, the jet a razor clam squirts, and the sand the wind
// carries along the ground. One mesh of thin quads, each worked out on the graphics chip from the beach's clock alone, so everyone in
// a room sees the same; when and where they fly is what hazards.ts says, which decides what they do to a car.
import { BLEND_PREMULTIPLIED, BoundingBox, CULLFACE_NONE, Entity, Mesh, MeshInstance, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, Vec3 } from 'playcanvas'
import type { Application } from 'playcanvas'
import { beach } from './beach-course.ts'
import { gustAt, sprayFor, sprayFrom, squirtAt, squirtFor, waveAt } from './hazards.ts'
import type { BeachClock } from './hazards.ts'

const { hazards: spec, track } = beach, metres = 1 / track.unitsPerMetre
const f = (v: number) => v.toFixed(4)
const { spray } = spec.sea, { wind } = spec
/** The groyne's top falls from here to there along the beach (art/beach/build-beach.mjs): the spray sets out from that height. */
const deck = { from: [(3.2 - 3.6) , .42], to: [(5.0 - 3.6), .05] }

// aCorner: which corner of its quad, and what kind of drop; aSeed: four numbers of its own.
const vertex = /* glsl */`
  attribute vec3 aCorner;
  attribute vec4 aSeed;
  uniform mat4 matrix_viewProjection;
  uniform vec3 view_position;
  uniform float uTime;
  uniform vec2 uSpray;        // seconds since the wave struck the groyne, and how hard
  uniform vec4 uSquirt;       // where the clam is, and seconds since it squirted
  uniform float uWind;        // how hard it blows, 0 to 1
  varying vec2 vAt;
  varying vec3 vLook;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  vec3 thrown(vec3 from, vec3 speed, float t) { return from + speed * t + vec3(0.0, -4.9 * t * t, 0.0); }
  void main(void) {
    float kind = aCorner.z, wide = .003, alpha = 0.0;
    vec3 head = vec3(0.0), tail = vec3(0.0);
    if (kind < .5) {                                     // spray: drops thrown up and over the groyne from the side the sea is on
      float along = ${f(spray.y * metres)} + (aSeed.x * 2.0 - 1.0) * ${f(spray.halfY * metres)};
      float high = mix(${f(deck.from[1])}, ${f(deck.to[1])}, clamp((along - ${f(deck.from[0])}) / ${f(deck.to[0] - deck.from[0])}, 0.0, 1.0));
      float t = uSpray.x - aSeed.y * .42, up = 1.5 + 1.9 * aSeed.w;
      vec3 from = vec3(${f((spray.x - spray.halfX) * metres - .03)}, high - .03, along);
      vec3 speed = vec3(.25 + 1.15 * aSeed.z * aSeed.z, up, (hash(aSeed.x * 91.7) - .5) * .9);
      float lasts = (up + sqrt(up * up + 19.6 * high)) / 9.8;
      head = thrown(from, speed, t); tail = thrown(from, speed, max(0.0, t - .004 - .006 * aSeed.z));
      wide = .0018 + .0085 * aSeed.x * aSeed.y * aSeed.w;
      alpha = step(0.0, t) * step(t, lasts) * step(aSeed.z, uSpray.y * 1.15) * (.5 + .5 * aSeed.y);
    } else if (kind < 1.5) {                             // and the mist of it, which hangs for a moment and drifts inland
      float along = ${f(spray.y * metres)} + (aSeed.x * 2.0 - 1.0) * ${f(spray.halfY * metres)};
      float t = (uSpray.x - aSeed.y * .3) / (.9 + .5 * aSeed.z);
      head = vec3(${f((spray.x - spray.halfX) * metres)} + (.1 + .6 * aSeed.z) * t, .12 + (.25 + .3 * aSeed.w) * sin(min(t, 1.0) * 1.9), along);
      tail = head - vec3(.0001, 0.0, 0.0);
      wide = .10 + .22 * t;
      alpha = step(0.0, t) * step(t, 1.0) * .30 * sin(t * 3.1416) * uSpray.y;
    } else if (kind < 2.5) {                             // the clam's jet: a thin stream that breaks into drops as it falls back
      float t = uSquirt.w - aSeed.x * ${f(squirtFor * .75)}, up = 1.55 + .75 * aSeed.y;
      vec3 speed = vec3((aSeed.z - .5) * .22, up, (aSeed.w - .5) * .22);
      head = thrown(uSquirt.xyz, speed, t); tail = thrown(uSquirt.xyz, speed, max(0.0, t - .008));
      wide = .0018 + .0036 * aSeed.w * aSeed.w;
      alpha = step(0.0, t) * step(t, up / 4.9) * .9;
    } else {                                             // sand on the wind: streamers a hand's width off the ground
      float run = ${f(2 * wind.halfY * metres + .8)}, part = fract(aSeed.y + uTime * (.75 + .5 * aSeed.z) * 2.6 / run);
      float across = ${f(wind.x * metres)} + (aSeed.x * 2.0 - 1.0) * ${f(wind.halfX * metres)} + .05 * sin(part * 9.0 + aSeed.w * 6.283);
      float high = .006 + .05 * aSeed.w * aSeed.w * aSeed.w + .006 * sin(part * 23.0 + aSeed.x * 40.0);
      float far = ${f((wind.y + wind.halfY) * metres + .4)} - part * run;
      head = vec3(across, high, far); tail = head + vec3(.02 * sin(part * 9.0), .003, .05 + .09 * aSeed.z);
      wide = .0025 + .004 * aSeed.w;
      alpha = uWind * .6 * sin(part * 3.1416) * (.4 + .6 * aSeed.x);
    }
    vec3 look = normalize(view_position - head), along = head - tail;
    along -= look * dot(along, look);
    along = normalize(along + vec3(1e-6, 0.0, 0.0));
    vec3 across = cross(along, look);
    vec3 at = (aCorner.x > 0.0 ? head + along * wide : tail - along * wide) + across * aCorner.y * wide;
    vAt = aCorner.xy;
    vLook = vec3(kind, alpha, 0.0);
    gl_Position = alpha > .003 ? matrix_viewProjection * vec4(at, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  }
`
const fragment = /* glsl */`
  varying vec2 vAt;
  varying vec3 vLook;
  void main(void) {
    float side = abs(vAt.y), a;
    vec3 colour;
    if (vLook.x > .5 && vLook.x < 1.5) {                  // mist
      a = pow(max(0.0, 1.0 - dot(vAt, vAt)), 1.6);
      colour = vec3(.90, .93, .93);
    } else if (vLook.x < 2.5) {                          // water: brighter at its head than at its tail
      float body = 1.0 - side * side, along = vAt.x * .5 + .5;
      a = body * body * smoothstep(0.0, .5, along) * smoothstep(1.0, .86, along);
      colour = mix(vec3(.72, .82, .86), vec3(.96, .97, .95), body * along);
    } else {                                             // sand
      float body = 1.0 - side * side, along = vAt.x * .5 + .5;
      a = body * sin(along * 3.1416);
      colour = vec3(.98, .93, .78);
    }
    a *= vLook.y;
    gl_FragColor = vec4(colour * a, a);
  }
`

/** Puts them in the scene. Call what it gives back for each frame with the beach's clock. */
export function beachSpray(app: Application) {
  const device = app.graphicsDevice
  let r = 91
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const corners: number[] = [], seeds: number[] = [], order: number[] = []
  const quads = (kind: number, many: number) => {
    for (let k = 0; k < many; k++) {
      const first = corners.length / 3, own = [random(), random(), random(), random()]
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corners.push(x, y, kind); seeds.push(...own) }
      order.push(first, first + 1, first + 2, first, first + 2, first + 3)
    }
  }
  quads(0, 620)
  quads(1, 30)
  quads(2, 46)
  quads(3, 220)
  const mesh = new Mesh(device)
  mesh.setPositions(corners)
  mesh.setUvs(0, seeds, 4)
  mesh.setIndices(order)
  mesh.update()
  const material = new ShaderMaterial({ uniqueName: 'BeachSpray', vertexGLSL: vertex, fragmentGLSL: fragment, attributes: { aCorner: SEMANTIC_POSITION, aSeed: SEMANTIC_TEXCOORD0 } })
  material.blendType = BLEND_PREMULTIPLIED
  material.depthWrite = false
  material.cull = CULLFACE_NONE
  material.update()
  const node = new Entity('Beach spray', app), instance = new MeshInstance(mesh, material)
  node.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false })
  // The corners it holds are not places: it is always drawn, wherever the camera looks.
  instance.setCustomAabb(new BoundingBox(new Vec3(0, .3, 0), new Vec3(6, 1, 5)))
  app.root.addChild(node)
  return (clock: BeachClock, flow: number) => {
    const { time } = clock, hole = spec.squirts[clock.squirts[0]] ?? spec.squirts[0], clam = squirtAt(time), wave = waveAt(time), since = wave.t - sprayFrom
    material.setParameter('uTime', flow % 600)
    material.setParameter('uSpray', [since > 0 && since < sprayFor + 1.6 ? since : -1, wave.reach])
    material.setParameter('uSquirt', [hole.x * metres, hole.z * metres + .002, hole.y * metres, clam.since >= 0 && clam.since < squirtFor + .6 ? clam.since : -1])
    material.setParameter('uWind', gustAt(time).blows)
  }
}
