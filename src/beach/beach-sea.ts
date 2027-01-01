// The sea: one flat sheet over the sand, whose colour and how much of the sand shows through it are worked out for each point from
// the beach's clock alone, so everyone in a room sees the same wave, and it is where hazards.ts says it is. A wave rears off the
// shore, breaks, runs up the sand in tongues with foam at its edge, hangs, and drains back, leaving lines of froth and sand that
// shines until it dries. Where the water stands deep enough the sun draws its net on the bed. The sheet comes from sea() in
// art/beach/beach_models.py, where the brightness of a corner says how far below the water the sand lies there (depth() there).
// The still water of the rock pools, the moat and the dug hole is a second, simpler sheet.
import { BLEND_NORMAL, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RGBA8, Texture } from 'playcanvas'
import type { GraphicsDevice, StandardMaterial, Vec3 } from 'playcanvas'
import { changeShader } from '../garage/room-light.ts'
import { beach } from './beach-course.ts'
import { beachCycle, waveAt, waveDrains, waveEvery, waveHangs, waveRuns } from './hazards.ts'

const { track, hazards: { sea } } = beach, metres = 1 / track.unitsPerMetre
const sun = track.toSun as number[], bright = Math.hypot(...sun), toSun = sun.map(v => (v / bright).toFixed(4)).join(', ')
/** How far below the water the sand lies where a corner of the sheet is white, in metres: as SEA_DEEP in beach_models.py. */
const deepest = .16
const f = (v: number, digits = 5) => v.toFixed(digits)

/** The froth on the sea. It needs `seaNoise` and `seaTime`. */
export const frothShader = /* glsl */`  // Froth is torn, not punched: ridges of noise that has itself been pulled about by noise, thick where much is 1, drawn out into
  // threads and then specks as it goes. Three sizes of it, from a hand across to a fingertip.
  float seaRidge(vec2 p) { return 1.0 - abs(2.0 * seaNoise(p) - 1.0); }
  float seaFroth(vec2 p, float much) {
    vec2 pull = vec2(seaNoise(p * 9.0 + seaTime * .22), seaNoise(p * 9.0 + 17.0 - seaTime * .19)) - .5;
    vec2 q = p + pull * .075;
    q += (vec2(seaNoise(q * 31.0 - seaTime * .3), seaNoise(q * 31.0 + 9.0)) - .5) * .022;
    float a = seaRidge(q * 13.0), b = seaRidge(q * 29.0 + 4.0 + seaTime * .13), c = seaRidge(q * 67.0 - seaTime * .21);
    float net = a * a * .46 + b * b * .34 + c * .20;
    float least = mix(.92, .06, pow(much, .62));
    return smoothstep(least, least + .20 + .10 * much, net);
  }
`

