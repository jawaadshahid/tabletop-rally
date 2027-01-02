# Bedroom

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=bedroom`. Its ID is `bedroom`.
In rooms the server runs the hazards (`server/bedroom-race.ts`) and every phone draws what it says.

To work on it, run `npm run dev` and open `/bedroom.html`. `?at=0.5` starts half way round the lap, and `&time=4` sets the hazards' clock to 4 seconds.
`&off=40` moves the car to the right of the middle, in game units. `&seed=1` gives the sleeper the same night every time, `&look=3.4,1.4`
keeps the camera on one spot, in metres on the plan (a third number is how high), `&zoom=2` goes nearer and `&slow=.2` runs everything at a
fifth of the speed. The page is not part of the production build.

## The lap

Along the front of the room, a zigzag over the floor through a spilt energy drink, up a snowboard onto the desk, over the keyboard, down a
mirror that leans on the desk, under the bed through the dust, round and up a longboard onto the bedside table, onto the bed behind the
pillow, down the bed beside whoever is asleep in it, across their legs, down the duvet where it has slid off the foot of the bed, round
the rug where the hamster is out in its ball, and home past the bookcase.

## Whoever is asleep

`src/bedroom/sleeper.ts` is the teenager and the duvet. They have a night of their own for each seed (`sleeperLife`): they lie on their
back or on either side, **roll** from one to another, **raise a knee**, **tug** the duvet up towards their chin and **kick** it back down.
Before each they stir for most of a second: the duvet twitches and they stop snoring. Everyone in a room has the same night.

- **The duvet is real cloth.** `duvet_sim.py` drops Blender's cloth over the bed, the pillows, the heap beyond the foot and the sleeper, once
  for each of eight ways of lying (on their back, a knee up, on either side; each with the duvet down and pulled up), and lets it settle.
  It writes `bedroom-duvet.bin`, which the game draws and moves between (`duvet-view.ts`), and `bedroom-duvet.json`, the cloth's height
  over the plan, smoothed, which cars drive on (`duvetOver` in `sleeper.ts`). After changing the sleeper, the bed or the heap, run
  `node art/bedroom/duvet-bodies.mjs` and then `python3 art/bedroom/run.py art/bedroom/duvet_sim.py` (ten minutes; `-- --only knee0 --look
  out.png` for one pose and a picture of it).
- The road crosses their legs. A raised knee is a tent in the cloth: a car that meets it at speed leaves the top of it and lands on the
  duvet where it runs down off the bed. `test/bedroom.test.mjs` holds the jump to more than 200 units at top speed, further on boost.
- Head, neck, shoulders and chest are one model (`bust` in `moving.py`) that turns about the line of their spine. The cloth is laid over
  the same shoulders (`bustOf` in `sleeper.ts`).
- The road over the bed and down the duvet is marked in the floor's tape. It is printed on the cloth from straight above
  (`taped` in `duvet-view.ts`), so the lines stay where the road is while the cloth moves under them.
- `hazards.ts` gives the Garage Shed's physics a `support` that adds the duvet's height and slope to any surface of kind `duvet`, and a
  `locate` that takes it away again, so that progress, checkpoints and recovery see the bed as flat. A car on cloth that is being pulled
  goes with it: a roll carries it across the bed, a tug towards the pillow.
- Bedding is soft: a landing on it never wrecks a car. A fall to the floor from the bed still does.
- Their head is a thing to drive round, on the pillow, and it turns with them.
- The phone on the bedside table is the alarm, every 15 seconds. It lights and buzzes for a second and a half, then a hand comes over and
  down on it, lies there, and goes back. The hand knocks a car aside, and is in the way while it lies there.

## What else is in the way

Each is in `src/bedroom/hazards.ts`, placed by the `hazards` block that `build-bedroom.mjs` writes.

- **The wardrobe door** rattles for a second, then swings open across the road and shuts again. It never shuts on a car.
- **The hamster** runs round the rug in its ball, stopping now and then. The ball is knocked about by a car, and knocks back.
- **Spilt energy drink** on the floor is sticky: a car in it loses speed.
- **Dust under the bed** drifts about. A ball of it clings to a car and slows it until the car is out in the open again.
- **The keyboard** lies in the middle of the road on the desk, the size a keyboard is. A car that drives over the keys is rattled and
  slowed; there is room to pass it on either side.
- **The snake** lives in a glass tank that the road runs through, in at one end and out at the other. It prowls round, its body over the road at both ends: a car hops over
  that. When a car comes in it hurries round after it, and once it is near enough it draws its neck back for half a second, hissing, and strikes at where the car will be. It stops
  aiming .2 s before it gets there, so braking or swerving late saves you. A car it catches is thrown to the side. `stepSnake` hunts, `snakeAt` says where all of it is,
  `snake-view.ts` draws it and `tank.py` its tank.
- **The dart blaster** stands on a tripod by the front straight. It picks the nearest car it can see, follows it with a red dot for most of a second, then lets off four foam darts,
  each aimed at where the car will be. Each knocks a car sideways and turns it a little. `stepGun`, `blasterAt`.
- **The computer overheats.** Its fans rev and then blow for a second and a half across the corner of the desk, towards the edge. The
  light bar keeps a car on. `fansAt`.
- **The body spray** has its button held down by a rubber band. It spurts along the back lane, the way the road goes: catch it and it is as
  good as a boost up the longboard. `sprayAt`.
- Loose things lie where they were dropped and go where they are knocked: two cans, a tennis ball, a paper cup, a foam die, a rubber
  duck, a ball of socks, a roll of tape and a pot of pens. Each kind has a model of its own in `moving.py`.
- **Every book is loose**: ten piles and single books (`Books` in `build-bedroom.mjs`), each its own model, as big as what a car feels. A car shoves them along and keeps most of
  its speed (`lightBooks` in `src/garage/loose-books.ts`). There are none among the things along the edges, because a book is deeper than an edge block and cars went into it.

## Layout

- `build-bedroom.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/bedroom/bedroom-track.json`. Run `node art/bedroom/build-bedroom.mjs` after every change. It prints the lap length and what
  stands in the road.
- Each corner in `route` says what makes the road's edges up to the next one: `T` tape, `H` objects on the floor, `W` a low wall, `D` a
  drop, `O` open. The script fills open `H` edges with blocks, and `edges.py` turns those into what a floor gathers.
- **Nothing along the road is there over and over.** `edges.py` has 43 kinds of thing (chess pieces, shoes, fruit, tools, paints...),
  each with several pieces. Every block is dealt its piece from that one pack, so nothing comes round again until
  everything has been out, the same kind is never within 70 cm of itself and the same piece never within three metres. When the
  script runs it prints how many times the most-used piece is out. To add a kind, write it and add it to `KINDS`.
- `litter()` in `clutter.py` scatters crumbs, wrappers, receipts and the like where no car goes. It is flat and touches nothing.
- The camera looks from the front right towards the back left. Tall things belong along the back and left walls, and whatever a car goes
  under (the bed, the wardrobe door, the desk lamp) is marked `roof` and fades.
- `rescue.ts` puts a car back on the road from floor that has no way out, as the Nursery's does.
- Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for
  stuck cars are Home Office's.

## Artwork

- `build_bedroom_art.py` puts the room together from `bedroom-track.json` and bakes the light. **After any layout change, run it too**;
  `test/bedroom-art.test.mjs` fails until you do. Commands are at the top of the file: `--quick` is a draft in a few minutes, `--peek
  x,y,span out.png` renders only the models round one spot, `--tally` counts corners.
  Where Blender is a Python module (`pip install bpy`), `python3 art/bedroom/run.py art/bedroom/build_bedroom_art.py -- --quick` runs it.
  It was built with Blender 5.3. Afterwards run `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py bedroom`. The second makes the
  smaller pictures and shadows that phones get, as in the [Garden](../garden/README.md#on-a-phone); `npm test` says if it was missed.
- The picture in the track menu, `src/assets/brand/room-bedroom.webp` (470 by 836), is taken from the game, because the sleeper and the duvet
  are only drawn there: `/bedroom.html?look=3.99,1.33,.55&zoom=1.15&time=1.95&seed=1&slow=.001` in a window of that shape, without the controls
  or the dark shading behind them at the top. Retake it when the sleeper changes.
- It uses Home Office's kit (`art/office/making.py`, `build_office_art.py`) and the Nursery's light cleaning (`art/nursery/light.py`).
- The models are in `bedding.py` (mattress, pillows, the heaps of clothes), `furniture.py` (walls, window, wardrobe, desk and what is on
  it, bedside table, the boards and the mirror), `clutter.py` (rug, beanbag, console, amp, guitar, hamster cage and the rest of the floor),
  `edges.py` (what lies along the road) `tank.py` (the snake's tank) and `moving.py` (the wardrobe door, the hamster and its
  ball, the cans). `pieces.py` has what they share, `tape.py` the tape and arrows, `make_textures.py` the cloth and carpet.
- The floor is fitted carpet (`floor` in `furniture.py`, `pile` in `make_textures.py`): paler where the cars go round, darker under the bed.
- The duvet's cover is one 1.44 m picture (`duvet` in `make_textures.py`), quiet enough for the tape to read first.
- The duvet is not in the room model: see above. It is one whole duvet, as wide as the bed, that has slid off the foot to the right: more of it is past the foot on that side
  (`layout` in `duvet_sim.py`). All of it is ground, on the road and beside it; a side that is too steep to drive up stops a car (`stepFolds`), and it gives under one (`press` in `duvet-view.ts`).
- **The sleeper is `sleeper.blend`. Edit that.** Everything in it can be changed by hand: sculpt `Head`, paint on its picture (*Sleeper skin*, kept inside the file), move or comb the
  locks of `Hair` (each is a strip by itself: `L` over one in Edit Mode picks it), or use the sliders on `Head` (Object Data, Shape Keys: mouth, smile, lips, nose, cheeks, jaw, chin;
  the hair and lashes do not follow them). `Joints` can be posed to see how he bends; the export ignores the pose. Then, with the file saved:

      /Applications/Blender.app/Contents/MacOS/Blender -b art/bedroom/sleeper.blend -P art/bedroom/export_sleeper.py

  It writes `bedroom-sleeper.bin`, `bedroom-sleeper.webp` and `bedroom-hair.webp`, and never changes the .blend; `-- --look out.png` only takes a picture. It stops if something
  hangs on no joint or is too heavy for a phone. Whatever is given the custom property `look` (`skin`, `hair` or `shirt`) is part of him.
- `sleeper_body.py` made the first `sleeper.blend`, with the head from `sleeper_head.py`. That takes the face and the shape of the hair from a supplied model,
  `teenage-boy-character.glb`, shuts the eyes and sculpts ears and a neck. **It starts again from nothing**, so it refuses to run over a `sleeper.blend` without `--fresh`.
- The game bends him by six joints in `src/bedroom/sleeper-model.ts`. `sleeper.ts` (`framesOf`) and `armAt` say where they are, so cars hit the arm that is seen.
  After moving a joint run `duvet-bodies.mjs` and `duvet_sim.py` again, so that the cloth lies over it.
- `weather()` in `build_bedroom_art.py` greys, mottles and wears everything a little, and plain plastic, paint and varnish share the `scuffed` picture. `backs()` turns over whatever was laid
  the wrong way round, which the game would not draw; `-- --backs` lists what is left.

## Not done yet

- The music is Midnight Caper (`mapSongs` in `src/preferences.ts`).
- No short cut, and no test of cuts over the floor like `test/nursery-cuts.test.mjs`.
- It has not been driven on a phone, or in a room by two people.
