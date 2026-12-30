# Cloudflare asset trial

## Baseline

At a822db1 the 95 GLB and WebP files under src total 99,221,914 bytes (77,005,608 GLB and 22,216,306 WebP). Garage Shed alone has a 9,734,660 byte GLB. Music and other M4A total 22,898,502 bytes. These are source sizes. The December Render panel showed 3.28 GB HTTP and 745 MB WebSocket within 4.01 GB total. HTTP includes other responses. Neither figure measures a single visit. Hashed production assets already use a year of immutable browser caching. The server holds the files in memory, even with redirects.

Run npm run build then node scripts/audit-assets.mjs (also in push CI). Compare the largest outputs across releases. On the same device and connection record browser Network transferred bytes and time to drive for menu, first drive per track, same-build repeat and first visit after an update. Clear cache only before the cold run. Use the same route, audio selection and race duration. Record build, track, cache state, HTTP bytes by origin, failed requests and time. Keep personal URLs and raw captures private.

## Optional canary

Disabled until configured. Only approved hashed game files redirect. HTML, JavaScript, CSS, licence notices, install metadata and public install icons, profiles and rooms stay on the game origin. Existing keys do not approve new formats. Music and recorded effects are eligible for in-game playback only. Keep [music restrictions](../src/assets/music/NOTICE.md) and [asset credits](../art/asset-register.csv) with the game. Do not publish a standalone music collection. Synthesised effects have no file to transfer.

| Format | Content-Type |
| --- | --- |
| Music and recorded effects (.m4a) | audio/mp4 |
| Images (.png, .webp) | image/png, image/webp respectively |
| Fonts (.woff2) | font/woff2 |
| Models (.glb) | model/gltf-binary |
| Animation data (.bin) | application/octet-stream |

A redirect adds a request to Render on cache misses and can hurt latency. Check rights before publishing public objects. Review R2 storage, operations and any additional Cloudflare services against the current plan. Get deployment and spending approval.

