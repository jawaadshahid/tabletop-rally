<!-- Open as a draft while the contribution is in progress. Independent review is optional; a green CI run alone is not enough to confirm merge readiness. Follow CONTRIBUTING.md#pull-request-readiness. -->

## Driver-visible changes

<!-- Describe what changed and why. -->

## How to try it

<!-- Track, URL, controls, setup and reproducible steps. -->

## Visual evidence / editable assets

<!-- Before/after in-game views or lap clip where applicable; source/export details for artwork. -->

## Shared-system impact and decisions

<!-- Handling, controls, cameras, rendering, rooms/server, dependencies, downloads and deployment; note conflicts and decisions still needed. For new tracks, state the ID and whether this is a preview or integration. Standard additions need no maintainer decision (CONTRIBUTING.md#choose-the-scope). -->

## Running costs

<!-- Follow docs/operations.md. Flag possible increases early. Include baseline → proposed units, typical and peak cost, quota risk, maintenance, mitigation and rollback. State unknowns and how to measure, or explain no change. -->

## Validation

<!-- Record actual results and distinguish automated, simulated, browser, physical-device and production checks. For code/assets: npm test, npm run build, node scripts/check-track-assets.mjs. For docs: check links, paths and commands. -->
- Checks run:
- Results / devices:
- Untested cases or pending maintainer acceptance checks:

### Track driveability

<!-- Remove for unrelated changes. Follow CONTRIBUTING.md#track-driveability-check. For preview-only work note when room testing becomes possible. -->

- Track, landmark, device, browser and controls:
- Approach, steering and brake inputs:
- Attach metrics for both runs or include the readings below (times in ms).

| Added RTT | Clean exits / 3 | Steering avg / max (n) | Snapshot p95 / p99 | Frame gap avg / max | Longest hold / buffer target |
| --- | --- | --- | --- | --- | --- |
| 0 ms | | | | | |
| 80 ms | | | | | |

- Full circuit, wide line and recovery results, repeatable problems and retest outcome:

## Ready to merge

<!-- Complete only once the author has finalised the contribution. Keep draft until ready; discuss specific design questions earlier if needed. -->
- [ ] Agreed scope is implemented; no more author changes are planned.
- [ ] Self-reviewed the complete diff against current main; branch is up to date, conflicts resolved and shared-system impact checked.
- [ ] Applicable author checks completed and latest applicable CI is passing; limitations and pending acceptance checks are explicitly documented.
- [ ] Reproduction steps, visual evidence (if applicable) and test results are current.
- [ ] Any implementation decisions necessary for this batch and existing blocking feedback are resolved or explicitly agreed for deferral.
- [ ] No explicit hold or outstanding requested review; required pre-merge checks are complete.

<!-- Once ready, mark Ready for review (non-draft). Authorised contributors may merge without independent review under CONTRIBUTING.md; respect requested reviews/holds and GitHub protections. Notify the maintainer of the merged PR, commit and pending production checks. -->
