# Tabletop Rally · Milestone 1

Drive a single toy car around Workshop Circuit in the browser. The production archive includes `play.html`, which runs locally when opened in a browser after unzipping.

## Development

Use Node.js 22.18 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← / → or A / D | Left and right arrows |
| Accelerate | ↑ or W | Gas |
| Brake | ↓ or S | Brake |
| Return to start | R | Reset car |

Hold Gas and a steering button together. Ease off or brake before tight bends. The shoulder slows the car and the inner and outer rails contain it.

## Implementation

Phaser renders the track and toy car and manages the player-following camera. The TypeScript simulation advances at 120 fixed steps per second and handles throttle, braking, steering, lateral grip, shoulder drag and barrier response. The display speed is an arcade scale. All artwork is drawn in code and the prototype runs without a backend.

The milestone is a single-car free-drive sandbox. Multiplayer rooms, lap rules and shared-camera elimination are later milestones.
