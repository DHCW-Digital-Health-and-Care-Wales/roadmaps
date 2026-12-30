# Delivery run: EPC-032 Comparing versions and item history

- Run key: `2026-12-28-epc-032-comparing-versions-and-item-history`
- Captured at (UTC): `2026-12-29T06:45Z`
- Started / stopped (UTC): `2026-12-28T17:20:15Z` / `2026-12-29T06:39:20Z`, from the first item's launch to the eleventh merge: 799.1 min (13.3 h). The eleven items' own times sum to 778.3 min; the ten handoffs between them took 20.8 min (mean 2.1 min).
- Workflow revision: `8f78576a5` ([#882](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/882)) at launch and `187faea8e` at the end. No workflow or guide PR landed on `main` during the run. Three owner directives adjusted run policy in flight:
  1. `2026-12-28T17:40Z` (during `STY-285`): run focused tests and one final `pnpm verify:gate --skip-e2e` locally, leaving full Playwright E2E suites to CI, while still capturing before/after screenshots for visible UI changes.
  2. `2026-12-28T20:07Z` (during `STY-286`): disable completion notifications on sequential relay handoffs from `STY-279` onwards, keeping the 3-minute startup check.
  3. `2026-12-28T23:51Z` (during `STY-281`), superseded at `2026-12-29T00:02Z`: introduce and then revise a Boat compute offload trial for `STY-288` to `STY-290` (details under _Boat compute offload trial_).
- Scope and policy: all 11 selected stories of [EPC-032](../../backlog/EPC-032-comparing-versions-and-item-history/README.md) (`STY-285`, `STY-278`, `STY-286`, `STY-279`, `STY-287`, `STY-281`, `STY-288`, `STY-282`, `STY-289`, `STY-280`, `STY-290`), delivered sequentially in the slim workflow. Two placeholder stories (`STY-283` and `STY-284`) remained unselected and open, so the epic stays live. Each item ran in a fresh top-level orchestrator on Gemini Neon high (Antigravity) delegating to a fresh delivery agent on Claude Opus 5.6 high. Review lanes used Claude Opus 5.6 high (Correctness A and Quality), Codex Astra high (`gpt-6.3-astra`, never GitHub Copilot, with Gemini Neon xhigh as stand-in if unavailable; stand-in never needed), Gemini Neon high (Bloat), and Claude Fable 5.2 high (Security when relevant). The owner authorised squash-merging each of the 11 story PRs through the owner's bypass after verifying `CI result`, all applicable checks, mergeability and reviews on the exact head. This run summary PR stays open for the owner.
- Outcome: **completed, 11 of 11 selected stories merged**, with no item blocked, split or reordered. In total `+22,369 / -3,234` across 360 file changes and 54 PR commits. 10 of 11 PRs passed CI on the first run; 1 (`STY-282`) needed one post-PR fix for a Google Sheets E2E escape. Unselected placeholders `STY-283` and `STY-284` remain open in the epic folder.
- Coverage: the run's shared handoff, all 11 delivery handbacks, the 11 merged PRs and their review records, archived story records, git history, GitHub Actions check runs, and Boat trial summaries. Token counts and model-provider costs are `unknown` for every provider because the runtime does not expose them. Boat VM usage is reported from Boat's own pre-delete usage readings; it excludes agent-model cost.

## Items

In queue order. Durations are elapsed minutes derived from item launch, PR creation and merge timestamps, with stage splits from delivery handbacks where reported (parallel stages overlap). Reviewer tasks count every fresh reviewer session, including round 2, final fresh passes and rechecks. Severities (P1 to P3) are the reviewers' own ratings.

### 1. STY-285 Work out what differs between two saved versions

- Type / risk: story, editor domain (pure comparison logic; no security triggers) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-285-work-out-what-differs-between-two-saved-versions.md)).
- PR / assessed head / outcome: [#883](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/883) (`+1,597 / -128`, 16 files, 5 commits); final head `7c7103d52` (post-cap P1 fix verified by 2 new tests, 70,000 random pairs and local gate); merged as `33c987ce8` at `2026-12-28T18:14:05Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security not triggered; no fix worker.
- Timing: delivery 42.6 (11 build, 20 reviews/fixes, 11 final gate); CI wait and merge 11.2; retro 0; total 53.8.
- Reviews: 9 reviewer tasks across 4 lanes — Correctness A (2 passes: 1 P2, 2 P3), Correctness B (2 passes, final pass and recheck: 6 P1, 1 P3), Quality (2 passes: 1 P2, 6 P3, 4 nits), Bloat (1 pass: 0). Declined: 0.
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 compactions; 4 earlier local gate runs cancelled when review fixes superseded them.
- Human interventions: 1 policy clarification during run (`17:40Z`: leave full E2E suites to CI, run focused local tests and final `--skip-e2e` gate).
- Bot status at readiness: absent.
- Retro: deferred to this summary (3 of 6 P1s came from rework of earlier fixes; initial random property checks tested reconstruction only and missed false marks).
- Evidence limits: token and model-cost counts unknown.

### 2. STY-278 Compare two saved versions of a roadmap

- Type / risk: story, editor UI, routing, i18n (`en` + `cy`) and E2E; security-relevant (tenant-scoped comparison URLs, sign-in return journeys, retired-roadmap visibility) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-278-compare-two-saved-versions-of-a-roadmap.md)).
- PR / assessed head / outcome: [#884](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/884) (`+4,122 / -418`, 55 files, 5 commits, 13 screenshots); final head `14a90cc79` (post-recheck P1 line-width fix verified by browser measurement across 5 widths and local gate); merged as `d2e30d839` at `2026-12-28T19:42:09Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security Claude Fable 5.2 high; no fix worker.
- Timing: delivery 74.5 (including 13.6 min final `--skip-e2e` gate); CI wait and merge 11.1; retro 0; total 85.7.
- Reviews: 10 reviewer tasks across 5 lanes — Correctness A (1 pass: 4 P3), Correctness B (2 passes, final pass and recheck: 9 P1, 3 P2), Quality (2 passes: 1 P2, 5 P3), Bloat (2 passes: 1 P2, 2 P3), Security (1 pass: 1 P3). Declined: 4.
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 reviewer cancellations, 2 context compactions (no work lost), 1 command waiting ~4 min for input stopped, 4 superseded local gate runs stopped.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: deferred to this summary (80-character line limit took three attempts because it was not measured in a browser at the start; starting full local gates before reviews finished wasted 4 runs).
- Evidence limits: token and model-cost counts unknown.

### 3. STY-286 Choose any two saved versions to compare

- Type / risk: story, editor UI, routing, i18n (`en` + `cy`) and E2E; security-relevant (new tenant-scoped comparison route, sign-in return journeys, retired-roadmap visibility) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-286-choose-any-two-saved-versions-to-compare.md)).
- PR / assessed head / outcome: [#885](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/885) (`+1,551 / -92`, 31 files, 7 commits, 15 screenshots); final head `8d0fe4421` (1 post-cap P1 fix for published-version agreement covered by 2 new tests, not independently re-reviewed); merged as `f79c34840` at `2026-12-28T21:00:26Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security Claude Fable 5.2 high; no fix worker.
- Timing: delivery 64.7 (16 implementation, 31 reviews/fixes, 17 final `--skip-e2e` gate including full-stack suite, 2 PR); CI wait and merge 11.7; retro 0; total 76.4.
- Reviews: 11 reviewer tasks across 5 lanes — Correctness A (2 rounds), Correctness B (2 rounds, final pass and recheck), Quality (2 rounds), Bloat (1 round), Security (2 rounds). Accepted: 5 P1, 4 P2, 7 P3, 5 nits. Declined: 2 ungraded notes.
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 reviewer cancellations, 1 context compaction during round 1 (no work lost), 1 local command hang (~4 min).
- Human interventions: 1 orchestration policy update during run (`20:07Z`: set `notifyOnCompletion: false` on sequential relay handoffs from `STY-279` onwards after `STY-285` received a mistimed wake while `STY-278` waited on CI).
- Bot status at readiness: absent.
- Retro: deferred to this summary (three consecutive P1s came from the version menu and comparison disagreeing on which version is public; settling one source of truth upfront would have saved two review passes).
- Evidence limits: token and model-cost counts unknown.

### 4. STY-279 Read a briefing of what changed

- Type / risk: story, editor domain, UI, i18n (`en` + `cy`) and E2E; no security triggers (no route, permission, session, storage, request or HTML-from-data change) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-279-read-a-briefing-of-what-changed.md)).
- PR / assessed head / outcome: [#886](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/886) (`+1,637 / -205`, 30 files, 5 commits, 9 screenshots); final head `2972e74d6` (final fresh Correctness B pass clean); merged as `2d20c4625` at `2026-12-28T22:06:37Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security not triggered; no fix worker.
- Timing: delivery 52.2 (23 implementation, 16 reviews/fixes, 12.3 final `--skip-e2e` gate, 1 PR); CI wait and merge 11.9; retro 0; total 64.1.
- Reviews: 7 reviewer tasks across 4 lanes — Correctness A (2 rounds: 1 P2, 2 P3, 1 nit), Correctness B (2 rounds and clean final pass: 1 P1, 1 P2), Quality (1 round: 4 P3, 3 nits), Bloat (1 round: 3 P3, 1 partial). Declined: 1 partial P3.
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 1 context compaction before reviews (no work lost); 1 late startup check on Bloat reviewer (4 min 7 s vs 3 min); 1 process-kill-by-name-pattern slip before compaction (baseline server later stopped by PID).
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: deferred to this summary (also fixed a pre-existing `useScrolledPast` pinning bug across all pinned headers).
- Evidence limits: token and model-cost counts unknown.

### 5. STY-287 Step through the changes in a comparison

- Type / risk: story, editor domain, UI, i18n (`en` + `cy`) and E2E; no security triggers (client-side scrolling and focus over already-loaded data) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-287-step-through-the-changes-in-a-comparison.md)).
- PR / assessed head / outcome: [#887](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/887) (`+1,108 / -138`, 17 files, 5 commits, 11 screenshots); final head `27eb860fe` (post-cap P1 fix inspected by orchestrator and covered by new test and final gate); merged as `71db39d9d` at `2026-12-28T23:24:40Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security not triggered; no fix worker.
- Timing: delivery 67.0 (17 implementation, 37 reviews/fixes/rechecks, 12.5 final `--skip-e2e` gate, 1 PR); CI wait and merge 9.2; retro 0; total 76.2.
- Reviews: 9 reviewer tasks across 4 lanes — Correctness A (2 rounds: 2 P1, 3 P3), Correctness B (2 rounds, final pass and recheck: 9 P1, overlapping with A), Quality (2 rounds: 1 P2, 4 P3, 4 nits), Bloat (1 round: 1 P3). Declined: 3.
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 1 context compaction during round 2 (no work lost); all 4 reviewer launches checked on time at ~3 min.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: deferred to this summary (scroll-hold rule produced a P1 in every correctness pass because each fix covered only the reported trigger rather than enumerating all scroll and layout-move cases upfront).
- Evidence limits: token and model-cost counts unknown.

### 6. STY-281 Read who changed an item, when and why, from the API

- Type / risk: story, API and docs; security-relevant (new tenant-scoped API route, full authorisation matrix, retired-roadmap `404` boundary, PII/internal-ID redaction, ADR-015 amendment) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-281-read-who-changed-an-item-from-the-api.md)).
- PR / assessed head / outcome: [#888](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/888) (`+2,014 / -60`, 22 files, 3 commits); final head `ebd07b942` (post-round-2 edits were ADR wording and 1 test docstring only, so no final fresh pass needed); merged as `f44cbd7f7` at `2026-12-29T00:20:47Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security Claude Fable 5.2 high; no fix worker.
- Timing: delivery 44.9 (12 implementation, 11 reviews/fixes, 21 final `--skip-e2e` gate including 3,084 API tests, full-stack suite and container image); CI wait and merge 10.4; retro 0; total 55.2.
- Reviews: 7 reviewer tasks across 5 lanes — Correctness A (1 round: 1 P3), Correctness B (1 round: 0), Quality (2 rounds: 1 P2, 7 P3, 1 nit), Bloat (1 round: 0), Security (2 rounds: 1 P2, 3 P3). Accepted: 0 P1, 2 P2, 10 P3, 1 nit. Declined: 1 P3.
- Escapes: 0 (all 17 applicable CI checks passed on first push; 2 non-applicable checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 1 context compaction (no work lost); 2 concurrent `pnpm api:test` runs in one worktree collided on database bootstrap (`XX000`, `bootstrap.failed`); all 5 reviewer launches checked on time.
- Human interventions: 2 orchestration directives during run (`23:51Z` Boat offload trial introduced; `00:02Z` superseded with revised Boat approach keeping `STY-281` uninterrupted on its final gate).
- Boat trial: skipped — initial directive arrived while `STY-281` was already running its final local gate on `ebd07b942`, and the revised directive explicitly kept it uninterrupted with no remaining independent work to overlap.
- Bot status at readiness: absent.
- Retro: deferred to this summary (concurrent `pnpm api:test` collision in one worktree is undocumented in API guides; batching the Welsh-before-page query cut a 100-save page on a 1,000-save item from 2.4 s to 0.04 s).
- Evidence limits: token and model-cost counts unknown.

### 7. STY-288 Read the history of product details from the API

- Type / risk: story, API and docs; security-relevant (new tenant-scoped API route, full authorisation matrix, retired-roadmap `404` boundary, PII/internal-ID redaction, ADR-015 amendment) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-288-read-the-history-of-product-details-from-the-api.md)).
- PR / assessed head / outcome: [#889](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/889) (`+1,955 / -410`, 19 files, 5 commits); final head `d6e94e64d` (no runtime change after round 2, so no final fresh pass needed); merged as `65b17f4fd` at `2026-12-29T01:12:40Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security Claude Fable 5.2 high; no fix worker.
- Timing: delivery 38.7 (8 implementation, 10 reviews/fixes, 20.1 final `--skip-e2e` gate including full-stack Playwright, <1 PR); CI wait and merge 11.0; retro 0; total 49.7.
- Reviews: 6 reviewer tasks across 5 lanes — Correctness A (1 round: 0), Correctness B (1 round: 0), Quality (1 round: 3 P3, 1 nit), Bloat (2 rounds: 1 P2, 3 P3; round 2 clean), Security (1 round: 0 plus 1 ADR redaction-shape note). Accepted: 1 partial P2, 3 P3, 1 nit, 1 Security note. Declined: 3 P3 and remainder of P2.
- Escapes: 0 (all 17 applicable CI checks passed on first push; 2 non-applicable checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 0 compactions; all 5 reviewer launches checked on time.
- Human interventions: 0.
- Boat trial: 1 cold run on `4afc125ad` overlapping reviews — full API suite (`pnpm api:test`, 3,092 passed; setup 9 s, command 83 s, elapsed 97.6 s, 0 s blocking; 347 VM s / $0.00347; kept idle ~4 min for potential reuse, no second run needed; deleted and confirmed 0 active VMs).
- Bot status at readiness: absent.
- Retro: deferred to this summary (`scripts/ci/verify-gate.sh` intentionally retained the 45-test Full-stack Playwright stage under `--skip-e2e` because the diff touched `apps/api/tests/integration/test_authorisation.py`, driving the 1,203 s gate time).
- Evidence limits: token and model-cost counts unknown.

### 8. STY-282 See who changed an item, when and why

- Type / risk: story, editor domain, infrastructure, UI, i18n (`en` + `cy`) and E2E; security-relevant (new API client read, expired-session and person-change panel clearing, saved-version date links, untrusted note/text rendering) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-282-see-who-changed-an-item-when-and-why.md)).
- PR / assessed head / outcome: [#890](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/890) (`+2,829 / -322`, 56 files, 6 commits, 14 screenshots); delivery head `f1d57e980` (3 post-cap fixes inspected by orchestrator), final head `636036fcc` after 1 orchestrator CI fix; merged as `5b98f9c4f` at `2026-12-29T02:53:04Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security Claude Fable 5.2 high; no fix worker (orchestrator applied the small CI fix directly).
- Timing: delivery 76.0 (including 16.8 min final `--skip-e2e` gate); CI wait, fix, rerun and merge 23.3; retro 0; total 99.3.
- Reviews: 8 reviewer tasks across 5 lanes — Correctness A (1 round: 0), Correctness B (2 rounds, final pass and recheck: 6 P1, 4 P2, 2 P3), Quality (1 round: 4 P3, 1 nit), Bloat (1 round: 2 P3 applied), Security (1 round: 1 P3). Declined: 2 P3, 1 nit.
- Escapes: **1 CI escape** — `Editor: E2E (Playwright)` Google Sheets suite (`apps/editor/tests/e2e/removing-an-item.spec.ts:104`) failed on `f1d57e980` because `RoadmapItemCard` unconditionally wrapped `<h3>` in a flex container inside `STRUCK_TEXT_CLASSES`, breaking `line-through` on removed draft cards and putting `corner` inside the struck wrapper. Fixed in `636036fcc` with 2 unit tests and verified locally (`removing-an-item.spec.ts`, API E2E, typecheck, lint, knip, build); all 12 applicable CI checks then passed on `636036fcc` (7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 1 post-PR fix push (`636036fcc`).
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 2 context compactions (no work lost); 1 early local gate launch stopped before starting; all 8 reviewer launches checked on time.
- Human interventions: 0.
- Boat trial: **first proven VM reuse** — 2 runs on 1 VM overlapping reviews (0 s blocking, exact SHA/tree verified on both). Run 1 cold on `357555963`: 6,012 editor tests + typecheck + build (setup 12 s, command 412 s, elapsed 435.6 s; caveat: test exit code masked by a pipe, pass read from summary). Run 2 reused on `2bc76f8d2`: 6,013 editor tests + typecheck + build (setup 2 s, command 293 s, elapsed 306.8 s — 10 s faster setup; command also ran 119 s faster, though remote command variance across stories was wide). Usage: 1,293 VM s ($0.01293); deleted and confirmed 0 active VMs.
- Bot status at readiness: absent.
- Retro: deferred to this summary (Correctness B found focus bugs in `use-older-saves.ts` in all 4 passes; Sheets E2E escape happened because `--skip-e2e` omits Sheets Playwright and a shared card change lacked a struck-without-corner unit test).
- Evidence limits: token and model-cost counts unknown.

### 9. STY-289 See history in a comparison and for product details

- Type / risk: story, editor domain, infrastructure, UI, i18n (`en` + `cy`) and E2E; security-relevant (new product-details history API client read, expired-session and person-change panel clearing, saved-version date links, untrusted note/text rendering) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-289-see-history-in-a-comparison-and-for-product-details.md)).
- PR / assessed head / outcome: [#891](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/891) (`+1,593 / -516`, 52 files, 4 commits, 11 screenshots); final head `0c0fc9d50` (final fresh Correctness B pass clean); merged as `3aeecd024` at `2026-12-29T04:03:15Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security Claude Fable 5.2 high; no fix worker.
- Timing: delivery 57.0 (23 implementation, 16 reviews/fixes, 15.5 final `--skip-e2e` gate, 2 PR); CI wait and merge 10.2; retro 0; total 67.2.
- Reviews: 9 reviewer tasks across 5 lanes — Correctness A (1 round: 2 nits), Correctness B (2 rounds and clean final pass: 1 P1, 1 P2, 4 P3), Quality (1 round: 8 P3, 4 nits), Bloat (2 rounds: 2 P2, 1 P3, 1 nit; round 2 clean), Security (1 round across 2 tasks because the first left files unread: 3 P3, nothing exploitable). Accepted: 1 P1, 3 P2, 13 P3 in full, 1 P3 in part, 7 nits. Declined: 2 P3 and remainder of partial P3.
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 1 context compaction before first commit (no work lost); 1 `prettier` run from `apps/editor` skipped the root ignore file and reindented 59 snapshot files (restored cleanly); 1 wrong first fixture fix caught in round 2; all 9 reviewer launches checked on time.
- Human interventions: 0.
- Boat trial: 2 runs on 1 reused VM (0 s reported blocking, exact SHA/tree verified on both). Run 1 cold on `5e5d10888` overlapped reviews: 6,030 editor tests + typecheck + build (setup 14 s, command 354 s, elapsed 380 s, passed). Run 2 reused on `befe95c65` (`03:33:22Z`–`03:42:17Z`): 6,030 editor tests + typecheck + build (setup 4 s, command 518 s, elapsed 535 s, passed), of which ~6.4 min overlapped and duplicated the final local gate started at `03:35:53Z` on `0c0fc9d50` (a story-record-only commit over identical code). Usage: 1,339 VM s ($0.01339); deleted and confirmed 0 active VMs.
- Bot status at readiness: absent.
- Retro: deferred to this summary (running `prettier` from a package subdirectory skips root `.prettierignore`).
- Evidence limits: token and model-cost counts unknown.

### 10. STY-280 See both versions side by side

- Type / risk: story, editor UI, i18n (`en` + `cy`) and E2E; security-relevant (`localStorage` remembered-choice parsing/validation and comparison DOM/navigation boundaries) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-280-see-both-versions-side-by-side.md)).
- PR / assessed head / outcome: [#892](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/892) (`+2,635 / -638`, 38 files, 6 commits, 10 screenshots); final head `9cc89a8c6` (post-cap P1 fix for unpinned `< 500 px` header losing previous drawn size, inspected by orchestrator and verified by browser test and final gate); merged as `97a2a8c2f` at `2026-12-29T05:41:44Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security Claude Fable 5.2 high; no fix worker.
- Timing: delivery 84.1 (17 implementation, 54 overlapping reviews/fixes, 12.5 final `--skip-e2e` gate, 1 PR); CI wait and merge 11.9; retro 0; total 96.0.
- Reviews: 11 reviewer tasks across 5 lanes — Correctness A (2 rounds: 2 P1, 1 P2), Correctness B (2 rounds, final pass and recheck: 7 P1, 3 P2; 1 round-1 P1 overlapped with A), Quality (2 rounds: 1 P2, 6 P3, 8 nits), Bloat (2 rounds: 2 P3, 2 nits), Security (1 round: 0). Declined: 1 Quality P3 (agreed in round 2).
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 1 context compaction during round 1 (no work lost); round 1 startup check read at ~4 min (2 had reported, 1 native subagent left to completion), final pass checked at ~1.5 min, round 2 and recheck checks missed (all finished normally).
- Human interventions: 0.
- Boat trial: 2 runs on 1 reused VM overlapping reviews (0 s blocking, exact SHA/tree verified on both). Run 1 cold on `287451a6c`: 6,040 editor tests + typecheck + build (setup 11 s, command 292 s, elapsed 307.9 s, passed). Run 2 reused on `e3ee6febe`: 6,041 editor tests + typecheck + build (setup 3 s, command 260 s, elapsed 268.2 s — 8 s faster setup, 32 s faster command, 39.7 s faster elapsed, passed). Usage: 1,752 VM s ($0.01752); deleted and confirmed 0 active VMs.
- Bot status at readiness: absent.
- Retro: deferred to this summary (every Correctness pass found another resize/layout-shift case losing the reader's place, directly motivating upfront case enumeration on `STY-290`).
- Evidence limits: token and model-cost counts unknown.

### 11. STY-290 Turn a card to see before and after on a narrow screen

- Type / risk: story, editor UI, i18n (`en` + `cy`) and E2E; no security triggers (no change to permissions, API, stored formats, links or HTML made from data) ([record](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-290-turn-a-card-to-see-before-and-after-on-a-narrow-screen.md)).
- PR / assessed head / outcome: [#893](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/893) (`+1,328 / -307`, 24 files, 3 commits, 9 screenshots); final head `aaa10e3aa` (final commit held a behaviour-neutral React Compiler default-prop fix, import ordering, stronger browser drag/double-click test and docs, inspected by orchestrator; no final fresh pass needed); merged as `187faea8e` at `2026-12-29T06:39:20Z`.
- Models: delivery Claude Opus 5.6 high; correctness A Claude Opus 5.6 high; correctness B Codex Astra high; quality Claude Opus 5.6 high; bloat Gemini Neon high; security not triggered; no fix worker.
- Timing: delivery 43.4 (17 implementation, 13 reviews/fixes, 4 screenshots/commit, 8.4 local gate commands in 3 parallel lanes [506 s], 2 PR); CI wait and merge 11.2; retro 0; total 54.6.
- Reviews: 7 reviewer tasks across 4 lanes — Correctness A (2 rounds: 1 P2), Correctness B (2 rounds: 2 P1, 1 P3), Quality (2 rounds: 3 P2 plus P3s and nits), Bloat (1 round: 1 P3, 1 nit). Declined: 4.
- Escapes: 0 (all 12 applicable CI checks passed on first push; 7 non-editor checks skipped).
- Rework: 0 fix-worker tasks; 0 post-PR pushes.
- Recovery: 0 usage limits, 0 stalls, 0 reviewer cancellations, 1 context compaction after round 2 (no work lost); round-1 check ran at ~4 min for one worker while subagents held the turn past 3 min in round 2 (every worker started normally).
- Human interventions: 0.
- Boat trial: **caught a real React Compiler failure early** — 1 cold run on `0ac90a121` overlapping round 1 (0 s blocking, exact SHA/tree verified): 6,045 of 6,046 editor tests passed, 1 failure (`compared-field-list.tsx` React Compiler bailout, fixed before final gate; typecheck/build did not run after test failure); setup 27 s, command 484 s, elapsed 517 s; usage 860 VM s ($0.00860); deleted and confirmed 0 active VMs; no second run needed because local gate covered the final head.
- Bot status at readiness: absent.
- Retro: deferred to this summary (upfront enumeration of S6 resize/scroll/focus cases was followed by 2 Correctness P1s and 54.6 min total time; focused tests missed `build/react-compiler-coverage.test.ts`, which Boat caught; running the 17 `--dry-run` gate commands in 3 parallel lanes finished in 506 s vs 748 s on `STY-280`, though it did not invoke the `pnpm verify:gate --skip-e2e` wrapper directly).
- Evidence limits: token and model-cost counts unknown.

## Learnings and next evaluation

### How the run went

| Measure                             | This run (11 items)     | [Tenant Admin lists, 2026-12-24](2026-12-24-tenant-admin-lists.md) (22) | [Platform CLI, 2026-12-23](2026-12-23-platform-operator-cli.md) (8) | [Drafting and publishing, 2026-12-17](2026-12-17-roadmap-drafting-and-publishing.md) (22) |
| ----------------------------------- | ----------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Median item time (min)              | 67.2                    | 57.9                                                                    | 67.9                                                                | 80.8                                                                                      |
| Reviewer tasks per item (mean)      | 8.5 (94 total)          | 7.6                                                                     | 14.1                                                                | 8.2                                                                                       |
| PRs green on the first CI run       | 10 of 11                | 18 of 22                                                                | 6 of 8                                                              | 18 of 22                                                                                  |
| Items with a CI escape              | 1                       | 3                                                                       | 1                                                                   | 3                                                                                         |
| Interventions to unblock a delivery | 0 (4 policy directives) | 0                                                                       | 0 (plus 1 planned pause)                                            | 0                                                                                         |

The runs differed in mix of work, delivery and review models (here Codex Astra ran Correctness B on all 11 items; the 2026-12-24 run used GitHub Copilot Astra on 20 items and a Gemini Neon xhigh stand-in on 2; the 2026-12-17 run used Sol 6.1 for Correctness B with a different delivery model), and mid-run trials, so these figures describe each run rather than isolating one cause.

### What helped or caused avoidable cost

- **Zero provider exhaustion across all 11 items (strong evidence).** Routing Correctness B to Codex Astra (`gpt-6.3-astra`, high) instead of GitHub Copilot completed all 11 deliveries (94 total reviewer tasks across 5 lanes) with zero usage limits, zero stand-ins, zero reviewer cancellations, and zero stalls. Correctness B again accounted for the majority of behavioural P1s (including 6 on `STY-285`, 9 on `STY-278`, 9 on `STY-287`, 6 on `STY-282`, 7 on `STY-280`, and 2 on `STY-290`), often catching interaction edge cases missed by same-family Correctness A.
- **Upfront enumeration of scroll, focus and resize states was followed by lower review churn (weak evidence).** Stateful UI stories where edge cases were discovered reactively (`STY-287` scroll hold, `STY-282` pagination focus, `STY-280` resize/layout shifts) each went to 4 Correctness B passes (round 1, round 2, final pass, recheck) and took 76–99 min. Carrying that lesson into `STY-290`'s brief — enumerating every S6 width, height, scroll, sidebar-fold, unpinned-header, open-panel, turned-card and focus case before coding — was followed by 2 P1s across 2 Correctness rounds and 54.6 min total time (versus 96.0 min on `STY-280`). Evidence is weak because `STY-290` is a single story, was smaller, had no Security lane, and built directly on `STY-280`'s layout primitives.
- **`notifyOnCompletion: true` fits hub-and-spoke launches, not sequential relay handoffs (moderate evidence).** On the `STY-285` → `STY-278` relay, `notifyOnCompletion: true` did not wake `STY-285` when `STY-278`'s first run ended (`18:16Z`; startup was verified by the 3-minute check at `18:18Z`), nor when `STY-278` merged (`19:42:09Z`) and finished its relay handoff (`~19:46Z`). Instead, it woke the retired `STY-285` thread at `19:32Z` while `STY-278` was legitimately waiting on PR #884 CI, spending an extra orchestrator turn, bumping a finished thread back into the owner's inbox, and creating a risk that a retired predecessor touches the shared handoff. Switching to `notifyOnCompletion: false` from `STY-279` onwards (keeping the 3-minute startup check) had zero mistimed wakes across the remaining 8 handoffs. Note that the closed `orchestrator-completion-notifications` experiment tested whether callers requested the flag, not whether relay threads benefit from waking retired predecessors. **Recommendation (owner decision, no guide edit here):** clarify `orchestrate-slim` so `notifyOnCompletion: true` is reserved for hub-and-spoke launches where the caller still owns the next step, while sequential relay handoffs rely on the 3-minute startup check with `notifyOnCompletion: false`.
- **Single CI escape from a shared card change and `--skip-e2e` scope (`STY-282`, strong evidence).** Leaving full Playwright suites to CI kept 10 of 11 PRs green on the first push. The lone escape (`STY-282` PR #890, adding ~12 min of rework + rerun) occurred when a change to shared `RoadmapItemCard` broke `line-through` on removed Google Sheets draft cards (`tests/e2e/removing-an-item.spec.ts:104`). Because `--skip-e2e` omits the Sheets Playwright suite and no unit test checked a `struck` card without a `corner` prop, the regression reached CI. Adding a unit test for shared card variants (or running targeted affected Sheets specs when changing shared card primitives) would catch this locally.
- **`pnpm verify:gate --skip-e2e` intentionally keeps full-stack Playwright on `real_stack` paths and runs large suites serially (strong evidence).** As `docs/operations/validation-slim.md` documents, `scripts/ci/verify-gate.sh` retains the 45-test Full-stack Playwright and container stages under `--skip-e2e` whenever any changed path matches its `real_stack` pattern (auth/authorisation/session paths, migrations, containers, or `tests/e2e/full-stack/`). Six story diffs matched it: `STY-281` and `STY-288` via `apps/api/tests/integration/test_authorisation.py` (confirmed local full-stack runs; gates took ~20–21 min, 1,203 s on `STY-288`), `STY-286`, `STY-282`, and `STY-289` via edits to `tests/e2e/full-stack/` specs (confirmed local full-stack runs; gates took 15.5–17 min), and `STY-278` via `features/auth/return-path.test.ts`, `draft-session-store.ts` (matching `"session"`), and `tests/e2e/full-stack/viewing-roadmap-snapshots.spec.ts` (whether `STY-278`'s 13.6 min gate ran full-stack locally is `unknown`: PR #884 states Playwright steps were left to CI and its gate log is not retained). Across all eight editor stories that ran `pnpm verify:gate --skip-e2e` sequentially, gate times ranged from about 11 min (`STY-285`) to 17 min (`STY-286`). On `STY-290`, running the 17 commands listed by `pnpm verify:gate --skip-e2e --dry-run` in three parallel lanes (`--maxWorkers=4` on the two large suites) completed in 506 s (8.4 min), though bypassing the wrapper itself is an exception that should be fixed in the gate script rather than left ad hoc. Also, `STY-285` and `STY-278` each started and cancelled 4 local gate runs before reviews finished; explicitly instructing delivery agents never to run the final gate until reviews finish eliminated wasted gate runs from `STY-286` onwards (except one stopped before starting on `STY-282`).
- **Two recurring local-tooling gotchas worth documenting (moderate evidence).**
  1. Two concurrent `pnpm api:test` invocations in one worktree collide on PostgreSQL bootstrap (`XX000`, `bootstrap.failed`) (`STY-281`), undocumented in `apps/api/AGENTS.md`.
  2. Running `prettier` from a package subdirectory (`apps/editor`) skips root `.prettierignore` and reindents unrelated snapshot files (`STY-289`), and `STY-279` had one process-kill-by-name-pattern slip before compaction (stopped by PID afterward).
- **Focused editor tests again missed React Compiler coverage (`STY-290`, strong evidence).** Just as in the 2026-12-17 and 2026-12-24 runs, focused component tests did not catch a React Compiler bailout (`compared-field-list.tsx` default-parameter arrow function); here the overlapping Boat run caught it during Round 1 before the final gate. Naming `build/react-compiler-coverage.test.ts` alongside focused editor checks (or in `validation-slim.md` as recommended on 2026-12-24) would catch this in seconds locally.
- **`timely-startup-checks` experiment evidence (moderate evidence).** Eight stories (`STY-279`, `STY-287`, `STY-281`, `STY-288`, `STY-282`, `STY-289`, `STY-280`, `STY-290`) logged structured `[experiment:timely-startup-checks]` delivery-agent observations (1 `support`, 7 `counter`). Orchestrator-level 3-minute startup checks are evidenced in the handoff for the `STY-278` relay launch and the `STY-290` delivery launch; coverage for the other orchestrator launches is `unknown`. Two practical wrinkles appeared in delivery runs: native foreground subagents held the turn past the 3-minute window during round 2 of `STY-290` (as `.agents/lanes.md` already allows checking on return), and `STY-280` missed checks on round 2 and recheck after a compaction. No worker ever hung at `starting` during this run, so the guard was never triggered by a real failure.

### Boat compute offload trial

#### Change of approach

The trial began at `2026-12-28T23:51Z` (during `STY-281`) using disposable Boat VMs for focused path tests. Based on pre-trial pilot timings showing no speedup for small focused batches on fresh VMs, the owner revised the approach at `2026-12-29T00:02Z` for the remaining five stories (`STY-288` through `STY-290`, keeping `STY-281` uninterrupted on its final gate):

1. Keep quick, focused unit, component and API edit/test iterations local (no disposable VMs for small batches).
2. Reserve Boat for expensive independent verification workloads that would otherwise occupy the host and can overlap useful work (e.g. full API suite or full editor suite + typecheck + build), preferring up to two active VMs concurrently where independent heavy checks exist, while preserving the single final local `pnpm verify:gate --skip-e2e` on the final head (no gate substitution or throwaway runs).
3. Reuse one prepared VM within a delivery across review rounds: retain dependency and Docker caches, push only the clean committed source pack for the intended revision, verify exact `HEAD` SHA and tree SHA remotely on every run, run with `--no-env --no-snapshots --no-monitoring` and bounded TTL (no secrets, credentials, remote agents, or account changes), and delete the VM at handback or failure.

#### Pre-trial pilot evidence (distinct from delivery runs)

Before delivery offload began, six disposable pilot runs (28 December UTC, $0.00274 total Boat usage, all six deletions confirmed) established repeatable shallow-pack transfer, SHA/tree verification, locked bootstrap, fresh PostgreSQL 18 setup, negative-control exit propagation (`exit 1` on an empty filter), and parallel two-VM execution, and surfaced a stale base-image `uv` (`0.12.0` vs project minimum `0.14.0`, resolved by pinning `uv 0.14.0`).

Local vs fresh-VM timings on small focused batches showed why disposable VMs did not speed up routine focused runs (caveat: the second local runs benefited from warm caches or an already-running local database, and the host was busy with other work):

- 115 editor tests (9 files): `34.8 s` / `13.6 s` locally (deps installed) vs `70.3 s` / `48.9 s` to result on fresh VMs (`75.9 s` / `54.5 s` through cleanup).
- 27 PostgreSQL API tests: `27.6 s` / `20.3 s` locally vs `78.2 s` / `56.4 s` to result on fresh VMs (`81.7 s` / `58.8 s` through cleanup).

#### Delivery outcomes (`STY-281`, `STY-288` – `STY-290`)

Across the 5 stories eligible under the revised approach (`STY-288` – `STY-290`), deliveries launched **5 VMs** and executed **8 verified runs** (**5 cold, 3 reused** — 7 overlapping reviews and 1, `STY-289` Run 2, mostly overlapping the final local gate), totalling **5,591 VM-seconds ($0.05591)** with **0 s reported blocking time** and **100% confirmed cleanup** (0 VMs remaining after each story). `STY-281` was skipped because its final gate was already running when the trial began.

| Story              | Status               | Runs (cold / reused)           | Workload (exact committed SHA verified)                                                                                                                                                      | Result                                           |                  Setup (s) |                 Command (s) |    Elapsed (s) | Blocking (s) | Usage (VM s / USD)   | Cleanup              |
| ------------------ | -------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------: | --------------------------: | -------------: | -----------: | -------------------- | -------------------- |
| `STY-281`          | Skipped              | 0 / 0                          | — (final gate already running; kept uninterrupted)                                                                                                                                           | —                                                |                          — |                           — |              — |            0 | 0 / $0.00000         | n/a                  |
| `STY-288`          | Ran                  | 1 / 0                          | Full API suite (`pnpm api:test`, 3,092 tests) on `4afc125ad`                                                                                                                                 | Pass                                             |                          9 |                          83 |           97.6 |            0 | 347 / $0.00347       | Confirmed (0 left)   |
| `STY-282`          | Ran                  | 1 / 1                          | Run 1 cold (`357555963`): 6,012 editor tests + typecheck + build (caveat: pipe masked exit code, pass read from summary). Run 2 reused (`2bc76f8d2`): 6,013 editor tests + typecheck + build | Pass / Pass                                      |                     12 / 2 |                   412 / 293 |  435.6 / 306.8 |        0 / 0 | 1,293 / $0.01293     | Confirmed (0 left)   |
| `STY-289`          | Ran                  | 1 / 1                          | Run 1 cold (`5e5d10888`): 6,030 editor tests + typecheck + build. Run 2 reused (`befe95c65`): 6,030 editor tests + typecheck + build                                                         | Pass / Pass                                      |                     14 / 4 |                   354 / 518 |  380.0 / 535.0 |        0 / 0 | 1,339 / $0.01339     | Confirmed (0 left)   |
| `STY-280`          | Ran                  | 1 / 1                          | Run 1 cold (`287451a6c`): 6,040 editor tests + typecheck + build. Run 2 reused (`e3ee6febe`): 6,041 editor tests + typecheck + build                                                         | Pass / Pass                                      |                     11 / 3 |                   292 / 260 |  307.9 / 268.2 |        0 / 0 | 1,752 / $0.01752     | Confirmed (0 left)   |
| `STY-290`          | Ran                  | 1 / 0                          | Editor tests + typecheck + build on `0ac90a121` (stopped after 1 test failure)                                                                                                               | Fail (6,045/6,046 — real React Compiler bailout) |                         27 |                         484 |          517.0 |            0 | 860 / $0.00860       | Confirmed (0 left)   |
| **Delivery total** | **5 ran, 1 skipped** | **5 cold / 3 reused (8 runs)** | **1 full API suite, 7 full editor runs**                                                                                                                                                     | **7 pass, 1 real catch**                         | **9–27 cold / 2–4 reused** | **83 API / 260–518 editor** | **97.6–535.0** |        **0** | **5,591 / $0.05591** | **5 of 5 confirmed** |

#### Credible gains, unknowns and recommendation

- **Credible gains:**
  - **No reported blocking time:** seven of the eight remote runs overlapped multi-minute independent reviews (`0 s` reported blocking across all 8 runs) while leaving the delivery agent free locally for review checkouts, fixes, screenshots and focused tests (local host CPU/memory contention itself was not directly measured).
  - **Early real defect catch:** on `STY-290`, the Round 1 Boat run caught a real React Compiler bailout (`compared-field-list.tsx`) that focused local tests missed, allowing it to be fixed before the final local gate.
  - **Reliable VM reuse setup savings and tiny compute spend:** reusing a prepared VM cut setup time from `11–14 s` cold to `2–4 s` reused (saving `8–10 s` on setup and avoiding fresh dependency fetches) across `STY-282`, `STY-289` and `STY-280`. Total Boat compute spend across all 5 stories was `$0.056` (~`$0.011` per story), with 100% clean deletion and verified exact SHA/tree on every run.
- **Unknowns and limits:**
  - **Net wall-clock speedup is unproven, and one run duplicated the local gate:** by design (no gate substitution), every story still ran full final local verification after reviews — four via `pnpm verify:gate --skip-e2e` and `STY-290` via its parallel `--dry-run` command exception — so Boat did not remove final local verification time. On `STY-289`, Run 2 (`03:33:22Z`–`03:42:17Z`) overlapped the final local gate started at `03:35:53Z` for ~6.4 min, running the same 6,030 editor tests on identical code (since the final commit edited only the story record) — the exact duplication the revised approach aimed to avoid.
  - **Remote runtime variance offset reuse gains, and ~49% of billed VM time was idle:** across the three cold/reused pairs (`STY-282`, `STY-289`, `STY-280`), total elapsed time was `1,123.5 s` cold vs `1,110.0 s` reused (a net difference of only `13.5 s`), because the same ~6,030-test editor + typecheck + build workload varied from `260 s` to `518 s` (including a slower reused run on `STY-289`). Active run elapsed time totalled `2,848.1 s` out of `5,591` billed VM-seconds, meaning ~49% of billed VM time stood idle between runs or awaiting deletion (`STY-280` alone had ~1,176 s outside its two runs).
  - **Two-VM concurrency during delivery was untested:** each of the 5 stories had one primary heavy suite (either API or editor), so concurrent two-VM fan-out was proven only in the pilot, not in a delivery.
  - **Unmeasured agent overhead and shell hygiene:** agent tokens/turns spent driving the VM are unmeasured, and `STY-282` Run 1 masked its remote test exit code behind a pipe (corrected by enforcing `set -o pipefail`).
- **Recommendation (for owner decision; this PR makes no workflow change):** keep Boat offload as an **optional background accelerator for expensive full-suite regression checks overlapping review rounds on a reused VM** (never disposable VMs for small focused edits), with `set -o pipefail` required on remote commands. Before expanding it further, evaluate (a) adding `build/react-compiler-coverage.test.ts` to quick local focused checks (so that catch takes seconds locally rather than a 6,000-test VM run), (b) speeding up `pnpm verify:gate --skip-e2e` itself (parallelising its independent lanes and reconsidering whether test-only edits to `test_authorisation.py` should trigger full-stack Playwright under `--skip-e2e`), and (c) testing two-VM concurrency on a mixed API + editor story.

### Follow-up work

- **Welsh speaker review required (ADR-008):** before public/staff roll-out, a fluent Welsh speaker should review the machine-assisted Welsh copy added across `EPC-032`, including terms specifically flagged during delivery:
  - `STY-286`: `"Yn y gymhariaeth"` (**Shown**)
  - `STY-279` and `STY-287`: new briefing and change-stepping copy
  - `STY-282`: item-history copy (and confirm moving focus to the first newly added date on load-more)
  - `STY-289`: `"Wrthi'n cymharu o hon"` and `"Wrthi'n cymharu â hon"`
  - `STY-280`: `"Wedi'u marcio"` (**Marked up**) and `"Fersiwn fwy newydd"` (**Newer version**)
  - `STY-290`: `"Dangos yr un hŷn"` (**Show older**), `"Dangos yr un fwy newydd"` (**Show newer**), and `"Heb ei lenwi"` (**Not filled in**)
- **Owner confirmation notes from deliveries:**
  - `STY-278`: card text width set to `26 rem` inside the `46 rem` column.
  - `STY-279`: muted grey cover-note surface (no plum tint in theme) and yellow keyboard / blue pointer focus outline.
- **Unselected epic placeholders:** `STY-283` (list names at the time of a version) and `STY-284` (when each version was public) remain open under `docs/backlog/EPC-032-comparing-versions-and-item-history/`; EPC-032 stays active until the owner decides whether to deliver or close them.
- **Manual PII redaction note (ADR-015):** `STY-281` and `STY-288` amended `ADR-015` so manual redaction rewrites `change_summaries` last (preserving row shape) until `content:redact` ships (`EPC-026`, `EPC-028`).
- **Candidate workflow / tooling improvements (no backlog records created in this report PR; creating `Needs grilling` or chore records is deferred to owner triage or `retro-slim`):**
  1. Update `orchestrate-slim` to distinguish sequential relay handoffs (`notifyOnCompletion: false` + 3-minute startup check) from hub-and-spoke launches (`notifyOnCompletion: true`).
  2. Reconsider the scope of `scripts/ci/verify-gate.sh`'s `real_stack` regex under `pnpm verify:gate --skip-e2e` (for example, whether test-only edits to `apps/api/tests/integration/test_authorisation.py` or non-auth files containing `"session"` like `draft-session-store.ts` should trigger the full-stack Playwright and container stages), and whether `verify:gate` should run independent suites in parallel lanes (`STY-290` cut 748 s → 506 s).
  3. Document in `apps/api/AGENTS.md` that concurrent `pnpm api:test` runs in one worktree collide on DB bootstrap (`XX000`), and in `validation-slim.md` to include `build/react-compiler-coverage.test.ts` with focused editor checks when E2E is left to CI.
  4. Consider splitting comparison browser tests out of `apps/editor/tests/e2e/api/accessibility.spec.ts` (noted in PR #893, not yet a backlog record).

### Next comparison

On the next slim orchestrated run with E2E left to CI, check (1) whether naming `build/react-compiler-coverage.test.ts` and upfront edge-case enumeration for stateful UI stories keeps first-run CI passes at or above this run's 10 of 11 while lowering mean reviewer tasks below 8.5, and (2) whether sequential relay handoffs with `notifyOnCompletion: false` maintain zero mistimed wakes with zero missed starts. No policy change is implied.

### Relevant observations

Observations recorded during this run reusing each archived story's key (`pnpm experiments timely-startup-checks`):

- [experiment:timely-startup-checks] 2026-12-28 STY-279/late-bloat-check support | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read a new worker's status three minutes after its launch | first read at 4 min 7 s, after a round of fixes | none, the worker was running | STY-279 Delivery
- [experiment:timely-startup-checks] 2026-12-28 STY-287/four-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | all four launches read at about three minutes, with short local checks run in between | none, every worker was running or finished | STY-287 Delivery
- [experiment:timely-startup-checks] 2026-12-28 STY-281/five-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | two had reported by then, and the other three were read at just under two minutes and already running | none, every worker started | STY-281 Delivery
- [experiment:timely-startup-checks] 2026-12-29 STY-288/five-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | three had reported by then, and the other two were read at about three minutes, with fixes and focused tests run in between | none, every worker started | STY-288 Delivery
- [experiment:timely-startup-checks] 2026-12-29 STY-282/eight-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's five read together at just over three minutes, after screenshots were retaken in between, and the three later ones each at about three, one having reported by then | none, every other worker was running | STY-282 Delivery
- [experiment:timely-startup-checks] 2026-12-29 STY-289/nine-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's five launched together, and the four still out were read together at about three minutes; of the four later ones, two were read at about one and three minutes, and two reported before any read | none, every worker had started | STY-289 Delivery
- [experiment:timely-startup-checks] 2026-12-29 STY-280/five-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's five launched together; two had reported before the check, and two were read once at about four minutes; the fifth, a subagent, was left to its completion notice | none, every worker had started | STY-280 Delivery
- [experiment:timely-startup-checks] 2026-12-29 STY-290/seven-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's four launched within a minute or so of each other; one had reported by the check, one was read as running at about four minutes and the two subagents were left to their completion notices; in round 2 two subagents held the turn past the check, and the seventh worker had reported by their return | none, every worker had started | STY-290 Delivery
