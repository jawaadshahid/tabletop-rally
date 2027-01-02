# Living Room

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=living`. Its ID is
`living`. In rooms the server runs the hazards (`server/living-race.ts`) and every phone draws what it says.

To work on it, run `npm run dev` and open `/living.html`. `?at=0.5` starts half way round the lap, `?off=40` that many units to a
driver's right, `?time=3` sets the hazards' clock, `?hold` stops everything to look at it, and `?speed` measures how long pictures
take. `?look=2.9,3.4` stands the camera over that spot of the plan, in metres (a third number is how high), `?zoom=.5` goes further
off or closer, `?bare` hides the clock and the buttons, and `?auto` lets a computer driver take the wheel. The page is not part of
the production build.

The lap, 37.5 m on seven levels: along the front of the room, up over the hearth, under the bookcase, down the rug and round its
front, up a toboggan on to the coffee table, over a plank to the sofa, up a pillow to its arm, over the side table, along the
piano's keys, round the top of a speaker, down a guitar case to the sideboard and over the record player, and down the box a
bookcase came in to the floor. It is dusk in winter: the last of a low sun, the fire, two lamps and three candles.

- **Books: thin ones are loose, thick ones are track.** `Book.0` and on in `build-living.mjs` lie on the road for a car to shove aside. They are lower than a
  car's roof, 2.7 cm at most (`thinBook` in `src/garage/loose-books.ts`), and a car that shoves one keeps most of its speed. A book that is part of the track or marks its edge stands
  at least 3.9 cm high and does not move (`thickBook`). `test/loose-books.test.mjs` checks both. The game draws the loose ones, covers and all (`src/garage/loose-books-view.ts`,
  `libraries` has each room's titles), so adding or moving one needs no light baked: run `node art/living/build-living.mjs`.
- `build-living.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/living/living-track.json`. Run `node art/living/build-living.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, road with nothing under it, and solids near the middle of the road. The
  two open edges it reports are meant: the way on to the footrest at (6.60, 3.62), and the music book's side at (6.38, 0.62),
  where a car only rolls down on to the side table.
