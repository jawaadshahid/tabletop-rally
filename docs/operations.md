# Ledge GP operating decisions

Keep the game affordable even with zero sales and a small circle of players. Use £25/month for core services as a working planning ceiling, excluding optional developer memberships. It is neither a forecast nor permission to spend. Show the all-in annual total too, including membership renewals, tax, currency assumptions, backups, domains and any tools needed to build or support the release. Never budget against speculative sales.

## Running-cost check

Before implementing and again when reviewing **every change**, including art, previews, dependencies, CI, config and telemetry, flag any plausible increase to the maintainer and in the PR, even inside a free tier. Give the current and proposed usage, units and evidence, fixed and variable monthly delta at typical and peak use, free allowance and overage or suspension risk, cheaper alternative, measurement and rollback. If unknown, say why and give a bounded test. If none, state why. Include shifted player data, battery and ongoing maintenance where relevant. Surface surprises before continuing with the affected change. Get explicit approval before enabling billable resources or changing service plans. Existing merge and deployment permissions still apply.

Examples include larger initial or repeat downloads, new rooms for solo modes, snapshot rate or payload growth, relay minutes, extra preview builds, storage retention, backups, logs, age checks, email, paid licences and store billing. Include both one-off and recurring costs. Track actual invoices separately from projections.

## Sequence and triggers

1. Keep Render for development and authoritative WebSockets for friends. Keep https://www.ledgegp.com/ as the stable HTTPS origin through hosting changes. Preserve the apex redirect and its query string. Keep the Render origin reachable for old saves while it serves the same game. Preserve guest invitations. Measure cold and warm transfers per track before moving selected immutable game assets to Cloudflare. Check CORS, rollback, licence terms and total R2 reads, writes and storage. Keep profiles, invites and signalling off asset caches.
2. Offer installation from the web first. Installation alone does not make gameplay offline. Best-lap solo already runs locally. Solo with computer opponents currently starts a hidden server room. Prioritise local AI and local campaign races for offline play and responsiveness. Measure device heat, framerate and download cost before switching. Keep race rules shared.
3. Before wider beta, test realistic four-driver rooms and AI mixes through sustained peak load. Keep the [performance baseline](multiplayer-performance-baseline.md) intact. Its two-driver practice runs do not establish production capacity. Compare actual Render bills and headroom with a London Lightsail trial only when cold starts, capacity, reliability or durable storage justify it. Include burst CPU, patching, backups and transfer in both directions.
4. Defer player hosting. Neither 2,000 nor 2,500 daily players is a trigger. Revisit if measured peak dedicated cost or a concrete local latency need justifies a prototype. When touching simulation, keep transport and Node dependencies separate where practical and state serialisable. No speculative rewrite. Require mobile suspension, migration, fallback, trust and relay tests before adoption.
5. Keep guest saves and [manual file transfer](driver-profiles.md#transfer-a-local-save). Before changing the domain, test restoring into a clean browser. Before moving compute, check shared rooms still use the same backend and update the fallback invite mapping in src/launch.ts if the old host becomes independent. Offer optional server SQLite on durable storage when progression, recovery or approved voice requirements justify it. No separate managed database subscription assumed. Revisit if multiple writers, restore targets or measured contention demand it. See [profiles](driver-profiles.md).
6. Validate install demand and retention through voluntary feedback first. Consider Google Play then iOS if demand justifies separate testing and maintenance. Recheck registration, annual renewal, signing/build access, review rules, billing and commission by territory. A free install earns nothing. Keep racing free and fair. Optional cosmetics or campaign sales can wait for purchase recovery, privacy, tax and [music rights](../src/assets/music/NOTICE.md) review.

## Beta review

At public beta launch, record the start date and owner. Set up **one** recurring read-only review with ChatGPT or Claude, weekly for four weeks then monthly if stable. Suggested time is Monday 10:00 Europe/London. Keep provider alerts for sudden spend or suspension separate. Set a calendar reminder if exports or read-only access are unavailable. This document does not activate automation.

Use provider dashboards and existing diagnostics first. No analytics SDK or user tracking is needed to monitor spend. Compare the same billing window, days elapsed, releases and prior period. Save dated aggregate totals and units only. Never commit tokens, raw logs, room codes, IPs, profiles or voice data.

| Evidence | Decision |
| --- | --- |
| Render bill, instance hours, builds, HTTP and WebSocket GB, CPU and memory peaks | Project month-end use, check headroom and investigate unexpected changes. |
| Cloudflare R2 storage, operations, cache hits, errors and TURN egress if enabled | Compare origin savings with delivery charges and loading reliability. |
| Browser Network transferred bytes on fresh and repeat visits, same build, menu and each track | Find duplicate downloads and prioritise assets by actual bytes served. |
| Short approved RALLY_PERF_LOG sample and client metrics during known room mixes | Compare concurrent rooms, driver counts, simulation time, backlog and snapshot gaps with baseline. Disable sampling afterwards. |
| Voluntary feedback, store reports and actual receipts if available | Assess install friction, recovery requests and demand for store distribution. |

Provider traffic cannot establish unique players, retention, installation conversion or game mode split. Only if a decision needs it, propose minimal aggregated counters with privacy review, cost, retention and deletion plan first. Estimate payload per player-hour only from matched samples using summed bytes divided by summed driver-hours. Keep network overhead and billed transfer separate.

### Recurring review prompt

> Review the latest authorised aggregate exports against docs/operations.md and the preceding period. State dates, missing inputs and confidence. Report actual and projected bills, annual commitments and free quotas. For stable usage project month-to-date variable usage divided by elapsed days times billing days, adding fixed costs once. Flag any unexpected charge, 80% quota use, projected exhaustion, core spend above £25/month or sustained gameplay degradation. Separate release spikes from trends. Recommend hold, measure or act for each affected roadmap item with evidence, savings, trade-offs and one next check. If data is missing, request the specific aggregate. Do not change services, deploy, buy, post or merge.

For public beta record the decision and next review date. Treat thresholds as investigation prompts. Confirm provider prices and applicable limits against live dashboards before spending.
