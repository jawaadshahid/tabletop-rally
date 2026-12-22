# Contributing to Tabletop Rally

Start with the change you want a driver to notice. A sketch, annotated screenshot or short recording is enough to propose an idea. You can contribute a design without writing code.

## Choose the scope

| If you want to… | A useful first contribution |
| --- | --- |
| Improve the look of a corner | Show the current and proposed views from the driving camera. Identify anything that should block a car. |
| Try a new track | Make a playable solo preview on a separate branch. Give reviewers the exact URL and a lap recording or screenshots. |
| Try a different way to build tracks | Demonstrate one representative section and document how someone else can edit and export it. |
| Change shared gameplay or publish a track | Agree the scope with the maintainer and follow [Adding tracks](README.md#adding-tracks). |

Keep experiments out of random launch, the track picker and multiplayer until integration is agreed. If a preview needs a build entry or a server route, call that out in the PR. A preview can affect the hosted game even if players never select it.

## Work on a branch

1. Start a focused branch from current `main`, or continue the agreed preview branch. Check for local work before switching.
2. Follow [Development](README.md#development) to run the game. Use Node.js 22.18 or newer and run `npm ci` in a fresh checkout.
3. Make a small change and drive it in the browser. Compare it with the original at the same camera angle and zoom.
4. Review the changed files before opening a pull request. Leave unrelated changes out. If an assistant helped, check what it actually changed and tested.

## Hand off editable artwork

- Include the editable source, any required textures, the tool version, export instructions and the game assets produced by the export. Keep paths relative to the project. Leave out caches, backup files and local settings.
- Record new assets and their source, licence and attribution in [the asset register](art/asset-register.csv). Flag uncertain permissions before including third-party material.
- Coordinate before editing the same binary scene. Save a copy before running a script that recreates it. Label quick previews so they are easy to distinguish from final exports.
- Check the exported scene in the game. A visible wall, its collision shape and the path used to count a lap can be separate objects. After moving a bend, drive both edges, cross the next checkpoint and recover there. Check that the car returns to the visible road.

## Check the change

For code or exported game assets, run the same checks as [CI](.github/workflows/ci.yml) from the project root.

```sh
npm test
npm run build
node scripts/check-track-assets.mjs
```

Choose additional checks that match the change.

- **Layout** — Drive a full lap, try a wide approach and a missed turn, and check recovery and lap credit. Look for hidden barriers, shortcuts and places a car can get trapped.
- **Rendering** — Check the car in light and shade, foreground obstructions and portrait framing. Record any change in download size and the devices you tried.
- **Shared controls or gameplay** — Check Desk Drop, Checkmate Chase and Garage Shed. Try steering and accelerating together on touch screens. For room changes, check joining, the four-car grid, Lap Race, Elimination and a rematch.

For documentation alone, check links, paths and commands against the repository. Report any checks you could not run. A desktop viewport can show framing, but only a device test establishes how that phone performs.

## What to include in the pull request

- What changed for the driver, and what feedback or decision do you want?
- How can someone reproduce it? Include the page, controls and any special setup.
- For visual work, show the result in game. Include before and after views or a short lap clip.
- Which checks passed, which devices did you use, and what remains untested?
- Did you change shared code, add dependencies or increase the size of a download?

The maintainer decides when to merge, integrate a preview or adopt a new tool across the project. A successful experiment can stay independent while those decisions are made.

## Artwork and assets

@salmanbshahid-prog contributes the car models and track artwork. Use the shared Blender car collection in `art/garage/car/` and `src/garage/cars.ts` across all tracks. Keep the existing vehicle footprint and add new cars at the end of the list so room model numbers stay stable. Coordinate changes to shared driving and networking with the maintainer.
