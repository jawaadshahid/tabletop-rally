# Nursery (in progress)

An extra track, a baby's room. The lap, collisions, recovery and hazards are done. The crib, the changing table and the slide have their finished look; everything
else is still a plain shape. The rest of the artwork and rooms are still to come. It has its own preview page and nothing in the game leads to it.

To drive it, run `npm run dev` and open `/nursery.html`. `?at=0.5` starts half way round the lap, and `&time=4` sets the hazards' clock to 4 seconds. The page is not part of the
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
- `test/nursery-hazards.test.mjs` checks each hazard: its warning, what it does, the way past, and that it traps nobody.
- `test/nursery.test.mjs` drives laps, the shortcut and falls, and looks for ways off the road. `test/nursery-stuck.test.mjs` drops cars
  all over the floor and drives them out again.
- Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for
  stuck cars are Home Office's. The layout helpers and the plain renderer started from the Games Room draft's first version.

## Artwork

- `build_nursery_art.py` makes what stands still and the mobile, from `nursery-track.json`, and bakes the light. **After any layout change,
  run it too**; a test fails until you do. Commands are at the top of the file: `--quick` is a draft in half a minute. `MODELS` says which
  named shapes have a model; the rest stay plain.
- It takes its tools from Home Office without changing them: `making.py`, and what `build_office_art.py` defines above the line where it
  starts building its own room. If that line changes, this script stops and says so.
- `make_textures.py` paints the sheet, the quilted mat, the knitting and the felt. The print on the sheet is pale on purpose: the shapes
  that hang from the mobile must stand out from it.
- `SUN_COLOUR` must match the sun in `src/nursery/nursery-render.ts`. Moving things that have no model yet are drawn there.

## Hazards

`build-nursery.mjs` says where they are, `src/nursery/hazards.ts` what they do. Everything that moves runs off one clock that repeats every
24 seconds, so every period must divide 24, and a room will only have to send the time. Nothing hits the same car again within 1.2 seconds.

| Hazard | Warning | What it does | Way past |
| --- | --- | --- | --- |
| Baby monitor, long straight | Five lights climb from green to red over 2.5 s, every 6 s, on the monitor and along the road before it | A burst of noise pushes cars across the road | Be by before red, keep to the outside, or shelter behind the picture book |
| Ball pit | Seen well ahead | Balls drag a car down and jostle it, but never stop it | The firm curved lane |
| Rocking horse, behind the doll's house | Strips on the floor show where the rockers land, every 2.4 s | Knocks a car across the lane | Go as they lift, or keep to the far side |
| Jack-in-the-box, on the brick bridge | The handle winds faster, then the lid shakes, every 8 s | The lid throws a car | The inside of the bend |
| Spilt cream, changing table | A shiny white smear | No grip. Rolled nappies are a soft cushion | Steer round it |
| Crib mobile | Four felt shapes turn slowly, once in 12 s | A soft shove | Through a gap |
| Baby bouncer, the shortcut | - | The faster a car goes off it, the further it flies | Take it fast or stay on the road |
| Toy train, level crossing | Lamps flash for 1.8 s and a barrier comes down, every 8 s | Throws a car clear of the line | Be early, or wait |

Brick studs also rattle a car, and the mattress bounces one that lands on it hard.

The balls (`src/nursery/balls.ts`) are only for show. What the pit does to a car depends on where the car is, not on any ball, so they
are never sent to a room and each player's balls roll a little differently.
