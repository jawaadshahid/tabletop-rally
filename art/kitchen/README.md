# Kitchen (in progress)

An extra track. So far it is a grey-box: a full lap in plain shapes with collisions, recovery and hazards, for one player and without
artwork. It has its own preview page and nothing in the game leads to it.

To drive it, run `npm run dev` and open `/kitchen.html`. `?at=0.5` starts half way round the lap, `?time=3` sets the
hazards' clock, `?hold` stops everything to look at it, and `?speed` measures how long pictures take. The page is not part of the
production build.

- `build-kitchen.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/kitchen/kitchen-track.json`. Run `node art/kitchen/build-kitchen.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids near the middle of the road.
- On the floor the road is closed on both sides. The script fills open edges with blocks, then plugs any hole a car could leave by;
  `test/kitchen.test.mjs` looks for a way out.
- The fridge is a spiral: in along the top shelf, down to the middle one, then under the top shelf and out to the trolley. No blocks are put
  in it, since they would hide the shelf below. Its shell turns clear while the car is still on the ramp (`clears` in the script).
- The `shortcut` goes up the cheese on to the toaster and over the forks to the far side of the fridge's shelves, and saves about two
  seconds. Keep checkpoints off the stretch of road it leaves out. The toast pops every three
  seconds and throws whoever is on the toaster; a car that waits for it loses the time it would have saved.
- `src/kitchen/kitchen-render.ts` draws plain colours with the shared camera and cars. Driving, crashes and recovery are the Garage
  Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for stuck cars are Home Office's.
- `src/kitchen/hazards.ts` has the rules, and `hazards` in the script their places. One clock of 24 seconds runs all of them, except
  that the washing-up bottle waits for a car. Loose things go home once nobody is near them.

| Hazard | Warning | What it does | The way past |
| --- | --- | --- | --- |
| Three burners | Ticks and glows as wide as the fire will reach, 1.3 s | Flames crash a car | The far side of the road; they light in the order cars pass them |
| Extractor fan | Lamp flashes, then it winds up | Takes over half of a flying car's weight, so jumps float; draws cars a little to the wall | Use it |
| Washing-up bottle | Always lies there | Squirts a slippery puddle for 5 s | Do not drive over it |
| Ice cubes | The bag shakes, 1.2 s | Slide when hit, then melt into slippery spots | Between them |
| Turntable (a lazy Susan) | Jerks, and arrows flash which way, 1.2 s | One half speeds cars up, the other holds them back; it turns the other way each time | Pick the half that goes your way |
| Rolling pin | Always rolling | Pushes cars along the back of the table | The inner half of the road |
| Kettle | Shakes, lid hops, 1.4 s | Steam shoves cars across the road, then the kettle swings round and it blows them along | Be late rather than early, by the wall |
| Toaster | Slots glow brighter, 1.9 s | Throws cars up to the forks | The road |

Frost in the fridge, soap and melted ice are slippery, honey slows (there are biscuits over half of it), and flour leaves tyre tracks.
`test/kitchen-hazards.test.mjs` tries each of them, laps at every point of the cycle, and cars left standing all round the lap.
