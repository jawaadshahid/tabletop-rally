# Working in Tabletop Rally

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the relevant sections of [README.md](README.md) first. Follow the contributor's brief. Explain effects in terms a driver or designer can check in the game.

## Before editing

- Check the current branch, working tree and existing changes. Preserve other people's work. Identify the source files and any generated outputs before editing.
- For a review or design proposal, provide findings or a plan. Make changes when the contributor requests implementation.
- For a design experiment, keep changes within the preview where possible. If it needs a change to shared behaviour, explain why and agree the scope before expanding it. Flag changes to dependencies, build inputs, server startup or deployment.

## Project guide

| Area | Where to look |
| --- | --- |
| Driving and car dimensions | `src/driving.ts`, `src/car-bounds.ts` |
| Touch input and camera framing | `src/driving-buttons.ts`, `src/desk-drop-camera.ts` |
| Routes and track registration | `src/route.ts`, `src/courses.ts` |
| Solo and room play | `src/solo-drive.ts`, `src/main.ts`, `server/rooms.ts` |
| Checkmate Chase generation | `art/build-checkmate.mjs` generates the model and course JSON together |
| Desk Drop geometry | `art/desk-drop-geometry.mjs` |

Reuse the shared handling, input and camera conventions unless the brief explicitly explores a change. Preserve simultaneous steering and throttle, track IDs and the 120 Hz simulation. Keep preview tracks out of the normal launch and room flows until integration is requested.

## Artwork and exports

Edit the source and regenerate matching outputs. Inspect the export script before running it. Distinguish scripts that rebuild an editable scene from scripts that export it. Do not overwrite a hand-edited scene with a starter generator. Check the visible road against collisions, checkpoints and recovery positions after a layout change.

## Before handing back

Review the diff and run the [relevant checks](CONTRIBUTING.md#check-the-change). Give exact steps to see the change, describe what you observed and list untested cases. Distinguish simulated laps, browser checks and physical device tests. Never claim a command ran if you only read it.

Keep commits and PRs focused. Push, open a PR, merge or deploy only when the contributor has requested that action. Leave other branches and open PRs alone.
