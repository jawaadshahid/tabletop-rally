# Bathroom

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=bathroom`. Its ID is
`bathroom`. In rooms the server runs the hazards (`server/bathroom-race.ts`) and every phone draws what it says.

To work on it, run `npm run dev` and open `/bathroom.html`. `?at=0.5` starts half way round the lap. The page is not part of the
production build.

- `build-bathroom.mjs` holds the whole layout in metres: the route, surfaces, solids and checkpoints. It writes
  `src/assets/bathroom/bathroom-track.json`. Run `node art/bathroom/build-bathroom.mjs` after every change; it prints the lap
  length, any gap along a solid edge and anything standing in the road.
- `plan.svg` is the first map of the route. The layout script is what counts.
- Driving, crashes and recovery are the Garage Shed's, and the camera and stuck-car rule are the home office's, unchanged.
- `src/bathroom/hazards.ts` holds every hazard, with its timing and strength at the top. They share one clock of 19.2 seconds,
  so a room shows everyone the same thing. The layout script says where each one is.
- `make_textures.py` paints the wall and floor tiles, towelling, bath foam, terrazzo and quilted paper into `textures/`.
- `build_bathroom_art.py` models the room and the things that move, bakes the light and exports it all. It uses the home office's modelling, light and
  export code as it stands. How to run both is at the top of each. Run it again after every layout change; `-- --quick` makes a
  rough draft, and `-- --things` exports only what moves. It stops if a shape in the layout has no model.
- After either, run the two scripts under [On a phone](#on-a-phone).
- `src/bathroom/bathroom-art.ts` loads the room and fades the vanity and shelf while a car is under them.
- `src/bathroom/water.ts` draws the water: flat sheets with moving patterns, and one mesh of drops. Nothing is simulated.
- To look at one hazard, add `&clock=` to start its cycle that many seconds in. `?speed` shows how fast the page draws, and
  `?water=off` leaves the water and hazards undrawn, to compare. They still act on the car.

| Hazard | Warning | Way past |
| --- | --- | --- |
| Toilet flush | The handle dips and the bowl bubbles | Keep moving, either side of the bowl. Water runs down from under the rim, whirls and drains, all inside the bowl. The pull reaches out over the seat: a slow car slides in |
| Toothpaste | It is out before you get there: a thick squeeze across the lane, from a solid tube in the corner by the plank | Behind it, along the shelf, or round its front. It takes the speed off a car but not its steering, and comes off on the tyres |
| Tap | It drips | The front strip. Running water pushes cars out from where it lands and leaves the basin wet for a moment |
| Electric toothbrush, lying on its side | Its light blinks amber, then red | The front of the lane. It buzzes out over the counter and back, shoves cars forwards and makes their steering tremble |
| Shaver | It never stops, and keeps the same pace | Its open side. Its heads sling a car round and past it |
| Four bath toys across the bath | They dip under a car | Arrive with speed and steer for the next: each throws the car on, with a little help with the aim. Below 190 units a second one sinks in .45 s, and the car comes back on the near side |
| Scales (short cut) | The needle | Speed throws a car over the little soaps |
| Shower, aimed along the tray | Drips | The wooden strip, which stays dry. Waves along the tray can be surfed |

The road is made of three things, as in the Home Office: **tape** on open floor, **objects** you bounce off, and **drops and hazards**.
Each corner of `route` in `build-bathroom.mjs` says which: `T` tape, `H` a row of toiletries, `M` whatever furniture stands there and tape
where none does, `D` a drop, `O` more to drive on. Along the bath mat there is no tape: the mat's
own edge is the line (`R`). Nothing stops a car at the tape, but one that cuts to a later piece of road is put back.
`road_tape()` lays the tape in torn strips, aqua for the edges and coral for the arrows (`SEA`, `WAY_ROUND`). The toiletries come in some
seventy kinds; `edges()` gives each place the kind whose nearest twin is furthest away.

Two puddles never dry, each with a dry way past and a shape of its own: `spilt()` in the layout script draws the outline that both the grip and
the picture follow. `src/bathroom/puddle.ts` draws them, and `src/bathroom/toothpaste.ts` builds the paste; neither is baked into the room. Ear buds lie loose on the floor: they scatter and cost a little grip.

- `test/bathroom.test.mjs` drives laps, both edges, careless drivers, falls, both sides of the toilet, the basin and the
  shortcut, checks that every edge is what the layout says, and that cutting across the tape gains nothing.
- `test/bathroom-cuts.test.mjs` looks for any way over the floor that saves more than 0.35 m and that the game lets count, but for the
  scales. Keep the small boxes round the scales and the rolls between the lanes: they close gaps in it.
- `test/bathroom-hazards.test.mjs` checks each hazard through its whole cycle: its warning, the way past, and that it traps nobody.

## On a phone

After an art script, run `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py bathroom`. The second makes the smaller pictures and shadows
that phones get, as in the [Garden](../garden/README.md#on-a-phone); `npm test` says if either was missed. No picture here has lettering on it: what is written on a tube or a
bottle is modelled, and is the same on every screen.
The worktop's speckled stone, `terrazzo`, keeps its full picture (`bathroomOnPhones` in `scripts/garage-models.mjs`): smaller, its chips blurred.
