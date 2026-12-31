# Infinite Loft — handoff to Salman and Claude (28 December 2026)

## Hazard and elevation prototype — 31 December 2026

Maintainer requested new Loft hazards and persistent elevation, then paused for
personal review. Keep PR #156 draft; do not merge, deploy or integrate with
main until directed. Performance tuning and shared elimination rules are parked.
The current generator now contains 24 designs per seeded group, including a
three-stage box-supported climb, banked eaves descent, raised/lower fork and
hatch bridge, plus a redesigned two-beam joist crossing. The upper platform
persists across intervening sections; test links and geometry contracts are in
[README.md](README.md). Existing seeds produce a different sequence in this
version. The new procedural structures reuse current Loft assets; these are
playable blockouts requiring maintainer visual and physical-phone review, not
new final artwork. The earlier twenty-section art pass below is historical.


## Latest handoff · 30 December 2026

Local GPU artwork review is complete for the current Loft draft. Use [the review log and contact sheets](ART-STANDARD.md) for the pass decisions, actual driving views, budgets and checks. All twenty sections were inspected in both directions. The earlier pause and blocked-browser notes below are historical.

Keep the draft isolated from campaign. Do not merge, deploy, add a required capture check or resolve the outstanding main integration as part of art review. Jawaad's final visual review and physical phone tests are next. Compare `/loft.html?section=tapes&seed=4` with gas held, `?section=boards&seed=4&auto&stream=1` and `?section=rafters&seed=4&auto&stream=1`. Follow the README for network tests at 0 and 80 ms. Watch frame pacing, steering, temperature, memory, hazard visibility and backlog over repeated transitions.

## Original handoff

Development is paused at the maintainer's request. Continue on draft PR #156, branch `prototype/infinite-loft`. Last verified implementation commit before this note: `6a0d9f15a4b5bf525fa6938b8552b056cac3f4ef`. Do not assume production integration or merge readiness. Read repository contributor guidance and art/loft/README.md.

## Accepted direction
- Endless seeded Elimination-only loft, generally left to right with vertical and diagonal deviations. The joke is infinite household storage.
- Twenty shuffled/mirrored section designs, ten hazard sections per twenty. Preserve approved driving feel, jumps, collapsing boards, split routes, Rafter Climb, diagonal chicane, swinging lamps, VHS cascade and insulation. Seesaw removed.
- Salman owns further art direction and assets. Reuse household props except Garden; dust on selected surfaces and props. Existing visual pass is provisional, not a final asset specification.
- Development-only authoritative rooms, AI seats, reconnects, lives and rematches are implemented in the published prototype. Keep production selection unchanged until integration is approved.

## Stage 2 is the priority, not further art
Earlier isolated experiments reported p95 section data generation 0.024 ms, server transition tick 0.044 ms and client scenery transition 4.4 ms; experimental batching reduced peak scenery processing to 1.4 ms. These are CPU-only historical measurements, not physical-device or GPU results. Reproduce before relying on them. The published implementation retains three sections and performs synchronous scenery replacement. The subsequent session reported work on incremental streaming and an overlay, but its working tree is not accessible at handoff; no such implementation or endurance result is verified in GitHub. Reimplement or recover only if available; do not assume it was committed.

Recommended continuation:
1. Prepare off-screen scenery incrementally under a per-frame budget; retire in batches. Ensure visible sections are ready, including restart/reconnect and fast drivers. Keep authoritative simulation and collision independent of visual readiness.
2. Reuse entities/materials where beneficial, preload models and warm shaders before racing; avoid disposing shared resources still in use.
3. Instrument section creation/removal CPU time, frame intervals around transitions, active entities/resources, queue backlog and memory trends. Compare baseline and optimized builds with identical seeds and settings.
4. Run extended streaming endurance tests and check retained resources after GC where available; verify bounded memory, no missing geometry, no race-state divergence, no accumulated queue. Test four drivers, elimination, reconnect, rematch and latency (0/80 ms and adverse conditions).
5. Measure physical Android/iPhone frame pacing and steering, not just headless software WebGL. Agree asset budgets (draw calls, triangles, textures, memory and per-section creation cost) from actual device results before final artwork.
6. Integrate into production track selection only after review; maintain elimination-only eligibility.

