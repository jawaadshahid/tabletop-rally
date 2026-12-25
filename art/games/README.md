# Games Room (in progress)

A new track, meant to replace Checkmate Chase later. It has a full lap, collisions, recovery, hazards and finished artwork. It has rooms, Lap Race and Elimination too, in the preview only.
It has its own preview page and nothing in the game leads to it.

To drive it, run `npm run dev` and open `/games-room.html`. `?at=0.5` starts half way round the lap. The page is not part of the
production build.

To play it with others, run `node art/games/play-rooms.mjs` and open the address it prints. That is the real game, lobby and all, with this
track in Checkmate Chase's place; `src/games/preview/swap.mjs` does the swapping while it runs, so none of the game's own files change. Only
your own computer can open it unless you add `--network`. Start it again after a change to anything the server runs.

- `build-games.mjs` holds the whole layout, in metres: the route, furniture, holes, collisions and checkpoints. It writes
  `src/assets/games/games-track.json`. Run `node art/games/build-games.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids near the middle of the road.
- What is drawn is what cars drive on: `surface()` makes both from the same faces.
- On the floor the road is closed on both sides; the script fills open edges with blocks. `test/games-room.test.mjs` looks for a way out.
- Only the air hockey table has less than full grip: any surface below 1 also slows cars down.
- Holes have a tray under the whole table, not just under the hole, because a car that drops in is still moving sideways.
- The pink marble run is the only `chute`, a shortcut worth about two seconds. Keep checkpoints off the stretch of road it leaves out.
- `build_games_art.py` makes what it looks like, with the home office's light, export and `making.py` (`art/office/`). The pool table is
  in it, everything else in `room_models.py`: `MODELS` by the name of a shape in the layout, `SHEETS` by its colour for the faces cars
  drive on. A shape without a model stays a plain box, and the script names it. **After any layout change run it too** (commands at the
  top of the file; `--quick` is a draft in under a minute): a test fails until you do. Lamps over the pool table, the property game and
  the chessboards are baked in; they hang out of the picture.
- `build_games_things.py` makes what moves, apart from the balls and the cue, into `games-things.glb`. Run it after changing a hazard's size.
- `make_textures.py` paints the baize, mahogany and parquet, `make_print.py` prints the cards, boxes and wall pictures, `make_boards.py`
  the boards cars drive on. All games, places and names on them are made up; keep it so.
- What lines the road (`LONG` and `SHORT` in `room_models.py`) differs by corner of the room. No dominoes near the giant ones that fall.
- The pool table's cushions, corners and rack must stay where the layout has them solid: the wood and the cloth are half each of a cushion.
- `src/games/pool-things.ts` paints the sixteen balls and turns them as they roll, and makes the cue. `television.ts` draws the race on the screen. `room-look.ts` is how the room takes its light.
- `src/games/games-render.ts` draws all of it with the shared camera and cars. Driving, crashes and recovery are the Garage
  Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for stuck cars are Home Office's.

## Rooms

`server/games-race.ts` is the Garage Shed's race (`trackRace`) with this track's hazards. The server runs them and tells everyone their clock
and which bridge blocks are loose (`games-motion.ts`), so all drivers see the same. A new round of Elimination starts out of every hazard's reach
(`hazardFree`) and well short of the bridge, with the bridge whole again. `test/games-race.test.mjs` plays whole races through the game's
own room code.

When the track takes Checkmate Chase's place: `courses.games` becomes `gamesRoomCourse`, the `games` entries in `server/rooms.ts` and
`src/main.ts` become `gamesRace` and `gamesRoomRenderer`, solo play gets the same treatment in `src/solo-drive.ts`, and `src/games/preview/`
and `play-rooms.mjs` go.

## Hazards

`build-games.mjs` places them, `src/games/hazards.ts` has their timing and what they do to cars, `src/games/hazard-shapes.ts` draws them.
Apart from the dominoes and the bridge they run off one clock that repeats every 24 seconds; every period in the file has to fit into that.

| Hazard | Warning | Way past |
| --- | --- | --- |
| Pool break, every 12 s | The rack lights up while the cue is drawn back | Wait, or hug the cushion; all balls stop clear of the road |
| Pockets | Open holes | The ball return puts a car back at the start of the table |
| Jail, every 8 s | The corner square lights up and a shadow grows on it | Drive through before it drops, or round either side; it lifts after 1.2 s |
| Chance cards, swapping every 4 s | Green arrow: a push and full boost. Red cross: a bump | Pick the green one; neither counts while they turn over |
| Knight, every 3 s | Its next square lights up | Either side of it |
| Arcade controller | One side's buttons light up before they pop | The other side |
| Dominoes | A black and yellow mat across the road sets them off half a second later | The right half of the road; they fall behind a quick car |
| Air hockey puck | A steady beat along a line | A car's width along both sides |
| Loose bridge blocks, others each race | Bare, cracked wood among painted blocks; they shake before they drop | The other half of the row, or cross at speed. Two loose blocks close together are on the same side |

`pool-break.mjs` rolls the balls once, when the track is built, so that they go the same way for everyone. After moving anything on the
pool table, check that they still stop clear of the road (`test/games-hazards.test.mjs` does).
