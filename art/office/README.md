# Home Office

The track supports solo play and rooms. `src/office/office-room-course.ts` is the course the game knows, still under the id
`desk`, so old links work. Rooms run it in `server/office-race.ts`: the Garage Shed's race with this track's moving things and rules
added. The server says where the cat and the hazards are, and `office-room-render.ts` draws them there. `home-office.html` is
only for work on the track (`?at=0.2` starts part of the way round) and is not built.

- **Books: thin ones are loose, thick ones are track.** `Book.0` and on in `build-office.mjs` lie on the road for a car to shove aside. They are lower than a
  car's roof, 2.7 cm at most (`thinBook` in `src/garage/loose-books.ts`), and a car that shoves one keeps most of its speed. A book that is part of the track or marks its edge stands
  at least 3.9 cm high and does not move (`thickBook`). `test/loose-books.test.mjs` checks both. The game draws the loose ones, covers and all (`src/garage/loose-books-view.ts`,
  `libraries` has each room's titles), so adding or moving one needs no light baked: run `node art/office/build-office.mjs`.
- `build-office.mjs` holds the whole layout: the route, furniture, surfaces, collisions, checkpoints and where each hazard
  stands. It writes `src/assets/office/office-track.json`. Run `node art/office/build-office.mjs` after every change; it
  prints the lap length and anything solid that stands in the road.
- The lap has one long straight, along the front of the room: `broad` there, so two cars fit side by side. At its end is the only
  `shortcut`, through the toy arch. A clean run saves about two seconds over the bend it skips; it is narrow and has a swerve in it, so most
  careless ones hit something. `test/office.test.mjs` drives both ways and fails if the gap grows or closes. Anything put on the
  floor near it must leave its `path` free: the layout script keeps the edge blocks off it, the art script what stands behind them.
- A corner's sixth number is how wide it sweeps. Adding or taking away an edge block renumbers those after it, so `PLACES` in
  `desk_things.py` has to follow; `-- --backs` prints in five seconds what does not fit where it stands.
- Every corner in the `route` table also says what makes the track up to the next one, left then right: `T` tape, `H` hard
  objects, `D` a drop. Tape is drawn; open hard edges are filled with rows of blocks, which the art script turns into books and other small things; the script reports a hard edge with
  a gap in it, or a drop with more to drive on beyond it.
- `src/office/hazards.ts` is how the hazards behave: strengths and timings are at the top.
- `build_office_art.py` makes what it looks like. It reads `office-track.json`, so models always stand where cars hit them,
  and writes the room, its soft light and shadows, its reflections and the light along the road into `src/assets/office`. **After any
  layout change, run it too** (about five minutes), then `build-office.mjs` once more; tests fail until you do. Commands are at the top of the file:
  `--quick` is a draft in under a minute, `--keep-light` skips the bake when only materials change, `--save` also writes
  `office.blend` to look round in. Every named thing has a model in `MODELS`; a new one
  is a plain box until it gets one.
- `make_textures.py` paints the walnut, oak, plywood, painted wood, rug, paving, wall, card and paper into `textures/`; the other surfaces
  are the Garage Shed's. Oak and walnut are sheets of eight separate boards, and the models are laid board by board from
  them, so grain never repeats across a join. Run it after changing one: `make_textures.py -- planks` paints just that one.
- After the art script, run the two scripts under [On a phone](#on-a-phone).
- `making.py` is what every model is made with: the finishes, the `Maker` (`m.box`, `m.turned`, `m.hose`, `m.printed` and so
  on) and shapes that several things share.
- `desk_things.py` holds the small things that line the road, more than a hundred kinds of them. `PLACES` at its end says what stands in
  the place of each edge block, by its number in the layout: change a line there to swap one. Books are dealt from a pack of
  42 covers, so none comes by twice until all have been seen. A thing always fills the front of the space a car can hit and
  may reach further back, away from the road, where there is room. The script stops anything from standing out over the road.
- `backs.json` says how far back each of them reaches, and makes that part solid too: the art script measures it, and
  `build-office.mjs` gives the solids their shape from it. **After changing what stands in a place, or its model, run
  `build_office_art.py` and then `build-office.mjs`.** `build_office_art.py -- --backs` measures without building the room, in
  about five seconds, to try the driving first. The side of a thing that faces the road stays where the layout has it. In the
  drawer and on the storage box, where a car can come down behind the row, keep to shallow things, or it cannot get out; a test
  looks for that.
- `make_print.py` prints notes, post, calendars, the cutting mat, the poster and what hangs on the walls on one sheet,
  `print.png`; `make_covers.py` prints book covers and spines, magazines, comics, open pages, cards and labels on another,
  `covers.png`. All titles are made up. A `.json` beside each says where every piece lies; models use one with
  `m.printed("note1", ...)`. `printing.py` is what both print with. The lettering needs the fonts that come with macOS. Run
  them before the art script.
- Tape and the rug's fringe are too thin to be baked: marked `lies`, they take the light of whatever is under them.
- `src/office/office-render.ts` draws it. The sun stands where the Garage Shed's does, low and behind the back wall, which lets it through as if it were
  glass (`toSun` in `build-office.mjs`). The shadows of all that stands still are baked, softer the further they fall: `office-shade.webp` says how much of
  the sun reaches each spot. The sun itself is live, so what moves throws a true shadow into that. After moving the sun, bake again.
  Its strength and colour must match `SUN` in `build_office_art.py`. Moving things are made there too, and whatever lights
  up: the PC's fans, the shredder's lamp, the charging pad, and the printer's pages, which come out one at a time and pile up. `small-things.ts` makes the loose things a car
  can push and prints the laptop's keys and the parcel tape. `laptop.ts` paints the laptop's desktop, once, and the message
  that covers it for a few seconds when a car crosses the line. `gaming-keys.ts` lights the gaming keyboard: its letters and the
  glow round its keys. Furniture over the road fades to a single clean pane. `monitor.ts` paints the gaming monitor's picture.
- `build_office_cat.py` sculpts and paints the cat and its yarn (`office-cat.glb`, about 15 seconds; `-- --quick` for a rough one);
  `src/office/cat.ts` says where it plays on each lap and what mood it is in, and `cat-moves.ts` how it moves in each: a pose
  says where its hips, back and head go, its feet stay on the floor until they step, and its legs bend to reach them. `cat-fur.ts` grows its coat: the body drawn seven more times, each further out with fewer hairs. A car it catches
  tumbles, whether the paw meets it, the leg behind it or the cat itself; the far half of the road is always out of its reach. The drawn paw follows `pawPath` in `cat.ts`, which is
  also what catches cars, and a test holds the two together.
  `?cat=1` to `3` keeps it in one spot.
- `src/office/office-camera.ts` keeps the camera with the car, through the air too. The Garage Shed's waits while a car falls and looks for the floor below a jump.
- Driving, crashes, recovery and lap counting are the Garage Shed's (`src/garage/garage-physics.ts`). Two additional things are this track's own:
  `ledges.ts` has loose things bounce off the side of the laptop and the gaming keyboard, which cars drive over; `unstick.ts` puts a car
  back on the road when its driver keeps trying and it gets nowhere. Keep gaps between solids either narrower than a car or wide enough to turn in.
- Both tracks use `src/garage/route-recovery.ts` (see [Garage Shed's gameplay rules](../garage/README.md)).
  Elimination follows actual progression on the validated branch and uses horizontal projection during jumps;
  missing a lap checkpoint on a continuous approach is not a leadership penalty. The guard checks large forward
  transitions across route landmarks rather than lap gate credit. It retains the existing recovery message
  and the intentional toy arch shortcut. Physical barriers and drops remain the primary way to channel drivers.

To see it, run `npm run dev` and open `/home-office.html`. `?at=0.5` starts half way round the lap. The page is not part of
the production build.

## On a phone

After an art script, run `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py office`. The second makes the smaller pictures and shadows
that phones get, as in the [Garden](../garden/README.md#on-a-phone); `npm test` says if either was missed. The printed sheets, `covers` (the books) and `print`
(posters, papers and labels), are the same on a phone as anywhere. The cat is as it was, on every screen: `office-cat.glb` is left out of this.
