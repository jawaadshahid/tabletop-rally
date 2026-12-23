# Working in Tabletop Rally

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the relevant sections of [README.md](README.md) first. Follow the contributor's brief. Explain effects in terms a driver or designer can check in the game.

## Before editing

- Check the current branch, working tree and existing changes. Preserve other people's work. Identify the source files and any generated outputs before editing.
- For a review or design proposal, provide findings or a plan. Make changes when the contributor requests implementation.
- For a design experiment, keep changes within the preview where possible. If it needs a change to shared behaviour, explain why and agree the scope before expanding it. Flag changes to dependencies, build inputs, server startup or deployment.

## Garage Shed after PR #60

**Start every new Garage Shed refinement on a fresh branch from the latest fetched `origin/main`.** Follow [Moving Garage Shed refinements to main](CONTRIBUTING.md#moving-garage-shed-refinements-to-main). Continue review fixes on the branch for that specific refinement.

- [PR #54](https://github.com/jawaadshahid/tabletop-rally/pull/54) stays open for reference. Its checklist is complete through `bb3b17a`. Leave the branch, history and conflicts untouched. Do not use its old checklist or push permissions for new work.
- If you are still in the preview checkout, preserve local commits, staged and unstaged changes, untracked files and unsaved Blender work. Use a separate worktree from main. Open and export the Blender files in that new directory.
- [PR #58](https://github.com/jawaadshahid/tabletop-rally/pull/58) and [PR #60](https://github.com/jawaadshahid/tabletop-rally/pull/60) integrated selected changes. Keep main’s shared controls, HUD, eight cars, multiplayer and voice chat. Spectating, preview performance changes, alternate room code, music and effects require separate agreement.
- Use a focused PR targeting `main` for each agreed batch. Keep it in draft while work is ongoing and follow its review thread and checklist. Confirm the contributor has authorised publishing to the new branch or opening the PR.

## Finalise before requesting review

Follow [Pull request readiness](CONTRIBUTING.md#pull-request-readiness) and the [PR template](.github/pull_request_template.md).

- Work in a draft PR until the agreed contribution is complete. Ask specific design or scope questions during development when needed, but do not request independent review of a work in progress.
- Before marking ready, self-review the diff against current main, check conflicts and shared-system effects, finish author checks and confirm applicable CI passes on the latest commit. Document actual evidence, pending maintainer acceptance checks and anything untested; never imply a simulated test was a physical-device test.
- When no more author changes are planned before review, complete the PR readiness checklist, mark it **Ready for review** with publishing authorised, and send a single handoff with the PR link, head commit, checks and limitations. On existing non-draft PRs, explicitly confirm readiness. An open PR or passing CI is not enough.
- Independent review starts when the maintainer requests it after that handoff. Revisions follow the same readiness gate before re-review; return to draft if substantial work resumes. Do not merge or deploy without explicit maintainer authorisation.

## Working from a GitHub review

When asked to pick up feedback, follow the [review workflow](CONTRIBUTING.md#working-from-a-github-review). Use the PR number supplied or identify the open PR for the current branch. Verify its repository, source branch and target before editing. If the request is ambiguous, ask for the PR number.

- Read the current PR description, the maintainer's latest **Agreed work** checklist and relevant review threads. Compare them with the latest code and local changes. Skip completed items and distinguish suggestions from agreed tasks.
- With GitHub CLI, use `gh pr view <number> --json url,headRefName,baseRefName,body,comments,reviews` and `gh pr diff <number> --name-only`. Inline comments are separate. Read the relevant threads through GitHub, or fetch inline comments with `gh api --paginate repos/jawaadshahid/tabletop-rally/pulls/<number>/comments`. If GitHub is unavailable, use a supplied review export or ask for the current checklist.
- For an authorised branch update, compare both sides of each conflict. Keep current shared behaviour, check consumers of any added exports and preserve the preview's agreed features. Flag incompatible design choices before resolving them. Leave #54’s conflicts alone.
- After implementation and author checks, report each item as done, already addressed or blocked, with evidence and any outstanding device checks. Draft one short PR reply confirming readiness for re-review only once the revision is finalised. Respect the contributor's existing permissions for pushing and posting. A review comment alone does not grant permission to publish, merge or deploy.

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
