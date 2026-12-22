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

## Working from a GitHub review

Use the open PR as the shared record for a track in development. Keep reusable project guidance here and in [CLAUDE.md](CLAUDE.md). Keep the current task list on the PR so it can change without another documentation merge.

1. **Maintainer** — Keep one comment headed **Agreed work** up to date. Give each item a driver-visible outcome and a way to check it. Put optional ideas and decisions still needed under separate headings. Link detailed inline feedback when useful.
2. **Designer** — Own the layout, presentation, editable assets and preview playtest. Ask Claude to “Work through the agreed feedback on this PR.” A PR number is enough when the branch is unclear. If the branch predates these guides, read them from the current main branch first.
3. **Shared changes** — The designer can prototype ideas within the preview. Agree changes to handling, shared rendering, controls, rooms, server or deployment with the maintainer. Use a focused follow-up PR when a feature will be adopted across tracks.
4. **Handoff** — Summarise the changes against the checklist in one PR reply, including the commit, checks, device gaps and a screenshot or lap clip where helpful. The maintainer verifies the result and closes the review threads.

For example, an agreed task could be “After a completed lap, reverse over the finish line and drive forward again. The game must keep running, reject the invalid lap and accept the next clean lap.” A proposal to change lap rules on all tracks belongs in a separate discussion.

## Moving Garage Shed refinements to main

The designer can ask Claude to “Read CLAUDE.md and CONTRIBUTING.md from the latest origin/main, then prepare the agreed Garage Shed refinements from #54 for review. Preserve my local work and leave #54 open.”

[PR #54](https://github.com/jawaadshahid/tabletop-rally/pull/54) can continue as a design workspace. [PR #58](https://github.com/jawaadshahid/tabletop-rally/pull/58) copied selected features into the game. Leave #54 open and let its conflicts stand. Use a new PR against current `main` for each agreed set of refinements.

### Start in the designer's existing checkout

Older branches may have outdated instructions. Read the current guides without merging anything. These commands assume `origin` points to `jawaadshahid/tabletop-rally`.

```sh
git status --short --branch --untracked-files=all
git remote get-url origin
git fetch origin main garage-shed-blender-pipeline
git show origin/main:CLAUDE.md
git show origin/main:CONTRIBUTING.md
```

Verify that `garage-shed-blender-pipeline` is still the source branch on [#54](https://github.com/jawaadshahid/tabletop-rally/pull/54) and compare the local tip with the latest pushed tip. Include local commits and unsaved Blender work in the handoff inventory. Ask the artist to save any unsaved edits to a separate copy before exporting. If a fetch fails, report which revisions you could verify.

### Identify what is new

Run these on the verified preview branch. The starting revision is the #54 snapshot used for #58. The left and right arrows in the first log identify local-only and remote-only commits respectively. Check that it is an ancestor of the preview tip before relying on the comparison. If it is missing or the history has changed, establish the correct baseline with the maintainer.

```sh
git merge-base --is-ancestor 86c6856ce5c96ff6c9d614158039757257c06ab1 HEAD
git log --left-right --oneline HEAD...origin/garage-shed-blender-pipeline
git log --oneline 86c6856ce5c96ff6c9d614158039757257c06ab1..HEAD
git diff --name-status 86c6856ce5c96ff6c9d614158039757257c06ab1 HEAD
git diff --cached --name-status
git diff --name-status
git ls-files --others --exclude-standard
```

Compare each candidate with current main and any later merged refinement PRs. List what is new, already integrated or intentionally excluded. If the published preview is ahead of the checkout, inspect those commits too. For subsequent transfers, record the last reviewed preview revision and any deferred items in the new PR. Never assume every change through that revision shipped.

### Transfer agreed changes

1. Leave the original checkout and its local files intact. Create a separate working directory from current main. For example, use the following with an unused branch name and directory.

   ```sh
   git worktree add -b art/garage-refinements ../rally-garage-refinements origin/main
   ```

2. Work in the new directory. Bring over only the agreed edits. Port individual changes to main's current code. Avoid copying whole folders, merging the preview or accepting one side of every conflict. If both sides edited a Blender file, preserve both copies and agree with the artist how to combine them.
3. Follow the [Garage Shed export guide](art/garage/README.md). Keep editable scenes, linked props, textures, exported models and gameplay data in sync. A moved barrier needs a matching collision check. A purely visual material change should leave the route alone.
4. Treat shared files under `src/garage/` carefully. The selector, cars, map and HUD serve all three tracks. Changes to shared systems need maintainer agreement. Leave experimental audio and standalone preview code behind.
5. Run the [checks](#check-the-change) in the new directory. Open `/?track=garage`, drive the changed section, recover and complete a lap. Create a room, join from another client and verify the same layout and hazards in Lap Race and Elimination. Record any gaps.
6. Review the proposed diff against `origin/main`. Include the preview revisions, any local-only edits, export steps, before and after views and device results in the new PR. Link #54 for context without closing it. Continue review on the new PR. For later changes to the integrated game, start directly from current main.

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
