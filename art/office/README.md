# Home office (preview)

A rough, drivable layout for a longer Desk Drop set in a home office. It is a preview: it has its own page and is not one
of the game's courses, so it never shows in the launch, the track picker or rooms. Desk Drop itself is unchanged.

- `build-office.mjs` holds the whole layout: the route, furniture, surfaces, collisions, checkpoints and where each hazard
  stands. It writes `src/assets/office/office-track.json`. Run `node art/office/build-office.mjs` after every change; it
  prints the lap length and anything solid that stands in the road.
- Every corner in the `route` table also says what makes the track up to the next one, left then right: `T` tape, `H` hard
  objects, `D` a drop. Tape is drawn; open hard edges are filled with rows of blocks; the script reports a hard edge with
  a gap in it, or a drop with more to drive on beyond it.
- `src/office/hazards.ts` is how the hazards behave: strengths and timings are at the top.
- `build_office_art.py` makes what it looks like. It reads `office-track.json`, so models always stand where cars hit them,
  and writes the room, its soft light, its reflections and the light along the road into `src/assets/office`. **After any
  layout change, run it too** (about two and a half minutes); a test fails until you do. Commands are at the top of the file:
  `--quick` is a 20-second draft, `--keep-light` skips the bake when only materials change, `--save` also writes
  `office.blend` to look round in. Every named thing has a model in `MODELS`; a new one
  is a plain box until it gets one.
- `make_textures.py` paints the walnut, oak, plywood, painted wood, rug, paving, wall, card and paper into `textures/`; the other surfaces
  are the Garage Shed's. Oak and walnut are sheets of eight separate boards, and the models are laid board by board from
  them, so grain never repeats across a join. Run it after changing one: `make_textures.py -- planks` paints just that one.
- `make_print.py` prints everything with writing on it (notes, books, post, calendars, the cutting mat, the poster, what
  hangs on the walls) on one sheet, `print.png`, with `print.json` saying where each piece lies; models use one with
  `m.printed("note1", ...)`. Its lettering needs the fonts that come with macOS. Run it before the art script.
- Tape and the rug's fringe are too thin to be baked: marked `lies`, they take the light of whatever is under them.
- `src/office/office-render.ts` draws it. The sun is live, so moving things throw true shadows; only soft light is baked.
  Its strength and colour must match `SUN` in `build_office_art.py`. Moving things are made there too, and whatever lights
  up: the PC's fans, the light under the keyboard's keys, the fan control pad. `small-things.ts` makes the loose things a car
  can push and prints the laptop's keys and the parcel tape. Furniture over the road fades to a single clean pane. `monitor.ts` paints the gaming monitor's picture.
- `build_office_cat.py` sculpts and paints the cat and its yarn (`office-cat.glb`, about 15 seconds); `src/office/cat.ts` says
  where it plays on each lap and what mood it is in, and `cat-moves.ts` how it moves in each. `cat-fur.ts` grows its coat: the body drawn seven more times, each further out with fewer hairs. A car its paw catches
  tumbles; the far half of the road is always out of its reach. `pawPath` in `cat.ts` is measured from the drawn swipe, and a
  test holds the two together, so change them together.
  `?cat=1` to `3` keeps it in one spot.
- What lines the road on the gaming desk (`LONG` and `SHORT` in `build_office_art.py`) is chosen by height, one model for each place, so each fills
  the space a car can hit.
- Driving, crashes, recovery and lap counting are the Garage Shed's (`src/garage/garage-physics.ts`).

To see it, run `npm run dev` and open `/home-office.html`. `?at=0.5` starts half way round the lap. The page is not part of
the production build.
