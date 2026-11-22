# Tabletop Rally · Milestone 1

Drive around Workshop Circuit solo or in a two-player room. The production archive includes `play.html`, which runs locally when opened in a browser after unzipping.

## Development

Use Node.js 22.18 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

## Two-player free drive

1. Run `npm run dev -- --host` and open Vite's **Network** URL on your first device.
2. Select **Create room** and copy the invite link to a second device on the same network.
3. Open the invite. Both devices should show **2 players connected**, with the other car in blue.

Use the Network URL even when creating the room from the development computer. The copied invite uses the address in the browser. Rooms also work with `npm run preview -- --host` after a build. The standalone HTML archive supports solo driving.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← / → or A / D | Left and right arrows |
| Accelerate | ↑ or W | Gas |
| Brake | ↓ or S | Brake |
| Return to start | R | Reset car |

Hold Gas and a steering button together. Ease off or brake before tight bends. The shoulder slows the car and the inner and outer rails contain it.

## Implementation

Phaser renders the track and toy car and manages the player-following camera. The TypeScript simulation advances at 120 fixed steps per second and handles throttle, braking, steering, lateral grip, shoulder drag and barrier response. The display speed is an arcade scale. All artwork is drawn in code. Vite serves in-memory rooms over WebSocket. The server applies the shared simulation to player inputs and broadcasts car states at 20 Hz. The client predicts its own car and smooths the remote car toward the latest state.

Online free drive supports two players with individual cameras. Race countdowns, lap rules, finishing order and shared-camera elimination are later milestones.
