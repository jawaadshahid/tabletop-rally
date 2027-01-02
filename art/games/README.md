# Games Room

The track with the ID `games`, in solo play and in rooms.

To drive it, run `npm run dev` and open `/?track=games`. `/games-room.html?at=0.5` is a page for working on it: it starts half way round
the lap, and is not part of the production build. Start `npm run dev` again after a change to anything the server runs.

- **Books: thin ones are loose, thick ones are track.** `Book.0` and on in `build-games.mjs` lie on the road for a car to shove aside. They are lower than a
  car's roof, 2.7 cm at most (`thinBook` in `src/garage/loose-books.ts`), and a car that shoves one keeps most of its speed. A book that is part of the track or marks its edge stands
  at least 3.9 cm high and does not move (`thickBook`). `test/loose-books.test.mjs` checks both. The game draws the loose ones, covers and all (`src/garage/loose-books-view.ts`,
  `libraries` has each room's titles), so adding or moving one needs no light baked: run `node art/games/build-games.mjs`.
- `build-games.mjs` holds the whole layout, in metres: the route, furniture, holes, collisions and checkpoints. It writes
  `src/assets/games/games-track.json`. Run `node art/games/build-games.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids near the middle of the road.
- What is drawn is what cars drive on: `surface()` makes both from the same faces.
- Each corner in `route` says what makes the track up to the next one, left then right, as in the home office: `H` hard objects, `T` tape,
  `D` a drop. Tape goes wherever a table carries on past the road, and round the sweeps on the floor. It is brass yellow, red on the pale
  chessboards and the maze, with turquoise arrows; `TAPE`, `TAPE_PALE` and `ARROW` in `build_games_art.py` change that.
- On the floor the road is closed on both sides; the script fills open edges with blocks, 5.5 cm behind the tape where there is tape.
  `test/games-room.test.mjs` looks for a way out.
- Only the air hockey table has less than full grip: any surface below 1 also slows cars down.
- Holes have a tray under the whole table, not just under the hole, because a car that drops in is still moving sideways.
- The pink marble run is the only `chute`, a shortcut worth about two seconds. Keep checkpoints off the stretch of road it leaves out.
- `build_games_art.py` makes what it looks like, with the home office's light, export and `making.py` (`art/office/`). The pool table is
  in it, everything else in `room_models.py`: `MODELS` by the name of a shape in the layout, `SHEETS` by its colour for the faces cars
  drive on. A shape without a model stays a plain box, and the script names it. **After any layout change run it too** (commands at the
  top of the file; `--quick` is a draft in under a minute): a test fails until you do. Lamps over the pool table, the property game and
  the chessboards are baked in; they hang out of the picture.
- `build_games_things.py` makes what moves, apart from the balls and the cue, into `games-things.glb`. Run it after changing a hazard's size.
- `make_textures.py` paints the baize, mahogany and parquet, `make_print.py` prints the cards, banknotes and wall pictures, `make_boards.py`
  the boards cars drive on. All games, places and names on them are made up; keep it so.
- After any of these, run the two scripts under [On a phone](#on-a-phone).
- What lines the road (`LONG` and `SHORT` in `room_models.py`) differs by corner of the room. No dominoes near the giant ones that fall.
- The pool table's cushions and corners must stay where the layout has them solid: the wood and the cloth are half each of a cushion.
- `src/games/pool-things.ts` paints the sixteen balls and turns them as they roll, and makes the cue. `television.ts` draws the race on the screen. `room-look.ts` is how the room takes its light.
- `src/games/games-render.ts` draws all of it with the shared camera and cars. Driving, crashes and recovery are the Garage
  Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for stuck cars are Home Office's.

## Rooms

`server/games-race.ts` is the Garage Shed's race (`trackRace`) with this track's hazards. The server runs them and tells everyone their clock
and which bridge blocks are loose (`games-motion.ts`), so all drivers see the same. A new round of Elimination starts out of every hazard's reach
(`hazardFree`) and well short of the bridge, with the bridge whole again. `test/games-race.test.mjs` plays whole races through the game's
own room code.

## On a phone

After an art script, run `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py games`. The second makes the smaller pictures and shadows
that phones get, as in the [Garden](../garden/README.md#on-a-phone); `npm test` says if either was missed. The printed sheets, `games-print` (cards, banknotes,
box lids and wall pictures) and `games-boards`, are the same on a phone as anywhere. The televisions' pictures are painted as the game runs (`television.ts`), and are in none of these files.

## Hazards

`build-games.mjs` places them, `src/games/hazards.ts` has their timing and what they do to cars, `src/games/hazard-shapes.ts` draws them.
Apart from the dominoes and the bridge they run off one clock that repeats every 24 seconds; every period in the file has to fit into that.

The players are out of the picture. Of the ones at the pool table, throwing dice and playing the arcade controller there is a hand, and a sleeve that
fades away up the arm (`cue_grip`, `cue_bridge`, `dice_cup`, `press_hand` and the `*_arm` lengths in `build_games_things.py`). Cars pass through them, but for the hand that is holding a button down.

| Hazard | Warning | Way past |
| --- | --- | --- |
| Pool break, every 12 s | Fifteen balls stand in formation beside the road where cars come in. At the far end the cue is drawn back for nearly two seconds, and the strike is heard | Wait, or hug the cushion; all balls stop clear of the road |
| Pockets | Open holes, one of them close beside the road | Keep inside the tape. The ball return puts a car back at the start of the table |
| Little houses and hotels | Always in sight on the road round the property game, green and red | They are loose, and light: steer round them, or knock them aside or off the table. There is always more than a car's width beside them. Meeting one costs a tenth or so of a car's speed (`lightCost` in `hazards.ts`), and the chalk lying on the pool table even less |
| Thrown dice, every 8 s | A leather cup comes down and shakes over the corner of the property game for nearly two seconds, its shadow on the board | They cross the road where the cup points; wait, or go through before it tips. Lying still they leave room on both sides, and are picked up 1.5 s later |
| Spinning top | Always in sight, drifting in small slow loops on the left of the road, on the first chessboard | On its right, where there is always room; on its left when it is over to the right |
| Arcade controller | Two people are playing it. A button lights up, its player's hand reaches in over it (0.8 s), slaps it down and lets go: it springs up and throws a car on it | The buttons are played one at a time, one side and then the other: keep to the middle, or to the side whose hand is waiting |
| Dominoes | A red and white twine pinned across the road sets them off half a second later | The right half of the road; they fall behind a quick car |
| Air hockey | Always in sight: the puck runs loose over the whole table at one speed, straight between the sides and the soft strips at the ends. The table's air holds cars up, so they glide on and drift | It is a sixth of the table's width; steer early, since a car on the air is slow to change its way. It knocks a car aside and on, never back |
| Loose bridge blocks, others each race | Bare, cracked wood among painted blocks; they shake before they drop | The other half of the row, or cross at speed. Two loose blocks close together are on the same side |

`pool-break.mjs` rolls the balls once, when the track is built, so that they go the same way for everyone. After moving anything on the
pool table, check that they still stop clear of the road (`test/games-hazards.test.mjs` does).
