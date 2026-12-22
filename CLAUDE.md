# Working in Tabletop Rally

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the relevant sections of [README.md](README.md) first. Follow the contributor's brief. Explain effects in terms a driver or designer can check in the game.

## Before editing

- Check the current branch, working tree and existing changes. Preserve other people's work. Identify the source files and any generated outputs before editing.
- For a review or design proposal, provide findings or a plan. Make changes when the contributor requests implementation.
- For a design experiment, keep changes within the preview where possible. If it needs a change to shared behaviour, explain why and agree the scope before expanding it. Flag changes to dependencies, build inputs, server startup or deployment.

## Garage Shed after PR #58

Garage Shed now ships through the same game as the other tracks. [PR #54](https://github.com/jawaadshahid/tabletop-rally/pull/54) remains the designer's experiment. [PR #58](https://github.com/jawaadshahid/tabletop-rally/pull/58) integrated selected work through `86c6856ce5c96ff6c9d614158039757257c06ab1` as an independent snapshot. GitHub's conflict count on #54 does not identify the remaining design work.

- For an experiment on #54, stay on its verified source branch. For a change intended for the game, follow [Moving Garage Shed refinements to main](CONTRIBUTING.md#moving-garage-shed-refinements-to-main). Leave #54 open. Do not update it from main, rebase it, resolve its conflicts or merge it as part of the handoff.
- Inventory committed, staged, unstaged and untracked work before switching contexts. If the preview matches the snapshot and there are no local changes, report that you found no new work. Do not recreate the differences between #54 and main.
- Preserve main's shared timer, map, controls, boost meter, eight Blender cars, car selector, multiplayer and voice chat. Keep the old standalone game entry point, music and sound effects out of the transfer. Check both solo and room play for track changes.
- Existing permission to push to #54 applies only to that branch. Use the contributor's authorisation for any new branch or PR. Never push a transfer back to #54.

## Working from a GitHub review

When asked to pick up feedback, follow the [review workflow](CONTRIBUTING.md#working-from-a-github-review). Use the PR number supplied or identify the open PR for the current branch. Verify its repository, source branch and target before editing. If the request is ambiguous, ask for the PR number.

- Read the current PR description, the maintainer's latest **Agreed work** checklist and relevant review threads. Compare them with the latest code and local changes. Skip completed items and distinguish suggestions from agreed tasks.
- With GitHub CLI, use `gh pr view <number> --json url,headRefName,baseRefName,body,comments,reviews` and `gh pr diff <number> --name-only`. Inline comments are separate. Read the relevant threads through GitHub, or fetch inline comments with `gh api --paginate repos/jawaadshahid/tabletop-rally/pulls/<number>/comments`. If GitHub is unavailable, use a supplied review export or ask for the current checklist.
- For an authorised branch update, compare both sides of each conflict. Keep current shared behaviour, check consumers of any added exports and preserve the preview's agreed features. Flag incompatible design choices before resolving them. Follow the separate handoff above for #54.
- After implementation, report each item as done, already addressed or blocked, with evidence and any outstanding device checks. Draft one short PR reply. Respect the contributor's existing permissions for pushing and posting. A review comment alone does not grant permission to publish, merge or deploy.

## Project guide

| Area | Where to look |
| --- | --- |
| Driving and car dimensions | `src/driving.ts`, `src/car-bounds.ts` |
| Touch input and camera framing | `src/driving-buttons.ts`, `src/desk-drop-camera.ts` |
| Routes and track registration | `src/route.ts`, `src/courses.ts` |
| Solo and room play | `src/solo-drive.ts`, `src/main.ts`, `server/rooms.ts` |
| Checkmate Chase generation | `art/build-checkmate.mjs` generates the model and course JSON together |
| Desk Drop geometry | `art/desk-drop-geometry.mjs` |
| Garage Shed scenes and exports | [Blender guide](art/garage/README.md), `art/garage/garage-shed.blend`, `art/garage/props.blend`, `src/assets/garage/` |
| Garage Shed simulation and rendering | `src/garage/garage-physics.ts`, `src/garage/garage-render.ts`, `server/garage-race.ts`, `src/garage/garage-room-render.ts` |
| Shared car models and selector | `art/garage/car/`, `src/garage/cars.ts`, `src/garage/car-menu.ts`, `src/driver-models.ts` |

Reuse the shared handling, input and camera conventions unless the brief explicitly explores a change. Preserve simultaneous steering and throttle, track IDs and the 120 Hz simulation. Keep preview tracks out of the normal launch and room flows until integration is requested.

## Artwork and exports

Edit the source and regenerate matching outputs. Inspect the export script before running it. Distinguish scripts that rebuild an editable scene from scripts that export it. Do not overwrite a hand-edited scene with a starter generator. Check the visible road against collisions, checkpoints and recovery positions after a layout change.

## Before handing back

Review the diff and run the [relevant checks](CONTRIBUTING.md#check-the-change). Give exact steps to see the change, describe what you observed and list untested cases. Distinguish simulated laps, browser checks and physical device tests. Never claim a command ran if you only read it.

Keep commits and PRs focused. Push, open a PR, merge or deploy only when the contributor has requested that action. Leave other branches and open PRs alone.
