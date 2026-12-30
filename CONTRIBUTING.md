# Contributing to Tabletop Rally

Before work and at review, follow the [running-cost check](docs/operations.md#running-cost-check). Flag any potential increase to the maintainer early and in the PR, including free-tier usage, and explain unknowns or why there is no impact.

Start with the change you want a driver to notice. A sketch, annotated screenshot or short recording is enough to propose an idea. You can contribute a design without writing code.

Before public release, review the [pre-launch checklist](docs/pre-launch.md) for voice eligibility, age checks and profile privacy.

## Choose the scope

| If you want to… | A useful first contribution |
| --- | --- |
| Improve the look of a corner | Show the current and proposed views from the driving camera. Identify anything that should block a car. |
| Try a new track | Make a playable solo preview on a separate branch. Give reviewers the exact URL and a lap recording or screenshots. |
| Try a different way to build tracks | Demonstrate one representative section and document how someone else can edit and export it. |
| Add a track to the game | Follow [Adding tracks](README.md#adding-tracks). No separate maintainer decision is needed. |
| Change shared gameplay or replace an existing track | Agree the scope with the maintainer first. |

**New tracks are welcome by default.** Contributors can move from a solo preview to integration without asking whether another track is wanted. Choose an unused, stable track ID and record it in the PR. Standard integration includes registering the track for random launch, the picker, solo driving, rooms, Lap Race, Elimination and rematches using existing behaviour. This includes the necessary registration in shared files. The usual [PR readiness and merge rules](#pull-request-readiness) still apply.

Keep preview-only work out of random launch, the track picker and multiplayer. If a preview needs a build entry or a server route, call that out in the PR. A preview can affect the hosted game even if players never select it.

## Work on a branch

1. Start a focused branch from current `main`, or continue the branch for an active change. For Garage Shed, follow the [post-integration workflow](#moving-garage-shed-refinements-to-main). Check for local work before switching.
2. Follow [Development](README.md#development) to run the game. Use Node.js 22.18 or newer and run `npm ci` in a fresh checkout.
3. Make a small change and drive it in the browser. Compare it with the original at the same camera angle and zoom.
4. Review the changed files before opening a pull request. Leave unrelated changes out. If an assistant helped, check what it actually changed and tested.

## Pull request readiness

Independent review is optional. The maintainer gives @salmanbshahid-prog and Claude acting on their behalf standing permission to merge their own finalised PRs into `main` without a separate independent review or maintainer merge approval, provided the following conditions are met. This does not grant additional GitHub access or permission to bypass branch protection.

1. **Work in progress** — If publishing is authorised by the contributor, open a draft PR targeting `main` and keep it in draft while implementing, iterating or running author checks. Specific design and scope questions can be discussed at any time.
2. **Finalise the contribution** — Finish the agreed batch, self-review the complete diff against current main, check for conflicts and shared-system impact, resolve implementation decisions and any known merge blockers, and run the applicable checks below. Confirm CI passes on the latest commit. Include playable repro steps, visual evidence where relevant, results and test gaps. Never claim physical-device or multiplayer tests that have not happened. Explicitly identify pending production or maintainer acceptance checks; do not merge if a known issue or required pre-merge check remains unresolved.
3. **Confirm readiness** — When author work is complete, update the description/checklist, mark the draft **Ready for review** (GitHub's designation for a non-draft PR), and record the head commit, test results and any remaining acceptance checks. On an existing non-draft PR, explicitly confirm the same readiness. This is not a mandatory independent-review request.
4. **Merge** — The authorised contributor or their Claude assistant may merge the finalised PR directly without waiting for independent review. Verify the PR targets `main`, has no conflicts, is up to date with current main and retains the agreed scope; repeat checks if integration changes the diff. Resolve existing blocking feedback or obtain the maintainer's agreement to defer it before merging. Respect explicit requests to hold or review a particular PR, and all GitHub permissions and required checks. Use the PR merge mechanism, never push directly to main or work around protection. Notify the maintainer of the merge, commit and outstanding production checks. Merging may trigger normal automatic deployment; manual deployment or configuration changes still require agreement.
5. **Optional independent review** — The maintainer or author can request review when useful, after finalisation. Reviewers check latest main, the PR head, CI and existing discussion, and separate blockers from optional polish. If review is requested, complete the agreed feedback and checks before merging. If substantial work resumes, return the PR to draft.

## Working from a GitHub review

Use the open PR as the shared record for a track in development. If an optional independent review is requested, follow [Pull request readiness](#pull-request-readiness) before review or re-review. Keep reusable project guidance here and in [CLAUDE.md](CLAUDE.md). Keep the current task list on the PR so it can change without another documentation merge.

1. **Maintainer** — Keep one comment headed **Agreed work** up to date. Give each item a driver-visible outcome and a way to check it. Put optional ideas and decisions still needed under separate headings. Link detailed inline feedback when useful.
2. **Designer** — Own the layout, presentation, editable assets and preview playtest. Ask Claude to “Work through the agreed feedback on this PR.” A PR number is enough when the branch is unclear. If the branch predates these guides, read them from the current main branch first.
3. **Shared changes** — The designer can prototype ideas within the preview. Agree changes to shared handling, rendering, controls, room or server behaviour or deployment with the maintainer. Registering an additional track under [Choose the scope](#choose-the-scope) needs no such decision. Use a focused follow-up PR when a feature will be adopted across tracks.
4. **Handoff** — Once the revision is finalised, summarise the changes against the checklist in one PR reply, including the commit, checks, device gaps and a screenshot or lap clip where helpful. Confirm readiness for re-review if requested. Resolve agreed blockers before merging; the maintainer may verify the result and close review threads.

For example, an agreed task could be “After a completed lap, reverse over the finish line and drive forward again. The game must keep running, reject the invalid lap and accept the next clean lap.” A proposal to change lap rules on all tracks belongs in a separate discussion.

## Moving Garage Shed refinements to main

**Start each new batch from the latest main.** [PR #60](https://github.com/jawaadshahid/tabletop-rally/pull/60) completed the agreed integration from [#54](https://github.com/jawaadshahid/tabletop-rally/pull/54) through `bb3b17a`. #54 was closed without merging on 24 December 2026 and remains available as a historical reference. Preserve its branch and history; do not reopen, merge or resolve its old conflicts.

The designer can tell Claude the following.

> Fetch the latest main and read CLAUDE.md and CONTRIBUTING.md from it. Start a fresh branch from origin/main for this refinement, preserve my local work and leave the archived #54 branch untouched.

### Starting from the old checkout

Check the repository and local work first. Fetching main lets you read its guides without changing the files in the preview checkout.

```sh
git status --short --branch --untracked-files=all
git remote get-url origin
git fetch origin main
git show origin/main:CLAUDE.md
git show origin/main:CONTRIBUTING.md
```

Verify that `origin` points to `jawaadshahid/tabletop-rally` and the fetch succeeded. If the preview is still open in Blender, save any unsaved work separately. Leave the original checkout intact. Choose an unused branch name and directory that describe the change. For example:

```sh
git worktree add -b art/garage-prop-detail ../rally-garage-prop-detail origin/main
cd ../rally-garage-prop-detail
git status --short --branch
npm ci
```

Work in the new directory, including when opening linked Blender files and exporting assets. In an already clean main checkout, a new branch from `origin/main` also works.

### If unpublished work remains in the archived #54 checkout

Only for unpublished refinements, inspect the old checkout’s local commits and files. The last reviewed preview commit was `bb3b17a4b923a91bd4bb1aec9fd7ad97b7aa2d4b`. Compare newer edits with current main. Bring across only the agreed changes, keeping both copies of any binary scene edited on both sides. The old PR diff includes experiments outside the agreed scope. Avoid copying whole directories or merging the archived preview. Use a new focused PR from current main.

### Review the refinement

1. Follow the [Garage Shed export guide](art/garage/README.md). Keep source scenes, linked props, textures, exports and gameplay data in sync. Check visible barriers against collision shapes.
2. Agree shared changes with the maintainer. The selector, cars, map and HUD under `src/garage/` serve all three tracks.
3. Run the [checks](#check-the-change). Open `/?track=garage`, drive the changed section, recover and complete a lap. Check layout or hazard changes with a second driver in Lap Race and Elimination. Record test gaps.
4. Self-review the diff against current main. With publishing authorised, open a focused PR targeting `main` (draft while work is ongoing). Include before and after views, export steps and device results. Follow [Pull request readiness](#pull-request-readiness) before merging or requesting optional independent review. Keep follow-up fixes and the **Agreed work** checklist on that PR. After it merges, start the next batch from updated main.

## Hand off editable artwork

- Include the editable source, any required textures, the tool version, export instructions and the game assets produced by the export. Keep paths relative to the project. Leave out caches, backup files and local settings.
- Record new assets and their source, licence and attribution in [the asset register](art/asset-register.csv). Flag uncertain permissions before including third-party material.
- Coordinate before editing the same binary scene. Save a copy before running a script that recreates it. Label quick previews so they are easy to distinguish from final exports.
- After an art script writes a room model again, run `node scripts/compress-models.mjs`. It packs the geometry so the room is a smaller download and checks that every number unpacks unchanged. A room left unpacked still loads as a bigger download, and `npm test` reminds you to pack it.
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
- **Shared controls or gameplay** — Check Home Office, Games Room, Garage Shed, Bathroom, Garden, Kitchen, Living Room, Supermarket, Nursery and Bedroom. Try steering and accelerating together on touch screens. For room changes, check joining, the four-car grid, Lap Race, Elimination and a rematch.

For documentation alone, check links, paths and commands against the repository. Report any checks you could not run. A desktop viewport can show framing, but only a device test establishes how that phone performs.

### Track driveability check

Before marking a PR ready for review, **drive each affected track in [solo network practice](README.md#solo-network-practice) with metrics enabled**. This applies to newly integrated tracks and changes to layout, collision, hazards, visibility, recovery or handling. Keep automated laps for geometry and rules. A driver also needs to check whether there is time to see a hazard, steer and correct a mistake.

1. Run `npm run dev -- --host`. On the Vite address open `/?track=desk&rtt=0&metrics=1`. Replace `desk` with the [registered track ID](src/courses.ts). Confirm the track name, **Added RTT** and the metrics panel. An unknown ID can load a random course.
   - **Check the connection first.** Drive for 30 seconds at zero added delay, with the game visible. Repeatedly steer and release. Watch for **Unstable connection**, long frame gaps and playback holds. Record the device, network, Snapshot p99, Longest hold and Buffer target. Reset metrics before the measured lap.
   - If there are holds or a warning, repeat the same section on a stable connection before judging the layout. Keep the poor run as evidence of network behaviour. If the problem persists, report the uncertainty. For a hosted comparison, use a real two-driver room on the [Render preview](#test-a-track-on-render) with Wi-Fi and mobile data in separate runs. A phone on cellular alone cannot reach a private Wi-Fi address. The room lobby locks controls until the race starts.
2. Drive a full circuit at `rtt=0`, then repeat at **`rtt=80&metrics=1`** on the same device with the same controls and approach speeds. Both runs use the room server. After loading, select **Reset metrics** before each run. Prefer touch on a phone and identify keyboard or automated browser runs separately.
3. Repeat the hardest section three times at each setting. Pick a landmark for turn-in. Try a brake tap, return to power and unwind the steering. Count an exit as clean if the driver stays on the intended route without a collision, fall or reset. Separately try a wide line or missed turn and check that the driver can rejoin safely. Use normal solo or Lap Race to verify lap credit.
4. Attach both panel captures or transcribe the readings in the PR. Include **Steering** average, maximum and sample count, **Snapshot p95 / p99**, **Frame gaps**, **Longest hold** and **Buffer target**. If Steering has no samples, repeat with clear direction changes and releases. Added RTT is only the extra network delay. [Earlier phone readings](docs/multiplayer-performance-baseline.md) provide context for interpreting the results.

Report whether the same turn or hazard repeatedly causes an unavoidable hit, missed exit or forced recovery at 80 ms. Give the landmark, speed or boost state, inputs and outcome. If frames stalled, repeat before attributing the issue to the layout. Resolve reproducible blockers and rerun the section before marking ready. An optional `rtt=150&metrics=1` run can expose problems under heavier delay.

For a standalone preview without room support, record the gap and run this check once integrated. If the emulator is unavailable, report the missing run explicitly. Keep physical-device and multiplayer checks separate, including shared-camera and car-contact tests.

### Test a track on Render

A [Render service preview](https://render.com/docs/service-previews) gives the PR its own temporary HTTPS address before merge. A teammate can drive the built game on a phone away from your Wi-Fi. Check that textures and models load on first visit. For integrated tracks, see whether a tricky landing or recovery still feels fair when two drivers connect to the hosted room over different networks.

1. **Offer the test.** Pick a landmark and explain what to watch for. Keep the local 0 and 80 ms checks. A hosted run measures the connection you have and cannot reproduce a fixed delay on demand.
2. **Request a preview with agreement.** Render is set to Manual. Add the `render-preview` label to the track PR targeting `main`, or include `[render preview]` in its title. Wait for **View deployment** on GitHub or open the instance under **Previews** in Render. The preview inherits service settings, including environment variables. Check for shared external data before testing and keep any test settings on the preview only.
3. **Share the playable link.** Verify the track name and assets on the preview URL. For an integrated track, append `/?track=desk`, replacing `desk` with its registered ID. For a standalone course, use its actual built page if served. If it only runs in Vite, explain that limitation and test locally until integration.
4. **Try a race when supported.** From the preview, create a room, select the track and send the room invite to a second driver on mobile data. Check the same landmark, contact, camera and rematch. For [multiplayer timings](README.md#multiplayer-timing-playtest), append `&metrics=1` to an invite that already has a query string. A solo lap checks the build but cannot measure room delivery.
5. **Record the outcome.** Include the tested commit, device, connection, landmark and result in the PR. Separate hosted observations from local results. Pushes redeploy the preview and can interrupt races. Remove the trigger when finished to release the instance, or let Render remove it at merge or closure.

## What to include in the pull request

Use the [PR template](.github/pull_request_template.md) and keep the readiness checklist current. Do not mark a PR ready simply because it has been opened or CI is green.

- What changed for the driver? Flag any feedback or decisions needed beyond the standing scope.
- How can someone reproduce it? Include the page, controls and any special setup.
- For visual work, show the result in game. Include before and after views or a short lap clip.
- Which checks passed, which devices did you use, and what remains untested?
- Did you change shared code, add dependencies or increase the size of a download?

Authorised contributors may merge finalised PRs under [Pull request readiness](#pull-request-readiness) without independent review. The maintainer still decides whether to expand the agreed scope, integrate other experiments or adopt a new tool across the project. A successful experiment can stay independent while those decisions are made.

## Artwork and assets

@salmanbshahid-prog contributes the car models and track artwork. Use the shared Blender car collection in `art/garage/car/` and `src/garage/cars.ts` across all tracks. Keep the existing vehicle footprint and add new cars at the end of the list so room model numbers stay stable. Coordinate changes to shared driving and networking with the maintainer.

## Optional WebGL2 art-review capture

When a local WebGL2 browser is unavailable, Claude, Codex and contributors may use
[the optional browser artwork review](docs/webgl2-art-review.md) for real in-game
screenshots, draw-call and console diagnostics. Launch it only when useful and
inspect the captures against the existing track standard. This workflow is **not
a required merge check**; it does not change PR readiness, existing merge rules,
or the need for actual phone driveability checks where applicable.
