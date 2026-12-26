// The pond: one flat sheet whose colour is worked out for each point. Under it lies a bed of pebbles, bent by the ripples and lost in green
// murk where it is deep; koi swim over that, the sun draws moving lines on the shallows, and the sky and leaves are mirrored on top. The
// sheet comes from pond() in art/garden/garden_models.py, where the brightness of a corner is how deep the water is there.
// The rings round the frog's pads follow the garden's clock; the rest is only to look at, and flows on when that clock starts again.
import { FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RGBA8, Texture } from 'playcanvas'
import type { BoundingBox, GraphicsDevice, StandardMaterial, Vec3 } from 'playcanvas'
import { changeShader } from '../garage/room-light.ts'
import { garden } from './garden-course.ts'
import { frogLands, frogLeaves, frogRound } from './hazards.ts'

const metres = 1 / garden.track.unitsPerMetre, { frog } = garden.hazards
/** How deep the middle is, as POND_DEEP in garden_models.py, and how wide a tile of the bed's picture is, as "pond" in make_textures.py. */
const deepest = .34, tile = .8
const sun = garden.track.toSun as number[], bright = Math.hypot(...sun)

/** Each koi: how long it is, how far down, how it is marked (0 red on white, 1 gold, 2 red and black on white, 3 slate) and its way round. */
const koi = [
  { long: .215, deep: .055, mark: 0, reach: .60, speed: .105, from: 0, wander: [3, .16, 1.1], phase: .3 },
  { long: .185, deep: .070, mark: 1, reach: .50, speed: .125, from: 2.3, wander: [2, .20, .2], phase: 1.7 },
  { long: .235, deep: .095, mark: 2, reach: .42, speed: -.085, from: 4.0, wander: [3, .22, 2.6], phase: 2.9 },
  { long: .150, deep: .060, mark: 1, reach: .66, speed: .118, from: .55, wander: [4, .10, .7], phase: 4.4 },
  { long: .200, deep: .130, mark: 3, reach: .33, speed: -.110, from: 1.2, wander: [2, .26, 3.7], phase: 5.2 },
  { long: .130, deep: .050, mark: 0, reach: .55, speed: .130, from: 3.6, wander: [3, .18, 4.9], phase: .9 },
] as const

/** Where a koi is, as a part of the pond's reach from its middle. It pushes itself on with a few beats of its tail, then glides. */
function koiPlace({ reach, speed, from, wander: [often, by, turn], phase }: typeof koi[number], time: number) {
  const along = from + speed * (time + 1.0 * Math.sin(time * .43 + phase) + .25 * Math.sin(time * 1.07 + phase * 2))
  const far = reach * (1 + by * Math.sin(often * along + turn) + .08 * Math.sin(time * .19 + phase))
  return [Math.cos(along) * far, Math.sin(along) * far]
}

