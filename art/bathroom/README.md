# Bathroom (grey-box preview)

A new track in plain shapes, to agree the layout before any artwork. Nothing in the game leads to it.

To see it, run `npm run dev` and open `/bathroom.html`. `?at=0.5` starts half way round the lap. The page is not part of the
production build.

- `build-bathroom.mjs` holds the whole layout in metres: the route, surfaces, solids and checkpoints. It writes
  `src/assets/bathroom/bathroom-track.json`. Run `node art/bathroom/build-bathroom.mjs` after every change; it prints the lap
  length, any gap along a solid edge and anything standing in the road.
- `plan.svg` is the first map of the route. The layout script is what counts.
- Driving, crashes and recovery are the Garage Shed's, and the camera and stuck-car rule are the home office's, unchanged.
- Not here yet: hazards, wet grip and the water's movement. The puddles and shower tray are only marks with ordinary grip,
  the bath mats lie still, and a plain ramp stands in for the scales' spring.
- `test/bathroom.test.mjs` drives laps, both edges, careless drivers, falls, both sides of the toilet, the basin and the
  shortcut, and searches the floor for gaps a car could slip through.
