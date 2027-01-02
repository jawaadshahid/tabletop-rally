# The Infinite Loft

Proposed ID `loft`. Elimination-only PlayCanvas greybox. Run `npm run dev` and open [the preview](http://localhost:5173/loft.html) on the printed port. Gold is yours. Hold gas through the countdown. Steer with the touch bar or arrow keys. Double-tap gas or hold Shift to boost. Each ordinary load rolls a new seed. New loft or R clears any fixed seed and section and starts a fresh layout. Replay repeats the current course. Hover over the section name to see its seed, then use `?seed=2` (substitute that number) to reproduce it. Add `?auto` to watch four pilots.

## Playtest Stage 2 on the development server

Run `npm run dev -- --host`. Open `/loft.html?network=1` on the printed LAN address from the host phone. Copy link shares the room, so use an address reachable by all phones. Guests press Ready. The host can fill vacant seats with AI and press Start. Each match has three lives by default. Rematch requires all humans and generates a new layout. Exit leaves the room. Reloading the room URL in the same tab within the reconnect grace period reclaims the slot.

For practice use `/loft.html?rtt=0&metrics=1` or `/loft.html?rtt=80&metrics=1`. Each opens a server room with three computer drivers. Press Start and check the displayed added RTT. Test steering and release, jumping, both sides of a split, a board collapsing under a following car and the next grid. Record the metrics listed in CONTRIBUTING.md. Do this in landscape on physical phones before marking the PR ready.

Invited network rooms ignore local seed, section, autopilot and artificial latency overrides. Fixed-seed practice is described below. The server runs the 120 Hz simulation. It sends the seed, hazard clock, board timers and airborne velocities alongside the room snapshots. Clients rebuild geometry and roller positions on the buffered playback clock. The Loft has a separate room namespace, uses the normal readiness and lives flow and rejects lap, track-switch and power-up commands. Only the Vite development server enables the Loft room factory. Normal track lists and public builds exclude it.

## Playtest a particular section

Append `?section=jump` to start at the first storage jump in that seed. Replay repeats the approach. The section number is its position in the sequence. Remove the section parameter to begin at the first grid.

| Section parameter | What to try |
| --- | --- |
| chicane | Link both diagonals and straighten the car for the exit. |
| lamps | Watch each shadow and cross on the open side of the swinging shade. |
| tapes | Use seed 4 and hold gas to hit the row. Check the staggered fall and the outside escape lane. |
| insulation | Cut across the pink shoulder, then replay and compare speed on the wider wooden line. |
| rafters | Follow four quarter-turns and two vertical straights. Try passing on the outside and restarting in a turn. |
| box | Follow the second bend between cartons without lifting. |
| luggage | Pass on the long outside line. |
| joists | Choose one of two exposed timber joists before the crossing. Switch beams on the cross battens; the central gap and outside edges are genuine drops. |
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
| box-stairs | Climb three cardboard-box-supported ramps with short level landings. Follow the raised deck into the next section. |
| eaves | Descend the banked timber slope back to the floor; steer against the sideways pull of gravity. |
| loft-fork | Choose the faster, narrower raised timber lane with its exposed outer edge or the forgiving padded lower route. Commit before the centre barrier. Both converge at the original height. |
| hatch-bridge | Cross the narrow centre board or take the wider outer routes. The open slots between them are real drops. |

## Layout and art handoff

Edit the centre samples and collision boxes in `src/loft/route.ts`. Each section spans 12 bays of 100 driving units. Positive Y moves down the screen. Keep entry and exit bays clear. For vertical stretches use an open path like Rafter Climb in `path.ts`. The section still exits to the right. Wall dimensions are half extents. The renderer doubles these for PlayCanvas. Keep the shared elevation profiles in `elevation.ts`, jump height in `hazards.ts` and rendered deck endpoints in `decks.ts` aligned. Refresh the preview and run `node --test test/loft.test.mjs`. No Blender export is needed at this stage.

Each seeded group of 24 alternates twelve forgiving and twelve technical sections, with every design exactly once. The climb and descent occupy reserved forgiving slots chosen per group. From the Box staircase exit to the Eaves descent exit, sections retain a 96-driving-unit elevation (about 2.5 car lengths). The elevated boarded platform supports the existing turns and hazards, including jumps and drop openings. The sequence remains reproducible from seed and index, including negative indices, rematches and streamed-back sections. The High or low fork adds a temporary 52-unit height difference on one lane relative to the current platform. Entry and exit grids are flat; all drivers spawn at the actual surface height. The rolling window retains three sections. Restarting does not repair a nearby broken board. Dynamic state expires when a section leaves the window.

The generator intentionally changes the order associated with old seeds; reproducibility applies within this version, not across older builds. The new structures use the existing procedural timber, cardboard and shared finishes. This is playable blockout art, not a final loft architecture or new baked kit. Existing Elimination boundary, leader and life rules are unchanged. The camera aims at the current platform height for presentation only.

For finished art pick individual props from Home Office, Nursery, Games Room, Garage Shed, Kitchen and Bathroom. Exclude Garden. Add dusty surfaces, clean silhouettes and increasingly absurd storage labels. Keep dust cosmetic and distinguish packing spills from ordinary dust. Avoid rafters hiding cars.

### Storage artwork preview

Open `/loft.html?section=box&seed=4` and use Try section to compare Old luggage and Joists. Edit `src/loft/storage.ts` and refresh Vite to regenerate the pine boards, finishes, labels, dust and shadows. The textures are generated once per application and shared between sections. Dust is cosmetic. The wood approaches stop at the joist crossing. Keep the path barriers simple until the custom curved scenery is ready.

Stored toys use Engine and Rocking horse from Nursery and thrown_die.0 from Games Room. They sit on solid boxes outside the driving lane. The original scene files and exports are unchanged. The Garage coupe is shared by the four local cars. Low-detail fallback cars remain available while it loads.

### Blender interface

Run `node art/loft/layout.mjs rafters 2 > rafters.json` from the repository root. Replace the ID and seed for another preview. The JSON gives a plan-view centreline, wall centres, full sizes and Z rotations in radians. It names the GLB to put under `src/assets/loft/`. Blender coordinates are metres with +X forward, −Y down the screen, +Z up. Use 545 driving units per metre. The origin is the section entrance at floor level. Apply object transforms and export standard glTF Y-up with embedded textures.

The loader looks up `<id>-up.glb` or `<id>-down.glb` for the generated orientation. Model static scenery outside the road and clear of the camera. The kit is additive. Greybox barriers, collision, animated hazard meshes, deck heights and variable board positions still come from code. New solid objects need matching layout changes. Retiring a section destroys its scene root. Repeated sections share their loaded GLB. Test both signs and check seams, especially at the edges of elevated pieces.

## Preview limits

The orthographic camera negotiates a shared boundary. On straight sections progress follows X. Rafter Climb and Diagonal Chicane use projected distance along its centreline and rotate restart grids with the bend. A centre crossing a hole costs a life immediately. Simultaneous falls favour the front car. Rolls follow timed paths. The jump uses ballistic height with normal steering. The preview uses garage models with slot colours for network races and the Garage coupe with matching slot colours for local layout testing.

Use Try section in the local preview to jump to a new feature. Replay keeps the current layout. New loft starts a fresh course. The server sends the VHS trigger index and elapsed time to reconstruct the cascade. Lamp motion uses the same clock as the rollers. Final scenery, audio, power-ups and production selection remain outside this preview.

## Stage 2 streaming comparison (development only)

The same three simulation sections are retained. Off-screen visual construction now
yields in small batches under a soft 2 ms CPU budget with a four-batch cap per
update; visible or imminently visible sections finish synchronously. Retirement
hides a section immediately and releases it in batches. Up to three roots can
await retirement, and up to 192 plain box/plane leaves can be reused; complex
models and animated parents are destroyed normally. Rare seeks or repeated seam
reversals can force cleanup. This changes no collision, hazard or network state.

Compare the same seed and screen size with:

- /loft.html?seed=4&auto&stream=1 (batched)
- /loft.html?seed=4&auto&stream=1&streaming=sync (synchronous scheduling with the same pooling and preload)
- /loft.html?rtt=0&metrics=1&stream=1 and rtt=80 for network practice.

The overlay reports new sections, forced completions/cleanup, construction and
retirement backlog, pooled leaves, peak streaming CPU duration and p95 frame
interval (latest 600 samples); the worst frame immediately following streaming
includes GPU, rendering and unrelated work, not just the streaming scheduler.
Replay/New loft resets the counters. Compare matching transitions and check the
queue reaches zero before the next crossing. The sync switch is a diagnostic,
not a switch back to the old complete renderer.

Stored toys and optional static kits are prepared before driving; local car
models and shared finishes are drawn behind the initial loading screen. Network
cars are prepared on field changes, with a warm-up draw only in the lobby or
finished phase. A reconnect during a race does not trigger a warm-up draw.
At the time of the streaming-only change, no new assets, packages, server messages, telemetry uploads or paid resources
are introduced. Downloads in the original streaming-only pass moved the two borrowed toy GLBs earlier in
startup; optional section-specific Loft kits would also be preloaded.
Before adding any, cap their combined bytes, draw calls and retained memory
based on real phone tests. Loading time, GPU memory and phone responsiveness
remain unmeasured; disable the experiment by leaving the draft out of normal
track selection, or compare synchronous scheduling using the query above.

Run node --test test/loft-stream.test.mjs test/loft.test.mjs test/loft-room.test.mjs.
The streaming tests simulate scene lifetimes including 1024 crossings, reversals,
seeks and clearing the window. They do not exercise actual GPU allocations or
prove frame-rate gains or browser heap stability.

## Current art acceptance workflow

The local hardware review and before/after views are in [ART-STANDARD.md](ART-STANDARD.md). The three Loft GLBs are unchanged. Rebuild them only for changes to their Blender sources. The new geometry and canvas finishes are authored directly in TypeScript and prepared on page load. Reload the Vite preview to regenerate them. Use `src/loft/storage-layout.ts` for the storage mix, `labels.ts`, `tin.ts` and `details.ts` for small artwork, `daylight.ts` for roof lighting, `bent-rails.ts` for the two paths and `decks.ts` and `hazard-art.ts` for hazards. No new dependencies or export steps are needed. The optional software capture workflow remains independent of CI.


## Engineering verification after artwork acceptance — 31 December 2026

The first physical-phone automated match on poor Wi-Fi (artwork candidate
`fc83dcd`) reported 38 section arrivals, zero forced builds or forced cleanup,
and a frame interval p95 of 17.1 ms at the end of the match. This is a useful
first **local automated-match** baseline, not a multi-device network benchmark
or proof of stable GPU memory. Preserve the accepted art and three-section
simulation window for matched comparisons.

### Repeatable network practice (Vite development only)

From CMD, run `npm run dev -- --host` in the repository. Use the LAN address
printed by Vite on the phone. Start the match against three AIs (default), keeping
the same orientation and browser between the following runs:

- `/loft.html?seed=4&section=rafters&rtt=0&metrics=1&stream=1`
- `/loft.html?seed=4&section=rafters&rtt=80&metrics=1&stream=1`
- `/loft.html?seed=4&section=rafters&rtt=80&jitter=30&metrics=1&stream=1`

Change `section=rafters` to `boards`, `tapes`, `chicane`, or remove it for the
complete course. A valid explicit seed fixes the server's layout, starting
section and AI route seeds, including rematches. The player still drives and
controls their own inputs; this is not a deterministic replay of human driving.
With no seed, the layout remains random. The optional jitter adds a repeatable
extra inbound delay every twentieth snapshot, not random real-Wi-Fi behaviour.
The HUD confirms artificial RTT, jitter (if enabled) and the authoritative seed.
Fixed-seed rooms accept only the creator/reconnecting client and their AIs.
Normal room links (`?network=1` or `?room=...`) remain random and use real network
timing; profile/production room behaviour and snapshot rate/payload are unchanged.
No test settings are forwarded to invites.

### Camera and lifecycle acceptance

- The camera fits the server's ground-plane elimination rectangle in world units,
  allowing for the 70-degree orthographic pitch. Its thin frame marks that same
  rectangle on screen; extra scenery may be visible on the spare axis. Rotate
  portrait/landscape during a round and compare with another phone. The visible
  frame should stay aligned to elimination, not change the server's rules.
- With `stream=1`, check three live sections, building/retiring queues returning
  to zero, forced builds/cleanup, and the PlayCanvas-tracked vertex/index buffer
  and texture allocation estimate. This is not total device VRAM or heap usage.
  Compare after 10, 30, and 60 arrivals, on a rematch, and after leaving/reopening.
  For a same-seed rematch the scenery and stream counters reset, but shared art
  assets and the capped reusable plain-leaf pool stay warm. The renderer releases
  decoded pictures after warm-up and releases graphics resources on leaving.
- In network practice turn/release steering repeatedly; compare metrics at 0 ms,
  80 ms and 80 ms plus 30 ms snapshot jitter. Then use two real devices in a normal
  room to check shared camera, elimination, recovery, reconnect and rematch. Record
  device, orientation, connection, test URL (no room codes), p95 and subjective
  driveability. Physical rendering/temperature/memory are still maintainer checks.

No new assets, runtime dependencies, production routes, extra snapshots, analytics,
paid services or deployment are introduced. Fixed and variable production cost
change is expected to be £0/month and £0/year; normal draft push CI only. The local
stream diagnostics are opt-in and use existing PlayCanvas counters. Leave the PR
in draft until physical tests and maintainer approval; no automatic deployment.


### First manual network practice result — 31 December 2026

Maintainer tested seed 4 / Rafter Climb / 0 ms **added** RTT on the phone over
unstable Wi-Fi. Camera framing 5/5, steering response 3.5/5, smoothness 5/5.
The match ended with six section arrivals, zero forced builds/cleanup, 17.1 ms
frame p95, three live sections, 19.2 MiB tracked GPU buffers/textures, 28 ms
average and 232 ms maximum estimated RTT, 309 ms average steering delay and
250 ms playback buffer target. Retain this as an adverse real-link reference;
it is not a stable-network baseline. The maintainer requested automation to
reduce the burden of manually driving each comparison.

### Automated network practice (development-only)

Append `&auto` to any private network practice URL above. Press **Start** once;
then the host car steers itself against the latest received authoritative
snapshot. The other three drivers are the server's normal AIs. The host is
still a WebSocket client: it sends ordinary, bounded-rate driving controls
through the same artificial RTT, snapshot jitter and playback metrics path as
manual practice. No server-side AI seat or local physics substitutes for the
host. Input sampling is capped at 25 Hz; it resumes on a fresh snapshot and
releases controls after a 600 ms snapshot gap or while the app is hidden.
The existing offline pilot policy is reused without changing race physics.

- `/loft.html?seed=4&section=rafters&rtt=0&metrics=1&stream=1&auto`
- `/loft.html?seed=4&section=rafters&rtt=80&metrics=1&stream=1&auto`
- `/loft.html?seed=4&section=rafters&rtt=80&jitter=30&metrics=1&stream=1&auto`

The HUD says **Autopilot** and manual controls are hidden. The host starts
another match with Rematch, preserving the private practice seed. Invited
rooms ignore the auto flag, and ordinary offline `?auto` still works as before.
Choose **Hide stats** to collapse both the stream and network metrics panels
without interrupting their recording, and **Show stats** whenever you want
to inspect them. They reopen automatically on match completion. No boundary
warning, elimination rule or track artwork is modified by this visibility control.

This probes transport, snapshot playback, streaming and memory, not subjective
human driving responsiveness: the controller reacts to the newest received
snapshot rather than the delayed displayed car. Auto steering direction changes
exercise the network steering probes; touch-to-send timing is not measured.
Real Wi-Fi conditions can still vary between runs. No production assets,
snapshot traffic, dependencies or services are added; any extra traffic is
limited to a deliberately opened development practice room.


First automated physical-phone baseline (31 December 2026, seed 4 / Rafter
Climb / 0 ms artificial RTT, real Wi-Fi): 53 streamed section arrivals, zero
forced builds or forced cleanup, frame interval p95 17.1 ms, three live
sections and 19.2 MiB engine-tracked buffers/textures at match end (the same
allocation estimate as the six-arrival manual run). Streaming peak 5.1 ms,
worst frame after streaming 23.9 ms, estimated RTT 16 ms average / 81 ms max,
playback target 60 ms, average auto steering probe delay 173 ms, won with all
three lives. The maintainer reported boundary messages were hard to interpret
with both panels covering the track; collapse them for the next observations.
This remains one device and one real-link run, not proof of whole-device memory
stability or a deterministic network benchmark.
