# Tabletop Rally · Milestone 1

Drive solo on Workshop Circuit or choose from eight circuits in a room with up to four drivers. Lap Race and Elimination each support two to four drivers. The production archive includes `play.html`, which runs locally when opened in a browser after unzipping.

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
| Steer | ← / → or A / D | Left and right arrows |
| Accelerate | ↑ or W | Slide up |
| Brake / reverse | ↓ or S | Slide down |
| Return to start | R | Reset car |

You can steer and accelerate at the same time. Ease off or brake before tight bends. Rails contain the cars. At the far bend, the painted outer edge opens onto a timber recovery area with the same grip and speed as the road. Workshop Circuit uses the same layout in solo, Lap Race, and Elimination.

On touchscreens, start a touch on or near either slider, then drag from where your thumb landed. Move horizontally on the left for steering. On the right, drag up to accelerate or down to brake and reverse. A short drag gives partial input and a longer drag reaches full input. Lift your thumb to return to neutral.

## Implementation

Phaser renders the track and toy car and manages the player-following camera. The TypeScript simulation advances at 120 fixed steps per second and handles throttle, braking, steering, lateral grip and barrier response. All artwork is drawn in code. Vite serves in-memory rooms over WebSocket. The server applies the shared simulation to player inputs and broadcasts car states at 20 Hz. Phones send control states and render the cars and the shared camera from the same buffered snapshot timeline. Online steering waits for the server. Offline solo still uses local simulation.

Online practice and lap races use individual cameras. The server counts clockwise laps by validating ordered checkpoint crossings and freezes each car at the finish. After an unexpected disconnect, the same tab can reclaim its car for up to 15 seconds while the race continues. If the driver does not return, the room goes back to the lobby. Elimination uses a server-controlled 736 × 414 shared frame. Each driver starts with three lives. A driver has one second to recover outside the frame, with a text warning. On the longer courses, the shared camera prefers the leading car that is close to the marked route. On expiry they lose one life and sit out until the end of the round. The last active driver wins the round. Drivers with lives left line up near the winner for the next round. Drivers with zero lives spectate, and the last driver with a life wins the match. On touch devices, rotate to landscape before confirming ready for Elimination. Changing race mode clears readiness.

## Longer circuits

Dinner Dash descends from a table to the floor. Desk Drop uses the approved four-desk layout, with editable masking-tape geometry baked into the 20-degree view. Rulers span three gaps, and the book ramp sends cars across an actual jump to the lower sorting table. Stay on the furniture: in Lap Race, a fall returns you to the last safe section without adding progress. In Elimination, a completed fall costs a life. Dune Run and Garden Switchback cross narrow bridges. Pocket Circuit links two pockets. Checkmate Chase and Workbench Relay use furniture and props to shape the route. The long circuits have painted boundaries with open shoulders, solid obstacles where shown, and themed spills and boost pads.

Lap Race returns a driver to the last safe stretch without advancing checkpoints. Its pocket transitions are immediate. In Elimination, cars that enter a pocket wait safely while remaining active drivers catch up. Once the active field is in, the view pans across and cars emerge in order.

## Hosted playtest

Use one Node.js 22.18+ web service for both the built page and the WebSocket rooms. Rooms live in process memory, so run one instance for this playtest.

| Service setting | Value |
| --- | --- |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `node server/start.ts` |
| Health check path | `/healthz` |

The server listens on the host-provided `PORT`, or 8080 locally. For a local production smoke test, build and run the start command, then open `http://localhost:8080`. The host should provide HTTPS and forward WebSocket upgrades on the same hostname. Deploys and restarts close active rooms.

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

### Checkmate Chase

Choose **Checkmate Chase** from the Solo Drive track picker or the multiplayer lobby. It uses the same PlayCanvas scene and race simulation for both modes. Follow the tile cues to the Jenga bridge, then turn through the card arch. The ladder and snake form an optional route that rejoins before the dice tray. The dominoes, bridge shoulders, rolling props and spring paddle are simulated by the room host. Prop changes carry through elimination rounds and reset when a new match starts.
