# Working in Tabletop Rally

Before work and at review, follow the [running-cost check](docs/operations.md#running-cost-check). Flag any potential increase to the maintainer early and in the PR, including free-tier usage, and explain unknowns or why there is no impact.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the relevant sections of [README.md](README.md) first. Follow the contributor's brief. Explain effects in terms a driver or designer can check in the game.

Before public release, review the [pre-launch checklist](docs/pre-launch.md) for voice eligibility, age checks and profile privacy.

## Before editing

- Check the current branch, working tree and existing changes. Preserve other people's work. Identify the source files and any generated outputs before editing.
- For a review or design proposal, provide findings or a plan. Make changes when the contributor requests implementation.
- For a design experiment, keep changes within the preview where possible. If it needs a change to shared behaviour, explain why and agree the scope before expanding it. Flag changes to dependencies, build inputs, server startup or deployment.

## Garage Shed after PR #60

**Start every new Garage Shed refinement on a fresh branch from the latest fetched `origin/main`.** Follow [Moving Garage Shed refinements to main](CONTRIBUTING.md#moving-garage-shed-refinements-to-main). Continue review fixes on the branch for that specific refinement.

- [PR #54](https://github.com/jawaadshahid/tabletop-rally/pull/54) was closed without merging on 24 December 2026. It remains a historical reference; the agreed integration through `bb3b17a` is already in main. Preserve the archived branch and history. Do not reopen or merge it, resolve its old conflicts, or use its old checklist or push permissions for new work.
- If you are still in the preview checkout, preserve local commits, staged and unstaged changes, untracked files and unsaved Blender work. Use a separate worktree from main. Open and export the Blender files in that new directory.
- [PR #58](https://github.com/jawaadshahid/tabletop-rally/pull/58) and [PR #60](https://github.com/jawaadshahid/tabletop-rally/pull/60) integrated selected changes. Keep main’s shared controls, HUD, eight cars, multiplayer and voice chat. Spectating, preview performance changes, alternate room code, music and effects require separate agreement.
- Use a focused PR targeting `main` for each agreed batch. Keep it in draft while work is ongoing and follow its review thread and checklist. Confirm the contributor has authorised publishing to the new branch or opening the PR.

## Finalise before merging

Follow [Pull request readiness](CONTRIBUTING.md#pull-request-readiness) and the [PR template](.github/pull_request_template.md).

- Work in a draft PR until the agreed contribution is complete. Ask specific design or scope questions during development when needed; independent review is optional and normally deferred until finalisation.
- Before marking ready, self-review the diff against current main, check conflicts and shared-system effects, finish author checks and confirm applicable CI passes on the latest commit. Document actual evidence, pending maintainer acceptance checks and anything untested; never imply a simulated test was a physical-device test.
- When no more author changes are planned, complete the PR readiness checklist, mark it **Ready for review** with publishing authorised, and record the PR link, head commit, checks and limitations. On existing non-draft PRs, explicitly confirm readiness. This is GitHub's designation for a non-draft PR, not a requirement for independent review.
- The maintainer grants @salmanbshahid-prog and Claude acting on their behalf standing permission to merge their own finalised PRs to main without independent review or separate maintainer merge approval. Follow the contributor's instructions and the readiness conditions, check current main and head CI, and resolve blocking feedback or get agreement to defer it. Do not merge if explicitly asked to hold or review, if scope is unagreed, or if any required checks fail. Use GitHub's PR merge process; never bypass protections or push directly to main. Notify the maintainer of the merge and pending production checks. Normal automatic deployment may follow the merge; manual deployment or configuration changes still require agreement.
- If optional review is requested, address agreed feedback and repeat author checks before merging. Return to draft if substantial work resumes.

## Working from a GitHub review

When asked to pick up feedback, follow the [review workflow](CONTRIBUTING.md#working-from-a-github-review). Use the PR number supplied or identify the open PR for the current branch. Verify its repository, source branch and target before editing. If the request is ambiguous, ask for the PR number.

- Read the current PR description, the maintainer's latest **Agreed work** checklist and relevant review threads. Compare them with the latest code and local changes. Skip completed items and distinguish suggestions from agreed tasks.
- With GitHub CLI, use `gh pr view <number> --json url,headRefName,baseRefName,body,comments,reviews` and `gh pr diff <number> --name-only`. Inline comments are separate. Read the relevant threads through GitHub, or fetch inline comments with `gh api --paginate repos/jawaadshahid/tabletop-rally/pulls/<number>/comments`. If GitHub is unavailable, use a supplied review export or ask for the current checklist.
- For an authorised branch update, compare both sides of each conflict. Keep current shared behaviour, check consumers of any added exports and preserve the preview's agreed features. Flag incompatible design choices before resolving them. Do not reopen or resolve conflicts on archived #54.
- After implementation and author checks, report each item as done, already addressed or blocked, with evidence and any outstanding device checks. Post one short PR reply confirming readiness once the revision is finalised. Respect the contributor's existing permissions for pushing and posting. Review feedback alone does not expand the agreed scope or permit bypassing the merge conditions.

## Project guide

| Area | Where to look |
| --- | --- |
| Driving and car dimensions | `src/driving.ts`, `src/car-bounds.ts` |
| Touch input and camera framing | `src/driving-buttons.ts`, `src/track-camera.ts` |
| Routes and track registration | `src/route.ts`, `src/courses.ts` |
| Solo and room play | `src/solo-drive.ts`, `src/main.ts`, `server/rooms.ts` |
| Games Room | [Games room guide](art/games/README.md), `art/games/`, `src/games/`, `server/games-race.ts` |
| Bathroom | [Bathroom guide](art/bathroom/README.md), `art/bathroom/`, `src/bathroom/`, `server/bathroom-race.ts` |
| Garden (not the Garage Shed) | [Garden guide](art/garden/README.md), `art/garden/`, `src/garden/`, `server/garden-race.ts` |
| Kitchen | [Kitchen guide](art/kitchen/README.md), `art/kitchen/`, `src/kitchen/`, `server/kitchen-race.ts` |
| Living Room | [Living Room guide](art/living/README.md), `art/living/`, `src/living/`, `server/living-race.ts` |
| Supermarket | [Supermarket guide](art/supermarket/README.md), `art/supermarket/`, `src/supermarket/`, `server/supermarket-race.ts` |
| Nursery | [Nursery guide](art/nursery/README.md), `art/nursery/`, `src/nursery/`, `server/nursery-race.ts` |
| Beach | [Beach guide](art/beach/README.md), `art/beach/`, `src/beach/`, `server/beach-race.ts` |
| Bedroom | [Bedroom guide](art/bedroom/README.md), `art/bedroom/`, `src/bedroom/`, `server/bedroom-race.ts` |
| Home Office | [Home Office guide](art/office/README.md), `art/office/`, `src/office/`, `server/office-race.ts` |
| Garage Shed scenes and exports | [Blender guide](art/garage/README.md), `art/garage/garage-shed.blend`, `art/garage/props.blend`, `src/assets/garage/` |
| Garage Shed simulation and rendering | `src/garage/garage-physics.ts`, `src/garage/garage-render.ts`, `server/garage-race.ts`, `src/garage/garage-room-render.ts` |
| Shared car models and selector | `art/garage/car/`, `src/garage/cars.ts`, `src/garage/car-menu.ts`, `src/driver-models.ts` |

Reuse the shared handling, input and camera conventions unless the brief explicitly explores a change. Preserve simultaneous steering and throttle, track IDs and the 120 Hz simulation. Keep preview-only tracks out of normal launch and room flows. When adding a track, follow [Choose the scope](CONTRIBUTING.md#choose-the-scope) and [Adding tracks](README.md#adding-tracks). Record the unused track ID and integration status. Do not ask the maintainer whether another track is welcome or wait for a decision to wire it into existing modes. Follow the contributor’s brief and respect explicit holds. Replacing a track, reusing its ID or changing shared behaviour still requires agreement.

## Artwork and exports

Edit the source and regenerate matching outputs. Inspect the export script before running it. Distinguish scripts that rebuild an editable scene from scripts that export it. Do not overwrite a hand-edited scene with a starter generator. Check the visible road against collisions, checkpoints and recovery positions after a layout change.

## Before handing back

For new tracks and changes that affect driving, follow the [track driveability check](CONTRIBUTING.md#track-driveability-check). Use the Vite game with `rtt=0` and `rtt=80`, both with `metrics=1`. Check the connection first and separate delivery warnings and playback holds from repeatable track issues. Report the actual readings and how often the driver cleared the difficult section. Label automated laps separately and flag missing emulator or phone runs.

When a new track is playable, offer the designer a [Render PR preview](CONTRIBUTING.md#test-a-track-on-render). Explain what a hosted test can reveal on their track, such as a missing prop in the production build or a tight turn that becomes hard to judge over mobile data. Offer a short test plan and, once deployed, give them the exact preview link. Get agreement before triggering a deployment. This optional test supplements the local checks above.

Review the diff and run the [relevant checks](CONTRIBUTING.md#check-the-change). Give exact steps to see the change, describe what you observed and list untested cases. Distinguish simulated laps, browser checks and physical device tests. Never claim a command ran if you only read it.

Keep commits and PRs focused. Push and open a PR only with the contributor's authorisation. Merge finalised PRs under the standing permission above unless asked to hold; manual deployment still requires agreement. Leave other branches and open PRs alone.

## Optional WebGL2 art-review capture

When a local WebGL2 browser is unavailable, Claude, Codex and contributors may use
[the optional browser artwork review](docs/webgl2-art-review.md) for real in-game
screenshots, draw-call and console diagnostics. Launch it only when useful and
inspect the captures against the existing track standard. This workflow is **not
a required merge check**; it does not change PR readiness, existing merge rules,
or the need for actual phone driveability checks where applicable.
