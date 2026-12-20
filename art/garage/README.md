# Garage Shed: Blender track pipeline

Garage Shed is the first track built in Blender instead of in code. It runs on a
separate preview page (`garage-shed.html`), so Desk Drop, Checkmate Chase,
rooms and the server keep working exactly as before.

![Overview](renders/overview.png)

## Look at it in your browser

```sh
npm ci
npm run dev
```

Then open **http://localhost:5173/garage-shed.html**. Drive with the arrow keys
or WASD; R puts the car back on the road.

- `?quality=high` turns on 4× MSAA, ambient occlusion (SSAO) and full-resolution rendering. It is the default on desktop.
- `?quality=low` is the phone setting and the default on touch screens.

## How it fits together

```
garage-shed.blend ──export_garage.py──►  src/assets/garage/
   Visual       ─► garage-shed.glb        one joined mesh: materials, UVMap (detail) + Lightmap UVs
   (Cycles bake) ─► garage-lightmap.png   sun, bounce light and AO, RGBM encoded
   (panorama)    ─► garage-env.png        360° render of the shed for reflections
   Route/Collision/Markers ─► garage-track.json   gameplay data in game units
                ─► art/garage/renders/reference.png, overview.png   Cycles stills to compare against
```

In game (`src/garage/garage-render.ts`):

- **Static scene**: GLB materials with the baked lightmap on UV1. This is where the
  soft shadows, bounce light and contact darkening come from, at almost no cost on phones.
  Static meshes are masked out of real-time lights so nothing is lit twice.
- **Cars**: one real-time light aimed like the Blender sun, plus image-based lighting
  from `garage-env.png`, so the paint reflects the shed.
- **Post-processing** (PlayCanvas `CameraFrame`): AgX tone mapping (the same as the
  Blender renders), light bloom, vignette and a little vibrance. Add SSAO and MSAA on high quality.
- **Gameplay** (`src/garage/garage-physics.ts`): the shared `stepCar` handling, timber rails
  from the route width, box colliders, checkpoint gates and lap timing.

## Scene contract

`export_garage.py` relies on these collections and names in the .blend:

| Collection | What goes in it | Exported as |
| --- | --- | --- |
| `Visual` | Everything you see in game | GLB + baked lighting |
| `BakeOnly` | Ceiling, the two near walls and the sky behind the window. They bounce or emit light in the bake but would block the camera | Nothing (lighting only) |
| `Lights` | Blender lights for the bake | Baked into the lightmap |
| `Route` | `TrackCentre`: closed poly curve along the middle of the road, custom property `half_width` (metres) | `points`, `halfWidth` |
| `Collision` | Invisible boxes the cars bump into (rotate around Z only) | `colliders` |
| `Markers` | `Start` empty (custom property `heading`, radians) and `Gate.1`, `Gate.2`… checkpoints in lap order | `start`, `gates` |

Units are metres, Z up, floor at Z = 0. The car is a toy about 7 cm long, so the
shed is at real scale. The game camera looks from the +X / −Y corner. Keep tall
things on the −X and +Y sides or in `BakeOnly`.

UVs: props get world-space box-projected `UVMap` coordinates on export, so you
can move and scale things freely. Set a `tile` custom property (metres) on a
material to change how large its texture repeats. Objects with a `custom_uv`
property (the track ribbons) keep their own UVs.

## Working on the look

1. Open `art/garage/garage-shed.blend` in Blender 4.2 or newer.
2. Change lights, materials, props or the route. Render with Cycles to judge the result.
3. Export:
   ```sh
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py              # full bake (~10 min)
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --quick   # 1024 px, fewer samples
   ```
   or run `export_garage.py` from Blender's Scripting tab.
4. Refresh the browser. Vite reloads the new assets.
5. Run `npm test`. `test/garage.test.mjs` drives two laps with an autopilot and checks the route doesn't fold back on itself.

Moving the route? Re-run the export and the rails, gates and lap timing update automatically.
Keep the curve's bends wider than about 25 cm radius so the rails don't overlap.

`build_garage_blend.py` generated the starting .blend and its tileable textures.
Re-running it **overwrites** the .blend, so only do that to start over.

## Ideas for the next pass

- **Hero props**: model detailed versions (tool chest, tyres, workbench) to replace the blockout boxes. Bevel edges; small bevels catch light and read as "real" at this camera distance.
- **Real material maps**: add normal and roughness maps (e.g. from Poly Haven / ambientCG, CC0) to the concrete, timber and rubber.
- **Split lightmaps**: give the floor and track their own 2048 lightmap so the sun edges and contact shadows get sharper.
- **Car shadows**: a shadow-only light or a projected blob in the sun patch, so cars cast long shadows when they cross it.
- **Light shafts**: PlayCanvas `CameraFrame.volumetricFog`, or a baked dust-in-the-sunbeam sprite through the window.
- **Gameplay hooks**: a plank ramp over the tyre stack, an oil-slick low-grip patch (a `Markers` area), a falling paint tin.
- **Join the main game**: once the look is settled, register `garage` in `src/courses.ts`, add a server simulation in `server/rooms.ts` and a room renderer, following "Adding tracks" in the main README.
