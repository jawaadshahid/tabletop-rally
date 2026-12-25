# Games Room (in progress)

A new track, meant to replace Checkmate Chase later. For now it is a grey-box: plain shapes, a full lap, collisions and recovery.
It has its own preview page and nothing in the game leads to it.

To drive it, run `npm run dev` and open `/games-room.html`. `?at=0.5` starts half way round the lap. The page is not part of the
production build.

- `build-games.mjs` holds the whole layout, in metres: the route, furniture, holes, collisions and checkpoints. It writes
  `src/assets/games/games-track.json`. Run `node art/games/build-games.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids near the middle of the road.
- What is drawn is what cars drive on: `surface()` makes both from the same faces.
- On the floor the road is closed on both sides; the script fills open edges with blocks. `test/games-room.test.mjs` looks for a way out.
- Only the air hockey table has less than full grip: any surface below 1 also slows cars down.
- Holes have a tray under the whole table, not just under the hole, because a car that drops in is still moving sideways.
- The pink marble run is the only `chute`, a shortcut worth about two seconds. Keep checkpoints off the stretch of road it leaves out.
- `src/games/games-render.ts` draws the grey-box with the shared camera and cars. Driving, crashes and recovery are the Garage
  Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for stuck cars are Home Office's.
