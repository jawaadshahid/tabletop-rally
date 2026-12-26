# Tabletop Rally

The game appears to drivers as **Ledge GP**.

The game opens on its main menu. **Solo drive** leads to the track, then the car, then the drive, with a random track suggested first. **Play with friends** opens a new room. **Garage** stands the cars on a table: swipe, scroll, or use the arrows or dots to turn to one, then confirm it. The same garage opens wherever a car is chosen. A link that names a track, such as `/?track=games`, starts driving at once. Pause a solo drive with the pause button or Escape to resume, change track or car, open settings or return to the main menu.

Drive Study, Games Room, Garage Shed, Bathroom, Garden, Kitchen or Nursery solo, or race up to four drivers in Lap Race and Elimination. Study is the track called Home Office in the code and guides.

## Garage Shed

Garage Shed is available in solo, Lap Race and Elimination. Open `/?track=garage` or pick it from Choose track. Choose any of the thirteen Blender cars in the garage, from the main menu or while paused. In rooms, choose before joining or press your car’s picture in the lobby. Each car uses its driver’s room colour. The mower blade, pressure washer, home gym, spills and loose props use the Blender export described in [art/garage/README.md](art/garage/README.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for branch, testing and [pull request readiness](CONTRIBUTING.md#pull-request-readiness) guidance. Keep work-in-progress PRs in draft. Authorised contributors can merge finalised PRs after the author checks and CI pass; independent review is optional.

## Development

Use Node.js 22.18 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

### Start a network driving test

Run `npm run dev:network` on a trusted network. Vite opens the game locally. On a phone connected to the same Wi-Fi, open the **Network** address printed in the terminal. Both addresses default to `/?rtt=80&metrics=1`. Look for **80 ms** under the track name and the **Reset metrics** button. Turn and release the steering to collect samples.

Use `/?rtt=0` for a comparison with no added delay, or `/?metrics=0` to hide the panel. Room invites keep their own settings. With ordinary `npm run dev`, `?metrics=1` alone leaves you in offline solo. Include `rtt` to start network practice.

### Automatic delivery test

Run `npm run dev:diagnostics` on trusted Wi-Fi. Start on the computer using the Local address, then use the Network address on a phone. Test one device at a time. Keep the game visible and the screen awake. Choose **Start test**, then **Save report** after both runs. No driving or screenshots are needed. Files stay on the device and contain timings and the coarse/fine pointer category, without driver names, room codes or addresses.

- The test uses two fresh private Home Office rooms, first with 0 ms and then 80 ms added RTT. Each has 5 seconds of warm-up followed by 60 seconds of measurements, at the normal 20 Hz. Steering alternates every half second with straight sections. Collisions are expected. This measures delivery, not lap performance. Switching tabs discards the interrupted run and offers a retry.
- With regular Vite development use `/?delivery=1` for the same test. Invitations bypass diagnostics. The test fixes the course and timings regardless of other parameters. Use `/?delivery=0` to return to regular play.
- For a separate hosted comparison, the Node service must be running this build with `RALLY_DELIVERY_TEST=1`. Visit `/?delivery=1` for one run with no artificial delay. Remove the variable afterwards. Leave it unset for normal operation. A normal client never receives the extra timing fields.
- Compare the JSON reports using the same phone orientation. `serverSend` measures gaps at the server before encoding. `serverLoopPeak` is the longest simulation timer interval since the prior broadcast. `rawDispatch` measures WebSocket message callbacks before parsing, and `playbackArrival` measures delivery after emulation and decoding. Only intervals from the same clock are compared. The 80 ms run requests 40 ms per leg. Compare `inboundDelay`, `outboundDelay` and the independent 40 ms timer's lateness.
- `samples` preserve all consecutive active snapshot intervals. `at` is milliseconds from sample start at browser dispatch. Idle gaps are excluded. `bursts` flag gaps of at least 100 ms followed by dispatches at most 5 ms apart. `incidents` aligns holds, long frames and timer overruns with that timeline. A raw gap with regular sends may reflect Wi-Fi, transport queues or browser scheduling. A gap appearing only after emulation suggests checking callback delay. This cannot identify individual TCP packets or prove a specific network cause.

### Solo network practice

For new tracks and changes that affect driving, follow the [track driveability check](CONTRIBUTING.md#track-driveability-check). Compare `rtt=0` and `rtt=80` with `metrics=1` on both runs.

Run `npm run dev -- --host` and open `/?track=desk&rtt=80&metrics=1` on the Vite address. This starts a one-driver practice room automatically. The number on the HUD is added round-trip time in milliseconds. Each control and recovery travels for half that delay, and each incoming snapshot travels for the other half. The local server runs the usual physics, snapshot schedule and playback buffer. The car keeps moving while menus are open. Practice replaces the solo lap timer.

- Omit `rtt` for normal solo. Use `rtt=0` for the real room pipeline with no artificial delay. Try 80 and 150 on the same corner. Whole numbers from 0 to 500 are accepted. Choose track keeps the setting. Invites and production builds ignore it.
- Hold gas, turn, briefly brake and return to gas, then straighten. Compare the same manoeuvre after resetting metrics. The Steering row measures direction changes and releases through the displayed snapshot. It misses changes in thumb pressure within a turn and inputs overwritten before a snapshot. Interpolation can show motion earlier.
- Compare `/?track=desk&rtt=80&metrics=1` with `/?track=desk&rtt=80&metrics=1&jitter=30`. In development practice, `jitter` adds 0–250 ms to every twentieth incoming snapshot (about once per second while driving). Try 95 to delay more than one interval. Later messages wait behind it in order. Default is zero. Room invites and production ignore it.
- Remove `metrics=1` for a clear screen. Local network and device delays still apply. This does not simulate packet loss or a loaded host.

## Multiplayer race

1. Run `npm run dev -- --host` and open Vite's **Network** URL on your first device.
2. Select **Play with friends**, enter your name and use **Invite a friend** to invite the other drivers. Each screen marks the local driver with **You**.
3. The host picks a mode when creating the room, and can change the mode and track in the lobby. Once all guests are ready, the host starts the race. During countdown or racing, any driver can select **Leave race → Back to lobby** to end the race and keep the group, voice chat and invite together. Only **Leave room** exits to the main menu. After the match, everyone can agree to a rematch or return to the lobby.

Use the Network URL even when creating the room from the development computer. The copied invite uses the address in the browser. Rooms also work with `npm run preview -- --host` after a build. The standalone HTML archive supports solo driving.

### Elimination lives

On the starting grid, the host can set each driver’s starting lives from 1 to 10 (default 3). Everyone sees the allocations before confirming readiness; changing any allocation clears previous confirmations. The chosen counts apply to all tracks and are kept for rematches. To change them after a race, return to the lobby. A permanently departing driver’s allocation is cleared, while reconnecting drivers retain theirs.

### Elimination boundary

Before each round, the server selects one common boundary shape from the active drivers’ gameplay viewport sizes. The original 760 × 427.5 area stays constant; the shape can range from 1:3 portrait to 3:1 landscape, balancing the widest and tallest screen ratios. The full boundary remains visible on every screen. Turning or resizing a device during a round changes its displayed fit but not the elimination limits; the latest reported sizes take effect in the next round. Drivers who are out of the match do not influence the next boundary. Rooms with a missing viewport report retain the original 16:9 boundary for compatibility.

### Room voice chat

Before public release, review the [pre-launch checklist](docs/pre-launch.md) for voice eligibility, age checks and profile privacy.

Open **Voice chat** in a room and choose **Join voice**. The browser requests microphone access, and the microphone starts muted. Each driver can mute their microphone or mute individual participants locally. Leaving voice or disconnecting releases the microphone. Voice shares room membership with the race and sends audio over WebRTC.

Voice requires HTTPS on phones. When no coturn server is configured, joining voice uses [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) for public address discovery. The discovery service sees the user's IP address and does not carry audio. Set `RALLY_STUN_URLS` to a comma-separated list to override this default or an empty string to disable STUN. Configuring coturn disables the default STUN service.

#### Cloudflare TURN on Render

For Wi-Fi and cellular networks that block direct audio, create a [Cloudflare TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/) under **Realtime → TURN Server**. On the Render game service, open **Environment** and set both server variables.

| Variable | Value |
| --- | --- |
| `CLOUDFLARE_TURN_KEY_ID` | TURN key ID |
| `CLOUDFLARE_TURN_API_TOKEN` | Secret for that TURN key |

Save and deploy. Keep both values out of source control, browser configuration and logs. The server requests one-hour credentials on joining voice and refreshes them five minutes before expiry while joined. Browsers can still use direct connections. If either setting is absent Cloudflare TURN stays disabled. If the API fails, voice uses available routes and retries credential retrieval after a minute.

Test with two drivers on separate networks. Check the selected candidate pair in browser WebRTC diagnostics for a `relay` candidate when direct paths are blocked. Monitor [Cloudflare usage](https://developers.cloudflare.com/realtime/pricing/) as anyone who can join a room and opt into voice can obtain temporary credentials.

#### Optional coturn configuration

For a self-hosted relay, configure `RALLY_TURN_URLS` with comma-separated TURN URLs. Set `RALLY_TURN_SECRET` to the matching coturn REST shared secret on the game server, which issues short-lived credentials to joined drivers. Without relay configuration, peers need a usable direct route. Test across Wi-Fi and mobile data before relying on voice for remote sessions.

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

All tracks use PlayCanvas with WebGL 2. Physics advances at 120 Hz. The server runs the same track simulations for practice, Lap Race and Elimination.

## Adding tracks

[Standard track additions](CONTRIBUTING.md#choose-the-scope) need no separate maintainer decision. Choose an unused ID and keep existing tracks intact.

Define the route with `defineCourse` in `src/route.ts` and register the ID and course in `src/courses.ts`. Add the race simulation in `server/rooms.ts`, a room renderer in `src/main.ts` and a solo adapter in `src/solo-drive.ts`. Keep the same track ID on the wire. Run the [track driveability check](CONTRIBUTING.md#track-driveability-check) and test lap order, restarts, camera bounds and four-car grids.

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

Steering p95 and p99 show the slower confirmed changes. Touch → send measures a joystick direction event to queuing the input, before any simulated transit. Input → tick and Tick → send measure server receipt to first application and application to snapshot preparation. Est. RTT subtracts those two durations from send to first matching arrival. It includes queues, encoding, client processing and simulated delays. Arrival → frame measures actual playback wait for the confirmed change. This excludes display scanout. Each row counts its own samples, so averages can cover different changes. Without metrics, clients send no probes.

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

## Driver settings and audio

Open **Settings** from the main menu or the pause menu in solo, or with the sliders button in the lobby or a race. Audio and Profile are separate tabs. Guests can keep playing without an account. Guest audio settings stay in this browser. On Render by default, choose **Save profile** for a profile on this device. Where server accounts are enabled, choose **Register profile** to store a display name, default car, effects selection, song and volumes. Copy the private code before closing the dialog. It is shown once and anyone with it can sign in. There is no email or lost-code recovery. Sign in on a second device through the same settings or from an invite before joining. Sign out on shared devices.

**Save defaults** updates the profile. Name and car apply when entering a new room or launching solo. Room edits take precedence for that session. Audio previews immediately. Select all sounds or hazards only, and move either volume to zero to mute it. The nine-song Garage Shed playlist starts muted by default. Raise Music to hear the selected first song. The jukebox then plays through the full list and wraps around. Sound needs a browser interaction. Joining voice mutes music and plays effects at 8% of the selected volume until leaving or disconnecting, including while the mic is muted.

### Hosting and privacy

[Configure driver profiles on Render](docs/driver-profiles.md) for browser storage or optional cross-device accounts. Render defaults to browser storage. Development defaults to SQLite in the user's home directory. Drivers can edit or delete their profile in settings. Server profiles expire after 180 days of inactivity. Review the privacy checklist in the guide before public launch.