/** What works the sea out for one point of its sheet: `seaLook`, and what it needs. */
export const seaShader = /* glsl */`
  uniform sampler2D seaRipples;
  uniform sampler2D seaCaustics;
  uniform vec3 seaEye;
  uniform float seaTime;      // seconds that never jump
  uniform vec4 seaWave;       // how far up its edge is (0 to 1), how far this one reaches, which of the three it is, seconds into it
  uniform vec4 seaBefore;     // the wave before: how far it reached, which it was
  #define SEA_LOW ${f(sea.low * metres)}
  #define SEA_RUN ${f((sea.high - sea.low) * metres)}
  #define RUNS ${f(waveRuns, 2)}
  #define HANGS ${f(waveHangs, 2)}
  #define DRAINS ${f(waveDrains, 2)}
  #define EVERY ${f(waveEvery, 2)}
  float seaHash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  vec2 seaHash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float seaNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(seaHash(i), seaHash(i + vec2(1.0, 0.0)), f.x), mix(seaHash(i + vec2(0.0, 1.0)), seaHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float seaCloud(vec2 p) { return seaNoise(p) * .5 + seaNoise(p * 2.03 + 11.0) * .3 + seaNoise(p * 4.1 + 5.0) * .2; }
  // Froth: bubbles' walls. 1 on the strands between its cells and falling away into the holes; the cells drift and change shape.
  float seaLace(vec2 p, float busy) {
    vec2 cell = floor(p), at = fract(p);
    float near = 9.0, next = 9.0;
    for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
      vec2 side = vec2(float(x), float(y)), own = cell + side, r = seaHash2(own);
      vec2 off = side + .5 + .40 * sin(seaTime * (.4 + .8 * r.y) * busy + 6.283 * r) - at;
      float far = dot(off, off);
      if (far < near) { next = near; near = far; } else next = min(next, far);
    }
    return 1.0 - clamp((sqrt(next) - sqrt(near)) / .55, 0.0, 1.0);
  }
${frothShader}  // The edge of a wave is in rounded tongues with points between them, as tongues() in hazards.ts: x in metres.
  float seaTongue(float x, float turn) {
    float u = x * ${f(track.unitsPerMetre, 1)};
    vec2 swing = sin(vec2(u * .00524 + turn * 2.4, u * .01153 + turn * 4.1 + 1.3)), arcs = sqrt(swing * swing + .05) - .667;
    return .11 * arcs.x + .06 * arcs.y + .018 * sin(u * .031 + turn * 1.7 + 2.2);
  }
  // How long ago the draining water left this spot bare: top is how far that wave came here, clock the seconds since it set out.
  float seaBare(float y, float top, float clock) {
    float q = clamp((y - SEA_LOW) / min(top - SEA_LOW, -.001), 0.0, 1.0);
    return clock - RUNS - HANGS - (.5 - sin(asin(2.0 * q - 1.0) / 3.0)) * DRAINS;
  }
  // What the sheet shows here.
  vec3 seaColour;
  float seaCover;             // how much of the sand it hides
  vec3 seaGlow;               // light of its own: what it mirrors
  vec2 seaSlope;
  void seaLook(vec2 p, float depth) {
    float up = seaWave.x, reach = seaWave.y, turn = seaWave.z, t = seaWave.w;
    float top = SEA_LOW + SEA_RUN * (reach + seaTongue(p.x, turn)), topWas = SEA_LOW + SEA_RUN * (seaBefore.x + seaTongue(p.x, seaBefore.y));
    // With the sea drawn back its edge still laps a little.
    float lap = (.014 * sin(seaTime * 1.9 + p.x * 3.1) + .009 * sin(seaTime * 2.7 - p.x * 7.3) + .012 * seaNoise(vec2(p.x * 6.0, seaTime * .7))) * (1.0 - up);
    // Close to, the edge is ragged: every grain and ridge holds it back a little.
    float edge = SEA_LOW + (top - SEA_LOW) * up + lap + .014 * (seaNoise(vec2(p.x * 21.0, turn * 5.0 + up * 1.5)) - .5) + .006 * (seaNoise(vec2(p.x * 63.0, turn * 3.0 + up * 3.0)) - .5);
    float behind = p.y - edge;                                   // metres behind the water's edge: under water if more than 0
    float under = smoothstep(0.0, .005, behind);
    float running = t < RUNS ? 1.0 : 0.0, since = max(0.0, t - RUNS);      // on its way up; seconds since it was right up
    float film = clamp(behind * .09, 0.0, .013);                 // the sheet that runs up the sand is thin
    float deep = depth * ${f(deepest, 2)} + film;

    // ---- The next wave, out in the shallows: it rears, breaks and comes in, and meets the sand as this one's time is up.
    float coming = clamp((t - (EVERY - 2.7)) / 2.7, 0.0, 1.0), broke = smoothstep(.28, .62, coming);
    float crest = SEA_LOW + (1.0 - coming) * .78 + .05 * sin(p.x * 2.1 + turn * 2.0) + .022 * sin(p.x * 5.7 + turn);
    float past = p.y - crest, alive = step(.001, coming);       // behind the breaker if more than 0
    float swell = alive * exp(-pow((past + .03) / .055, 2.0));  // its face, where the water stands thicker
    deep += swell * .02;

    // ---- Little waves all over, steeper where it is deep.
    vec2 a = texture2D(seaRipples, p / .41 + seaTime * vec2(.013, -.031)).rg - .5, b = texture2D(seaRipples, vec2(p.y, -p.x) / .23 + seaTime * vec2(-.024, -.019)).rg - .5;
    seaSlope = (a + vec2(-b.y, b.x)) * (.04 + .5 * smoothstep(0.0, .09, deep)) * under;
    float facing = 1.0 + dot(seaSlope, vec2(${f(sun[0] / bright, 3)}, ${f(sun[2] / bright, 3)})) * 1.6;

    // ---- The water itself: thin, it only darkens the sand; deeper, it turns to green and then hides the bed.
    float thick = 1.0 - exp(-deep * 21.0);
    // The net of light the sun draws on the bed, where there is water enough to bend it.
    vec2 q = p + seaSlope * .06;
    float net = min(texture2D(seaCaustics, q / .26 + seaTime * vec2(.021, -.014)).r, texture2D(seaCaustics, vec2(q.y, -q.x) / .33 - seaTime * vec2(.016, .019)).r) * 2.0;
    net = smoothstep(.5, 1.8, net) * smoothstep(.006, .03, deep) * exp(-deep * 11.0);
    // Wet sand is the same sand, darker and richer: the sheet only takes light away from what lies under it.
    vec3 soaked = vec3(.098, .066, .034);
    vec3 water = mix(vec3(.066, .094, .082), vec3(.045, .27, .29), smoothstep(.006, .075, deep)) * facing * (1.0 + 2.2 * net) * (1.0 - .22 * swell);
    // Churned up as it runs, the sheet is milky with sand and air.
    float milky = under * running * exp(-behind / .5) * .16;
    water = mix(water, vec3(.56, .54, .46), milky);
    float cover = under * max(thick, .47 + milky * 1.6);

    // ---- Sand the water has left: dark, and for a moment it shines; then it dries, from the top down.
    // Two waves have wetted it: the one before, and this. The sand draws the water up past where each turned, so neither ends in a line.
    float rills = seaNoise(vec2(p.x * 6.0 + 1.5 * seaNoise(p * 3.0), p.y * 3.5)) * .55 + seaNoise(vec2(p.x * 34.0 + 2.5 * seaNoise(p * 9.0), p.y * 11.0)) * .2 + seaNoise(p * 17.0) * .25;       // it runs off in little channels, and those dry last
    float soaks = .05 * (seaNoise(p * 7.0) - .5) + .02 * (seaNoise(p * 23.0) - .5), wet = 0.0, fresh = 0.0;
    for (int k = 0; k < 2; k++) {
      float turned = k == 0 ? topWas : top, tau = seaBare(max(p.y, turned + .001), turned, k == 0 ? t + EVERY : t);
      if (k == 1 && t < RUNS + HANGS) break;
      float reaches = smoothstep(-.05, .075, p.y - turned + soaks), dries = tau + 5.0 * (rills - .5);
      wet = max(wet, reaches * (1.0 - smoothstep(.5, 9.5, dries)));
      fresh = max(fresh, reaches * reaches * (1.0 - smoothstep(0.0, 3.2, tau + 1.6 * (rills - .5))));
    }
    wet = max(wet * (1.0 - under), exp(min(behind, 0.0) / .006) * (1.0 - under));          // and the sand draws it a finger's width further
    fresh *= 1.0 - under;
    vec3 col = soaked;
    float alpha = wet * .30 + fresh * .28;
    col = mix(col, water, cover / max(.001, cover + alpha * (1.0 - cover)));
    alpha = cover + alpha * (1.0 - cover);

    // ---- Froth. How much there is at a spot, and then the holes in it: thick, it covers; thin, only strands and specks are left.
    float much = 0.0;
    // The edge of a wave on its way up is a rim of it, and the sheet behind is streaked with what the breaker made.
    much = max(much, under * running * (1.25 * exp(-behind / .016) + .80 * exp(-behind / (.06 + .50 * up)) * (1.0 - .30 * t / RUNS)));
    // Hanging and draining, it thins and is drawn out down the beach.
    much = max(much, under * (1.0 - running) * (.70 * exp(-behind / (.10 + .45 * up)) + .5 * exp(-behind / .02)) * exp(-since / 1.25));
    // Where the breaker has been, the water is white, and that drifts and bursts for some seconds after.
    float wake = alive * step(0.0, past) * broke * exp(-past / (.05 + .30 * broke));
    float rolled = alive * broke * 1.3 * exp(-pow(past / (.012 + .02 * broke), 2.0));
    much = max(much, max(wake * .9, rolled));
    // Even at rest its edge keeps a broken thread of it.
    much = max(much, under * .85 * exp(-behind / .012) * smoothstep(.35, .6, seaNoise(vec2(p.x * 9.0, seaTime * .25))));
    much = max(much, smoothstep(-.02, .05, p.y - SEA_LOW) * exp(-max(p.y - SEA_LOW, 0.0) / .42) * .62 * exp(-t / 2.3) * under);
    // It is carried along with the water, and pulled out longer as that drains; and there are whole patches with none.
    float drawn = 1.0 + 1.5 * (1.0 - running) * clamp(since / DRAINS, 0.0, 1.0);
    vec2 carried = vec2(p.x, (p.y - edge * .85) / drawn);
    much *= .50 + 1.0 * seaCloud(carried * vec2(4.0, 6.0) + turn * 3.0);
    // No two holes in it are the same shape: the sheet is pulled about as it goes, more along the beach than up it.
    carried += vec2(.016, .009) * (texture2D(seaRipples, carried / .19 + turn).rg - .5) + vec2(.006, .004) * (texture2D(seaRipples, carried.yx / .061).rg - .5);
    much = clamp(much, 0.0, 1.0);
    float bubbles = seaNoise(p * 420.0) * .5 + seaNoise(p * 190.0) * .5;
    float froth = seaFroth(carried, much) * smoothstep(.02, .16, much);
    // Close behind the front it is all bubbles: grey-white, with a grain.
    froth *= .74 + .26 * smoothstep(.25, .8, much) + .16 * (bubbles - .5);
    // The last of a wave leaves a broken thread of bubbles and grit where it turned.
    float thread = smoothstep(.62, .8, seaNoise(p * vec2(34.0, 21.0)) + .15 * bubbles);
    froth = max(froth, exp(-abs(p.y - top - .004) / .0035) * (1.0 - running) * exp(-since * .6) * thread * (1.0 - under) * .55);
    froth = clamp(froth, 0.0, 1.0);
    // The front of the wave has a thickness: it is round, lit on the side the sun is on, and throws a little shadow ahead of it.
    float lip = under * running * exp(-pow((behind - .010) / .009, 2.0)), ahead = running * (1.0 - under) * exp(behind / .014) * smoothstep(0.0, .25, t);
    col = mix(col, vec3(.80, .84, .83) * (.86 + .22 * bubbles) * (1.0 + .16 * lip) * (1.0 - .20 * running * exp(-max(behind, 0.0) / .004)), froth);
    alpha = max(alpha, froth * .96);
    col = mix(col, vec3(.05, .042, .03), ahead * .8 * (1.0 - alpha));
    alpha = max(alpha, ahead * .42);
    // The face of the breaker is in its own shadow.
    col *= 1.0 - .30 * alive * exp(-pow((past + .022) / .02, 2.0)) * (1.0 - froth);

    seaColour = col;
    seaCover = alpha;

    // ---- What it mirrors: the sky, more at a glancing look, and the sun itself, broken into sparks by ripples too small to draw.
    float shine = max(under * 1.15, fresh * 1.25 + wet * .3) * (1.0 - froth);
    vec3 toEye = normalize(seaEye - vPositionW), face = normalize(vec3(-seaSlope.x, 1.0, -seaSlope.y)), ray = reflect(-toEye, face);
    float graze = 1.0 - max(dot(toEye, face), 0.0), mirror = .045 + .955 * graze * graze * graze * graze * graze;
    vec2 high = p * .9 + ray.xz / max(ray.y, .2) * 2.0;
    float cloud = seaNoise(high * 1.2 + seaTime * .01) * .6 + seaNoise(high * 2.9 - seaTime * .014) * .4;
    vec3 sky = mix(vec3(.36, .47, .62), vec3(1.5, 1.44, 1.32), smoothstep(.5, .85, cloud));
    vec2 tiny = (texture2D(seaRipples, p / .071 + seaTime * vec2(.07, -.11)).rg - .5) * (.22 + .5 * under) + seaSlope * 2.2;
    vec3 spark = reflect(-toEye, normalize(vec3(-tiny.x, 1.0, -tiny.y)));
    float glint = smoothstep(.9955, .9995, max(dot(spark, vec3(${toSun})), 0.0));
    seaGlow = (sky * mirror * 3.0 + vec3(1.0, .96, .86) * glint * 1.6) * shine;
  }`

