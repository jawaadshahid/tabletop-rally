// The concrete floor fills most of a driver's screen, so it gets its own shader. The tile of concrete repeats every
// 2.1 m; over it lie two pictures of the whole floor, painted by art/garage/make_floor.py: what has happened to it (oil,
// dust, rubber and soil) and its cracks. Neither is fine enough to look at up close, so a fine grain breaks their
// edges up, the way a real stain creeps along the pores. The saw-cut joints between the slabs are drawn here.
import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RG8, PIXELFORMAT_RGBA8, Texture,
} from 'playcanvas'
import { changeShader } from './room-light.ts'
import type { GraphicsDevice, StandardMaterial } from 'playcanvas'

const size = [8.4, 6.4]         // metres, as FLOOR in make_floor.py
const slab = 2.1                // a joint every so many metres, from the middle of the floor

const helpers = `
  uniform sampler2D floorWear;
  uniform sampler2D floorCracks;
  uniform sampler2D floorGrain;
  float floorOil = 0.0, floorDust = 0.0, floorGroove = 0.0;
  vec2 floorTilt = vec2(0.0);
  void wearFloor() {
    vec2 at = vPositionW.xz;
    vec2 whole = vec2(at.x / ${size[0].toFixed(1)} + .5, .5 + at.y / ${size[1].toFixed(1)});
    // The concrete's grain at two sizes: which pores a stain has crept into. Turned, so they never line up.
    float grain = texture2D(floorGrain, at / .61).r - .5;
    float fine = texture2D(floorGrain, mat2(.8, .6, -.6, .8) * at / .149).r - .5;
    // And the sand itself: grains half a millimetre wide, dark and pale, more of it showing where the skin has worn.
    float sand = texture2D(floorGrain, mat2(.6, .8, -.8, .6) * at / .27).g - .5;
    dAlbedo *= vec3(1.045, 1.0, .945) * (1.0 + .13 * fine + .035 * grain + sand * (.42 + .5 * grain));
    float broken = clamp(grain * .9 + fine * .7, -.6, .6);
    vec3 wear = texture2D(floorWear, whole).rgb;

    // Rubber and soil sit on the high spots, dust in the low ones, and oil soaks into everything.
    float rubber = smoothstep(.22, .74, wear.b + broken * .62 * smoothstep(.02, .30, wear.b));
    vec3 soil = dAlbedo * vec3(.47, .395, .31) * (1.0 + 1.1 * fine + .7 * grain);
    // Trodden earth is thin in places and lies in crumbs, each with a dark side.
    float crumb = texture2D(floorGrain, at / .052 + .37).r - .5, lit = texture2D(floorGrain, at / .052 + .37 + vec2(.004, .010)).r - .5;
    soil *= 1.0 + 1.5 * (crumb - lit) + .5 * crumb;
    dAlbedo = mix(dAlbedo, soil, rubber * (.62 + .5 * broken));
    floorDust = smoothstep(.16, .95, wear.g + (broken - .05) * .55);
    dAlbedo = mix(dAlbedo, vec3(.42, .405, .365) * (1.0 + .35 * fine), floorDust * .52 * (1.0 - .85 * smoothstep(.2, .7, wear.r)));
    floorOil = smoothstep(.12, .90, wear.r - broken * .30 * smoothstep(.02, .30, wear.r));
    dAlbedo *= mix(vec3(1.0), vec3(.135, .110, .083) * (1.0 + .7 * fine), floorOil);

    // Saw-cut joints: straight, 3.5 mm wide, clean cut. Dust and grit fill them to a
    // different depth along the way; the wall towards the light is in shade.
    vec2 off = (fract(at / ${slab.toFixed(1)} + .5) - .5) * ${slab.toFixed(1)};
    vec2 cell = abs(off);
    float pixel = max(fwidth(at.x), fwidth(at.y));
    // The noise is turned against the joints, or its repeats would show as evenly spaced chips.
    vec2 aslant = vec2(.83 * at.x + .56 * at.y, .83 * at.y - .56 * at.x);
    float filling = texture2D(floorGrain, aslant / 3.7 + .61).r - .5;
    float reach = .0018 + .0008 * filling;
    vec2 cut = 1.0 - smoothstep(vec2(reach - pixel * .6), vec2(reach + pixel * .6), cell);
    float groove = max(cut.x, cut.y);
    float across = cut.y > cut.x ? off.y : -off.x * .6;
    vec3 grit = mix(vec3(.034, .030, .025), vec3(.088, .079, .064), smoothstep(-.30, .34, filling + fine * .25));
    grit *= mix(.38, 1.0, smoothstep(-.0022, .0012, across)) * (1.0 + .4 * fine);
    float beside = exp(-min(cell.x, cell.y) / .008);
    dAlbedo *= 1.0 - .17 * beside * (.7 + broken);
    // Dirt creeps out of a joint, as far as the broom does not reach.
    dAlbedo *= 1.0 - vec3(.13, .15, .18) * exp(-min(cell.x, cell.y) / .05) * clamp(.55 + 1.6 * broken + 1.4 * filling, 0.0, 1.3);
    vec2 side = sign(off);

    // Cracks: the picture holds the distance to them, which stays sharp when enlarged.
    vec2 crack = texture2D(floorCracks, whole + vec2(grain, fine) * .00030).rg;
    float away = abs(crack.r - .5) * .08 + max(0.0, broken) * .0007;
    float wide = crack.g * .0011;
    float split = (1.0 - smoothstep(wide * .4, wide + pixel * .9, away)) * smoothstep(.06, .25, crack.g);
    dAlbedo *= 1.0 - .20 * crack.g * exp(-away / .006);
    floorGroove = max(groove, split * .92);
    dAlbedo = mix(mix(dAlbedo, vec3(.020, .018, .015), split * .80), grit, groove * .95);
    // Rounded shoulders on either side of a cut: the far one catches the light, the near one turns from it.
    vec2 lip = exp(-abs(cell - reach - .0012) / .0015) * (1.0 - cut);
    floorTilt = -side * lip * .60;
  }
`

