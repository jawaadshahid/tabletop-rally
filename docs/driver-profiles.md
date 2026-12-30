# Driver profiles on Render

Use browser storage for the current Frankfurt playtest. It needs no disk, database service or new subscription. A deployment can interrupt races. Schedule it between sessions.

## Transfer a local save

Use **https://www.ledgegp.com/** for normal play and installation. The bare domain redirects there. Browsers keep different storage for each combination of scheme, host and port. Keep the [old Render address](https://tabletop-rally.onrender.com/) available during migration. Players may still have saves there.

1. Open the old address in the browser that holds the save. Save any profile changes first. For guest audio, close Settings to keep changes before reopening it.
2. From the main menu open **Settings → Profile → Transfer a save → Export save**. Move the downloaded JSON privately to the destination. It can contain a nickname in plain text. Anyone with it can read and change it.
3. At the destination, export an existing save first if you might want to recover it. Choose **Import save** in the same section. Check the confirmation before accepting. The game reloads. For an installed app, import inside the app if it has separate storage.
4. Check nickname, default car, guest car and audio, steering, last solo setup and a known lap. The faster time on the current road wins. An older road's time cannot replace one on the current layout. A file without a profile leaves the existing profile intact. Missing preferences stay unchanged.

Version 1 accepts up to 64 KiB. No file upload, sign-in, sync or new database is involved. Files exclude credentials, tab overrides, hints and multiplayer sessions. Exported copies survive profile deletion and site-data clearing. Delete those copies separately. Imports are for personal records only. Never treat them as proof for leaderboards, purchases, age or eligibility. Only browser-profile mode offers this option, from the main menu, so a reload cannot interrupt a race. Server accounts require a separate migration decision.

## Keep the current plan