const shared = /* glsl */`
  uniform sampler2D pondWaves;
  uniform vec3 pondEye;
  uniform float pondTime;    // seconds
  uniform vec4 pondKoi[${koi.length}];    // place, and which way it is heading
  uniform vec4 pondLook[${koi.length}];   // length, depth, mark, beat of its tail
  uniform vec4 pondRings[4]; // place, seconds since, strength
  vec2 pondSlope;
  float pondDeep;
  float pondHash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float pondNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(pondHash(i), pondHash(i + vec2(1.0, 0.0)), f.x), mix(pondHash(i + vec2(0.0, 1.0)), pondHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // How steep the water is here: two sets of ripples that cross each other, and rings from whatever broke the surface.
  vec2 pondRipple(vec2 p) {
    vec2 a = texture2D(pondWaves, p / .47 + pondTime * vec2(.021, .013)).rg - .5, b = texture2D(pondWaves, vec2(p.y, -p.x) / .31 + pondTime * vec2(-.017, .026)).rg - .5;
    vec2 c = a + vec2(-b.y, b.x);
    // Gusts: the breeze ruffles some parts and leaves others smooth.
    c *= .035 + .16 * smoothstep(.35, .75, pondNoise(p * 2.6 - pondTime * vec2(.16, .10)));
    for (int i = 0; i < 4; i++) {
      vec4 ring = pondRings[i];
      vec2 off = p - ring.xy;
      float far = length(off), front = ring.z * .20 - far;
      if (ring.z > 0.0 && ring.z < 3.0 && front > -.03 && front < .16)
        c += off / max(far, .01) * sin(front * 125.0) * ring.w * smoothstep(-.03, .01, front) * exp(-max(front, 0.0) * 15.0 - ring.z * 1.3);
    }
    return c;
  }
  // The net of light that ripples draw on the bed: bright where its cells meet, soft everywhere.
  float pondLines(vec2 p) {
    float t = pondTime * .55;
    p = p * 11.0 + .35 * vec2(sin(p.y * 17.0 + t), sin(p.x * 19.0 - t * .8));
    vec2 cell = floor(p), at = fract(p);
    float near = 9.0, next = 9.0;
    for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
      vec2 side = vec2(float(x), float(y)), own = cell + side;
      float a = pondHash(own) * 6.283, b = pondHash(own + 19.7) * 6.283;
      vec2 off = side + .5 + .36 * vec2(sin(t + a), sin(t * 1.17 + b)) - at;
      float far = dot(off, off);
      if (far < near) { next = near; near = far; } else next = min(next, far);
    }
    float edge = 1.0 - smoothstep(0.0, .42, sqrt(next) - sqrt(near));
    return edge * edge * edge;
  }
  // A koi seen from above: its colour, and how much of it covers this point. at: from its middle, in its own length, head at +.5.
  vec4 pondFish(vec2 at, vec4 look, float seed) {
    float s = .5 - at.x;
    at.y += .085 * (s * s + .06) * sin(look.w - s * 4.2);
    float body = .30 * sqrt(max(s, 0.0)) * pow(max(.86 - s, 0.0), .80), edge = abs(at.y), soft = .012;
    float inside = smoothstep(soft, -soft, edge - body) * step(0.0, s) * smoothstep(.86, .84, s);
    // Its tail fans out and is cut in at the back, so that it ends in two points; thinner and clearer towards them, with rays.
    float along = clamp((s - .78) / .30, 0.0, 1.0), fan = .022 + .150 * along * (1.35 - .35 * along);
    float tail = smoothstep(soft, -soft, edge - fan) * smoothstep(soft, -soft * 2.0, s - .93 - edge * .95) * step(.76, s) * (1.05 - .55 * along) * (.88 + .12 * sin(atan(edge, s - .70) * 60.0));
    vec2 fin = vec2(s - .33, edge - .125); fin = vec2(fin.x * .80 - fin.y * .60, fin.x * .60 + fin.y * .80);
    float side = smoothstep(1.0, .75, length(fin / vec2(.045, .085)));
    vec2 rear = vec2(s - .60, edge - .075); rear = vec2(rear.x * .80 - rear.y * .60, rear.x * .60 + rear.y * .80);
    side = max(side, .8 * smoothstep(1.0, .75, length(rear / vec2(.028, .05))));
    float patches = pondNoise(vec2(s * 5.2 + seed * 7.37, at.y * 6.0 + seed * 3.61)), spots = pondNoise(vec2(s * 9.0 - seed * 5.0, at.y * 11.0 + seed));
    vec3 white = vec3(.86, .80, .70), red = vec3(.80, .15, .02), colour;
    if (look.z < .5) colour = mix(white, red, smoothstep(.44, .52, patches));
    else if (look.z < 1.5) colour = mix(vec3(.86, .34, .03), vec3(.90, .48, .07), patches);
    else if (look.z < 2.5) colour = mix(mix(white, red, smoothstep(.40, .47, patches)), vec3(.03, .03, .035), smoothstep(.54, .60, spots));
    else colour = mix(vec3(.10, .12, .13), vec3(.24, .25, .24), smoothstep(.3, .7, patches));
    colour *= mix(1.0, .50, smoothstep(.35, 1.0, edge / max(body, .001)));                              // it is round
    colour *= 1.0 - .30 * smoothstep(.022, .006, edge) * smoothstep(.25, .32, s) * smoothstep(.66, .58, s);  // the fin on its back
    colour = mix(colour, vec3(.02), .8 * smoothstep(.016, .008, length(vec2(s - .085, edge - .058))));   // eyes
    vec3 web = mix(colour, white, .35) * .85;
    float thin = max(tail, side) * .62;
    return vec4(mix(web, colour, inside), max(inside, thin));
  }`

