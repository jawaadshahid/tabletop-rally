# Living Room

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=living`. Its ID is
`living`. In rooms the server runs the hazards (`server/living-race.ts`) and every phone draws what it says.

To work on it, run `npm run dev` and open `/living.html`. `?at=0.5` starts half way round the lap, `?off=40` that many units to a
driver's right, `?time=3` sets the hazards' clock, `?hold` stops everything to look at it, and `?speed` measures how long pictures
take. The page is not part of the production build.

The lap, 37.5 m on seven levels: along the front of the room, up over the hearth, under the bookcase, down the rug and round its
front, up an atlas on to the coffee table, over a plank to the sofa, up a pillow to its arm, over the side table, along the piano's
keys, round the top of a speaker, down a plank to the sideboard and over the record player, and down a last plank to the floor.

- `build-living.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/living/living-track.json`. Run `node art/living/build-living.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, road with nothing under it, and solids near the middle of the road. The
  two open edges it reports are meant: the way on to the footrest at (6.60, 3.62), and the music book's side at (6.38, 0.62),
  where a car only rolls down on to the side table.
- The edge of the road is always one of four things: tape, objects, a drop, or furniture (`W`: the fender, the bookcase, the
  sofa's back, the black keys). `route` says which. On the rug the inside of the road is tape and the outside objects; a car
  that cuts across the rug to a later stretch is put back where it left, and both are tested.
- Nothing flat may lie over the top of a ramp: a car coming up it would have no headroom, and stop. The piano's keys begin
  where the music book ends for that reason. Every ramp that reaches the floor is `propped`, so that nobody drives in under it.
- The table and the sofa's seat are 45 cm up, a little more than the 40 cm a fall has to be to count as a crash: whoever
  drives off either, or off the plank between them, crashes and is put back. A lower table would leave cars on the rug.
- The `shortcut` is the armchair's footrest, flat on the rug straight ahead where the road turns for the atlas. It kicks every
  eight seconds and throws whoever is on it over the table and the plank to the sofa. Whoever drives on and waits saves about
  two seconds on average: five or six if it goes at once, and a car that has just missed it loses one or two. There is no
  checkpoint on the stretch it leaves out, nor on the sofa before its arm.
- `build_living_art.py` makes what the room looks like from that layout, with its light baked in, as the Kitchen's script
  does. Run `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/living/build_living_art.py` after
  every change of layout, with `-- --quick` for a draft and `-- --count` only to build and count faces; a test fails until
  you do. Then run `node scripts/compress-models.mjs`. The models are in `living_models.py`; books, magazines, mugs, the
  plant, the toy box and the small things that line the road are the home office's (`art/office`), so no new textures or
  print were needed. Lettering is the Nursery's font, which is in the repository.
- `build_living_things.py`, run the same way, makes what moves: the vacuum, the record, the footrest, the books, the
  pendulum, the speaker's cone, a white key, popcorn and wool. `build_menu_picture.py` makes the card for the menus,
  `src/assets/brand/living.webp`.
- `src/living/living-render.ts` draws the room with the shared camera and cars, and the Kitchen's way with baked light.
  `living-effects.ts` moves the models and draws the fire, and `living-sounds.ts` makes the hazards' sounds from the same
  clock. Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the
  camera and the help for stuck cars are Home Office's.
- The Living Room has no song of its own yet: it borrows the Games Room's (`mapSongs` in `src/preferences.ts`).

## Hazards

`build-living.mjs` says where they are and `src/living/hazards.ts` what they do. One clock of 24 seconds runs all of them;
only where the next ember and the next book land is chance, and the server decides that for everyone.

| Hazard | Warning | What it does | The way past |
| --- | --- | --- | --- |
| Robot vacuum | Always in sight, humming; it bleeps and its lamp shines red on the floor before it turns across the road | Goes round the front of the room at a third of a car's speed and crosses the straight twice a round. Whoever is in its way is pushed along or aside; it never stops | Behind it, or wide over the tape: the floor is open there |
| Embers | The fire burns up and cracks, 0.8 s; the ember flies out, 0.45 s | Lands on one half of the hearth's road or the other, at any of eight spots, and glows for 1.5 s. A tyre on it jumps: the car hops, turns a little and loses most of its speed | The other half of the road |
| Falling books | A book works its way out of its shelf, a shadow and a red outline grow where it will land, 1.6 s | Whoever is under it as it lands crashes. It lies there, a low wall across half the road, until the next book's turn | The other half of the road |
| Footrest (shortcut) | Its lever rattles and it glows, 1.4 s | Throws whoever is on it to the sofa, set down slow and facing along it. Half on it, a car is tipped off | Stay on the road, or use it |
| Seat cushions | - | Soft: a car loses speed along the sofa. Popcorn and balls of wool are knocked away for next to nothing | - |
| Piano | - | Each white key goes down and sounds its note as a car comes on to it: the scale of C, upwards. The black keys are the road's edge | - |
| Speaker | Its lights climb for a second | The bass thumps twice a second for four seconds in eight. Each thump lifts whoever is on the speaker, on the turn, and shakes it to one side | Cross between thumps, or keep the wheels straight |
| Record | Always turning | Carries a car round with it: onwards on the wall's side, backwards on the open side, and it turns the car's nose | The wall's side; steer against it as you leave |

The grandfather clock's pendulum only swings and ticks.
`test/living-hazards.test.mjs` tries each of them, laps at every point of the cycle, and cars left standing all round the lap.
