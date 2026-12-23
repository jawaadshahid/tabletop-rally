# Home office (layout preview)

A rough, drivable layout for a longer Desk Drop set in a home office. It is a preview: it has its own page and is not one
of the game's courses, so it never shows in the launch, the track picker or rooms. Desk Drop itself is unchanged.

- `build-office.mjs` holds the whole layout: the route, furniture, surfaces, collisions, checkpoints and where each hazard
  stands. It writes `src/assets/office/office-track.json`. Run `node art/office/build-office.mjs` after every change; it
  prints the lap length and anything solid that stands in the road.
- Every corner in the `route` table also says what makes the track up to the next one, left then right: `T` tape, `H` hard
  objects, `D` a drop. Tape is drawn; open hard edges are filled with rows of blocks; the script reports a hard edge with
  a gap in it, or a drop with more to drive on beyond it.
- `src/office/hazards.ts` is how the hazards behave: strengths and timings are at the top.
- `src/office/office-render.ts` draws it with plain shapes. Textures, baked light and models come later.
- Driving, crashes, recovery and lap counting are the Garage Shed's (`src/garage/garage-physics.ts`).

To see it, run `npm run dev` and open `/home-office.html`. `?at=0.5` starts half way round the lap. The page is not part of
the production build.