const albedo = [
  { chunk: 'diffusePS', from: 'void getAlbedo() {', to: `${shared}
void getAlbedo() {` },
  { chunk: 'diffusePS', from: '#ifdef STD_DIFFUSE_VERTEX', to: `
    pondDeep = clamp(vVertexColor.r, 0.0, 1.0);
    vec2 p = vPositionW.xz;
    pondSlope = pondRipple(p);
    // What lies below looks nearer than it is, and swims with the ripples.
    vec3 look = normalize(vPositionW - pondEye);
    vec2 sink = look.xz / -look.y * .72;
    float down = pondDeep * ${deepest.toFixed(2)};
    vec2 bed = p + sink * down + pondSlope * min(down, .12) * 1.3;
    vec3 stones = {STD_DIFFUSE_TEXTURE_DECODE}(texture2D({STD_DIFFUSE_TEXTURE_NAME}, bed / ${tile.toFixed(2)})).rgb;
    float silt = smoothstep(.25, .8, pondNoise(bed * 5.0) * .6 + pondDeep * .55);
    stones = mix(stones, vec3(.085, .080, .040), .30 + .50 * silt);
    vec3 clear = exp(-down * vec3(10.0, 7.6, 11.5));
    float lines = pondLines(bed) * smoothstep(0.0, .12, pondDeep) * exp(-down * 8.0);
    dAlbedo = stones * (1.55 + 1.5 * lines) * mix(.55, 1.0, smoothstep(0.0, .09, pondDeep));
    vec4 fish = vec4(0.0);
    float shade = 0.0;
    for (int i = 0; i < ${koi.length}; i++) {
      vec4 where = pondKoi[i], kind = pondLook[i];
      vec2 at = p + sink * kind.y + pondSlope * .05 - where.xy, under = bed + vec2(${(sun[0] / sun[1]).toFixed(3)}, ${(sun[2] / sun[1]).toFixed(3)}) * (down - kind.y) - where.xy;
      if (min(dot(at, at), dot(under, under)) > kind.x * kind.x * .5) continue;
      mat2 turn = mat2(where.z, -where.w, where.w, where.z);
      vec4 seen = pondFish(turn * at / kind.x, kind, float(i) + 1.0);
      seen.rgb *= 1.35 + .6 * pondLines(p + sink * kind.y);
      seen.rgb = mix(vec3(.034, .046, .020), seen.rgb, exp(-kind.y * 6.5));
      fish = mix(fish, vec4(seen.rgb, 1.0), seen.a);
      vec2 dark = turn * under / kind.x;
      shade = max(shade, smoothstep(.62, .05, length(vec2(dark.x, dark.y * 3.4))));
    }
    dAlbedo *= 1.0 - .42 * shade;
    dAlbedo = mix(vec3(.026, .036, .017), dAlbedo, clear);
    dAlbedo = mix(dAlbedo, fish.rgb, fish.a);
    #ifdef STD_DIFFUSE_VERTEX_NEVER` },
  // What is mirrored goes on top once it is known how much sun arrives here.
  { chunk: 'lightmapPS', from: 'sunArriving = texture2D(gamesShade, {STD_LIGHT_TEXTURE_UV}).r;', to: `sunArriving = texture2D(gamesShade, {STD_LIGHT_TEXTURE_UV}).r;
    {
      vec3 toEye = normalize(pondEye - vPositionW), face = normalize(vec3(-pondSlope.x, 1.0, -pondSlope.y)), ray = reflect(-toEye, face);
      float graze = 1.0 - max(dot(toEye, face), 0.0), mirror = .021 + .979 * graze * graze * graze * graze * graze;
      vec2 up = vPositionW.xz * 1.1 + ray.xz / max(ray.y, .2) * 2.2;
      float cloud = pondNoise(up * 1.1 + pondTime * .012) * .62 + pondNoise(up * 2.7 - pondTime * .017) * .38;
      vec3 above = mix(vec3(.30, .52, .95), vec3(1.25, 1.22, 1.15), smoothstep(.42, .72, cloud));
      // Leaves of the trees that stand round the garden, out of the picture.
      float crown = pondNoise(up * 1.3 + 9.0) * .52 + pondNoise(mat2(.8, .6, -.6, .8) * up * 4.1) * .27 + pondNoise(mat2(.6, -.8, .8, .6) * up * 10.0) * .21;
      above = mix(above, vec3(.030, .060, .018), smoothstep(.40, .66, crown));
      litArgs_emission = above * mirror * 3.4 * smoothstep(0.0, .05, pondDeep + .01);
      // The sun itself, broken into sparks by ripples too small to draw.
      vec2 fine = (texture2D(pondWaves, vPositionW.xz / .083 + pondTime * vec2(.09, -.05)).rg - .5) * .5 + pondSlope * 2.4;
      vec3 spark = reflect(-toEye, normalize(vec3(-fine.x, 1.0, -fine.y)));
      float toSun = max(dot(spark, vec3(${sun.map(v => (v / bright).toFixed(4)).join(', ')})), 0.0);
      litArgs_emission += vec3(1.0, .95, .84) * smoothstep(.9965, .9995, toSun) * 1.5 * sunArriving;
    }` },
] as const