- The edge of the road is always one of four things: tape, objects, a drop, or furniture (`W`: the fender, the bookcase, the
  sofa's back, the black keys). `route` says which. On the rug the inside of the road is tape and the outside objects; a car
  that cuts across the rug to a later stretch is put back where it left, and both are tested.
- **Nothing that lines the road comes twice.** Every stretch of hard edge is a row of different things, each one of a kind:
  `lines` in `build-living.mjs` gives each stretch its things in the order a driver meets them, and how many metres each takes.
  The layout gives each thing the line it follows (`k: 'run'`, with its `kind`) and a wall of thin colliders along it, named
  `Edge <kind>` so that it knocks like what it is (`src/garage/impacts.ts`). `living_edges.py` has a model for each kind, built
  along its line, bends and all: a run of dominoes, a wooden railway, the hearth's fender, books off the shelves, a draught
  excluder, cushions, records, nesting dolls, a house of cards, a tea tray, a hamper, lanterns and the rest. The short stretches
  on the furniture take one small thing each, by name (`small`). A test fails if any kind or small thing is used twice, or if
  anything else in the layout is there more than once but the parts of one piece of furniture. To add to an edge, write a new
  kind: do not reuse one.
- Nothing flat may lie over the top of a ramp: a car coming up it would have no headroom, and stop. The piano's keys begin
  where the music book ends for that reason. Every ramp that reaches the floor is `propped`, so that nobody drives in under it.
- The table and the sofa's seat are 45 cm up, a little more than the 40 cm a fall has to be to count as a crash: whoever
  drives off either, or off the plank between them, crashes and is put back. A lower table would leave cars on the rug.
- The `shortcut` is the armchair's footrest, folded out on the rug straight ahead where the road turns for the toboggan. The tape
  stops there and two yellow arrows lead up its sloping edge (`nose`). Whoever drives on to it sets it off: it gives with a clunk,
  and half a second later throws every car on it to the plank between the table and the sofa, facing the sofa. It saves
  about 1.8 seconds. It folds down again and is ready 1.8 seconds after it was set off. There is no checkpoint on the stretch it leaves out.
- `build_living_art.py` makes what the room looks like from that layout, with its light baked in, as the Kitchen's script
  does. Run `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/living/build_living_art.py` after
  every change of layout, with `-- --quick` for a draft and `-- --count` only to build and count faces; a test fails until
  you do. Then run `node scripts/compress-models.mjs`, which also moves the room's pictures to `living-pictures.glb`, and
  `python3 art/phone_pictures.py living`, which makes the phone's (see [On a phone](#on-a-phone)). `npm test` says if either step was missed. The models are in `living_models.py` and `living_edges.py`; book covers,
  magazines, mugs, the toy box and the small things on the furniture are the home office's (`art/office`), and the felt and
  knitting are the Nursery's. Lettering is the Nursery's font, which is in the repository.
- The room's own materials are drawn by `python3 art/living/make_materials.py`: `parquet`, the floor (oak blocks in a
  herringbone, each cut from another place on the Home Office's boards), `twill` for the upholstery and the guitar case,
  `basket` for everything of willow, and `hide` for leather. `floor` in `living_models.py` lays the parquet at 45 degrees to the
  walls, wears and bleaches it a little, and puts a border of dark and pale lines and plain boards round it.
- The rug is a picture too: `python3 art/living/make_rug.py` weaves `textures/carpet.png`, knot by knot (a
  Heriz-style medallion rug, 4 mm to the knot), and `rug` and `ruck` in `living_models.py` lay it on by where each corner is on
  the plan. The road's tape and arrows are bright teal on the floor and the rug, the one colour neither has got, and pale on the hearth
  and the furniture. They are laid at the
  height of whatever is under them: the road itself is measured on the boards, a hair below the rug's pile.
- The light is `lamps` and the two lines above it in `build_living_art.py`; the game's own sun (`living-render.ts`) has to be
  kept as strong and as warm as `office.SUN` there. Outside the cut-away walls it is dark.
- `slate`, from the same script, is the hearth's riven stone and the firebricks. Baked light is flat, so `reliefLines` in
  `living-render.ts` tells every surface roughly where its light comes from (the windows, the fire, two lamps): move one of
  those and move it there too.
- `build_living_things.py`, run the same way, makes what moves: the vacuum, the record and its arm, the footrest, the books, the
  pendulum, the speaker's cone, a white key, popcorn and wool. `build_menu_picture.py` makes the card for the menus,
  `src/assets/brand/living.webp`.
- `src/living/living-render.ts` draws the room with the shared camera and cars, and the Kitchen's way with baked light.
  `living-effects.ts` moves the models and draws the fire, and `living-sounds.ts` makes the hazards' sounds from the same
  clock. Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the
  camera and the help for stuck cars are Home Office's.
- **Things that lie on things:** the game stores a corner to the nearest quarter of a millimetre, so two surfaces closer than that
  become one and flicker. `apart` in `build_living_art.py` lifts small details until they are 1 mm clear, and the camera's range
  starts at .4 m so that it can tell them apart: nothing in the room comes nearer to it than .7 m.
- **Things beside the road:** a car is stopped at the front of each row, not by the model. A row that stands out past that is laid again
  further back, and the build says by how much. An arrow is laid only where all of it lies on one thing.
- **`--keep-light` is for new materials only.** After any change of shape, however small, bake again: the light no longer fits.
- `src/living/embers.ts` draws what the fire spits: a chip of charred wood with fire in its cracks, its sparks and its smoke.
- The music is Living Room Grand Prix (`mapSongs` in `src/preferences.ts`), at the pace of the speaker's thumps, two a second.
- The record player plays the race's song, whichever that is. `src/living/record-player.ts` bends it under the listener's own
  car: up to 1.45 times as fast with `record-scratch-fast.m4a` where the record carries the car the way it points, down to 0.55
  with `record-scratch-slow.m4a` where it carries it back, and `record-needle.m4a` as it drives off. Which it is comes from
  the car's heading, not from the side of the road. Nobody else hears it and nothing is sent. The numbers to tune are at the
  top of that file. A bend that is no longer asked for wears off by itself (`src/music.ts`), so the song cannot stay bent.

## Hazards

`build-living.mjs` says where they are and `src/living/hazards.ts` what they do. One clock of 24 seconds runs all of them;
only where the next ember and the next book land is chance, and the server decides that for everyone.

| Hazard | Warning | What it does | The way past |
| --- | --- | --- | --- |
| Robot vacuum | Always in sight, humming; it bleeps and its lamp shines red on the floor before it turns across the road | Goes round the front of the room at a third of a car's speed and crosses the straight twice a round. Whoever is in its way is pushed along or aside; it never stops | Behind it, or wide over the tape: the floor is open there |
| Embers | The fire burns up and cracks, 0.8 s; the ember flies out, 0.45 s | Lands on one half of the hearth's road or the other, at any of eight spots, and glows for 1.5 s. A tyre on it jumps: the car hops, turns a little and loses most of its speed | The other half of the road |
| Falling books | A book works its way out of its shelf, a shadow and a red outline grow where it will land, 1.6 s | Whoever is under it as it lands crashes. It lies there, a low wall across half the road, until the next book's turn | The other half of the road |
| Footrest (shortcut) | A car drives on to it: it dips and its catch clunks, half a second before | Throws whoever is on it to the plank, facing the sofa. Half on it, a car is tipped off | Stay on the road, or use it |
| Seat cushions | - | Soft: a car loses speed along the sofa. Popcorn and balls of wool are knocked away for next to nothing | - |
| Piano | - | Each white key goes down and sounds its note as a car comes on to it: the scale of C, upwards. The black keys are the road's edge | - |
| Speaker | Its lights climb for a second | The bass thumps twice a second for four seconds in eight. Each thump lifts whoever is on the speaker, on the turn, and shakes it to one side | Cross between thumps, or keep the wheels straight |
| Record | Always turning | Carries a car round with it: onwards on the wall's side, backwards on the open side, and it turns the car's nose. The driver hears their music bend with it | The wall's side; steer against it as you leave |

The grandfather clock's pendulum only swings and ticks. A car that is put back on the road, by Recover or by the race, is let go by
whatever had it: `follow` tells the hazards of each driver's put-backs.
`test/living-hazards.test.mjs` tries each of them, laps at every point of the cycle, and cars left standing all round the lap.
- Along the front straight, where the road's edge is tape, the things beside it stand clear of the road and of the robot vacuum's
  round (`Bottle crate`, `Extension lead`, `Satchel`, `Dog bed`, `Guitar`). A car that leaves the road knocks into them.

## On a phone

A phone draws the room with half as much in its graphics memory: 159 MB of pictures instead of 333. At a phone's size the two look the same. Enlarged, the floor's
grain is a little softer. It goes by the Garage Shed's rule
(`src/garage/quality.ts`): a touch screen less than 600 points across its shorter side. Tablets and computers have everything in full. To see it on a computer,
use the browser's phone view; `?quality=high` gives the full pictures there, to compare.

- The sun's two shadow maps are 1024 dots across instead of 2048, and pictures are sampled 4 ways along the slant instead of 8.
- The pictures of the materials are in `living-pictures-phone.glb`, which `art/phone_pictures.py` makes from `living-pictures.glb`. Each is halved for as long as it keeps
  800 dots to a metre, which is the Garage Shed's rule. The floor keeps 1536 dots of 2048, its relief, the walnut and the toboggan's planks 1024, and the book covers 1536:
  `livingOnPhones` in `scripts/garage-models.mjs`. At 1024 the floor's grain goes soft, and the rug goes soft at anything less than all it has, so look at both after a change.
- The baked light is `living-lightmap-phone.webp` and `living-shade-phone.webp`, 2048 dots across instead of 3072 and 4096, from the same script. Run it after every bake.
  The light is averaged as light, not as it is stored, or dark corners would spread. The light at 1536 was further off in every still compared, most of all on the hearth.
- The room uses a small corner of `print`, so that is all of it a phone gets, at full size. Its material in the phone's file says where the corner was.
