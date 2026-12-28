# The Infinite Loft

Proposed ID `loft`. Elimination-only PlayCanvas greybox. Run `npm run dev` and open [the preview](http://localhost:5173/loft.html) on the printed port. Gold is yours. Hold gas through the countdown. Steer with the touch bar or arrow keys. Double-tap gas or hold Shift to boost. Each ordinary load rolls a new seed. New loft or R clears any fixed seed and section and starts a fresh layout. Replay repeats the current course. Hover over the section name to see its seed, then use `?seed=2` (substitute that number) to reproduce it. Add `?auto` to watch four pilots.

## Playtest a particular section

Append `?section=jump` to start at the first storage jump in that seed. Replay repeats the approach. The section number is its position in the sequence. Remove the section parameter to begin at the first grid.

| Section parameter | What to try |
| --- | --- |
| box | Follow the second bend between cartons without lifting. |
| luggage | Pass on the long outside line. |
| joists | Hold a line on the narrow crossing. |
| sprint | Use boost and leave room to brake. |
| slalom | Thread three alternating crates. |
| tunnel | Take either outside lane or aim between the supports. The lid hides on approach. |
| hatch | Choose a side early. The camera holds both lanes in view. |
| jump | Carry speed up the ramp. A slow launch drops into the gap. |
| packing | Cut through loose packing material or steer round it to preserve speed. |
| rollers | Pass behind the moving rolls. Contact can knock you into the other lane. |
| boards | Cracked panels shake for 0.42 seconds after first contact, then fall. The solid side alternates. |
| gaps | Cross to the opposite side between two missing half-planks. |
| bypass | Jump the open half at speed or take the striped padded bridge and lose momentum. |
| shelves | Link the bends between shelving without touching the outside wall. |
| island | Pick a line around a storage trunk and defend it at the merge. |

## Layout and art handoff

Edit the centre samples and collision boxes in `src/loft/route.ts`. Each section spans 12 bays of 100 driving units. Positive Y moves down the screen. Preserve X progression and clear entry and exit bays. Wall dimensions are half extents. The renderer doubles these for PlayCanvas. Keep deck heights in `hazards.ts` consistent with the mesh endpoints in `preview.ts`. Refresh the preview and run `node --test test/loft.test.mjs`. No Blender export is needed at this stage.

Each group of 20 alternates forgiving and hazardous sections. Each group contains all fifteen designs. The order, bend directions, bridge side and cracked panel positions depend on the seed. The seed determines order and mirroring. The rolling window retains three sections. Restart grids use clear floor before or after an obstacle. Restarting does not repair a nearby broken board. Dynamic state expires when a section leaves the window.

For finished art pick individual props from Home Office, Nursery, Games Room, Garage Shed, Kitchen and Bathroom. Exclude Garden. Add dusty surfaces, clean silhouettes and increasingly absurd storage labels. Keep dust cosmetic and distinguish packing spills from ordinary dust. Avoid rafters hiding cars.

## Preview limits

The local pilots, orthographic camera and three-life rounds are provisional. Progress follows X. A centre crossing a missing board or a hole counts as an immediate fall. A simultaneous wipeout favours the front car. Rolls follow timed paths. The jump uses a ballistic height with normal steering.

Before integration, validate the layout by hand, add server-owned seed and progress, check reconnects and shared framing, and gate selection to Elimination. Run contributor network driveability checks at 0 and 80 ms added RTT with metrics on phones once room support exists. This page sits outside the course registry and production build and does not accept network practice parameters.
