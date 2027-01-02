# Supermarket

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=supermarket`. Its ID is
`supermarket`. In rooms the server runs the hazards (`server/supermarket-race.ts`) and every phone draws what it says. The shop is
called Ledge Mart; every brand in it is made up.

To work on it, run `npm run dev` and open `/supermarket.html`. `?at=0.5` starts half way round the lap, `?off=40` that many units to
a driver's right, `?time=3` sets the hazards' clock, `?hold` stops everything to look at it, and `?speed` measures how long pictures
take. `?look=2.9,3.4` stands the camera over that spot of the plan, in metres (a third number is how high), `?zoom=.5` goes further
off or closer, `?far=8` stands the camera eight times further away, which shows the whole shop, `?bare` hides the clock and the
buttons, and `?auto` lets a computer driver take the wheel. The page is not part of the production build.

The lap, 37.8 m on five levels: along the front of the shop past the trolleys, up past the fruit and vegetables, along the freezers
and the dairy cabinet, round the end of the shelves, back between the shelves and the tills up a slope of banana-box lids on to a
stock trolley and up a sale banner to a pallet of drinks, round on the pallet, along the chest freezers' sliding lids, over a baker's
tray on to the checkout's belt, past the scanner, down the chute to the packing shelf and down an ironing board to the floor.

- `build-supermarket.mjs` holds the whole layout, in metres: the route, fixtures, collisions, checkpoints and where the hazards
  are. It writes `src/assets/supermarket/supermarket-track.json`. Run `node art/supermarket/build-supermarket.mjs` after every
  change. It prints the lap length, fixture edges with a gap in them, drops that are not drops, road with nothing under it, and
  solids near the middle of the road. The "no drop" lines it prints are meant: the pallet and the freezers are wider than the road.
- The edge of the road is always one of three things: yellow gangway tape on the floor, which a car may cross (`T`), a drop (`D`),
  or a fixture (`W`: the fruit stand, the cabinets, the belt's rails). A car that cuts across open floor to a later stretch is put
  back where it left; `test/supermarket-race.test.mjs` tries the way along the front of the shelves.
- Whatever a car can fall off is at least 42 cm up, a little more than the 40 cm a fall has to be to count as a crash, so nobody is
  left driving about under the road. Every ramp is solid underneath (`propped`), and what is under it is drawn: flattened boxes,
  stacks of cartons, sacks of charcoal. A bin stands under the baker's tray for the same reason.
- The camera looks from the front right towards the back left, 20 degrees off straight down. Tall things belong along the back
  and left walls. Nothing tall stands between the road and the camera along the front: it would loom over the picture. The shelves
  down the middle and the till's screen are marked `roof` and fade when they hide a car.

## On a phone

After an art script, run `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py supermarket`. The second makes the smaller pictures and shadows
that phones get, as in the [Garden](../garden/README.md#on-a-phone); `npm test` says if either was missed. The sheet of packets, signs and price tickets, `labels`,
and the floor tiles are the same on a phone as anywhere.

## Hazards

`build-supermarket.mjs` says where they are and `src/supermarket/hazards.ts` what they do. One clock of 24 seconds runs all of
them; only which freezer lid opens next is chance, and the server decides that for everyone.

| Hazard | Warning | What it does | The way past |
| --- | --- | --- | --- |
| Runaway trolley | Always in sight, rattling, one wheel squeaking | Rolls down to the front of the shop and back, right across the straight, every 12 seconds. Its four wheels knock a car aside; its basket is high over the road | Between the front and back wheels, under the basket, or behind it |
| Oranges | The lanes they will take glow on the floor, 1 s before the first and until the last has passed | Every 6 seconds four roll off the rack one after another, each across the road in a lane of its own, in a different order each time. One bowls a car sideways | Between two lanes, or wait for a gap |
| Sprays | They tick, 0.7 s | Mist the fruit for 2.4 seconds in every 8. The floor in front is wet, and slippery, until it dries 2 seconds later | Keep the wheels straight |
| Spilt milk | A wet-floor sign stands by it | One half of the dairy aisle is slippery, always | The other half |
| Jam | - | A dropped jar further on, on the other half: sticky, and a car in it loses most of its speed | The half the milk was on |
| Freezer lids | A lid rattles, glows red and breathes cold, 1.1 s; the hole keeps a red edge while it is open | One of six lids slides open for two seconds, then shuts: a different one every 4 seconds. Whoever drives into the hole is in the freezer, and is put back. A car on a lid that slides is carried along with it. The lids are ice: a car goes as fast on them as on the floor, but is slow to change direction | The rail down the middle is always there; so are the other five lids |
| Checkout belt | Always running | Carries cars and shopping towards the till at a fifth of a metre a second. Three things ride it, and are in the way | Round them: they keep to their own side |
| Scanner | - | Beeps for every thing off the belt, and for every car over its glass; the lane's lamp turns red | - |
| Loose sweets and tins | - | Gumballs by the door and tins off the pyramid, knocked about for next to nothing | - |

`test/supermarket-hazards.test.mjs` tries each of them, and laps at every point of the cycle; `test/supermarket.test.mjs` the layout.

## Artwork

- `python3 art/supermarket/make_textures.py` draws the floor (`vinyl`: speckled tiles 30 cm square) and the shelves' punched back
  panels (`perf`). `python3 art/supermarket/make_labels.py` prints every packet, sign and price ticket on one sheet,
  `textures/labels.png`, and says where each is in `labels.json`. Both use Pillow and numpy only. The labels use Fredoka, which is in
  the repository, and a few open fonts (Anton, Archivo Black, Fira Sans, Bitter, Crimson Text, DejaVu Sans Mono) where the system has
  them; without them everything is set in Fredoka. The pictures are committed, so the art builds without running either.
- `build_supermarket_art.py` puts the shop together from `supermarket-track.json` and bakes the light. **After any layout
  change, run it too**; `test/supermarket-art.test.mjs` fails until you do. Commands are at the top of the file: `--quick` is a
  draft in about eight minutes on two cores (the full bake takes over an hour), `--peek x,y,span out.png` renders only the models round one spot in half a minute,
  `--tally` counts corners. Where Blender is a Python module (`pip install bpy`; made with 5.3),
  `python3 art/bedroom/run.py art/supermarket/build_supermarket_art.py -- --quick` runs it. Afterwards run
  the two scripts under [On a phone](#on-a-phone).
- `pieces.py` has what the rest share: the finishes, and `Pile`, which gathers thousands of small things (packets, fruit, wire)
  into one mesh for each finish, every face with its own colour. `goods.py` is everything the shop sells and how a shelf is filled;
  `fixtures.py` the floor, walls, freezers, dairy cabinet, shelves, fruit stand, chest freezers and checkout, the lamps, and the
  shop all round for reflections; `bits.py` the pallet, stock trolley, ramps, displays and what stands on the floor; `moving.py`
  what moves (the trolley, a lid, an orange, the shopping, sweets and tins); `marks.py` the start line, tape and arrows; `room.py`
  the Bedroom's way of joining, lighting and packing a room.
- It uses Home Office's kit (`art/office/making.py`, `build_office_art.py`) and the Nursery's light cleaning (`art/nursery/light.py`).
- The light: strip lights over each aisle, the freezers' own cold light, the dairy cabinet's, and a warm one over the fruit, all in
  `lamps` in `fixtures.py`; the game's own sun (`supermarket-render.ts`) stands for the strips overhead as one light, as strong and
  as white as `SUN` in `pieces.py`.
- `src/supermarket/supermarket-render.ts` draws the shop with the shared camera and cars; `glass.ts` is the freezers' glass, with the lights in it and the
  condensation that an opened lid leaves (`?run=7` lets the hazards go on for that long before a held picture); `supermarket-effects.ts` moves the models,
  runs the belt and draws the cold air, the sprays, the scanner's light and the strip lights' reflections in the floor (placed each
  frame where a mirror would show them); `supermarket-sounds.ts` makes the hazards' sounds
  from the same clock. Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`);
  the camera and the help for stuck cars are Home Office's.
- The picture in the track menu, `src/assets/brand/supermarket.webp`, is taken from the game:
  `/supermarket.html?look=3.1,3.9,.78&far=1.25&time=2.4&bare&hold` in a window 470 by 836, its colours a little stronger and darker.

## Not done yet

- The music is the Kitchen's (`mapSongs` in `src/preferences.ts`): the Supermarket needs a song of its own.
- No short cut.
- It has not been driven on a phone, or in a room by two people.
