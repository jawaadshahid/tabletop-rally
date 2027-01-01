// What things sound like when a car runs into them. Each kind of material is a knock of noise and a few ringing pitches.

/** pitch in Hz, how loud, and how fast it dies away (per second) */
type Ring = readonly [number, number, number]
/** `dies` is how fast the knock's noise dies away, 90 a second unless said; `bend` how far the pitches slide as it sounds: .3 up by
 *  about a third, -.3 down. */
type Material = { rings: readonly Ring[]; knock: number; dull: number; level: number; dies?: number; bend?: number }

// A phone's speaker plays next to nothing under about 400 Hz, so each has to be told apart by what it does above that. The low
// pitches are the weight, for headphones and bigger speakers.
export const materials = {
  // Boings: a round note that slides up, and hardly any knock.
  rubber: { rings: [[92, .7, 18], [265, .8, 17], [480, .9, 16]], knock: .12, dull: .05, level: 1, bend: .45 },
  // A paint tin or can: hollow, with a short bright ring.
  tin: { rings: [[395, .8, 17], [910, .7, 14], [1740, .45, 16], [2890, .25, 20]], knock: .5, dull: .5, level: .75 },
  drum: { rings: [[88, 1, 8], [203, .7, 7], [421, .4, 9], [860, .2, 12]], knock: .5, dull: .2, level: 1 },
  steel: { rings: [[620, .6, 11], [1470, .55, 9], [2610, .4, 11], [4130, .25, 15]], knock: .5, dull: .6, level: .6 },
  // A tock: one clear pitch, gone at once.
  wood: { rings: [[190, .7, 40], [610, 1, 44], [1080, .45, 60]], knock: .35, dull: .25, level: .95 },
  // An empty box: a dry, papery flap of air and no note at all. It is all noise, so duller noise can come out like
  // another material by chance: test/material-sounds.test.mjs holds single knocks apart.
  card: { rings: [[110, .6, 40], [330, .25, 60]], knock: 1, dull: .5, level: .95, dies: 42 },
  // A clack: hard, light and higher than wood.
  plastic: { rings: [[430, .3, 46], [1350, .9, 52], [2280, .6, 64]], knock: .45, dull: .5, level: .8 },
  // Cloth and fur: a puff.
  soft: { rings: [[78, .6, 34], [210, .2, 50]], knock: .9, dull: .1, level: .8, dies: 55 },
  // Fruit, vegetables, cheese: a wet slap that sags. The slap is the high pitch, between wood's and plastic's; the other two are the weight.
  food: { rings: [[150, .7, 38], [370, .6, 44], [1110, .9, 48]], knock: .35, dull: .14, level: .95, dies: 60, bend: -.45 },
  // Plates, mugs, the toilet: a high clink over a solid body.
  china: { rings: [[830, .35, 30], [2150, .8, 17], [3420, .5, 20], [5150, .25, 26]], knock: .3, dull: .7, level: .6 },
  // Bottles and jars: higher and longer than china.
  glass: { rings: [[1720, .5, 11], [2980, .8, 9], [4710, .45, 12], [6630, .2, 17]], knock: .15, dull: .8, level: .5 },
  wall: { rings: [[58, 1, 26], [131, .5, 36], [390, .45, 50], [560, .3, 60]], knock: .9, dull: .15, level: 1 },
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
  // The Beach's: timber the sea has had, rock, sand that has been patted into shape, and what a family brought with it.
  [/^(Dune fence|Groyne|Old groyne|Duckboards|Driftwood log|Deckchair)|^Plank$/, 'wood'], [/^(Rock|Boulder|Slab|Pebble)(\.\d+)?$/, 'wall'],
  [/^(Castle (wall|tower|keep|bank)|Sand pie|Spoil heap|Beach bag|Jellyfish|Windbreak|Edge sun hat)|^Sea$/, 'soft'], [/^(Lilo|Flip-flop)/, 'rubber'],
  [/^(Fish boxes|Cool box|Spade|Bodyboard|Fishing net|Edge (sunglasses|sun cream|snorkel))/, 'plastic'], [/^Edge (paperback|chips)/, 'card'],
  [/^Parasol/, 'tin'], [/^Shell\.\d+$/, 'china'],
]
// Everything else indoors, by what it is called in its room's layout, less the numbers. A name that is in neither list rings like
// steel, so a new thing belongs in here: test/material-sounds.test.mjs says so if it is missing.
const indoors: Partial<Record<MaterialName, string>> = {
  wood: `Produce rack, Cashier desk, Back cupboards, Right cupboards, Left cupboards, Serving board, Spice rack, Worktop edge, Chair, Drawer, Table leaf, Bread board wedge,
    Bread board edge, Trolley, Rolling pin, Edge block, Vanity drawers, Step stool, Shuffleboard, Corner cabinet, Shuffleboard rail, Corner rail,
    Cushion, Pocket corner, Pool table leg, Property table leg, Chess table leg, Chess rook, Chess bishop, Chess queen, Chess king, Pawn, Checker,
    Folded board, Television stand, Dartboard case, Maze frame, Maze wall, Maze ramp, Cue case, Dice tower, Dice box, Bridge pier, Top, Desk leg, Drawer side,
    Drawer front, Arch pillar, Drawer unit, Cabinet, Skateboard, Pencil, Ruler, Rocking horse, Grandfather clock, Bookcase, Side table, Side table leg,
    Piano, Key bed, Piano leg, Black key, Piano stool, Shelf plank, Sideboard, Coffee table, Coffee table leg, Toy box, Bellows, Framed photo, Log basket, Footrest, Edge chess, Edge train, Edge blocks, Edge dolls, Edge skittles, Edge logs, Edge xylophone, Edge bus, Edge tea tray, Edge violin case, Edge hamper, Globe, Tambourine, Toboggan, Waste basket, Bottle crate, Guitar`,
  steel: `Grate, Stock pot, Saucepan, Frying pan, Roasting tin, Basin side, Tap, Dishwasher rack, Dishwasher door, Cutlery basket, Cutlery tray,
    Drawer ramp, Ironing board, Kettle, Toaster, Fridge, Fridge side, Fridge back, Fridge roof, Fridge door, Trolley leg, Teaspoon, Knife,
    Pipes, Radiator, Laptop screen, Ruler spring, Monitor stand, Cradle, Clip, Fender, Coal scuttle, Fire irons, Floor lamp, Table lamp, Tuner, Amplifier, Fire front, Edge fender, Bookend, Arm post,
    Freezer, Cabinet end, Dairy cabinet, Chest freezer, Checkout, Chute base, Belt rail, Chute side, Packing shelf, Lane light, Trolley bay, Corner post, Stock trolley, Gondola, Sweets rack`,
  tin: 'Charity tin, Energy drink, Battery, Pen pot, Waste bin, Biscuit tin, Tin, Tin pyramid',
  glass: 'Snake tank, Pasta jar, Ice, Candle, Dust cover, Edge lanterns',
  china: 'Plates, Cistern panel, Toilet base, Bath side, Coffee mug, Plant pot, Desk plant, Tall plant, Ball, Teacup, Mug, Popcorn bowl, Edge plants, Floor vase',
  food: 'Cheese, Lemon, Cheese wedge, Vegetable, Frozen peas, Pea, Egg, Grape, Slice, Carrot, Popcorn, Orange',
  card: `Fish fingers, Milk, Egg box, Shopping bag, Storage boxes, Bubble-bath box, Toilet rolls, Spare rolls, Game boxes, Game box, Game box lid,
    Rule book, Popcorn bucket, Notebook, Sticky notes, Hanging files, Game cases, Storage box, Magazines, Box file, Box files, Books, Paper stack,
    Long box, Archive box, Paper sack, Shoe box, Paper ream, Ink box, Ball of paper, Console box, Matchbox, Book pile, Book, Paperback, Sheet music,
    Music book, Record sleeves, Atlas, Magazine pile, Coasters, Edge cards, Edge games, Edge books, Edge records, Edge newspapers, Flat pack, Jigsaw lid, Banana box, Sale banner, Price board, Crisp stand, Shopping`,
  plastic: `Ice cream, Ice tray, Bottle, Bank tray, Deed tray, Marble run side, Marble run post, Marble box, Air hockey side, Ball return, Chip case,
    Domino, House, Hotel, Die, Dice, Puck, Ear bud, Toothbrush, Shaver, Portable speaker, Work mouse, Phone, Camera, Desk organiser, Stapler,
    Highlighter, Tape dispenser, Gaming PC, Speaker, Controller, Headset, Shredder, Cable box, Subwoofer, Suitcase, Printer, USB stick, Toy brick,
    Laundry basket, Basket, Toothpaste tube, Toothpaste cap, Tape roll, Office chair, Train, Barrier, Kettlebell handle, Robot, Remote, Record deck,
    Game controller, Vacuum, Edge dominoes, Vacuum dock, Extension lead, Edge radio, Fruit crates, Bread crates, Water packs, Drinks pallet, Basket stack, Wet floor sign, Till, Card reader,
    Sweet machines, Gumball, Flower buckets, Mop bucket, Bag roll`,
  soft: `Snake, Foam dart, Towel stack, Rolled towels, Folded flannels, Bean bag, Floor cushion, Hand, Cat, Schoolbag, Guitar case, Rolled rug, Tripod bag, Paw,
    Mole, Frog, Rolled blind, Rolled projector screen, Sofa base, Sofa back, Sofa arm, Seat cushion, Back cushion, Throw pillow, Folded throw, Pillow,
    Armchair, Armchair arm, Armchair back, Pouffe, Knitting basket, Slippers, Wool, Edge cushions, Edge snake, Edge slippers, Edge umbrella, Edge woollens, Edge tote bag, Dog bed, Satchel, Carrier bags`,
  rubber: 'Trainers, Extension lead, Yoga mat, Eraser, Cork, Edge yoga mat, Edge boots, Trolley wheel',
  wall: 'Tile ledge, Chalk, Chimney breast, Hearth, Hearth kerb',
  ping: 'Ember, Scanner',
}
const known = new Map(Object.entries(indoors).flatMap(([material, names]) => names.split(',').map(name => [name.trim(), material as MaterialName] as const)))
/** What a thing is made of, by its name, or nothing if nobody has said. */
export function madeFrom(name: string): MaterialName | undefined {
  const plain = name.replace(/^Collide\./, '')
  return known.get(plain.replace(/[._ ]?\d+/g, '')) ?? madeOf.find(([pattern]) => pattern.test(plain))?.[1]
}
export const materialOf = (name: string): MaterialName => madeFrom(name) ?? 'steel'

/** One hit, ready to play. */
export function impact(material: MaterialName, rate: number) {
  const { rings, knock, dull, level, dies: fades = 90, bend = 0 } = materials[material] as Material
  const slowest = Math.min(...rings.map(([, , dies]) => dies))
  const wave = new Float32Array(Math.ceil(rate * Math.min(.7, 6 / slowest)))
  let noise = 0, most = 0
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate
    noise += (Math.random() * 2 - 1 - noise) * dull
    // A bent note slides over its first tenth of a second or so.
    const turns = 2 * Math.PI * (t + bend * (t - .06 * (1 - Math.exp(-t / .06))))
    wave[i] = Math.min(1, t / .001) * (rings.reduce((sum, [hz, loud, dies]) => sum + loud * Math.sin(hz * turns) * Math.exp(-t * dies), 0)
      + knock * noise / Math.sqrt(dull) * Math.exp(-t * fades))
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
