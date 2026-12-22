# Tabletop Rally

Launch on a random track, or pick a specific one with **Choose track**. **Play with friends** opens a new room on the current track.

Drive Desk Drop or Checkmate Chase solo, or race up to four drivers in Lap Race and Elimination.

## Garage Shed (new engine preview)

A long track modelled, lit and baked in Blender, on its own page so the main game is unchanged. It drives like Desk Drop and uses the same camera: drive across the blade of an upturned lawn mower and jump off it, climb a scooter and a plank onto the workbench, slalom through paint tins and spills, drive through a toolbox drawer, then run in the dark under the bench. Each car has its own engine note, tyres squeal when they slide and squelch through wet paint, whatever a car hits sounds like what it is made of (`impacts.ts`), bumps knock, landings and crashes thump by how far the car dropped, a car that falls too far flips the way it was going and turning, more times the faster and harder it lands (`tumble.ts`), the pressure washer and the mower's blade can be heard coming, and nine background tunes play in turn; the buttons at the top switch the car sounds off and open a playlist, to pick a tune or turn the music off. All of it is synthesised in the browser (`src/garage/sound.ts`, `engine-sound.ts`, `music.ts`), starting at the first key or touch. The page has its own look (`src/garage/garage-ui.css`), with a map of the course (`course-map.ts`). Run `npm run dev` and open `/garage-shed.html`. See [art/garage/README.md](art/garage/README.md) for the course and the Blender pipeline.

Up to four drivers can share a garage: press the friends button, open a shared garage and send the link (`/garage-shed.html?room=…`). The server moves the cars, so everyone bumps the same cars and loose objects and is caught by the same traps. Everyone can drive about while they wait. Once the guests are ready, the host starts a three-lap race with a countdown, running positions and finishing times. A driver who has finished watches those still racing, and changes driver with left and right or the arrows on screen. Or the host picks Elimination, with the main game's rules: everyone shares one view that follows the leader, a second outside it or a crash costs one of three lives, and each round starts near where the last one ended. A wedged car can be put back on the track during the race. A driver who loses their connection is put back in their place when it returns (the server keeps it for at least 15 seconds); if one leaves for good, the race goes on while two or more remain, and anyone who arrives during a race joins once the others are back in the lobby. Everyone brings the car they picked (two may pick the same; anyone who has not picked gets a different one), with their name over it, a dot in its colour on the map, and its engine, tyres and knocks heard from where it is. These rooms never appear in the main game's track list or lobby.

## Development

Use Node.js 22.18 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

## Multiplayer race

1. Run `npm run dev -- --host` and open Vite's **Network** URL on your first device.
2. Select **Play with friends**, enter your name and use **Invite a friend** to invite the other drivers. Each screen marks the local driver with **You**.
3. The host chooses a mode, picks a track, and reviews the starting grid. Once all guests are ready, the host starts the race. After the match, everyone can agree to a rematch, or any driver can return the room to the lobby.

Use the Network URL even when creating the room from the development computer. The copied invite uses the address in the browser. Rooms also work with `npm run preview -- --host` after a build. The standalone HTML archive supports solo driving.

### Room voice chat

Open **Voice chat** in a room and choose **Join voice**. The browser requests microphone access, and the microphone starts muted. Each driver can mute their microphone or mute individual participants locally. Leaving voice or disconnecting releases the microphone. Voice shares room membership with the race and sends audio over WebRTC.

Voice requires HTTPS on phones. For cross-network playtests, configure `RALLY_STUN_URLS` with comma-separated STUN URLs and `RALLY_TURN_URLS` with comma-separated TURN URLs. Set `RALLY_TURN_SECRET` to the matching coturn REST shared secret on the game server, which issues short-lived credentials to joined drivers. Without relay configuration, peers need a usable direct route. Test across Wi-Fi and mobile data before relying on voice for remote sessions.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← / → or A / D | Slide horizontally on the left |
| Accelerate | ↑ or W | Gas |
| Brake / reverse | ↓ or S | Brake |
| Boost | Left Shift | Boost |
| Recover | R | Recover car |

Slide between pedals without lifting your thumb. Boost includes acceleration. A full charge lasts about three seconds on the ground. Release boost to recharge.

For a tighter turn, tap Brake as you steer into a corner at speed. On desktop, keep Gas held while tapping Brake. On touch, slide back to Gas or Boost. Keep turning to hold the slide. Straighten up or ease off to regain grip gradually. The game gently countersteers during a slide.

Drifting requires a brake tap even at full steering lock under boost. Braking at normal top speed or faster briefly locks the wheels even on a straight. Only sideways slides earn extra charge while boost is off. The desktop meter shows the remaining boost in the lower right.

## Implementation

