# Multiplayer performance baseline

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
