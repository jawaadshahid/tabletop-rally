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
4. Confirm the 302 and final 200, rendering and repeat loads on Android and iOS. Check models, textures, animations, fonts, images, invites, voice, profiles and unlisted assets. Test menu music, switch songs, listen through a loop, pause and resume, and try Garden and Living Room effects. Inspect the final cross-origin responses in browser tools. A simulated redirect check cannot establish playback or live cache behaviour. Compare time to drive, origin bytes, cache hits and errors. Never cache the game origin's redirects at the edge. Remote failures can break loading. Clear RALLY_R2_KEYS and restart between races for rollback. Retain older keys through the rollback period. Review unused objects monthly. Do not automate uploads or deletion without a release policy.
