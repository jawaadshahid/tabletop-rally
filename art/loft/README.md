# The Infinite Loft

Proposed ID `loft`. Development-only PlayCanvas greybox, outside the course registry and production build. Elimination only. Run `npm run dev` and open [the preview](http://localhost:5173/loft.html?seed=2) on the printed port. Hold gas through the countdown. Gold is yours. The three local pilots have different target speeds. Retry or R repeats the seed. New loft writes a new seed into the URL. Add `&auto` to watch all four pilots.

## Layout and art handoff

Edit the centre samples in `src/loft/route.ts`. Each section spans 12 bays of 100 driving units. Positive Y moves down the screen. Keep the first and last two bays straight at zero, leave the grid clear and preserve X progression. Wall dimensions are half extents. The renderer doubles these for PlayCanvas. Refresh the preview and run `node --test test/loft.test.mjs`. No Blender export is needed at this stage.

| Section | Driving question | Later art |
| --- | --- | --- |
| Box canyon | Can a trailing driver spot the second bend in time? | Moving boxes marked Keep for now and Empty boxes |
| Old luggage | Can two drivers hold separate lines around the sweep? | Suitcases, straps and old games |
| Joist crossing | Is the exposed edge visible before committing? | Boards over insulation, timber joists and daylight |
| Storage sprint | Does the pack have room to pass before the next bend? | Storage tubs and forgotten toys |

For finished art, pick individual indoor props from Home Office, Nursery, Games Room, Garage Shed, Kitchen and Bathroom. Exclude Garden. Add dusty horizontal surfaces, clean silhouettes and progressively more absurd storage labels. Keep dust cosmetic. Avoid rafters hiding vehicles.

## Scope and next checks

The rolling window keeps the previous, current and next sections. Random access lets the same seed rebuild scenery after retirement. X ranks cars because the road never doubles back. The local camera follows the leader with a one-second grace outside the frame. A centre crossing a missing board edge counts as an immediate fall. A simultaneous wipeout favours the front car. A crossing restart moves onto solid flooring. Three lives each.

The local pilots, orthographic camera and round logic are preview stand-ins. Before integration, validate the layout by hand, review restart fairness near the bridge, add server-owned seed and progress, check reconnects and shared framing, and gate selection to Elimination. Run the contributor network driveability checks at 0 and 80 ms added RTT with metrics on phones once room support exists. The preview does not accept network practice parameters.