/** Little waves, from a few sines that fit the picture, so that it repeats without a seam. Red and green are how steep the water is. */
function ripples(device: GraphicsDevice) {
  const size = 128, waves = [[2, 3, .9, 0], [-3, 2, .8, 1.7], [5, -2, .45, 4], [4, 5, .4, 2.6], [-7, 3, .25, 5.1], [6, -8, .2, .6], [9, 5, .13, 2.2], [-5, 11, .11, 3.9]]
  const texture = new Texture(device, { name: 'Ripples', width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR })
  const pixels = texture.lock() as Uint8Array
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0
    for (const [a, b, high, turn] of waves) {
      const slope = Math.cos((a * x + b * y) / size * 2 * Math.PI + turn) * high
      dx += slope * a / 6
      dy += slope * b / 6
    }
    const i = 4 * (y * size + x), l = Math.hypot(dx, dy, 3)
    pixels[i] = 127.5 + 127.5 * dx / l
    pixels[i + 1] = 127.5 + 127.5 * dy / l
    pixels[i + 2] = pixels[i + 3] = 255
  }
  texture.unlock()
  return texture
}

/** Makes `water` the pond; `bounds` is where its sheet lies. Call what it gives back for each frame, with the camera's place,
 *  the garden's clock, and `flow`, seconds that never jump. */
export function gardenPond(device: GraphicsDevice, water: StandardMaterial, bounds: BoundingBox) {
  const { center, halfExtents: half } = bounds
  changeShader(device, water, albedo)
  water.setParameter('pondWaves', ripples(device))
  const places = new Float32Array(koi.length * 4), looks = new Float32Array(koi.length * 4), rings = new Float32Array(16)
  const at = (fish: typeof koi[number], time: number) => {
    const [x, y] = koiPlace(fish, time)
    return [center.x + x * half.x, center.z + y * half.z]
  }
  return (eye: Vec3, time: number, flow: number) => {
    koi.forEach((fish, i) => {
      const [x, z] = at(fish, flow), [fromX, fromZ] = at(fish, flow - .15), way = Math.atan2(z - fromZ, x - fromX)
      places.set([x, z, Math.cos(way), Math.sin(way)], i * 4)
      looks.set([fish.long, fish.deep, fish.mark, (flow * 5.2 + 2.6 * Math.sin(flow * .43 + fish.phase)) % (2 * Math.PI)], i * 4)
    })
    // The frog breaks the water round a pad when it leaves it and when it lands there; now and then a koi comes up.
    const now = time % frogRound, way = Math.floor(time / frogRound) % 2, [here, there] = [frog.pads[way], frog.pads[1 - way]]
    const rises = Math.floor(flow / 5.3), riser = at(koi[rises * 5 % koi.length], rises * 5.3)
    rings.set([
      here.x * metres, here.y * metres, now - frogLeaves, .30, there.x * metres, there.y * metres, now - frogLands, .42,
      here.x * metres, here.y * metres, now + frogRound - frogLands, .42, riser[0], riser[1], flow - rises * 5.3, .16,
    ])
    water.setParameter('pondKoi[0]', places)
    water.setParameter('pondLook[0]', looks)
    water.setParameter('pondRings[0]', rings)
    water.setParameter('pondEye', [eye.x, eye.y, eye.z])
    water.setParameter('pondTime', flow % 3600)
  }
}