1. Open the [Render dashboard](https://dashboard.render.com/) and select the existing Tabletop Rally web service. Confirm the region is Frankfurt. Leave the instance type and Disks unchanged.
2. Under **Environment**, check for `RALLY_PROFILE_DB`. An empty value works the same as an absent variable on Render. Leave the field blank or omit it. Render supplies `RENDER=true` automatically. To explicitly select browser storage, set `RALLY_PROFILE_DB` to `browser`. If a real database is already configured, check for accounts and plan the transition before changing anything.
3. If nothing changed, no configuration deployment is needed. If changing variables before the approved code release, use **Save only** and include the changes in that release. Once the code is running, use **Save and deploy** for later changes.
4. On the deployed site, open the sliders, enter a nickname, choose a car and song, raise the music volume and select **Save profile**. Reload, then start solo or open a new room. Verify the saved defaults. A second browser should start independently.
5. Open settings and try **Delete profile**. Cancel first, then confirm. Reload to verify removal. Use a fresh tab without a room invite to avoid testing reconnection instead.

One profile is shared by people using that browser and site. Clearing site data, leaving private browsing or changing origin can lose access. An installed web app may have separate storage depending on platform. There is no cloud recovery. The game still shares the nickname and car during multiplayer. Guest audio, car choices and room reconnection data are separate from the profile.

Switching to server accounts later does not upload or erase existing browser profiles. Tell drivers to delete local profiles first if desired or clear site data. They will need to register and set their defaults again. Switching back hides server accounts and stops automatic database cleanup. Arrange continued retention and deletion handling before switching.

## Optional cross-device accounts

[Render pricing](https://render.com/pricing) lists USD 0.25 per provisioned GB per month plus a paid web instance. A Starter instance at USD 7 and a 1 GB disk would cost USD 7.25 per month before taxes or other usage. Confirm the size and price in the dashboard. [Free services](https://render.com/docs/free) cannot attach disks. An ordinary file on the ephemeral filesystem can disappear on restart or redeployment. A Postgres URL is incompatible with this SQLite implementation.

1. Complete the privacy checks below. Use one HTTPS web service with one instance. Under **Settings → Instance Type**, check the price and select a paid instance only when authorised.
2. In **Disks → Add Disk**, choose the smallest appropriate size and mount at `/var/data`. Confirm the quoted cost. Adding the disk triggers a deploy. Wait until it is live. Disks cannot be shrunk and prevent zero-downtime deployments. See [Render disk instructions](https://render.com/docs/disks).
3. In **Environment**, add or update the following public configuration. Enter each value without quotes. Set the last two for either storage mode once chosen. Blank operator and email fields stay hidden. Fill both before public launch. Never enter sample identities or secrets.

| Key | Value |
| --- | --- |
| `RALLY_PROFILE_DB` | `/var/data/rally.sqlite` for server accounts |
| `RALLY_PRIVACY_OPERATOR` | Actual operator name shown in the game |
| `RALLY_PRIVACY_EMAIL` | Monitored privacy address shown in the game |

4. Choose **Save and deploy** with the approved code. The service creates the SQLite file and tables on first use. No SQL setup is required. Confirm the mount matches the database parent directory. Check the privacy details in settings.
5. Register a disposable driver and privately save the one-time code. Sign in from another browser, verify settings, restart the service between races and sign in again. A healthy web endpoint alone does not verify persistence. If registration fails, check the mount, permissions and service logs. Never put a code, cookie or database file in a ticket.
6. Delete the test profile in settings. Confirm the other browser no longer loads the profile on refresh and the code fails. Signing out alone removes only that session.

## Local testing

Development normally uses `~/.rally-profiles.sqlite` outside the project. To try the free setup in PowerShell, run these commands.

```powershell
$env:RALLY_PROFILE_DB = "browser"
npm run dev -- --host
```

Stop the server, run `Remove-Item Env:RALLY_PROFILE_DB` and restart to return to the default. For a custom SQLite file use an existing writable parent outside the web root. Run `npm test` to exercise both modes, expiry, migration and session revocation.

## Privacy and operations before launch

Review the [public launch checklist](pre-launch.md) for the proposed 18+ voice policy.

- Publish the actual operator and contact, purposes, lawful basis for each purpose, recipients, retention, transfer safeguards, rights and complaint route including the ICO where applicable. Review device storage rules, voice providers, logs and whether children are likely to play. The short in-game disclosure is only a summary.
- Confirm the contracting entity and keep the applicable [Render DPA](https://render.com/dpa). Check section 6 and the UK Addendum in Exhibit D against actual transfers. Review [Render's provider list and certifications](https://render.com/security) and verify coverage for UK data. Frankfurt identifies the web service region. US processing and access remain possible. Document the applicable transfer mechanism and any assessment needed. Review EU scope based on establishment, targeting and monitoring.
- Server accounts contain nickname, car, audio, last use and hashed credentials. Sessions expire after 90 days. The playtest policy allows returning drivers 180 days from registration, authenticated load, sign-in or save. Existing accounts receive a fresh window on migration. Cleanup runs on startup and daily while online. Expired profiles cannot sign in. Document why this period is appropriate and review it before launch.
- Direct drivers to settings for corrections or confirmed deletion. Server deletion removes the live record and revokes all sessions. A driver who lost the code can still delete from a signed-in device. For requests without access, log the request date, verify identity proportionately and assess whether the record can be identified safely. Never rely on nickname alone or ask for private codes. Escalate unresolved cases to the operator, document the outcome and respond within applicable deadlines. There is no email recovery.
- Render describes daily disk snapshots retained for at least seven days. Live deletion does not immediately remove backup copies. Restrict access, verify actual backup and log lifetimes, and document how to prevent deleted accounts and revoked sessions returning before any restore. Test recovery in isolation and reapply erasures before reopening access. Do not promise immediate removal from all copies.

## Release decisions

Follow the [operating plan](operations.md). Keep guest access and avoid a paid database just for preferences. Before promising synced progression or selling unlocks, resolve local import, account recovery, retention beyond the current 180-day rule, restore testing and purchase restoration across devices. The current profile is not a purchase ledger. Include backup, recovery and support costs in the PR.