Both tracks use PlayCanvas with WebGL 2. Physics advances at 120 Hz. The server runs the same track simulations for practice, Lap Race and Elimination.

## Adding tracks

Define the route with `defineCourse` in `src/route.ts` and register the ID and course in `src/courses.ts`. Add the race simulation in `server/rooms.ts`, a room renderer in `src/main.ts` and a solo adapter in `src/solo-drive.ts`. Keep the same track ID on the wire. Test lap order, restarts, camera bounds and four-car grids.

## Hosted playtest

Use one Node.js 22.18+ web service for both the built page and the WebSocket rooms. Rooms live in process memory, so run one instance for this playtest.

| Service setting | Value |
| --- | --- |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `node server/start.ts` |
| Health check path | `/healthz` |

The server listens on the host-provided `PORT`, or 8080 locally. For a local production smoke test, build and run the start command, then open `http://localhost:8080`. The host should provide HTTPS and forward WebSocket upgrades on the same hostname. Code and models are sent gzipped, packed once in the background after the server starts. Deploys and restarts close active rooms.

For the remote playtest, open the public HTTPS URL on one phone, create a room, and open the invite on a second phone with Wi‑Fi off. Complete a race and rematch, checking steering response, remote-car motion, countdown and finishing order.

### Multiplayer timing playtest

Add `metrics=1` to the online room URL (for example, append `&metrics=1` to your invite link). The panel shows snapshot-arrival gaps, render-frame gaps, approximate total and longest continuous hold at the latest snapshot, the current playback buffer target, and steering delay. Steering delay is measured from sending a steering change to rendering the first buffered snapshot marked with that input. This is a proxy for visible response: interpolation can show a response sooner, and very short inputs can be superseded before appearing in a snapshot.

Playback starts with a 75 ms target. Repeated late arrivals raise it in 25 ms steps up to 150 ms. It returns gradually to 75 ms once arrivals settle. After a stall, playback speeds up briefly on the shared timeline. A backlog beyond 500 ms can still skip ahead.

Once the guest is ready, use **Reset metrics** on each phone before starting. This clears the panel’s counters and arrival-gap percentiles without changing the connection or playback buffer. Keep the game in the foreground, drive the same section for about 30 seconds on Wi-Fi and then on mobile data, and capture the panel from each run. Try a few distinct left and right presses while moving. The metrics freeze when the match ends. Use **Share metrics** on the results screen to send or copy the timings. The game sends no analytics reports.


### Capacity-test logs

Set `RALLY_PERF_LOG=1` on the game service for the test. In Render, add it under the service’s **Environment** settings and save before testing. Filter the service logs for `rally-performance`. Each JSON line covers roughly 10 seconds and includes active rooms and drivers at the end of the window, simulation batch duration, snapshot broadcast gaps, catch-up steps, coalesced intervals, discarded simulation time, WebSocket application payload bytes and backlog, and Node event-loop measurements. A simulation batch covers all rooms stepped during one timer callback. WebSocket byte counts exclude framing and transport overhead. The event-loop delay histogram uses a 10 ms sampling resolution.

Record the test’s start and end times and compare the log windows with Render CPU, memory, and outbound bandwidth. Keep the snapshot rate at 20 Hz for the baseline. Remove `RALLY_PERF_LOG` after testing to stop the periodic summaries.


Active rooms broadcast at 20 Hz. Stationary practice rooms and finished races send a 2 Hz keepalive snapshot and send player, readiness, reset, and race-state changes on the next broadcast. Intentional idle gaps are excluded from the phone’s snapshot-gap and playback-hold metrics. Server snapshot-gap summaries measure active broadcasts, while payload bytes include all sends. Snapshots use a compact wire format and retain full numeric precision.

### Scripted multi-room capacity test

From a checkout with `npm ci` completed, use Node 22.18 or newer. The script opens two WebSocket drivers per room in practice mode and generates steering inputs for active rooms. Idle rooms connect both drivers without sending controls. Start the local server as described above, then run:

```sh
node scripts/load-rooms.mjs --active 1 --idle 2 --seconds 20
```

For an isolated hosted test, pass its base URL with `--url`. Enable `RALLY_PERF_LOG=1` on that service first. Keep snapshot rate and instance size fixed. Run one active room as a reference, then test one active room plus increasing idle counts, then increasing active counts. Use separate 60-second runs at each size. Begin at 1, 5, then 10 rooms and increase only while server timing is near the one-room baseline and backlog/disconnects remain zero. The script stops automatically and closes its sockets. Ctrl+C also stops the run.

The script prints UTC start and end times and separate totals for active and idle clients. Use full server log windows between those times and compare snapshot send p99, catch-up, payload throughput, and socket backlog. Check `movingSamples` to confirm the scripted cars actually moved. The script measures practice-room server capacity. A phone in a separate room can check perceived play quality under the same load.
