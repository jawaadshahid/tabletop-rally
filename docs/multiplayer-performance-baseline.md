# Multiplayer performance baseline

## Review closed, 26 December 2026

**Decision.** The maintainer accepts the current multiplayer performance and driving experience. Keep the connection warning, adaptive buffer and brief visual coasting from [PR #117](https://github.com/jawaadshahid/tabletop-rally/pull/117). Defer further work on poor connections. There is no active follow-up for this review. Keep the current Render service, 20 Hz snapshots and WebSocket transport. These results give no reason to simplify Home Office or Kitchen.

### Physical phone playtests

One driver used the [steering ring](https://github.com/jawaadshahid/tabletop-rally/pull/119) in hosted Lap Race, with one circuit attempted per track and connection. The driver gave both tracks the same ratings out of five. The table includes the corrected Home Office predictability score.

| Connection | Steering | Smoothness | Predictability | Driveability | Mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mobile data | 4.5 | 5 | 4.5 | 5 | 4.75 |
| Unstable home Wi-Fi | 3 | 3 | 3.5 | 3.5 | 3.25 |

| Track | Connection | Steering mean / p95 (ms) | Snapshot gap p99 (ms) | Longest hold (ms) | Final buffer target (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| Home Office | Mobile data | 164 / 209 | 84 | 242 | 95 |
| Home Office | Wi-Fi | 258 / 308 | 209 | 200 | 150 |
| Kitchen | Mobile data | 154 / 176 | 64 | 84 | 60 |
| Kitchen | Wi-Fi | 269 / 342 | 230 | 716 | 150 |

The connection made a larger difference to this driver's experience than the track. Both Wi-Fi captures showed the warning and recorded coasting. The longest Wi-Fi gap between updates reached 915 ms on Kitchen. The game can soften a short interruption, but extending motion through a gap that long risks showing a car far from its server position. The maintainer accepts that trade-off for now.

These observations are a reference for the [track driveability check](../CONTRIBUTING.md#track-driveability-check). They do not establish universal thresholds, isolate the cause of the Wi-Fi delays or measure the improvement over an identical pre-change build. The Home Office Wi-Fi attempt missed the storage-box checkpoint. These runs did not establish collision recovery or Elimination behaviour.

## Hosted phone baseline, 25 November 2026

Recorded 25 November 2026 on the hosted Render build after [PR #4](https://github.com/jawaadshahid/tabletop-rally/pull/4), before the room UI changes. Both runs used the same Android phone and browser in an online room with one driver. The server sent snapshots at 20 Hz. The playback buffer target could vary from 75 to 150 ms.

| Metric | Wi-Fi | Mobile data (5G) |
| --- | ---: | ---: |
| Approximate run length | 34 s | 33 s |
| Snapshot arrival gap, average / maximum | 50 / 223 ms | 50 / 207 ms |
| Render frame gap, average / maximum | 16 / 28 ms | 15 / 18 ms |
| Total playback hold | ~34 ms across 2 frames | ~118 ms across 8 frames |
| Longest continuous hold | ~34 ms | ~118 ms |
| Buffer target at capture | 150 ms | 75 ms |
| Estimated steering delay, average / maximum | 250 / 284 ms (66 samples) | 169 / 208 ms (78 samples) |

The tester found Wi-Fi and mobile data hard to distinguish and noticed no pauses, jumps or visible catch-up. Steering delay measures a server-confirmed input reaching the buffered playback timeline and approximates visible response. A previous mobile-data run recorded a 589 ms snapshot gap. This run did not reproduce a gap of that size. Two-player collision and shared-camera elimination testing is pending.

For a repeat, use `&metrics=1`, reload for each connection, and capture the panel after about 30 seconds on the same section of track. Record any visible pause or jump as well as the panel readings.

## Two-driver captures, 28 November 2026

Both race modes were played with Android on 5G mobile data and iPhone on Wi-Fi. Lap Race was set to three laps. Metrics accumulate from room connection and include setup and both drivers confirming ready. The approximate windows below come from the snapshot counts and average gaps. Elimination ended sooner, so its shorter windows and smaller steering samples limit comparisons with lap racing.

| Mode | Device and connection | Capture window | Snapshot gap avg / max | Render gap avg / max | Playback hold total / longest | Buffer target at capture | Estimated steering avg / max |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lap Race | Android · 5G | ~37 s | 50 / 204 ms | 16 / 20 ms | ~92 / ~92 ms (6 frames) | 75 ms | 171 / 250 ms (49 samples) |
| Lap Race | iPhone · Wi-Fi | ~35 s | 50 / 251 ms | 17 / 32 ms | ~117 / ~83 ms (7 frames) | 75 ms | 186 / 248 ms (50 samples) |
| Elimination | Android · 5G | ~24 s | 50 / 225 ms | 16 / 21 ms | ~255 / ~125 ms (18 frames) | 75 ms | 196 / 257 ms (12 samples) |
| Elimination | iPhone · Wi-Fi | ~19 s | 50 / 63 ms | 17 / 46 ms | 0 / 0 ms | 75 ms | 166 / 183 ms (6 samples) |

The Android Lap Race retest replaces the earlier interrupted capture. That earlier capture showed the track rendering in a narrow strip after rotation. The two phones used different connections, so the table describes the observed runs and does not isolate the effect of the network. The tester reported no snap-back or camera jumps during sustained bumper contact, variable steering response with no major impact, and one unreproduced iPhone right-steering lock.

## One-room capacity baseline, 29 November 2026

Hosted Render practice room, two connected phones, one car driven at a time. The iPhone used Wi-Fi and the Android used 5G in separate approximately 30-second runs. Server figures use complete 10-second windows. Both run pairs averaged 400 sends per driving window. Stationary figures describe room traffic, including the final car state.

| Run | Driving payload per 10 s | Stationary payload per 10 s after driving | Server send p99 range | Client arrival p95 / p99 | Estimated steering avg / max |
| --- | ---: | ---: | ---: | ---: | ---: |
| iPhone · Wi-Fi | 80,648 B | 8,344 B | 57.28–57.50 ms | 59 / 63 ms | 159 / 188 ms (46 samples) |
| Android · 5G | 80,633 B | 8,378 B | 57.31–57.92 ms | 61 / 67 ms | 182 / 246 ms (60 samples) |

Stationary rooms sent 40 snapshots per 10 seconds across both connections, down 90% from driving. Both phones reported zero playback holds and a 75 ms buffer target. There was no socket backlog, coalesced snapshot interval, or discarded simulation time in these runs. The Android driving windows ended at 14:25:44 and 14:25:54 UTC. The iPhone windows ended at 14:20:44 and 14:20:54 UTC. These captures establish a one-room reference and do not isolate phone model from connection type.

## Scripted hosted capacity baseline, 29 November 2026

The load generator ran against the Render service at 20 Hz with two simulated drivers per practice room. Client metrics cover each full run. Server metrics use complete ten-second windows within the client measurement period.

| Active rooms | Idle rooms | Duration | Sends per server window | Server send p99 range | Active client arrival p99 | Server event-loop utilisation | Client payload |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 60 s | 400 | 57.1–57.5 ms | 59.5 ms | 1.2–1.6% | 0.70 MB |
| 1 | 4 | 60 s | 560 | 57.3–57.8 ms | 60.4 ms | 1.6–2.3% | 0.83 MB |
| 5 | 0 | 60 s | 2,000 | 57.2–57.6 ms | 58.7 ms | 2.1–2.4% | 3.40 MB |
| 10 | 0 | 60 s | 4,000 | 57.0–57.9 ms | 59.2 ms | 3.1–3.5% | 6.81 MB |
| 20 | 0 | 60 s | 8,000 | 56.9–57.6 ms | 59.3 ms | 5.5–6.5% | 13.66 MB |
| 20 | 0 | 300 s | 8,000 | 56.9–57.8 ms | 59.8 ms | 5.3–6.8% | 70.90 MB |
| 40 | 0 | 60 s | 16,000 | 57.0–57.4 ms | 60.1 ms | 9.5–10.1% | 27.40 MB |

The five-minute run measured 15:12:43.089–15:17:43.100 UTC. All 29 complete server windows sustained 8,000 sends. The longest server send gap was 64.0 ms and simulation batch p99 ranged from 0.178 to 0.338 ms. The client received 240,000 snapshots. None of the runs reported socket backlog, backlog disconnects, coalesced snapshot intervals, discarded simulation time, or client failures.

The 40-room run measured 15:22:44.139–15:23:44.156 UTC. All five complete server windows sent 16,000 snapshots to 80 connected drivers. The longest server send gap was 62.9 ms and simulation batch p99 ranged from 0.392 to 0.454 ms. The client received 96,080 snapshots. No backlog, disconnects, coalesced intervals, discarded simulation time, or client failures were reported.

Verified workloads are 20 concurrent two-driver practice rooms for five minutes and 40 for one minute. The capacity ceiling and performance with more drivers per room remain unmeasured.

For future hosting decisions use the [beta review](operations.md#beta-review). Keep this historical test separate from live service measurements.