## Reproduction and verification
Run npm run dev -- --host; use /loft.html?section=rafters, chicane, lamps, tapes&seed=4 (use section=tapes&seed=4), insulation, or full random course. /loft.html?network=1 for LAN rooms; /loft.html?rtt=80&metrics=1 for network practice; compare rtt=0. Prior private preview is AI-only: https://infinite-loft-playtest-156.engagingfennel64.chatgpt.site/ (availability not rechecked).
Earlier PR reports 763 tests passing before visual pass; visual pass passed 20 focused tests, build and asset checks. Two Chromium clients exercised network rooms but software rendering was too slow for reliable steering metrics. Re-run npm test, npm run build and node scripts/check-track-assets.mjs against current main integration. No fresh test run was performed for this documentation-only handoff. Keep draft until remaining engineering and physical multiplayer checks are complete.

## Resumed 30 December 2026

The maintainer asked ChatGPT to resume the Loft while Salman works on campaign.
The earlier working directory was recovered, including the unpublished stream,
pool, monitor and preloading changes. They are no longer considered lost.
See the Stage 2 comparison section in README.md for the current implementation
and reproduction links. The draft stays development-only.

Main was 123 commits ahead and PR #156 conflicted when work resumed. This batch
is kept on the existing Loft branch to preserve recovered work; integrate with
current main and rerun all checks as a separate step. Do not modify campaign,
new track, installation, asset delivery or profile features to resolve conflicts.

Verification of this recovered batch: 22 focused tests passed (including
streaming endurance with mock scene lifetimes); final build and track asset
check passed. A broad run on the recovered baseline passed 762 of 763 tests;
the unrelated material-sounds spectral distinction test failed once, then all
five material-sounds tests passed on isolated rerun. Actual browser testing
could not start because the local Chromium binary was unavailable; no new
GPU/frame-pacing, memory, or device claims. Before finalisation, confirm the
new branch against current main and perform local browser A/B plus physical
phone and two-client tests at 0 and 80 ms RTT.

## Art quality gate requested 30 December 2026

The maintainer explicitly prioritised representative artwork before definitive
performance testing while Salman works on campaign. See [ART-STANDARD.md](ART-STANDARD.md)
for reference comparisons, rejected drafts, revisions and the remaining in-game
visual blocker. Continue to match accepted Ledge GP tracks after each pass; redo
deficiencies before accepting the pass. Pass 1 delivers shared compact toy and
finish kits and representative Box Canyon / Old Luggage assets. Main integration
was performed independently on the draft feature branch; preserve Salman's
campaign changes and keep production selection unchanged. Do not mark the PR
ready until actual WebGL2 comparison and mobile multiplayer performance testing.

## Optional WebGL2 artwork capture for Salman and Claude

See [Optional browser artwork review](../../docs/webgl2-art-review.md). This
opt-in development workflow uses GitHub-hosted Chrome with software WebGL2
rendering. Use it when local graphical playback is unavailable, and inspect
the actual captures as part of the author artwork comparison. It is **not a
required merge check** and does not replace actual phone driveability testing.

The hosted software runner was verified in run 52810425966. The second actual
review (52811685690) exposed the over-dark floor and shadow treatment plus
remaining primitive hazard art; see ART-STANDARD.md for the rejected pass and
third candidate. The standalone Nursery developer preview captured blank
frames with SwiftShader; the tool flags them and now uses the local direct
game route instead. The optional `scenes-up/down` suites can inspect every
Loft section without affecting the race state. Keep these workflows optional,
inspect their artifacts, and do not conflate software renderer frame intervals
with phone benchmarks. Salman can continue campaign independently; do not
merge the Loft or the tooling PR without Jawaad's final review.
