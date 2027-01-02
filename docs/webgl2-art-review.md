# Optional browser artwork review

Claude, Codex and contributors can use GitHub Actions to capture the actual
PlayCanvas/WebGL2 game when a local graphics-capable browser is not available.
This is an **optional author/reviewer aid**. It is not a required merge check,
is not part of CI, and does not change the repository's merge guidance or
replace physical-device driveability checks.

## Run only when useful

From a branch containing `.github/workflows/webgl2-art-review.yml` and
`scripts/webgl2-art-review.mjs`:

- When the workflow is present on the default branch, use **Actions →
  Optional WebGL2 art review → Run workflow**, select your branch and choose
  `all`, `reference`, `loft` or `custom`. For custom, specify a local path
  (e.g. `/?track=beach` or `/nursery.html?at=0.35`).
- Before the workflow is merged, or to trigger it by Git, explicitly push a
  disposable review ref. Do not push to main:
  `git push origin HEAD:refs/heads/art-review/my-track-visual-pass`.
  The branch name opts into the separate job; subsequent pushes to that
  review branch also run it. Do not use that prefix for ordinary work.
- Once the run finishes, open its **webgl2-art-review-<commit>** artifact;
  download the ZIP and read `report.json` alongside the JPEGs.
  In cloud ChatGPT, the GitHub artifact download tool can retrieve the ZIP.
  In Claude Code with GitHub CLI: `gh run download <run-id> -n webgl2-art-review-<commit>`.
  The report identifies the actual Chrome and WebGL renderer, the commit,
  screenshots, viewport, browser console and per-scenario result.
- The script starts Vite on loopback and uses the runner's matched Chrome /
  ChromeDriver, with ANGLE's SwiftShader software implementation. It does
  **not** visit public websites, access credentials, run a remote game server
  or alter the checked-out game. On a machine with Node 22, dependencies
  installed and compatible Chrome/ChromeDriver on PATH, run
  `node scripts/webgl2-art-review.mjs`. Override `CHROMEDRIVER`,
  `CHROME_BINARY`, `ART_REVIEW_SUITE`, `ART_REVIEW_PATH` and `ART_REVIEW_OUT` when needed.
  Local output defaults to `art-review-output`; do not commit it.

## What the run means

It verifies the WebGL2 context, actual draw calls and continuing frames; captures
the real viewport (960×540, device pixel ratio 1); records console/resource errors;
and exercises deterministic Loft storage sections with both bend directions
when the Loft preview is part of the checkout. Software-rendered screenshots
are suitable for comparing visibility, material response, silhouettes, lighting
and seams. Compare the actual images against previous accepted tracks; a passing
browser run is **not** an automatic art approval. Garages use a fixed low-quality
tier to prevent a software GPU choosing an adaptive quality. Other references
use their own standard rendering pipeline; camera geometry and quality settings
are not identical, so avoid attributing visual differences solely to textures.

With a Loft preview containing the explicit dev-only `review=1` read-only
instrument, the harness captures the car-camera's actual position in the section,
followed by a streamed crossing, rather than forcing an artificial camera pose.
No privileged debug input or changes to race state. A main checkout without
Loft runs only the reference suite when `all` is selected. A failed or blocked
scene remains failed/blocked; examine its screenshot/report and rerun after
repair. It is not a full lap, multiplayer, touch, frame-rate or device test.

## Cost and maintenance

Standard GitHub-hosted Linux runners in this public repository are free under
GitHub's standard public-repository compute terms. Check any organization quota,
artifact storage policy or billing changes before expanding usage. The optional
job has a 12-minute limit, concurrency cancellation per review branch and five
days of artifact retention. No recurring schedules, paid GPU/hosting, new npm
dependencies, deployments, player data, telemetry, credentials or production
configuration are introduced. Ordinary CI still runs on pushes, including
explicit review refs. The cheaper choice when a graphics-capable computer is
already available is the local command. Delete the disposable ref after review
or simply stop triggering the workflow; no running infrastructure remains.

### Verified hosted setup (30 December 2026)

The first [successful hosted WebGL2 run](https://github.com/jawaadshahid/tabletop-rally/actions/runs/52810425966)
used Chrome 158 and ANGLE/SwiftShader, captured all nine requested scenes and
four Loft crossings, and reported no rendering/resource errors. Visual review
found the Garage sound-gate overlay and a blank Nursery frame despite live
draw calls. The harness now dismisses the Garage overlay with a normal browser
click, chooses another Nursery location, rejects nearly uniform JPEG centres
rather than trusting draw calls alone, and checks the Loft canvas dimensions.
A passed capture is still not an automated visual acceptance decision.

### Actual artwork inspection across an entire Loft set

The Loft development branch adds two optional suites: `scenes-up` and
`scenes-down`. They take one static, actual engine-rendered midpoint view of
each of the twenty section types for the specified seed orientation. These
require the Loft's development-only `review=1&inspect=600` camera view (not a
race-state modification). Each is deliberately distinct from the `loft`
driving/crossing suite. To trigger without workflow_dispatch on the default
branch, push the candidate to `art-review/loft-scenes-up-<pass>` and
`art-review/loft-scenes-down-<pass>`. Review all returned JPEGs, and use the
driving/crossing suite separately for actual animation and streaming evidence.
Do not use these as merge checks or performance tests.

The second [hosted run](https://github.com/jawaadshahid/tabletop-rally/actions/runs/52811685690)
successfully captured Garage without its gate; all four Loft driving scenes and
crossings, Home Office, Games Room and Kitchen also rendered. Nursery's standalone
developer preview produced a blank frame again, correctly failed the screenshot
check, and is not counted as visual evidence. The reference now uses the same
direct production-game route as Garage (on the local dev server). The software
renderer does not establish any fault on actual phones.
