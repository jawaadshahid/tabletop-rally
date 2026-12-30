# Public launch review

Review this checklist when preparing a public release. Record decisions, owners, dates and test evidence in the release PR. These are planning notes for launch and leave current playtest access unchanged.

## Who can use voice chat?

**Proposal for maintainer review** — Keep racing available to guests. Restrict joining voice, including listening, to signed-in drivers aged 18 or older. Decide whether to adopt this policy before enabling public voice. If safeguards are unfinished, consider launching with voice disabled.

- [ ] Decide how to establish age eligibility and handle unknown age, failed checks and appeals. Registration, a private sign-in code and a browser profile do not establish age. Review the intended audience, access by children and applicable privacy and safety requirements. Minimise data retained and assess any verification provider.
- [ ] If adopted, configure persistent accounts and enforce eligibility on the server for voice admission, signalling and TURN credentials. Explain restrictions before requesting microphone access. Keep room invitations and race controls independent of voice.
- [ ] Test guests, local profiles, signed-out drivers, under-18s, unknown ages and eligible adults. Check direct requests, invite links, reconnects and returning to the lobby. Verify sign-out, deletion, expiry and revoked eligibility close existing audio connections and release the microphone while racing continues.
- [ ] Review mute, block, reporting, moderation and incident handling. Test on real phones with direct and relayed connections. Check what peers and voice providers receive and explain it before joining.

## Privacy and hosting

- [ ] Follow the [profile and privacy guide](driver-profiles.md). Set the operator and monitored contact, publish the full notice and verify it in the deployed game. Check account retention, deletion, backup recovery, provider terms and international transfers.
- [ ] Decide what belongs to a profile. Best laps, control hints, the steering choice and a guest's car and audio are kept in the browser, apart from any profile: **Delete profile** leaves them, and **Reset best laps** clears the laps alone. For the production game, attach preferences and driving records to the profile, remove them with it, and bring the in-game notice, **Reset best laps** and the [profile and privacy guide](driver-profiles.md) into line.
- [ ] Record the final voice policy, any age checks, data flows and retention in the notice. Confirm the deployed configuration matches the decision using disposable test accounts.

## Sustainability and distribution

- [ ] At beta start, assign the [weekly then monthly review](operations.md#beta-review), confirm access to aggregates and set provider alerts. Record budget, rollback and sustained capacity evidence.
- [ ] Test [save transfer](driver-profiles.md#transfer-a-local-save) from Render to www and between installed and browser contexts on iOS and Android. Cancel an import, try a malformed file, then check a valid one. Explain that downloaded copies survive deletion. Revisit local records before cloud progression.
- [ ] Verify a www room invite from both production entry points. Check the apex keeps the room query, join with two phones, reconnect, return to the lobby and test microphone permission on the new origin. Check WSS, profile requests and the manifest after hosting changes. Keep credentials and session state out of invites.
- [ ] Verify guest invitations, installed launch and browser storage boundaries. Check billing, recovery and music rights before any paid or store release. Confirm which modes actually work offline.
- [ ] Price voice relay, eligibility checks, support and moderation separately. Leave public voice off if unresolved.