const sheet = [
  // The engine works out how see-through a thing is before its colour: so all of it is worked out there.
  { chunk: 'opacityPS', from: 'void getOpacity() {', to: `${seaShader}
void getOpacity() {` },
  { chunk: 'opacityPS', from: 'dAlpha = material_opacity;', to: `seaLook(vPositionW.xz, clamp((vVertexColor.r - .12) / .88, 0.0, 1.0));
    dAlpha = clamp(seaCover + dot(seaGlow, vec3(.2)), 0.0, 1.0);` },
  { chunk: 'diffusePS', from: '#ifdef STD_DIFFUSE_VERTEX', to: `
    dAlbedo = seaColour;
    #ifdef STD_DIFFUSE_VERTEX_NEVER` },
  { chunk: 'lightmapPS', from: 'sunArriving = texture2D(gamesShade, {STD_LIGHT_TEXTURE_UV}).r;', to: `sunArriving = texture2D(gamesShade, {STD_LIGHT_TEXTURE_UV}).r;
    litArgs_emission = seaGlow * (.25 + .75 * sunArriving);` },
] as const

/** How deep still water stands where a corner of its sheet is white, in metres: as POOL_DEEP in beach_models.py. */
const poolDeepest = .1

/** Still water: in the pools among the rocks, the moat and the hole. Its corners say how deep it is. It is clear: what lies under it
 *  shows, a little darker and greener the deeper it is, with a dark line where it meets the rock and the sun's net on the bed. */