/** The engine's lines this replaces. test/garage.test.mjs checks they are still there. */
export const floorLines = [
  { chunk: 'diffusePS', from: 'void getAlbedo() {', to: helpers + 'void getAlbedo() {' },
  { chunk: 'diffusePS', from: '#ifdef STD_DIFFUSE_VERTEX', to: 'wearFloor();\n\t#ifdef STD_DIFFUSE_VERTEX' },
  { chunk: 'normalMapPS', from: 'dNormalW = normalize(dTBN * normalMap);',
    to: `normalMap.xy *= 1.0 - .75 * floorOil;
	dNormalW = normalize(dTBN * normalMap + vec3(floorTilt.x, 0.0, floorTilt.y));` },
  // Oil shines a little, dust not at all.
  { chunk: 'glossPS', from: 'dGlossiness += 0.0000001;',
    to: 'dGlossiness = clamp(mix(mix(dGlossiness, .08, floorDust * .8), .50, floorOil * .75) * (1.0 - .8 * floorGroove), .001, 1.0);' },
] as const

function picture(device: GraphicsDevice, name: string, source: ImageBitmap, mipmaps: boolean) {
  const texture = new Texture(device, {
    name, width: source.width, height: source.height, format: PIXELFORMAT_RGBA8, mipmaps,
    minFilter: mipmaps ? FILTER_LINEAR_MIPMAP_LINEAR : FILTER_LINEAR, magFilter: FILTER_LINEAR,
    addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
  })
  texture.setSource(source)
  return texture
}

/** Red: cloudy noise at every size from half the picture down to a pixel. Green: grains of sand, each a pixel or two
 * wide, dark ones and pale ones. Both are the same at each edge, so they can repeat. */
function grainPicture(device: GraphicsDevice) {
  const size = 512, sum = new Float32Array(size * size)
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let cells = 4, strength = 1; cells <= 256; cells *= 2, strength *= .78) {
    const lattice = Float32Array.from({ length: cells * cells }, random)
    for (let y = 0; y < size; y++) {
      const v = y / size * cells, row = Math.floor(v), dy = v - row, sy = dy * dy * (3 - 2 * dy)
      for (let x = 0; x < size; x++) {
        const u = x / size * cells, column = Math.floor(u), dx = u - column, sx = dx * dx * (3 - 2 * dx)
        const a = lattice[row * cells + column], b = lattice[row * cells + (column + 1) % cells]
        const below = (row + 1) % cells * cells, c = lattice[below + column], d = lattice[below + (column + 1) % cells]
        sum[y * size + x] += strength * (a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy - .5)
      }
    }
  }
  const spread = Math.sqrt(sum.reduce((total, value) => total + value * value, 0) / sum.length) * 5
  const sand = Float32Array.from({ length: size * size }, () => (random() - .5) * .34)
  for (let i = 0; i < 9000; i++) {
    const x = Math.floor(random() * size), y = Math.floor(random() * size)
    const tone = (random() < .6 ? -1 : .8) * (.12 + .38 * random() ** 2), wide = random() < .3 ? 2 : 1, tall = random() < .3 ? 2 : 1
    for (let dy = 0; dy < tall; dy++) for (let dx = 0; dx < wide; dx++) sand[(y + dy) % size * size + (x + dx) % size] += tone
  }
  const texture = new Texture(device, {
    name: 'Garage floor grain', width: size, height: size, format: PIXELFORMAT_RG8, mipmaps: true, anisotropy: 4,
    minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT,
    levels: [Uint8Array.from({ length: size * size * 2 }, (_, i) => Math.max(0, Math.min(255, 127.5 + 255 * (i % 2 ? sand[i >> 1] : sum[i >> 1] / spread))))],
  })
  return texture
}

/** Call once the floor's material has its concrete and its lightmap. */
export function floorLook(device: GraphicsDevice, material: StandardMaterial, wear: ImageBitmap, cracks: ImageBitmap) {
  changeShader(device, material, floorLines)
  material.setParameter('floorWear', picture(device, 'Garage floor wear', wear, true))
  material.setParameter('floorCracks', picture(device, 'Garage floor cracks', cracks, false))
  material.setParameter('floorGrain', grainPicture(device))
  if (material.diffuseMap) material.diffuseMap.anisotropy = 8
}
