# Delivery run: Roadmap drafting and publishing slice (`EPC-026`, `EPC-027`, plus `CHO-116`)

- Run key: `2026-12-17-roadmap-drafting-and-publishing`
- Captured at (UTC): `2026-12-19T11:02Z`
- Started / stopped (UTC): `2026-12-17T23:55:00Z` / `2026-12-19T10:58:06Z` (`2,103.1` min / `35.05` h wall time from run start through `CHO-116` PR #705 merge; `2,033.3` min / `33.89` h summed active item execution across `22` fresh top-level orchestrator sessions, leaving `69.8` min across initial pre-flight and `21` inter-item handoffs).
- Workflow revision: `main` at `377a139f` at run start, advancing across `22` merged primary PRs to `72fbaf57` (plus three disjoint docs-only merges on `main` mid-run: PR #679 at `436632fe` for `STY-241` design-system docs, PR #690 at `0c7a1a6f` adding `CHO-116`, and PR #699 at `86d8af69`). No workflow or rule changes landed during the run; two factual navigation-pointer updates in `apps/editor/AGENTS.md` were reviewed and confirmed rule-preserving on `STY-225` (PR #688) and `STY-229` (PR #700).
- Scope and policy: all `21` stories of [Roadmap drafting and publishing](../../backlog/_archive/slices/roadmap-drafting-and-publishing.md) (`8` API stories in [EPC-026](../../backlog/EPC-026-roadmaps-lists-and-versioned-api/README.md): `STY-220`, `STY-221`, `STY-183`, `STY-222`, `STY-223`, `STY-184`, `STY-224`, `STY-185`; `13` editor stories in [EPC-027](../../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md): `STY-225`, `STY-226`, `STY-186`, `STY-198`, `STY-227`, `STY-187`, `STY-228`, `STY-217`, `STY-229`, `STY-188`, `STY-218`, `STY-189`, `STY-219`), plus refactoring chore [CHO-116](../../backlog/_archive/chores/CHO-116-decompose-scratch-sync-controller-and-tests.md) appended at step `22` by owner instruction on `2026-12-18T12:23Z`. Each item ran in its own fresh top-level orchestrator session on Gemini Neon High (`antigravity` / `gemini-4-neon`, `thought_level: high`). Delivery agents and CI fix workers ran on Gemini Neon Extra (`thought_level: xhigh`) for `STY-220`–`STY-219`, and on GitHub Copilot GPT-6.3 Astra High (`acpRegistry_github_copilot` / `gpt-6.3-astra`, `reasoning_effort: high`) for `CHO-116` only per owner override. All `22` items were security-relevant and ran all `4` independent review lanes in Round 1: Correctness A (`claudeAgent` / `claude-opus-5-5`, `effort: high`), Correctness B (`codex` / `gpt-6.1-sol`, `reasoningEffort: high`), Quality (`claudeAgent` / `claude-opus-5-5`, `effort: high`, owner override replacing Sonnet 5.5), and Security (`claudeAgent` / `claude-fable-5-2`, `effort: high`, with owner-updated fallback `codex` / `gpt-6.3-astra` high from `2026-12-18T00:13:53Z`). Local verification followed the owner constraint _"Rely on CI to run full e2e tests, only run focused tests locally."_ Merging was authorised for primary delivery PRs (each babysat to green and squash-merged before its dependant; no stacking); per-item retro PRs (asked once at `2026-12-17T23:58Z`, assumed no) and orchestration retro / run-summary PRs stay open for the owner.
- Outcome: completed. All `22` primary PRs merged to `main` (`+77,533 / -14,780` across `972` file-changes and `79` commits, PRs `#680`–`#705`), all `22` records are archived as `Done`, and the completed `roadmap-drafting-and-publishing` slice is archived alongside this record. Across the queue: `180` distinct independent reviewer tasks (`0` usage-limit fallbacks, `0` final unread diff parts), `264` hosted screenshots across `10` UI PRs, `19/22` zero-escape PRs (`18` green on first CI run + `1` green on diagnosed flake rerun), `3` genuine CI escapes (`3` CI fix pushes, `1` `pr-fix-worker`), `1` auto-recovered stall (`6.4` min), `1` observed child compaction, `0` human unblocking interventions, and `2` pre-existing `Needs triage` defects filed ([DEF-073](../../backlog/defects/DEF-073-welsh-publish-disclosure-uses-masculine-demonstrative-for-fersiwn.md), [DEF-074](../../backlog/_archive/defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md)). Per-item retros: `16` skipped, `6` documented no-ops; orchestration retro: documented no-op.
- Coverage: the run's progress log, per-item delivery/fix/orchestrator reports, and GitHub PR metadata at capture. Token usage and USD cost are `unknown` across all providers (`antigravity`, `acpRegistry_github_copilot`, `claudeAgent`, `codex`) because T3 ACP delegation notifications do not expose them.

## Items

Times are elapsed minutes from the progress log and GitHub PR timestamps; parallel stages inside a delivery may overlap. Overall item wall-time median: `80.8` min (mean `92.4` min) — API stories (`n=8`): median `51.8` min, median `5.0` reviewer tasks; non-UI editor stories (`n=3`): median `82.2` min, median `9.0` reviewer tasks; UI editor stories (`n=10`): median `125.7` min, median `10.0` reviewer tasks; refactoring chore (`n=1`): `64.6` min, `8` reviewer tasks.

### STY-220 Guard private scratch writes and discard against stale versions

- Type / risk: story (`API + Infrastructure`); security-relevant (owner-only RLS, route authorisation, `FOR SHARE` access-change write guards, `ADR-015` amendment).
- PR / assessed head / outcome: [#680](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/680) (`+1,538 / -292`, `31` files, `3` commits), head `b5f0d084` (R1 `c69719a6`, R2 `d8922547`, post-cap `b5f0d084`), merged `b3ae6fc7` at `2026-12-18T01:00:10Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `53.7` (reading `5.0`, implementation `13.0`, verification `8.1`, R1 `4.9`, fixes `10.3`, R2 `3.3`, post-cap + PR `6.4`); CI wait `6.6`; retro `0.0` (skipped); total `61.8`.
- Reviews: `5` distinct tasks (`4` R1 + `1` Quality R2; no FFP — no runtime change in review fixes; `0` unread). Accepted: `3` P3 (`1` A, `2` B), `5` 🟡 (`4` R1, `1` R2), `6` 💭 (`4` R1, `2` R2); declined: `0`.
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls, `0` fallbacks).
- Human interventions: `0` (proactive owner preference update at `00:13:53Z` switching Fable fallback to Codex Astra 6.3 high; not an unblock).
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-221 Read private edits with their original bases and pending tags

- Type / risk: story (`API + Infrastructure`); security-relevant (owner-only RLS, cross-tenant referenced-tag isolation, route authorisation, untrusted scratch payload boundary, `logs.py` allow-list, `ADR-015`/`ADR-017` amendments).
- PR / assessed head / outcome: [#681](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/681) (`+3,082 / -345`, `37` files, `2` commits), head `a1b32103` (R1 `561f760f`, R2 `a1b32103`), merged `32d6d06b` at `2026-12-18T01:52:31Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `42.3` (reading `5.5`, implementation `9.9`, verification `5.9`, R1 `4.7`, fixes `8.1`, R2 `2.5`, PR `1.6`); CI wait `6.5`; retro `0.0` (skipped); total `49.2`.
- Reviews: `5` distinct tasks (`4` R1 + `1` Quality R2; `0` unread). Accepted: `1` P3 (A), `4` 🟡, `3` 💭; declined: `3` 💭 (out-of-scope existing error name and two post-cap style nits).
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-183 Show the caller's private scratch presence on roadmap reads

- Type / risk: story (`API + Domain + Infrastructure`); security-relevant (owner-only RLS and caller-scoped `hasScratch` privacy across all six roadmap routes, `can_edit` gating, single-snapshot read-only consistency, converged-save transaction lifecycle).
- PR / assessed head / outcome: [#682](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/682) (`+837 / -114`, `38` files, `3` commits), head `09295632` (R1 `a3e810a0`, R2 `e68e9591`, post-cap docs `09295632`), merged `19273a78` at `2026-12-18T02:44:49Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `44.1` (reading `5.2`, implementation `12.1`, verification `9.3`, R1 `4.7`, fixes `7.1`, R2 `2.1`, post-cap + PR `1.5`); CI wait `5.3`; retro `0.0` (skipped); total `49.8`.
- Reviews: `5` distinct tasks (`4` R1 + `1` Quality R2; `0` unread). Accepted: `4` 🟡 (`3` R1, `1` R2), `3` 💭 (`2` R1, `1` R2); declined: `1` 💭 (pre-existing test setup boilerplate out of scope).
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-222 Distinguish the latest draft from the published snapshot

- Type / risk: story (`API + Infrastructure`); security-relevant (tenant-scoped SQL lateral/outer joins across `roadmaps`, `publications`, `snapshots`, and `change_sets` on all six `_roadmap()` routes under forced RLS and role-by-route authorisation matrix).
- PR / assessed head / outcome: [#683](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/683) (`+1,246 / -303`, `33` files, `3` commits), head `8ce499b1` (R1 `000d739b`, R2 `f2504bfb`, post-cap `8ce499b1`), merged `4ec0b15d` at `2026-12-18T03:40:44Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `46.9` (reading `5.3`, implementation `14.0`, verification `3.9`, R1 `5.1`, fixes `9.9`, R2 `2.1`, post-cap `3.0`, PR `0.8`); CI wait `6.4`; retro `0.0` (skipped); total `53.7`.
- Reviews: `5` distinct tasks (`4` R1 + `1` Quality R2; `0` unread). Accepted: `1` 🔴, `5` 🟡 (`4` R1, `1` R2), `5` 💭 (`4` R1, `1` R2) plus folded handoffs; declined: `1` quality handoff (fixture default snapshot ID deferred until `STY-227`).
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-223 List all saved snapshots or distinct published versions

- Type / risk: story (`API + Infrastructure`); security-relevant (new authenticated endpoint `GET …/snapshots` with `tenant_member` policy, pre-lookup retired-roadmap non-disclosure, `LEFT OUTER JOIN people` PII boundary excluding emails/`actor_ref`, multi-table forced-RLS joins, untrusted query parsing).
- PR / assessed head / outcome: [#684](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/684) (`+2,286 / -117`, `27` files, `3` commits), head `e771325a` (R1 `a5c38c82`, R2 `68f0eac7`, post-cap `e771325a`), merged `de96e850` at `2026-12-18T04:30:49Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `40.9` (reading `5.2`, implementation `6.7`, verification `8.2`, R1 `4.9`, fixes `6.0`, R2 `2.3`, post-cap `2.3`, PR `2.0`); CI wait `6.5`; retro `0.0` (skipped); total `47.8`.
- Reviews: `5` distinct tasks (`4` R1 + `1` Quality R2; `0` unread). Accepted: `2` P3 (`1` A, `1` S), `2` 🔴, `3` 🟡 (`2` R1, `1` R2), `5` 💭 (`2` R1, `3` R2); declined: `0`.
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-184 Preview a single saved roadmap snapshot through the API

- Type / risk: story (`API + Infrastructure`); security-relevant (new authenticated endpoint `GET …/snapshots/{snapshotId}`, retired-roadmap non-disclosure via `readable_roadmap`, cross-roadmap/cross-tenant isolation, shared v2 snapshot parser across unauthenticated `PublicReadService` trust boundary keeping `short_name` and `items[].id` off public reads, safe UUID-only unreadable logging).
- PR / assessed head / outcome: [#685](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/685) (`+2,716 / -423`, `36` files, `3` commits), head `e748723c` (R1 `7d777064`, R2 + FFP `2ad9982c`, post-cap `e748723c`), merged `ebad1170` at `2026-12-18T05:32:51Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `51.9` (reading `5.8`, implementation `12.1`, verification `8.5`, R1 `7.5`, fixes `7.2`, R2 + FFP `2.5`, post-cap `3.4`, PR `0.7`); CI wait `5.5`; retro `0.0` (skipped); total `59.6`.
- Reviews: `6` distinct tasks (`4` R1 + `1` Quality R2 + `1` Correctness B FFP; `0` unread). Accepted: `1` P3 (S), `5` 🟡 (`4` R1, `1` R2), `5` 💭 (`3` R1, `2` R2) plus handoffs; declined: `0` (one out-of-scope `STY-185` doc wording handoff left for `STY-185`).
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-224 Attach an optional note to a shared draft save

- Type / risk: story (`API + Infrastructure + Docs`); security-relevant (accepts untrusted `note` at authenticated `POST …/save` and `…/save-and-publish` boundaries, hashes normalised `note` in idempotency `request_hash`, enforces non-logging/non-reflection across error responses and logs, amends `ADR-015` and threat model for `content:redact`).
- PR / assessed head / outcome: [#686](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/686) (`+1,079 / -137`, `24` files, `3` commits), head `50915ea0` (R1 `6527bb99`, R2 `92401f5e`, post-cap `50915ea0`), merged `863fb5ac` at `2026-12-18T06:22:59Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `40.5` (reading `1.5`, implementation `5.4`, verification `6.4`, R1 `5.9`, fixes `6.7`, R2 `2.5`, post-cap `2.6`, PR `3.0`); CI wait `6.7`; retro `0.0` (skipped); total `47.6`.
- Reviews: `5` distinct tasks (`4` R1 + `1` Quality R2; `0` unread). Accepted: `2` P3 (`1` B, `1` S), `3` 🔴 (`2` R1, `1` R2 docs), `4` 🟡 (`3` R1, `1` R2), `6` 💭 (`4` R1, `2` R2); declined: `0`.
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-185 Pin the reviewed snapshot when publishing a roadmap

- Type / risk: story (`API + Infrastructure + Docs`); security-relevant (requires JSON bodies on `POST …/publish` and `POST …/unpublish`, enforces cross-tenant/cross-roadmap snapshot isolation, validates snapshots before pinning to prevent tenant-wide public-read DoS, preserves `FOR SHARE` access-change race guards on replay-after-revocation, amends `ADR-015` and threat model).
- PR / assessed head / outcome: [#687](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/687) (`+2,594 / -339`, `37` files, `3` commits), head `757dff93` (R1 `d50c91b2`, R2 + FFP `9161a021`, post-cap `757dff93`), merged `33308bbd` at `2026-12-18T07:27:06Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `53.5` (reading `6.3`, implementation `20.5`, verification `2.0`, R1 `7.0`, fixes `9.1`, R2 + FFP `2.8`, post-cap + PR `4.1`); CI wait `6.4`; retro `0.0` (skipped); total `61.2`.
- Reviews: `6` distinct tasks (`4` R1 + `1` Quality R2 + `1` Correctness B FFP; `0` unread). Accepted: `5` P3 (`3` A, `1` B, `1` S), `7` 🟡 (`6` R1, `1` R2), `3` 💭 (`2` R1, `1` R2); declined: `0`.
- Escapes: `0` (`16` passed, `2` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (one interim Antigravity yield notification during pytest handled cleanly with fallback wake kept active).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-225 Round-trip editor private edits without losing their original values

- Type / risk: story (`Domain + Infrastructure`); security-relevant (modifies authenticated `ApiHttpClient` trust boundary for structured URL `query` encoding, parses untrusted `GET`/`PUT`/`DELETE …/scratch` responses with Zod, handles `401`/`403`/`409`, shares tenant-scoped items-revision state cleared on sign-out / `person_mismatch`).
- PR / assessed head / outcome: [#688](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/688) (`+3,297 / -148`, `32` files, `4` commits), head `b67db3d1` (R1 `31484c86`, R2 + FFP `e8bc75dc`, FFP R2 `03f85479`, post-cap `b67db3d1`), merged `57b59669` at `2026-12-18T08:53:13Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `75.0` (reading `11.7`, implementation `8.1`, verification `10.5`, R1 `9.7`, fixes `13.9`, R2 + FFP `3.2`, FFP fixes `7.2`, FFP R2 `1.9`, post-cap `3.5`, PR `1.6`); CI wait `5.2`; retro `0.0` (no-op); total `82.2`.
- Reviews: `9` distinct tasks (`4` R1 + `2` R2 + `2` FFP + `1` Quality FFP R2; `0` unread; factual `apps/editor/AGENTS.md` port-list update confirmed rule-preserving). Accepted: `1` P2 (B: `resolvedTags` for value-only & new-item tenant tag UUIDs), `3` P3 (`2` A, `1` S), `1` 🔴, `11` 🟡 (`4` R1, `1` R2, `4` FFP, `2` FFP R2), `13` 💭 (`4` R1, `5` R2, `3` FFP, `1` FFP R2); declined: `0`.
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: no-op (evaluated `apps/editor/AGENTS.md` port-list handoff note; factual addition of `RoadmapScratchRepository` already landed in PR #688).
- Evidence limits: token usage and cost `unknown`.

### STY-226 Serialise private edits, Save and Discard in one controller

- Type / risk: story (`Domain + Features/UI`); security-relevant (`401` same-person resume vs `person-mismatch`/`sign-out`/`tenant-removed` fail-closed let-go isolation, prevents auto-replay of Save/Publish/confirmed Discard/unconditional `1A6` `DELETE` across session expiry, `(tenant, roadmap)` isolation and generation guards, `403`/`409` recovery).
- PR / assessed head / outcome: [#689](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/689) (`+8,005 / -163`, `35` files, `4` commits), head `3cc48ec2` (R1 `ff9dcbb1`, R2 `7fb8f6b5`, FFP `e3872179`, FFP R2 `3cc48ec2`), merged `24b713db` at `2026-12-18T11:19:35Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `134.1` (reading `10.7`, implementation `13.7`, verification `13.1`, R1 `13.0`, R1 fixes `22.6`, R2 `8.9`, R2 fixes `14.8`, FFP `12.2`, FFP fixes `14.3`, FFP R2 `6.2`, PR `1.3`); CI wait `7.0`; retro `0.0` (skipped); total `143.3`.
- Reviews: `14` distinct tasks (`4` R1 + `4` R2 + `3` FFP + `3` FFP R2 — deepest review pass of the run; `0` unread). Accepted: `2` P1 (B: `1` R1, `1` R2), `10` P2 (`3` A, `4` B, `3` S), `9` P3 (`4` A, `5` S), `2` 🔴, `23` 🟡, `12` 💭; declined at cap: `3` (`2` 💭 cosmetic nits, `1` P3 Security residual).
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (clean rebase over disjoint `STY-241` docs commit).
- Human interventions: `0` (owner separately filed and queued `CHO-116` for post-slice decomposition via PR #690).
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-186 Activate live private edits, recovery and discard in the editor

- Type / risk: story (`Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs`); security-relevant (retires parity shim and activates production background scratch sync, wires `401` same-person resume vs let-go isolation, enforces `!canEdit` zero-`GET` and `403` mid-edit recovery, exposes confirmed unconditional `DELETE` on `409 scratch.unreadable`).
- PR / assessed head / outcome: [#692](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/692) (`+5,308 / -1,883`, `70` files, `6` commits), head `f7115e45` (R1 `f4d21996`, R2 + FFP `11da3cb9`, FFP R2 `4181a65d`, initial push `3a506711`, CI fix `f7115e45`), merged `c23d20f2` at `2026-12-18T14:03:52Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `138.4` (reading + `6` baselines `3.5`, implementation `35.5`, verification `13.4`, R1 `8.3`, R1 fixes + rebase `28.2`, R2 + FFP `5.8`, FFP fixes `18.9`, FFP R2 `2.6`, post-cap + `14` after screenshots + visual fix `11.9`, PR `1.2`); CI wait + direct CI fix push `19.7`; retro `~1` (no-op); total `161.0`.
- Reviews: `11` distinct tasks (`4` R1 + `3` R2 + `2` FFP + `2` FFP R2; `0` unread). Accepted: `2` P1 (B: `1` R1, `1` R2), `4` P2 (`2` A, `2` B), `5` P3 (`4` A, `1` S), `3` 🔴, `19` 🟡, `9` 💭; declined at cap: `3` (`1` 🟡 `useScratchDiscard`, `2` 💭). Visual check caught `<EditingHoldAlert />` below scroll fold in `EditForm` and moved it to `DialogFooter` before PR open.
- Escapes: `1` (CI `Editor: verify` failed in `build/react-compiler-coverage.test.ts` on `4` React Compiler `try … finally` / value-block bailouts because run-local `vitest related` does not discover `readdirSync`-driven coverage tests; fixed directly in `f7115e45` and added to shared run brief for all later items).
- Rework: `0` fix workers (direct orchestrator fix), `1` CI fix push (`f7115e45`).
- Recovery: none (clean rebase onto `0c7a1a6f`).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: no-op (`build/react-compiler-coverage.test.ts` is already wired into `pnpm editor:test` and CI; run-local focused-test brief updated).
- Evidence limits: `20/20` screenshots hosted; token usage and cost `unknown`.

### STY-198 Unsynced-only leave warnings and cross-screen private-edits alignment

- Type / risk: story (`Features/UI + i18n (en + cy) + E2E`); security-relevant (tenant-removal cache read/clear ordering in `HeldState.discard`, `person-mismatch` notices, narrowed sign-out / Sign out everywhere prompts, `useLeadWrite` fresh `canEdit` / `editsAny` guard on self-unassignment).
- PR / assessed head / outcome: [#693](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/693) (`+2,161 / -487`, `49` files, `4` commits), head `b7b1de18` (R1 `8866e453`, R2 + FFP `7c859e93`, FFP R2 `46c2854e`, post-cap `b7b1de18`), merged `b0721990` at `2026-12-18T16:08:01Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `112.5` (reading `8.5`, `17` baselines `2.8`, implementation `16.1`, verification `18.3`, R1 `9.1`, R1 fixes `28.3`, R2 + FFP `4.5`, FFP fixes `13.5`, FFP R2 + post-cap `4.8`, `17` after screenshots `0.8`, PR `3.2`); CI wait `4.9` (`8.2` PR-to-merge); retro `0.0` (skipped); total `120.7`.
- Reviews: `10` distinct tasks (`4` R1 + `2` R2 + `3` FFP + `1` Quality FFP R2; `0` unread). Accepted: `2` P2 (B), `4` P3 (`3` A, `1` S), `1` 🔴, `17` 🟡, `17` 💭; declined: `0` (kept `invalidateQueries` over `fetchQuery` in `readAgainFresh` to avoid repository coupling).
- Escapes: `0` (`11` passed, `7` skipped on first push; `react-compiler-coverage.test.ts` passed locally).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: `34/34` screenshots hosted; token usage and cost `unknown`.

### STY-227 Distinguish draft saves, pinned publication and replay outcomes

- Type / risk: story (`Domain + Infrastructure + Features/UI`); security-relevant (`!scope.letGo()` post-Refresh scratch-check isolation across `person-mismatch`/`tenant-removed`, untrusted `draftStatus`/conflict parsing, lost-answer replay provenance preventing unintended co-lead publication, Save-only `note` isolation).
- PR / assessed head / outcome: [#694](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/694) (`+3,002 / -599`, `35` files, `3` commits), head `d64a931c` (R1 `4d595e32`, R2 + FFP `a413959a`, post-cap `d64a931c`), merged `3f0544c7` at `2026-12-18T17:30:27Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `71.8` (reading `9.0`, implementation `20.6`, verification `9.3`, R1 `9.8`, fixes `11.1`, R2 + FFP `5.7`, post-cap `5.2`, PR `1.1`); CI wait `6.4`; retro `0.0` (skipped); total `79.4`.
- Reviews: `8` distinct tasks (`4` R1 + `1` Quality R2 + `3` FFP; `0` unread). Accepted: `2` P3 (`1` A, `1` S), `4` 🔴, `11` 🟡, `11` 💭 (subset fixed post-cap); declined at cap: controller/parity cleanups tracked in `CHO-116` / `STY-187` and minor nits.
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: token usage and cost `unknown`.

### STY-187 Save to shared draft, review conflicts and publish the saved version

- Type / risk: story (`Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs`); security-relevant (`canPublish` gating, pinned snapshot publication conflict guards without scratch writes, fail-closed `replayed === false` guard before `2C2` `Publish now…`, in-memory `note`/`markUpdated` let-go isolation, `<ContentText>` tenant rendering).
- PR / assessed head / outcome: [#695](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/695) (`+4,498 / -592`, `64` files, `3` commits), head `ea69667d` (R1 `e3b2568d`, R2 + FFP `f6243347`, FFP R2 `ea69667d`), merged `cae4d654` at `2026-12-18T19:54:44Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `131.2` (reading + `20` baselines `13.4`, implementation `30.4`, verification `28.1` incl. `6.4` min stall, R1 `5.9`, R1 fixes `26.4`, R2 + FFP `6.7`, FFP fixes `10.0`, FFP R2 `1.9`, `22` after screenshots `4.4`, PR `3.8`); CI wait `6.5`; retro `~1` (no-op); total `140.3`.
- Reviews: `9` distinct tasks (`4` R1 + `1` Quality R2 + `3` FFP + `1` Quality FFP R2; `0` unread). Accepted: `3` P3 (`2` A, `1` S), `4` 🔴, `14` 🟡, `8` 💭; declined: `4` (`1` 🟡 `usePublish` rename kept for Sheets continuity; `3` post-cap 💭 nits).
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `1` stall (`6.4` min, `18:28:00Z`–`18:34:24Z`) — Antigravity delivery child ended turn while waiting on background `vitest related` without a continuation wakeup; detected on the 15-min fallback wake and resumed cleanly with full context via thread message, adding a run-local yield note to the shared brief (`0` recurrences across the remaining `8` items).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: no-op (fallback-wake recovery worked as designed; Antigravity background-shell yield quirk documented run-locally).
- Evidence limits: `42/42` screenshots hosted; token usage and cost `unknown`.

### STY-228 See draft and publication status in the roadmap header

- Type / risk: story (`Features/UI + i18n (en + cy) + E2E`); security-relevant (role- and permission-aware header status rendering across assigned Lead, Admin, unassigned Lead, and Viewer under `ADR-019`, preserving `canPublish` gating with zero private-scratch leakage).
- PR / assessed head / outcome: [#697](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/697) (`+1,355 / -124`, `34` files, `3` commits), head `4d5f0ca6` (R1 `57d61f60`, R2 + FFP `66dec6c4`, FFP R2 `4d5f0ca6`), merged `3eeaf461` at `2026-12-18T21:06:25Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `60.0` (reading `5.0`, `11` baselines `1.1`, implementation `4.9`, verification `14.4`, R1 `4.0`, R1 fixes `10.5`, R2 + FFP `4.0`, FFP fixes `6.8`, FFP R2 `2.0`, `11` after screenshots `1.2`, PR `1.7`); CI wait `5.0`; retro `0.0` (skipped); total `68.5`.
- Reviews: `9` distinct tasks (`4` R1 + `1` Quality R2 + `2` FFP + `2` FFP R2; `0` unread). Accepted: `1` P2 (B: immediate `keys.list()` patch in `useControllerSave.afterSaved`), `3` P3 (`2` A, `1` S), `2` 🔴, `6` 🟡, `9` 💭; declined: `3` post-cap 💭 nits.
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `0` stalls, `0` fallbacks; `1` observed child context compaction (~`20:51:50Z`–`20:53:36Z` during FFP re-checks, cleanly resumed from handoff with zero lost work).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: `22/22` screenshots hosted; token usage and cost `unknown`.

### STY-217 Save and publish atomically from the dialog or split button

- Type / risk: story (`Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E`); security-relevant (`ADR-019` `canPublish`/`canEdit` gating across all three atomic publish entry points, controller/hook fail-closed guard, replay/`letGo()`/first-send vs replayed `403` isolation on `POST …/save-and-publish`, new upstream shadcn `button-group`/`separator` primitives).
- PR / assessed head / outcome: [#698](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/698) (`+3,191 / -770`, `53` files, `4` commits), head `3ce45440` (R1 `2b183f56`, R2 + FFP `49ea1062`, FFP R2 `de2d19e5`, post-cap `3ce45440`), merged `803f2b71` at `2026-12-18T22:42:31Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `84.5` (reading `8.9`, `9` baselines `2.4`, implementation + verification `32.2`, R1 `5.6`, R1 fixes `13.2`, R2 + FFP `4.9`, FFP fixes `4.1`, FFP R2 `1.9`, post-cap + `21` after screenshots `7.9`, PR `2.4`); CI wait `5.2`; retro `0.0` (skipped); total `92.7`.
- Reviews: `10` distinct tasks (`4` R1 + `2` R2 + `3` FFP + `1` Quality FFP R2; `0` unread). Accepted: `1` P2 (B: `use-publish.ts` earlier-draft recovery on retry via `Save and publish`), `2` P3 (`1` A, `1` S), `3` 🔴, `9` 🟡, `12` 💭; declined: `1` 💭 (`usePublish` options object across ~25 out-of-scope callers).
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: `30/30` screenshots hosted; token usage and cost `unknown`.

### STY-229 Open and share a saved roadmap read-only

- Type / risk: story (`Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E + Docs`); security-relevant (deep-link return-path preservation across sign-in, tenant- and person-scoped `snapshotKeysFor` isolation, untrusted `$snapshotId` UUID pre-validation, non-disclosing `404`/`403` unavailable-link handling).
- PR / assessed head / outcome: [#700](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/700) (`+5,602 / -275`, `91` files, `5` commits), head `4117843d` (R1 `a5f7e469`, R2 + FFP `99a587c3`, FFP R2 `d45ba893`, initial push `f813e2e6`, CI fix `4117843d`), merged `42358730` at `2026-12-19T01:11:03Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high; read-only visual checker `research` / `flash`.
- Timing: delivery `125.7` (reading `4.3`, `9` baselines `1.5`, implementation + verification `37.7`, R1 `6.6`, R1 fixes `30.0`, R2 + FFP `3.8`, FFP fixes `17.1`, FFP R2 `2.9`, post-cap + `21` after screenshots + visual polish + rebase `8.4`, PR `1.5`); CI wait + direct CI fix push `16.4`; retro `~1` (no-op); total `145.2`.
- Reviews: `9` distinct tasks (`4` R1 + `1` Quality R2 + `2` FFP + `2` FFP R2; `0` unread; 2-line factual `apps/editor/AGENTS.md` update confirmed rule-preserving). Accepted: `2` P2 (B: wait for `organisations` before scroll restore; loaded-view Retry repeats only failed reads), `3` P3 (`2` A, `1` S), `4` 🔴, `18` 🟡, `13` 💭; declined: `0`. Visual checker caught 2 framed-paper/panel polish defects fixed before PR open. Filed pre-existing Welsh demonstrative defect [DEF-073](../../backlog/defects/DEF-073-welsh-publish-disclosure-uses-masculine-demonstrative-for-fersiwn.md).
- Escapes: `1` (CI `Repository` failed `packages/design-tokens/generate.test.ts` because intentional `--snapshot-frame*` theme tokens in `globals.css` needed `packages/design-tokens/approved.json` per `ADR-022`; omitted from run-local brief, fixed directly in `4117843d` and added to shared run brief).
- Rework: `0` fix workers (direct orchestrator fix), `1` CI fix push (`4117843d`).
- Recovery: none (clean rebase over disjoint docs PR #699).
- Human interventions: `0` (answered one targeted user status question cleanly).
- Bot status at readiness: `completed-current` (`17` passed, `1` skipped; CodeQL success; `0` bot comments).
- Retro: no-op (`pnpm design-tokens:check` is already enforced by `pnpm repo:test` and pointed to in `apps/editor/src/styles/AGENTS.md`; run-local brief updated).
- Evidence limits: `30/30` screenshots hosted; token usage and cost `unknown`.

### STY-188 Browse all snapshots or published versions in the history panel

- Type / risk: story (`Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs`); security-relevant (strict Zod parsing of untrusted `GET …/snapshots` responses and pagination cursors, person/tenant/roadmap/filter query isolation, `3R3` expired-session retention & clear-on-sign-out/person-mismatch, non-disclosing `404`/`403` recovery, rendering user-authored save notes).
- PR / assessed head / outcome: [#701](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/701) (`+5,315 / -236`, `57` files, `4` commits), head `119dae6e` (R1 `1ea9cc1b`, R2 + FFP `194d7f75`, FFP R2 `3685f164`, post-cap `119dae6e`), merged `20fb4732` at `2026-12-19T03:19:07Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high; read-only visual checker `research` / `flash`.
- Timing: delivery `114.5` (reading + `9` baselines `6.3`, implementation `20.0`, verification `11.9`, R1 `5.8`, R1 fixes `27.7`, R2 + FFP `5.2`, FFP fixes `20.3`, FFP R2 `2.9`, post-cap + `14` after/panel screenshots `12.7`, PR `1.8`); CI wait `6.9`; retro `0.0` (skipped); total `124.1`.
- Reviews: `11` distinct tasks (`4` R1 + `2` R2 + `3` FFP + `2` FFP R2; `0` unread). Accepted: `3` P2 (B: phone `DialogContent` scroll owner, visible focus inside scrolled viewport, saved `scrollTop = 0` with off-screen `Viewing` row), `3` P3 (`2` A, `1` S), `2` 🔴, `13` 🟡, `13` 💭; declined: `0`.
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: `23/23` screenshots hosted; token usage and cost `unknown`.

### STY-218 Choose the published roadmap version or unpublish the roadmap

- Type / risk: story (`Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs`); security-relevant (`canPublish` gating across all publish/unpublish controls, `3W3` `403` mid-edit recovery distinguishing lost `canEdit` vs lost `canPublish`, `3R3` `401` reconnect recheck without auto-submit, single-replay `Idempotency-Key` + `expectedPublishedSnapshotId` guards, `S8` direct-visit private-edit checks).
- PR / assessed head / outcome: [#702](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/702) (`+7,695 / -705`, `75` files, `4` commits), head `6399ae99` (R1 `4c3b1502`, R2 + FFP `64b3899f`, FFP R2 `975baf09`, post-cap `6399ae99`), merged `2ce96fca` at `2026-12-19T05:59:16Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `147.8` (reading + `15` baselines `10.8`, implementation + verification `49.3`, R1 `8.8`, R1 fixes `37.8`, R2 + FFP `7.5`, FFP fixes `18.2`, FFP R2 `5.2`, post-cap `4.6`, `20` after/dialog screenshots `1.3`, PR `1.8`); CI wait `6.1`; retro `0.0` (skipped); total `156.5`.
- Reviews: `11` distinct tasks (`4` R1 + `2` R2 + `3` FFP + `2` FFP R2; `0` unread). Accepted: `3` P2 (B: post-reconnect Retry visibility, `discoveredLatestId` shadowing fresher refresh, completion notice reconciliation under D6), `5` P3 (`4` A, `1` S), `2` 🔴, `18` 🟡, `16` 💭; declined: `6` 💭 (two accepted by re-checkers plus four post-cap stylistic nits).
- Escapes: `0` (`13` passed, `5` skipped on first push — full-stack rollback verified against live public read API).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (hand-back picked up cleanly at fallback wake 1 min before formal completion notification).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`13` passed, `5` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: `35/35` screenshots hosted; token usage and cost `unknown`.

### STY-189 See private edits and unpublished draft changes on roadmap cards

- Type / risk: story (`Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs`); security-relevant (caller-only private-edit presence gated on `canEdit`, person- and tenant-scoped list-cache retention across refresh failure/session expiry with zero cross-person leakage, immediate cue removal on edit-access loss, strict separation from `STY-198` leave warnings).
- PR / assessed head / outcome: [#703](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/703) (`+2,740 / -248`, `40` files, `4` commits), head `8520e574` (R1 `e79a3e41`, R2 + FFP `fb5031d7`, FFP R2 `6fa2a764`, post-cap `8520e574`), merged `dd4f899f` at `2026-12-19T07:39:39Z`.
- Models: delivery Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `86.8` (reading + `6` baselines `4.4`, implementation + verification `36.5`, R1 `5.9`, R1 fixes `9.0`, R2 + FFP `7.2`, FFP fixes `9.9`, FFP R2 `3.0`, post-cap `3.9`, `6` after screenshots + E2E `2.7`, PR `1.2`); CI wait `7.7`; retro `0.0` (skipped); total `96.9`.
- Reviews: `11` distinct tasks (`4` R1 + `2` R2 + `3` FFP + `2` FFP R2; `0` unread). Accepted: `2` P2 (B: `setQueryData` clearing active refresh error; delayed scratch `GET` restoring stale `hasScratch` after newer list refresh — fixed with `dataUpdateCount`), `2` P3 (`1` A, `1` B), `3` 🔴, `11` 🟡, `11` 💭; declined: `2` handoff notes (out-of-scope / design-contrary).
- Escapes: `0` (`11` passed, `7` skipped on first push).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: `12/12` screenshots hosted; token usage and cost `unknown`.

### STY-219 Find private edits and unpublished drafts in navigation

- Type / risk: story (`Features/UI + Routing + i18n (en + cy) + E2E + Docs`); security-relevant (role-scoped visibility of caller private edits across sidebar, folded rail, phone drawer, closed families, counts and spoken announcements under `ADR-019`, Editor→Viewer downgrade, tenant/person isolation of filter state and spoken totals, strict separation from `STY-198` warnings).
- PR / assessed head / outcome: [#704](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/704) (`+3,418 / -420`, `43` files, `5` commits), head `8dbd03a4` (R1 `38d14166`, R2 + FFP `c2ff38c8`, FFP R2 `b073cd82`, initial push `f29581f0`, CI fix `8dbd03a4`), merged `f8b73da5` at `2026-12-19T09:49:50Z`.
- Models: delivery Neon Extra; CI fix worker Neon Extra; correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `93.1` (reading `8.7`, `7` baselines `0.8`, implementation + verification `31.1`, R1 `7.1`, R1 fixes `12.9`, R2 + FFP `4.3`, FFP fixes `8.7`, FFP R2 `2.7`, post-cap `7.2`, `9` after screenshots `2.4`, PR `1.2`); CI wait #1 `5.8`, CI fix worker `14.4`, CI wait #2 `10.6` (`16.4` total CI wait); retro `~1` (no-op); total `127.2`.
- Reviews: `8` distinct tasks (`4` R1 + `1` Quality R2 + `2` FFP + `1` Quality FFP R2; `0` unread). Accepted: `2` P3 (A), `3` 🔴, `14` 🟡, `14` 💭; declined: `1` 💭 (`isApiMode` threading in `NavigationSearch`).
- Escapes: `1` (CI `Editor: E2E (Playwright)` caught `6` Google Sheets failures where Blink fires `focusout` with `relatedTarget: null` synchronously while `event.target.isConnected === true` before node detachment, clearing `focused` in shared `main-focus.ts`; full Sheets E2E was deferred to CI per owner constraint; fixed by `pr-fix-worker` in `8dbd03a4` with `3` discriminating unit regression tests and verified `27/27` Sheets + `7/7` API Playwright specs locally).
- Rework: `1` `pr-fix-worker` (`14.4` min), `1` CI fix push (`8dbd03a4`).
- Recovery: none.
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: no-op (permanently guarded at unit seam in `main-focus.test.tsx` + CI full Sheets E2E; run-local cross-mode E2E reminder added to shared brief).
- Evidence limits: `16/16` screenshots hosted; token usage and cost `unknown`.

### CHO-116 Decompose the scratch-sync state machine and its test suite

- Type / risk: chore (`Chore + Refactor`, `Domain + Features/UI`); security-relevant (`scratch-sync-controller.ts` enforces `401` same-person resume boundaries, `D15` detach-before-discard and generation guards, `canPublish` fail-closed guards, single-flight scratch serialisation, and edit-access boundaries under `ADR-015`/`ADR-018`/`ADR-019`).
- PR / assessed head / outcome: [#705](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/705) (`+6,568 / -6,060`, `31` files, `3` commits), head `422e2a7c` (R1 `6e2b28a2`, R2 `401422c4`, post-cap comment/type polish `422e2a7c` with byte-identical emitted JS), merged `72fbaf57` at `2026-12-19T10:58:06Z`.
- Models: delivery GitHub Copilot GPT-6.3 Astra High (owner override for `CHO-116` only); correctness Opus 5.5 high and Sol 6.1 high; quality Opus 5.5 high; security Fable 5.2 high.
- Timing: delivery `48.9` (reading `1.7`, implementation `10.2`, verification `5.4`, R1 + `3` unread-scope coverage passes `10.9`, R1 fixes `9.8`, Quality R2 `3.9`, post-cap `4.9`, PR `1.7`); CI wait `14.8` (initial run + `1` diagnosed rerun of `Editor: verify` on pre-existing flake); merge `0.4`; retro `~1` (no-op); total `64.6`.
- Reviews: `8` distinct tasks (`4` R1 + `3` fresh unread-scope R1 coverage passes for `100%` test-body & baseline line coverage + `1` Quality R2; no FFP — zero runtime behaviour or security-control change; `0` final unread). Accepted: `0` Correctness/Security findings (`2` overbroad pre-existing test titles narrowed), `4` 🟡, `7` 💭 (`5` R1, `2` post-cap); declined: `2` 💭 (kept duplicate tag test case for `107/107` 1-for-1 case parity; kept `S1`/`S2` ticks). Decomposed `2,291`-line controller (`32` mutable `let`s, `70` named arrows) into a `79`-line facade + `13` acyclic modules and split `3,769`-line `107`-case test file into `9` focused suites + shared harness.
- Escapes: `0` (`CHO-116` had zero regressions; CI `Editor: verify` hit a pre-existing same-millisecond `Date.now()` clock race in untouched `use-lead-write.ts:171-189` `readAgainFresh`, verified `24/24` locally, reproduced under frozen `Date.now()`, green on targeted CI rerun, and filed as [DEF-074](../../backlog/_archive/defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md)).
- Rework: `0` fix workers, `0` fix pushes (`1` diagnosed CI job rerun).
- Recovery: none (`0` stalls across `3` fallback wakes, `0` fallbacks).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped; CodeQL success; `0` bot comments).
- Retro: no-op (pre-existing flake filed as `DEF-074`; zero `CHO-116` escapes).
- Evidence limits: token usage and cost `unknown`.

## Learnings and next evaluation

- What helped:
  - **Fresh per-item Neon High orchestrator threads with a carried run handoff and pruned shared brief**: across `22` consecutive items (`35.05` h, `+77,533 / -14,780` lines), zero sessions degraded or lost queue state, overhead across initial pre-flight and `21` handoffs totalled `69.8` min, and zero human unblocking interventions were needed.
  - **4-lane independent review mix (Opus 5.5 high Correctness A & Quality, Sol 6.1 high Correctness B, Fable 5.2 high Security)**: `180` fresh reviewer sessions ran with `0` usage-limit fallbacks. Sol 6.1 high repeatedly caught subtle async, cache-ordering, and browser-lifecycle `P1`/`P2` defects (`STY-225`, `STY-226`, `STY-186`, `STY-198`, `STY-228`, `STY-217`, `STY-229`, `STY-188`, `STY-218`, `STY-189` — `10/13` editor stories!), while Opus 5.5 high in the Quality lane drove clean extractions (`StatusStrip`, `usePinnedHeader`, `usePublicationRecheck`, `createPublicationSettler`, `CHANGE_CUE_DEFINITIONS`) and prevented speculative over-engineering before PR open.
  - **15-minute fallback wake + thread-message recovery**: recovered the single stall in `35` hours (`STY-187`, `6.4` min lost) with zero lost context or duplicate work.
  - **Up-front story sizing and post-slice refactoring (`CHO-116`)**: sizing the `21` slice stories cleanly kept API stories at `51.8` min median and editor UI stories at `125.7` min median, and scheduling `CHO-116` at step `22` let GitHub Copilot GPT-6.3 Astra High refactor the fully settled `2,291`-line controller + `3,769`-line test suite in one `48.9`-min delivery pass with zero regressions and `100%` reviewer line coverage (`8` reviewer tasks including `3` unread-scope passes).
  - **Before/after visual inspection (`264` screenshots across `10` UI PRs)**: caught real visual issues prior to PR open (`STY-186` `<EditingHoldAlert />` below scroll fold; `STY-229` framed-paper arrival focus padding & dog-ear stacking; `STY-217` phone hover capture artifacts) with zero post-merge visual escapes.
- What caused avoidable cost:
  - **Focused local test overrides omitting dynamic repo gates (`2` of `3` CI escapes)**: substituting `vitest related` for `pnpm editor:test` / `pnpm repo:test` caused `2` avoidable ~`10` min CI fix loops (`STY-186` missing `build/react-compiler-coverage.test.ts` and `STY-229` missing `pnpm design-tokens:check` for new CSS custom properties). Once both checks were added to the run's shared brief, neither recurred across the remaining items.
  - **Deferring cross-mode E2E on shared shell primitives (`1` of `3` CI escapes)**: touching shared `main-focus.ts` in `STY-219` broke `6` Google Sheets Playwright specs in real Chromium/Blink (`focusout` firing before node detachment), adding `30.8` min of CI/fix turnaround; running affected Sheets specs locally when touching shared layout/focus primitives avoids this even under a focused-E2E policy.
  - **Pre-existing millisecond clock race in `use-lead-write.ts`**: added `~8` min to `CHO-116`'s CI wait via one diagnosed rerun before being filed as [DEF-074](../../backlog/_archive/defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md).
  - **Absent cross-provider token/cost telemetry**: T3 ACP delegation notifications exposed no token or USD usage across `antigravity`, `acpRegistry_github_copilot`, `claudeAgent`, or `codex`, leaving cost efficiency unmeasured.
- Orchestration retro: **documented no-op** across all `22` sessions (`16` skipped, `6` documented no-ops). Every recurring friction point either already had a standing deterministic check in `validation.md` / CI (`react-compiler-coverage.test.ts`, `design-tokens:check`), was permanently guarded at the unit seam (`main-focus.test.tsx`), was a pre-existing code flake filed in the backlog (`DEF-074`), or was handled as designed by `orchestrate/SKILL.md`'s 15-minute fallback wake (`STY-187`). No persistent agent-guide or skill edit passes `docs/operations/authoring-agent-instructions.md`'s recur bar.
- Follow-up work:
  - [DEF-073](../../backlog/defects/DEF-073-welsh-publish-disclosure-uses-masculine-demonstrative-for-fersiwn.md) (`Needs triage`, filed during `STY-229`): Welsh publish disclosure uses masculine demonstrative for `fersiwn`.
  - [DEF-074](../../backlog/_archive/defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md) (`Needs triage`, filed from `CHO-116` CI): `use-lead-write.ts` `readAgainFresh` compares millisecond `dataUpdatedAt > before` instead of monotonic `dataUpdateCount`.
  - [CHO-111](../../backlog/chores/CHO-111-remove-unused-republish-if-published-from-save-api.md) (`Proposed`, now unblocked after `STY-187` deploys): remove unused `republishIfPublished` / `PublishMode.IF_PUBLISHED` from `POST …/save`.
  - [CHO-112](../../backlog/chores/CHO-112-reconcile-button-group-and-button-join-in-editor.md) (`Needs grilling`, now unblocked after `STY-217`): reconcile `ButtonGroup` and `Button join` edge-joining mechanisms in the editor.
- Next comparison: compare GitHub Copilot GPT-6.3 Astra High (`48.9` min delivery, `0` Correctness/Security findings, `8` reviewer tasks on a `2,291`+`3,769`-line refactor) against Gemini Neon Extra (`71.8`–`147.8` min on comparable non-UI/UI editor stories) on upcoming `EPC-027` shared-lists stories (`STY-248`, `STY-245`–`STY-247`), and track whether keeping `build/react-compiler-coverage.test.ts`, `pnpm design-tokens:check`, and affected Sheets specs in focused local verification keeps first-push CI green rate above `95%`.
