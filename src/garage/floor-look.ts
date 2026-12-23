// The concrete floor fills most of a driver's screen, so it gets its own shader. The tile of concrete repeats every
// 2.1 m; over it lie two pictures of the whole floor, painted by art/garage/make_floor.py: what has happened to it (oil,
// dust, rubber and soil) and its cracks. Neither is fine enough to look at up close, so the concrete's own grain breaks
// their edges up, the way a real stain creeps along the pores. The saw-cut joints between the slabs are drawn here.
import {
  ADDRESS_CLAMP_TO_EDGE, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RGBA8, Texture,
} from 'playcanvas'
import { changeShader } from './room-light.ts'
import type { GraphicsDevice, StandardMaterial } from 'playcanvas'

const size = [8.4, 6.4]         // metres, as FLOOR in make_floor.py
const slab = 2.1                // a joint every so many metres, from the middle of the floor

const helpers = `
  uniform sampler2D floorWear;
  uniform sampler2D floorCracks;
  float floorOil = 0.0, floorDust = 0.0, floorGroove = 0.0;
  vec2 floorTilt = vec2(0.0);
  void wearFloor() {
    vec2 at = vPositionW.xz;
    vec2 whole = vec2(at.x / ${size[0].toFixed(1)} + .5, .5 + at.y / ${size[1].toFixed(1)});
    // The concrete's grain, from two sizes of the same picture: which pores a stain has crept into.
    float grain = dot(dAlbedo, vec3(.33)) * 3.6 - .92;
    vec3 close = texture2D(texture_diffuseMap, vUv0 * 4.37 + .31).rgb;
    float fine = dot(close, vec3(.33)) * 3.6 - .92;
    dAlbedo *= vec3(1.045, 1.0, .945) * (1.0 + .55 * fine);
    float broken = clamp(grain * .6 + fine * .6, -.5, .5);
    vec3 wear = texture2D(floorWear, whole).rgb;

    // Rubber and soil sit on the high spots, dust in the low ones, and oil soaks into everything.
    float rubber = smoothstep(.10, .85, wear.b * (1.0 + broken * .9) + broken * .18 * step(.04, wear.b));
    dAlbedo = mix(dAlbedo, dAlbedo * vec3(.36, .335, .30) + vec3(.004, .003, .002), rubber * .85);
    floorDust = smoothstep(.12, 1.0, wear.g + (broken - .05) * .42);
    dAlbedo = mix(dAlbedo, vec3(.42, .405, .365) * (1.0 + .35 * fine), floorDust * .52);
    floorOil = smoothstep(.10, .92, wear.r - broken * .30 * smoothstep(.02, .25, wear.r));
    dAlbedo *= mix(vec3(1.0), vec3(.135, .118, .098), floorOil);

    // Saw-cut joints: 5 mm wide, chipped along the edge, packed with dirt, and dusty to either side.
    vec2 cell = abs(fract(at / ${slab.toFixed(1)} + .5) - .5) * ${slab.toFixed(1)};
    float pixel = max(fwidth(at.x), fwidth(at.y));
    float chip = .0021 + .0016 * smoothstep(.05, .5, grain + .5 * fine);
    vec2 cut = 1.0 - smoothstep(vec2(chip - pixel * .5), vec2(chip + pixel * .8 + .0009), cell);
    float groove = max(cut.x, cut.y);
    float beside = exp(-min(cell.x, cell.y) / .010);
    dAlbedo *= 1.0 - .26 * beside * (.7 + broken);
    vec2 side = sign(fract(at / ${slab.toFixed(1)} + .5) - .5);

    // Cracks: the picture holds the distance to them, which stays sharp when enlarged.
    vec2 crack = texture2D(floorCracks, whole + vec2(grain, fine) * .00030).rg;
    float away = abs(crack.r - .5) * .08 + max(0.0, broken) * .0007;
    float wide = crack.g * .0011;
    float split = (1.0 - smoothstep(wide * .4, wide + pixel * .9, away)) * smoothstep(.06, .25, crack.g);
    dAlbedo *= 1.0 - .20 * crack.g * exp(-away / .006);
    floorGroove = max(groove, split * .92);
    dAlbedo = mix(dAlbedo, vec3(.020, .018, .015), floorGroove * .86);
    // Rounded shoulders on either side of a cut catch the light.
    vec2 lip = exp(-abs(cell - .0042) / .0018) * (1.0 - cut);
    floorTilt = -side * lip * .55;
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
    to: 'dGlossiness = clamp(mix(mix(dGlossiness, .08, floorDust * .8), .62, floorOil * .75) * (1.0 - .8 * floorGroove), .001, 1.0);' },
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

/** Call once the floor's material has its concrete and its lightmap. */
export function floorLook(device: GraphicsDevice, material: StandardMaterial, wear: ImageBitmap, cracks: ImageBitmap) {
  changeShader(device, material, floorLines)
  material.setParameter('floorWear', picture(device, 'Garage floor wear', wear, true))
  material.setParameter('floorCracks', picture(device, 'Garage floor cracks', cracks, false))
  if (material.diffuseMap) material.diffuseMap.anisotropy = 8
}
