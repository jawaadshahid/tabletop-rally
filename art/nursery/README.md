# Nursery (in progress)

An extra track, a baby's room. So far it is a grey-box: a full lap in simple shapes, with collisions and recovery. The hazards, the
artwork and rooms are still to come. It has its own preview page and nothing in the game leads to it.

To drive it, run `npm run dev` and open `/nursery.html`. `?at=0.5` starts half way round the lap. The page is not part of the
production build.

- `build-nursery.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/nursery/nursery-track.json`. Run `node art/nursery/build-nursery.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids standing in the road. The gaps it reports now are meant: the two ends
  of the shortcut, and where the road goes in and out of the ball pit.
- Each corner in `route` says what makes the road's edges up to the next one: `H` objects on the floor, `W` a low wall, `D` a drop,
  `O` open. The script fills open `H` edges with blocks, which will become toys and books.
- The shortcut goes straight on from the foot of the slide, over the bouncer. It is worth a bit under two seconds to a fast car; a slow one
  lands in the soft toys behind it and loses more than that. Keep checkpoints off the stretch of road it leaves out, and that lane
  nearer to the hump than to the last bends, or the game takes a car in it to be further round the lap.
- The feet of the doll's house walls never fade, so that they can always be seen; the rest of the house does when a car is inside.
- `test/nursery.test.mjs` drives laps, the shortcut and falls, and looks for ways off the road. `test/nursery-stuck.test.mjs` drops cars
  all over the floor and drives them out again.
- Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for
  stuck cars are Home Office's. The layout helpers and the plain renderer started from the Games Room draft's first version.
