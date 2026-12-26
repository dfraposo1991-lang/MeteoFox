# Controlled activation

The fixture and production resources are already separate in the verified Analytics
account. Never run from a branch or change aviation, forecasts, DNS, APK, or billing.
The site bootstrap remains disabled until its separately approved publication.

1. Review the isolated QA run (Chromium/WebKit and guard tests).
2. On explicit authorization for real consented analytics, dispatch
   `meteofox_analytics_activate.yml` on main with `activate-consented-only`.
   Both jobs use the same commit, the production job requires successful fixture
   in that attempt, and verifies exact account, EU production D1, existing
   disabled collector, its existing HMAC secret, separate fixture and empty
   production data. No database or secret creation, schema changes, or deletions.
3. Deploy updated collector with public route but disabled; verify HTTP 404. Then
   enable and validate GET, invalid payload/origin only, no production event.
   Check the database remains empty. Failure after deployment attempts to disable
   both collector and public route; verify in dashboard before proceeding.
4. Only after successful activation and public privacy contact approval, publish
   bootstrap enabled with approved controller/contact and the exact collector URL.
   Bump boot references and policy/implementation cache versions. Verify deployed
   revision, both consent choices, no prior requests, real feature interaction,
   and withdrawal; do not generate fake public visitor sessions.
5. The 4-minute scheduled pulse has a 210-second client debounce and a 180-second
   server debounce for explicit presence; feature-only requests keep 240 seconds.
   This allows ordinary scheduling/arrival jitter without extra scheduled pulses.
   Existing 6,000 mutation daily cap, retention and weather separation remain.
6. Emergency stop: in the dedicated Analytics Worker settings set ENABLE_METRICS
   false, disable public/preview routes, and restore inert bootstrap. Preserve
   existing statistics and HMAC. Do not touch the aviation account.