const still = [
  { chunk: 'opacityPS', from: 'void getOpacity() {', to: `
  uniform sampler2D seaRipples;
  uniform sampler2D seaCaustics;
  uniform vec3 seaEye;
  uniform float seaTime;
  float poolDeep;
  float poolEdge;
  vec2 poolSlope;
  float poolNetHere;
void getOpacity() {` },
  { chunk: 'opacityPS', from: 'dAlpha = material_opacity;', to: `
    poolDeep = clamp((vVertexColor.r - .12) / .88, 0.0, 1.0) * ${f(poolDeepest, 2)};
    vec2 p = vPositionW.xz;
    vec2 a = texture2D(seaRipples, p / .29 + seaTime * vec2(.011, .007)).rg - .5, b = texture2D(seaRipples, vec2(p.y, -p.x) / .17 + seaTime * vec2(-.009, .013)).rg - .5;
    poolSlope = (a + vec2(-b.y, b.x)) * .06;
    vec2 q = p + poolSlope * .05 + .004 * sin(p.yx * 41.0 + seaTime * .5);
    // The sun's light on the bed: two sets of ripples cross, and it is bright only where both gather it.
    float gathered = min(texture2D(seaCaustics, q / .21 + seaTime * vec2(.013, -.008)).r, texture2D(seaCaustics, vec2(q.y, -q.x) / .27 - seaTime * vec2(.009, .011)).r) * 2.0;
    poolNetHere = smoothstep(.45, 2.3, gathered) * smoothstep(.004, .02, poolDeep) * (1.0 - .5 * smoothstep(.04, .09, poolDeep));
    // Where the water meets the rock it climbs a hair's breadth, and that line is dark.
    poolEdge = smoothstep(0.0, .0012, poolDeep) * (1.0 - smoothstep(.0012, .006, poolDeep));
    float body = smoothstep(0.0, .003, poolDeep) * (.10 + .46 * (1.0 - exp(-poolDeep * 26.0)));
    dAlpha = clamp(max(body, poolEdge * .38) + .16 * poolNetHere, 0.0, 1.0);` },
  { chunk: 'diffusePS', from: '#ifdef STD_DIFFUSE_VERTEX', to: `
    dAlbedo = mix(vec3(.085, .10, .07), vec3(.018, .085, .09), smoothstep(0.0, .08, poolDeep)) * (1.0 - .6 * poolEdge);
    dAlbedo = mix(dAlbedo, vec3(.9, .85, .62), clamp(poolNetHere * .7, 0.0, 1.0));
    #ifdef STD_DIFFUSE_VERTEX_NEVER` },
  { chunk: 'lightmapPS', from: 'sunArriving = texture2D(gamesShade, {STD_LIGHT_TEXTURE_UV}).r;', to: `sunArriving = texture2D(gamesShade, {STD_LIGHT_TEXTURE_UV}).r;
    {
      vec3 toEye = normalize(seaEye - vPositionW), face = normalize(vec3(-poolSlope.x, 1.0, -poolSlope.y)), ray = reflect(-toEye, face);
      float graze = 1.0 - max(dot(toEye, face), 0.0), mirror = .022 + .978 * graze * graze * graze * graze * graze;
      vec2 fine = (texture2D(seaRipples, vPositionW.xz / .061 + seaTime * vec2(.05, -.04)).rg - .5) * .3 + poolSlope * 2.0;
      vec3 spark = reflect(-toEye, normalize(vec3(-fine.x, 1.0, -fine.y)));
      float glint = smoothstep(.9965, .9995, max(dot(spark, vec3(${toSun})), 0.0)), wet = smoothstep(0.0, .002, poolDeep);
      litArgs_emission = (vec3(.30, .52, .95) * mirror * 2.2 + vec3(1.0, .96, .86) * glint * 1.5 * sunArriving) * wet;
    }` },
] as const

