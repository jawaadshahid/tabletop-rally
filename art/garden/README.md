# Garden

A new track, still a grey-box in plain shapes: the layout, collisions, checkpoints and recovery, without hazards or artwork. Nothing
in the game leads to it. Not to be mixed up with the Garage Shed (`garage`).

To drive it, run `npm run dev` and open `/garden.html`. `?at=0.5` starts half way round the lap.

- `build-garden.mjs` holds the whole layout, in metres, with the lawn at height 0. It writes `src/assets/garden/garden-track.json`. Run
  `node art/garden/build-garden.mjs` after every change. It prints the lap length, hard edges with a gap in them, drops that are not
  drops, jumps, and solids near the middle of the road. The one open edge it reports, at (2.65, 3.45), is the way on to the shortcut.
- The lawn has holes where the road goes underground and where the pond is. The turf over the ants' nest is only drawn, and fades while
  a car is below it. Whatever is of the kind `pit` (the pond, the bushes inside the climb) puts a car back on the road.
- On the ground the road is closed on both sides. `test/garden.test.mjs` looks for a way out. Low ramps have an edge up to about 17 cm:
  a car that falls less than that is not taken to have crashed, and would be left outside the road.
- The shortcut is up the seesaw, over a gap and along a bough. The seesaw is a plain ramp, and the trampoline only a platform, until they
  get their hazards. Cars land on the bough's first, nearly level piece; one that is still rising would fly through a steeper one.
  Keep checkpoints off the stretch of road it leaves out.
- The camera looks almost straight down: tall things belong at the back and on the left, and no sky is ever in the picture.
- Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`), unchanged; the camera and the
  help for stuck cars are Home Office's.
