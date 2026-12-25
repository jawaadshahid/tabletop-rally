# Nursery (in progress)

An extra track, a baby's room. The lap, collisions, recovery, hazards and artwork are done; rooms are still to come. It has its own preview page
and nothing in the game leads to it.

To drive it, run `npm run dev` and open `/nursery.html`. `?at=0.5` starts half way round the lap, and `&time=4` sets the hazards' clock to 4 seconds.
`&off=40` moves the car to the right of the middle, in game units, and `&awake` wakes the baby. The page is not part of the
production build.

- `build-nursery.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/nursery/nursery-track.json`. Run `node art/nursery/build-nursery.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids standing in the road. The gaps it reports now are meant: the two ends
  of the shortcut, and where the road goes in and out of the ball pit.
- Each corner in `route` says what makes the road's edges up to the next one: `H` objects on the floor, `W` a low wall, `D` a drop,
  `O` open. The script fills open `H` edges with blocks, and `edges.py` turns those
  into toys and books.
- The shortcut goes straight on from the foot of the slide, over the bouncer. It is worth a bit under two seconds to a fast car; a slow one
  lands in the soft toys behind it and loses more than that. Keep checkpoints off the stretch of road it leaves out, and that lane
  nearer to the hump than to the last bends, or the game takes a car in it to be further round the lap.
- The feet of the doll's house walls never fade, so that they can always be seen; the rest of the house does when a car is inside.
- `test/nursery-hazards.test.mjs` checks each hazard: its warning, what it does, the way past, and that it traps nobody.
- `test/nursery.test.mjs` drives laps, the shortcut and falls, and looks for ways off the road. `test/nursery-stuck.test.mjs` drops cars
  all over the floor and drives them out again.
- Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for
  stuck cars are Home Office's. The layout helpers and the plain renderer started from the Games Room draft's first version.

## Artwork

- `build_nursery_art.py` puts the room together, from `nursery-track.json`, and bakes the light. **After any layout change,
  run it too**; a test fails until you do. Commands are at the top of the file: `--quick` is a draft in half a minute. `MODELS` says which
  named shapes have a model; the rest stay plain, and are listed when it runs.
- The models are in `furniture.py` (bricks, foam, the doll's house, the railway, rugs, walls), `edges.py` (the toys along the road, with
  `ZONES` saying which stretch gets which) and `moving.py` (the baby, horse, train and whatever else moves). `pieces.py` has what they share.
- Rugs and drawings are flat and drive like the floor. Their patterns lie side by side, not on top of each other, or they would flicker.
- `weld` keeps corners that are the same only once. The whole track must stay no bigger than Home Office's; a test checks.
- It takes its tools from Home Office without changing them: `making.py` and `build_office_art.py`.
- `make_textures.py` paints the sheet, the quilted mat, the knitting and the felt. The print on the sheet is pale on purpose: the shapes
  that hang from the mobile must stand out from it.
- `SUN_COLOUR` must match the sun in `src/nursery/nursery-render.ts`. The baby's arm, the bubbles and the monitor's lights are drawn there.

## Hazards

`build-nursery.mjs` says where they are, `src/nursery/hazards.ts` what they do. Everything that moves runs off one clock that repeats every
24 seconds, so every period must divide 24. Cars change three more things: how loud it is by the monitor, how long the baby stays awake, and
which bubbles have popped (`NurseryClock`). A room will have to send those, and the time. Nothing hits the same car again within 1.2 seconds.

| Hazard | Warning | What it does | Way past |
| --- | --- | --- | --- |
| Baby monitor, long straight | It listens. Five lights climb from green to red with the noise, on the monitor and along the road before it | Boost or drift near it for most of a second and the baby wakes, for everyone, for 45 s | The pedal alone never wakes it, nor does a short boost that stops before red |
| Baby in the crib, at the top of the slide | Its hand comes out through the bars, open, over a red ring for 1.7 s, every 4 s, only while it is awake | Lifts a car, wobbles it and sets it down further on 1.3 s later | The far half of the slide, always, or between grabs |
| Ball pit | Seen well ahead | Drifts of balls lie across the whole road: they drag a car down and jostle it, but never stop it | Aim from one empty pocket to the next, or save boost to plough through |
| Rocking horse, behind the doll's house | Strips on the floor show where the rockers land, every 2.4 s | Knocks a car across the lane | Go as they lift, or keep to the far side |
| Bubble machine, on the brick bridge | Bubbles swell at the machine, then drift across the road, one every 2 s | A car inside one floats slowly along the road for 1.4 s until it pops | Weave: at any moment part of the road is free |
| Spilt cream, changing table | A shiny white smear | No grip. Rolled nappies are a soft cushion | Steer round it |
| Baby bouncer, the shortcut | - | The faster a car goes off it, the further it flies | Take it fast or stay on the road |
| Toy train, level crossing | Lamps flash for 1.8 s and a barrier comes down, every 8 s | Throws a car clear of the line | Be early, or wait |

Brick studs also rattle a car, and the mattress bounces one that lands on it hard. The baby gives softly if a car drives into it. The mobile
over the crib is only to look at, and hangs higher than any car bounces.

The hand and the bubbles carry a car the same way (`carry` in `hazards.ts`): they move it themselves until they let go, and let go at once
if its driver presses Recover.

The balls (`src/nursery/balls.ts`) are only for show. What the pit does to a car depends on where the car is, not on any ball, so they
are never sent to a room and each player's balls roll a little differently.