/** Little waves, from a few sines that fit the picture, so that it repeats without a seam. Red and green are how steep the water is. */
export function ripples(device: GraphicsDevice) {
  const size = 128, waves = [[2, 3, .9, 0], [-3, 2, .8, 1.7], [5, -2, .45, 4], [4, 5, .4, 2.6], [-7, 3, .25, 5.1], [6, -8, .2, .6], [9, 5, .13, 2.2], [-5, 11, .11, 3.9]]
  const texture = new Texture(device, { name: 'Sea ripples', width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR })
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

/** The sun's light on the bed of shallow water: bright lines that fork and join, where ripples have bent many rays to one place.
 *  Worked out as it happens: rays go down through a rippled surface (a few sines that fit the picture, so that it repeats without a
 *  seam) and are counted where they land. Its red is the light there, half of full for what flat water would let through. */
function caustics(device: GraphicsDevice) {
  const size = 256, fine = 4, deep = .016
  let r = 12345
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const waves: number[][] = []
  while (waves.length < 26) {
    const a = Math.round(random() * 14 - 7), b = Math.round(random() * 14 - 7), long = Math.hypot(a, b)
    if (long >= 2 && long <= 7.5) waves.push([a, b, 1 / long ** 1.25, random() * 6.283])
  }
  const light = new Float32Array(size * size), n = size * fine
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + .5) / n, y = (j + .5) / n
    let dx = 0, dy = 0
    for (const [a, b, high, turn] of waves) {
      const slope = Math.cos((a * x + b * y) * 2 * Math.PI + turn) * high
      dx += slope * a
      dy += slope * b
    }
    const u = Math.floor(((x + dx * deep) % 1 + 1) % 1 * size), v = Math.floor(((y + dy * deep) % 1 + 1) % 1 * size)
    light[v * size + u] += 1 / (fine * fine)
  }
  const texture = new Texture(device, { name: 'Sea caustics', width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR })
  const pixels = texture.lock() as Uint8Array
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // Softened a little: the sun is not a point.
    let sum = 0
    for (const [ox, oy, w] of [[0, 0, 4], [1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1]]) sum += w * light[((y + oy + size) % size) * size + (x + ox + size) % size]
    const i = 4 * (y * size + x)
    pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.min(255, sum / 16 * 127.5)
    pixels[i + 3] = 255
  }
  texture.unlock()
  return texture
}

/** Makes these materials the sea and the still water. Call what it gives back for each frame, with the camera's place, the beach's
 *  clock, and `flow`, seconds that never jump. */
export function beachSea(device: GraphicsDevice, open?: StandardMaterial, pools?: StandardMaterial) {
  const waves = ripples(device), nets = caustics(device)
  for (const [material, lines] of [[open, sheet], [pools, still]] as const) {
    if (!material) continue
    changeShader(device, material, lines)
    material.blendType = BLEND_NORMAL
    material.depthWrite = false
    material.opacity = .99              // so that the engine keeps the lines that work the real one out
    material.setParameter('seaRipples', waves)
    material.setParameter('seaCaustics', nets)
    material.update()
  }
  return (eye: Vec3, time: number, flow: number) => {
    const wave = waveAt(time), before = waveAt((time - wave.t - .01 + beachCycle) % beachCycle)
    for (const material of [open, pools]) {
      if (!material) continue
      material.setParameter('seaEye', [eye.x, eye.y, eye.z])
      material.setParameter('seaTime', flow % 3600)
    }
    open?.setParameter('seaWave', [wave.up, wave.reach, wave.turn, wave.t])
    open?.setParameter('seaBefore', [before.reach, before.turn, 0, 0])
  }
}
