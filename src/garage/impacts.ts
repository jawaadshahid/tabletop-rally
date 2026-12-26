// What things sound like when a car runs into them. Each kind of material is a knock of noise and a few ringing pitches.

/** pitch in Hz, how loud, and how fast it dies away (per second) */
type Ring = readonly [number, number, number]
type Material = { rings: readonly Ring[]; knock: number; dull: number; level: number }

export const materials = {
  // Boings low and stops dead.
  rubber: { rings: [[74, 1, 20], [121, .5, 28]], knock: .25, dull: .05, level: 1 },
  // A paint tin or can: hollow, with a short bright ring.
  tin: { rings: [[395, .8, 17], [910, .7, 14], [1740, .45, 16], [2890, .25, 20]], knock: .5, dull: .5, level: .75 },
  drum: { rings: [[88, 1, 8], [203, .7, 7], [421, .4, 9], [860, .2, 12]], knock: .5, dull: .2, level: 1 },
  steel: { rings: [[620, .6, 11], [1470, .55, 9], [2610, .4, 11], [4130, .25, 15]], knock: .5, dull: .6, level: .6 },
  wood: { rings: [[178, 1, 38], [417, .6, 46], [820, .25, 60]], knock: .6, dull: .25, level: .95 },
  card: { rings: [[96, .8, 40]], knock: .9, dull: .08, level: .9 },
  plastic: { rings: [[262, .9, 30], [690, .5, 38], [1180, .2, 46]], knock: .4, dull: .3, level: .85 },
  soft: { rings: [[62, .6, 34]], knock: .8, dull: .03, level: .7 },
  wall: { rings: [[58, 1, 26], [131, .5, 36]], knock: .9, dull: .15, level: 1 },
  // Another car: a hollow thud of thin panels, with a little rattle.
  bodywork: { rings: [[165, .9, 30], [480, .6, 34], [1350, .25, 40]], knock: .8, dull: .3, level: .95 },
  // Four tyres and their springs taking the weight. The thump is felt on big speakers; the knock and rattle above it carry on small ones.
  landing: { rings: [[68, .8, 20], [136, .7, 24], [330, .75, 30], [610, .5, 36], [1180, .22, 44]], knock: .8, dull: .3, level: 1 },
  // The same over a lip or a hose, without the weight.
  bump: { rings: [[118, .7, 38], [295, .8, 46], [540, .5, 54]], knock: .7, dull: .25, level: 1 },
  // The whole car coming down.
  crash: { rings: [[71, 1, 13], [236, .6, 13], [905, .3, 12], [2140, .2, 14]], knock: 1, dull: .3, level: 1 },
  // A dropped screw: hardly any weight, all ring.
  ping: { rings: [[3270, .7, 15], [5180, .5, 13], [7430, .25, 18]], knock: .05, dull: .9, level: .3 },
} satisfies Record<string, Material>
export type MaterialName = keyof typeof materials

// The first match wins, so parts come before the things they are part of.
const madeOf: readonly (readonly [RegExp, MaterialName])[] = [
  [/^Car$/, 'bodywork'], [/^Crash$/, 'crash'], [/^Landing$/, 'landing'], [/^Bump$/, 'bump'], [/^(Screw|Nail)\./, 'ping'], [/^Screwdriver/, 'plastic'],
  [/^Torch.*block/, 'wood'], [/^Torch/, 'plastic'],
  [/sponge|chamois|cloth|\.rag|strand|\.bag\.|catcher|brush|^Broom\.head|saddle/i, 'soft'],
  [/tyre|^Cone|grip|^Hose|\.hose|\.cable|\.lead|\.foot/i, 'rubber'],
  [/^OilDrum/, 'drum'],
  [/PaintTins|\.tin|\.can|oilcan|\.wax|^JerryCan|BenchClutter\.(pot|tools)/, 'tin'],
  [/^Flat box|^CardboardBoxes|(Junk|Clutter)\.box/, 'card'],
  [/Bucket|bottle|shampoo|^PressureWasher|^CableReel|Junk\.case|WasherTrap|RampBags\.pot|\.mug|\.jar|\.tape|Clutter\.driver/, 'plastic'],
  [/^Wall/, 'wall'],
  [/^Timber|crate|^Crate|^Cupboard|^BenchLeg|^Wedge|Shelf|TyreRamp|plane|batten|^Broom|Gutter\.post/i, 'wood'],
  // The Garden's: its edging is logs, bricks and stones, which all knock dully.
  [/^(Garden edge|Log pile|Bed log|Pocket log|Slide edge|Climb post|Landing rail|Railing|Table leg|Vegetable bed|Fence |Tree trunk|Hive post|Bench seat|Flower (row|bed))/, 'wood'],
  [/^(Patio (kerb|step)|Pond kerb|Bed (kerb|stone)|Nest stone)/, 'wall'], [/^(Nest wall|Goal net|Flower stem)/, 'soft'],
  [/^(Goal post|Little goal|Plant label|Sprinkler)/, 'plastic'],
]
export const materialOf = (name: string): MaterialName =>
  madeOf.find(([pattern]) => pattern.test(name.replace(/^Collide\./, '')))?.[1] ?? 'steel'

/** One hit, ready to play. */
export function impact(material: MaterialName, rate: number) {
  const { rings, knock, dull, level } = materials[material] as Material
  const slowest = Math.min(...rings.map(([, , dies]) => dies))
  const wave = new Float32Array(Math.ceil(rate * Math.min(.7, 6 / slowest)))
  let noise = 0, most = 0
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate
    noise += (Math.random() * 2 - 1 - noise) * dull
    wave[i] = Math.min(1, t / .001) * (rings.reduce((sum, [hz, loud, dies]) => sum + loud * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * dies), 0)
      + knock * noise / Math.sqrt(dull) * Math.exp(-t * 90))
    most = Math.max(most, Math.abs(wave[i]))
  }
  return wave.map((v, i) => v / most * level * Math.min(1, (wave.length - i) / 200))
}

/** How loud a hit at a speed is, 0 to 1. A car leaning on something makes no noise. */
export function hitLevel(material: MaterialName, speed: number) {
  // A hop over a lip lands at about 60, off the mower's blade at 500 or more.
  if (material === 'landing') return speed < 25 ? 0 : Math.min(1.25, .5 + .75 * ((speed - 25) / 475) ** .8)
  if (material === 'bump') return speed < 30 ? 0 : Math.min(.75, .4 + .35 * (speed - 30) / 170)
  const least = material === 'ping' ? 6 : 28
  return speed < least ? 0 : Math.min(1, .12 + ((speed - least) / 300) ** .8)
}
