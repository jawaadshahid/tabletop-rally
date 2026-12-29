// How the sand lies, finer than its model or the baked light can say: dry sand is trodden into soft craters, damp sand is ridged by the
// tide in patches, and where cars drive it is smooth. Two pictures that repeat say how trodden and ridged sand leans and how high it
// stands (art/beach/make_textures.py), and a third, over the whole beach, says how much of each there is at a spot (zones() in
// art/beach/beach_models.py: red how damp, green how ridged, blue how trodden). The live sun then lights every dent.
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RGBA8, Texture } from 'playcanvas'
import type { GraphicsDevice, StandardMaterial } from 'playcanvas'
import { changeShader } from '../garage/room-light.ts'

/** As LEAN and TILE in make_textures.py: what a full red or green means, and how many metres a picture covers. */
const lean = 1.25, churnTile = 1.5, rippleTile = 1.2
/** The beach on the plan, in metres: as WIDE and DEEP in art/beach/beach_plan.py. */
const wide = 9.6, deep = 7.2
const f = (v: number) => v.toFixed(5)

const sandLines = [
  { chunk: 'diffusePS', from: 'void getAlbedo() {', to: /* glsl */`
    uniform sampler2D sandZones;
    uniform sampler2D sandChurn;
    uniform sampler2D sandRipple;
    vec2 sandLean = vec2(0.0);
    float sandTone = 1.0;
    float sandDamp = 0.0;
    void sandLies() {
      vec2 at = vPositionW.xz;
      vec3 zone = texture2D(sandZones, at * vec2(${f(1 / wide)}, ${f(1 / deep)}) + .5).rgb;
      vec3 trod = texture2D(sandChurn, at * ${f(1 / churnTile)}).rgb;
      // The ridges wander: the picture is pulled about a little so that no two patches of them are the same.
      vec3 ridge = texture2D(sandRipple, (at + .05 * sin(at.yx * 1.7 + vec2(0.0, 1.3))) * ${f(1 / rippleTile)}).rgb;
      sandLean = ((trod.rg - .5) * zone.b * .95 + (ridge.rg - .5) * zone.g * 1.5) * ${f(2 * lean)};
      // Hollows are darker: less sky reaches into them, and the damp and the dark grains gather there.
      sandTone = .90 + .10 * zone.r + (trod.b - .56) * .7 * zone.b + (ridge.b - .5) * .5 * zone.g;
      sandLean /= 1.0 + 1.4 * length(sandLean);           // no slope of loose sand is steeper than it will stand
      sandDamp = zone.r;
    }
    void getAlbedo() {
      sandLies();` },
  { chunk: 'diffusePS', from: 'dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});', to: 'dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL}) * sandTone * mix(vec3(1.0), vec3(1.13, 1.02, .86), clamp(1.6 * length(sandLean) * (1.0 - .7 * sandDamp), 0.0, 1.0));' },
  { chunk: 'normalMapPS', from: 'void getNormal() {', to: /* glsl */`
    void sandGrain();
    void getNormal() {
      sandGrain();
      dNormalW = normalize(dNormalW + vec3(sandLean.x, 0.0, sandLean.y));
    }
    void sandGrain() {` },
] as const

/** Lays them on the sand's material. */
export function beachSand(device: GraphicsDevice, sand: StandardMaterial, zones: ImageBitmap, churn: ImageBitmap, ripple: ImageBitmap) {
  const pictureOf = (name: string, picture: ImageBitmap, repeats: boolean) => {
    const address = repeats ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE
    const texture = new Texture(device, { name, width: picture.width, height: picture.height, format: PIXELFORMAT_RGBA8, mipmaps: repeats,
      minFilter: repeats ? FILTER_LINEAR_MIPMAP_LINEAR : FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: address, addressV: address, anisotropy: repeats ? 8 : 1 })
    texture.setSource(picture)
    return texture
  }
  changeShader(device, sand, sandLines)
  sand.setParameter('sandZones', pictureOf('Beach zones', zones, false))
  sand.setParameter('sandChurn', pictureOf('Beach trodden sand', churn, true))
  sand.setParameter('sandRipple', pictureOf('Beach ridged sand', ripple, true))
  sand.update()
}