1. Use a dedicated public R2 bucket with [custom domain](https://developers.cloudflare.com/r2/buckets/public-buckets/) assets.ledgegp.com. No directory listings or public writes. Use [CORS](https://developers.cloudflare.com/r2/buckets/cors/) allowing GET and HEAD for the game, the Render fallback and the approved preview. For anonymous public files a wildcard origin avoids cache variation. Purge stale headers after changes. Preserve bytes and disable image transforms.
2. From the exact release build, run `node scripts/audit-assets.mjs stage ../r2-canary garage-shed-` with a fresh directory. Inspect the output. Upload only its contents preserving digest/filename keys to the bucket root, using the R2 dashboard or an approved uploader. Set Content-Type as printed by stage and Cache-Control public, max-age=31536000, immutable. Never upload the repository, unrelated recordings, logs or credentials. For music use an exact built filename from the report to avoid selecting similarly named track files. Allow Range requests, preserve Content-Length and support 206 responses.
3. Run `node scripts/audit-assets.mjs verify https://ledgegp.com garage-shed-` and repeat with each preview and fallback origin. This downloads each selected object once per origin and makes two additional small range requests per M4A. Both must return 206 with matching bytes, Content-Range, MIME and CORS. Check read charges before broad trials. Only after all pass, use the printed RALLY_R2_KEYS value on a preview. It replaces the entire comma-separated set. Multiple prefixes can be supplied together. Unlisted and changed files stay local. Do not enable on main until preview evidence and permission.
4. Confirm the 302 and final 200, rendering and repeat loads on Android and iOS. Check models, textures, animations, fonts, images, invites, voice, profiles and unlisted assets. Test menu music, switch songs, listen through a loop, pause and resume, and try Garden and Living Room effects. Inspect the final cross-origin responses in browser tools. A simulated redirect check cannot establish playback or live cache behaviour. Compare time to drive, origin bytes, cache hits and errors. Never cache the game origin's redirects at the edge. Remote failures can break loading. Clear RALLY_R2_KEYS and restart between races for rollback. Retain older keys through the rollback period. Review unused objects monthly. For managed releases follow the policy below.

## GitHub Actions release policy

Disabled by default. No Render admin key required. The workflow uses the AWS CLI's S3 interface to Cloudflare R2. Changing compute providers does not require moving assets.

1. In Actions → R2 game assets choose **Run workflow** on main with **plan**. Check the two release filenames and sizes. This builds without R2 credentials or uploads.
2. Before granting access, restrict the GitHub environment **r2-assets** to deployments from main. Use a dedicated Cloudflare R2 Object Read & Write token restricted to **ledgegp-assets**. Put the account ID, S3 access key ID and S3 secret access key in environment secrets R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY. Never paste credentials in chat, logs or source. The token can delete objects. If branch restrictions are unavailable, use the manual process above until the credential boundary is resolved.
3. Run **trial** on main. Only the Garage Shed GLB and garage song are selected. Check the upload counts and verified keys in the run summary. Verification covers ledgegp.com, www and the original Render origin. For an extra preview origin add it to CORS and repeat the manual verification above. Apply the summary keys to that preview only. Confirm the exact build, compare devices, playback and warm versus cold loads. Trial objects are outside automatic cleanup.
4. After successful testing and explicit rollout approval, set repository Actions variable **R2_PUBLISH** to **enabled**. The next successful push CI on main triggers a fresh build at that SHA. Superseded jobs may skip. Re-run CI for the current main push if necessary. The workflow lists objects, uploads missing keys, verifies all selected objects, then writes one no-store index at _ledge/release.json. Do not cache this path. Unchanged files are reused. An existing corrupt object fails verification. Investigate before manual repair. Interrupted uploads may leave unmanaged objects for manual review.
5. Separately opt the game service into verified delivery with **RALLY_R2_AUTO=1**, removing RALLY_R2_KEYS. Render supplies RENDER_GIT_COMMIT. On other hosts set RALLY_RELEASE_SHA to the full deployed Git SHA. The server refreshes every five minutes and checks exact key fingerprints and commit. Missing, invalid or mismatched releases fall back to local assets. A failure after redirect still needs operator action. Remove both settings and restart to revert. Disable publishing and cleanup separately by clearing their GitHub variables.
6. Review **cleanup-preview** on main. It lists candidates in logs and total bytes in the summary without writing. Even with no candidates the preview checks the production release directly on www. The apex redirects and redirects are rejected. If the release differs, wait for publishing and deployment to finish, then rerun the preview. The retention clock starts when a successful release supersedes another. Keep extra releases by setting repository variable **R2_KEEP_RELEASES** to comma-separated full commit SHAs before expiry. Unknown pins block changes. Pin any longer-lived preview or rollback before enabling cleanup. Initial manual and trial objects, unrelated objects and incomplete releases are outside managed deletion. Do not run independent bucket writers or lifecycle expiry against managed files.
7. Only after inspecting a dry run, opt into weekly automatic deletion with repository variable **R2_CLEANUP=enabled**. Monday 05:37 UTC, both switches must be enabled. The job recomputes eligibility. It requires matching main, index and production X-Ledge-Release at https://www.ledgegp.com/healthz. Only tracked objects missing from current, pinned and last 30 days of retired releases and at least 30 days old qualify. Deletion is permanent. Clear the switch before rollback. Review the run summary for removed bytes.

### Cloudflare edge cache

In the ledgegp.com zone, create a [Cache Rule](https://developers.cloudflare.com/cache/how-to/cache-rules/examples/cache-everything/) with this custom expression:

```text
(http.host eq "assets.ledgegp.com" and http.request.uri.path.extension in {"glb" "m4a" "bin" "webp" "png" "woff2"})
```

Choose **Eligible for cache**. Keep origin Cache-Control, default TTL settings and the default cache key (includes Origin for CORS). Do not override no-store or cache the release JSON, game redirects or health endpoint. Keep this bucket limited to public immutable assets. Review the expression when changing deliveryTypes.

Repeat a full GET twice for the same model and song with the same game Origin from the same location. Look for CF-Cache-Status HIT on a warm request, the matching Access-Control-Allow-Origin and immutable Cache-Control. Check audio byte ranges still return 206. Check the release JSON still returns no-store and the current commit. Disable the rule to roll back and purge affected URLs if headers are stale. Compare R2 reads and cache hits before and after. Cache misses still consume operations.

### Costs

One additional build per enabled main release plus R2 list, changed-object writes, metadata reads and index update. Verification reads every eligible file from each of three origins plus two ranges per audio file per origin, even for unchanged objects. Budget for repeated builds and retained versions. At 149 MB per completely changed build, one daily release for 31 days is roughly 4.6 GB before unrelated storage. Actual object growth depends on changed files. Each active automatic server polls the index about 8,640 times per 30 days. Review Actions minutes, R2 operations, storage, failures and transfer in the beta review. Keeping manual delivery avoids this automation cost.
