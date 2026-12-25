# Bathroom (preview)

A new track. The bathtub is finished, to agree the look; the rest is still in plain shapes. Nothing in the game leads to it.

To see it, run `npm run dev` and open `/bathroom.html`. `?at=0.5` starts half way round the lap. The page is not part of the
production build.

- `build-bathroom.mjs` holds the whole layout in metres: the route, surfaces, solids and checkpoints. It writes
  `src/assets/bathroom/bathroom-track.json`. Run `node art/bathroom/build-bathroom.mjs` after every change; it prints the lap
  length, any gap along a solid edge and anything standing in the road.
- `plan.svg` is the first map of the route. The layout script is what counts.
- Driving, crashes and recovery are the Garage Shed's, and the camera and stuck-car rule are the home office's, unchanged.
- `src/bathroom/hazards.ts` holds every hazard, with its timing and strength at the top. They share one clock of 19.2 seconds,
  so a room could later show everyone the same thing. The layout script says where each one is.
- `make_textures.py` paints the wall tiles, floor tiles, towelling and bath foam into `textures/`.
- `build_bathroom_art.py` models the finished area, bakes its light and exports it. It uses the home office's modelling, light and
  export code as it stands. How to run both is at the top of each. Run it again after every layout change; `-- --quick` makes a
  rough draft. What it has finished is listed in `done`: `src/bathroom/bathroom-art.ts` draws that, and the other shapes stay plain.
- `src/bathroom/water.ts` draws the water: flat sheets with moving patterns, and one mesh of drops. Nothing is simulated.
- To look at one hazard, add `&clock=` to start its cycle that many seconds in. `?speed` shows how fast the page draws, and
  `?water=off` leaves the water and hazards undrawn, to compare. They still act on the car.

| Hazard | Warning | Way past |
| --- | --- | --- |
| Toilet flush | The handle dips and the bowl bubbles | Keep moving, either side of the bowl |
| Toothpaste | The tube lies across the back of the lane | The front of the lane; the stripe dries in five seconds |
| Soap bubble in the sink | It swells over the plughole | The front strip. It carries one car over the basin, then pops |
| Electric toothbrush | Its light blinks amber, then red | Keep wide of the head, or your steering trembles |
| Shaver | It never stops, and keeps the same pace | Its open side. Its heads sling a car round and past it |
| Bath mats and sponges | They dip under a car | Do not stop; the sponges need speed |
| Scales (short cut) | The needle | Speed throws a car over the rolls |
| Shower | Drips | The wooden strip, which stays dry. Waves along the tray can be surfed |

Two puddles never dry, each with a dry way past. Ear buds lie loose on the floor: they scatter and cost a little grip.

- `test/bathroom.test.mjs` drives laps, both edges, careless drivers, falls, both sides of the toilet, the basin and the
  shortcut, and searches the floor for gaps a car could slip through.
- `test/bathroom-hazards.test.mjs` checks each hazard through its whole cycle: its warning, the way past, and that it traps nobody.
