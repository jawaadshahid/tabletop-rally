# Ball Pit Brawl

This is a human-only room mode for two to four people. The host chooses Battle in the room lobby. This selects the only arena, Ball Pit Brawl. Set computer drivers to zero first. The host can adjust lives before the guests ready up. Returning to the lobby ends the match for everyone. Leaving forfeits only your own place.

## Local Windows CMD

Use Node 22.20+ (including native TypeScript support) and a clean checkout. Skip npm ci if dependencies are already installed and in use.

```bat
cd /d C:\dev\tabletop-rally
git switch feature/ball-pit-brawl
npm ci
npm run dev -- --port 5186 --strictPort
```

Open [the lab](http://localhost:5186/projectile-lab.html) or [the game](http://localhost:5186/). The lab HTML is a development entry only. For LAN testing stop the loopback server with Ctrl+C and run the following on a trusted private network.

```bat
ipconfig
npm run dev -- --host 0.0.0.0 --port 5186 --strictPort
```

On both phones use the PC's private IPv4 address instead of localhost. Start a room on the first phone and open its invitation on the second. For two clients on one PC use separate browser windows with independent sessions. Do not duplicate a tab with the same resume key.

## Projectile lab

Pick a preset, pause and step, or drive with arrows and Shift. Drag to steer and accelerate using the saved stick or bar preference. Space fires. Save pose and Repeat compare altered coefficients with a ghost of the previous trail on the same scale. Export JSON writes the last release to the text area. Paste a v1 recording and import to launch again. Intercept enables experimental shot collisions only here. Reload to clear lab state.

The clock advances in 1/120 s steps. Launch uses 90% of 435 plus forward speed, floored at 50, full lateral momentum and yaw, slip decay 0.10 s and yaw decay 0.45 s. Guidance starts at 0.15 s, ramps over 0.55 s and limits lateral acceleration to 1,600. Normal, homing and bouncing missiles live for 4, 6 and 8 seconds. Bouncing retains 90% on each of three reflections. The car and rocket hit volumes are simplified. Floor tests sample at most two units apart.

## Two-phone checklist

1. Check the stick and the steering bar in portrait and landscape. Drive through stars. The middle star offers triple, homing or pulse. The pads recharge in 10 seconds.
2. Tap the item or press F or Space. For homing, tap again to cancel or tap a driver's numbered marker to launch. Hold steering while swapping from gas to fire. Check the warning on the other phone, shield, self-hit, stun and protection.
3. Try all four switches. Leave a switch and return after cooldown. Check train warning, ball push, hand strike and temporary cover. Test ramps and the raised centre from both sides.
4. Disconnect briefly and resume. Check elimination, spectator view with three people, last survivor or draw, rematch, return to lobby, Lap Race and Elimination.
5. Test normal conditions and append `&battleLag=1&metrics=1` to each local room URL for 80 ms simulated round trip with up to 30 ms signed inbound jitter. WebSocket ordering can reduce negative jitter. Capture frame gaps, holds, steering and actual device details. The dev-only server option `set BATTLE_FAST=1` before launch starts at 175 seconds. Clear with `set BATTLE_FAST=` and restart. Contraction starts at 180 s, reaches 65% at 240 s, 15% at 300 s and zero at 315 s.

## Checks

```bat
node --test test/battle.test.mjs test/battle-rooms.test.mjs
npm test
npm run build
node scripts/check-track-assets.mjs
if exist dist\projectile-lab.html echo ERROR lab included
node scripts/battle-benchmark.mjs laps
node scripts/battle-benchmark.mjs battle
```

The benchmark runs 36,000 fixed steps and encodes 6,000 shared snapshots per mode in separate processes. It uses four scripted controls on Nursery Lap or Battle, replenishes Battle lives and ammo, triggers hazards and mixes mines with repeated triple fire. It measures simulation step percentiles, whole-process peak RSS and JSON payload per recipient. It excludes transport, deployment and actual billing. Use multiple runs under comparable load. No external assets or services were added.

Battle defaults off in preview and hosted rooms. The server reads LEDGE_BATTLE at startup. Setting it to 0 and restarting disables Battle. Only a development Vite server accepts the accelerated start environment option. No client command sets time, items, hit results or life totals during play.
