# Kitchen (in progress)

An extra track. So far it is a grey-box: a full lap in plain shapes with collisions and recovery, for one player, without hazards,
slippery patches or artwork. It has its own preview page and nothing in the game leads to it.

To drive it, run `npm run dev` and open `/kitchen.html`. `?at=0.5` starts half way round the lap. The page is not part of the
production build.

- `build-kitchen.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/kitchen/kitchen-track.json`. Run `node art/kitchen/build-kitchen.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids near the middle of the road.
- On the floor the road is closed on both sides. The script fills open edges with blocks, then plugs any hole a car could leave by;
  `test/kitchen.test.mjs` looks for a way out.
- The fridge is a spiral: in along the top shelf, down to the middle one, then under the top shelf and out to the trolley. No blocks are put
  in it, since they would hide the shelf below. Its shell turns clear while the car is still on the ramp (`clears` in the script).
- The `shortcut` goes up the cheese on to the toaster and over the forks to the far side of the fridge's shelves, and saves about two
  seconds. Keep checkpoints off the stretch of road it leaves out. Until the toast moves, a fixed slope stands in for it.
- `src/kitchen/kitchen-render.ts` draws plain colours with the shared camera and cars. Driving, crashes and recovery are the Garage
  Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for stuck cars are Home Office's.
