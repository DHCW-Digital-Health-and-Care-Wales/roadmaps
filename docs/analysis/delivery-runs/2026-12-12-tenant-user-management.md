# Delivery run: Tenant user management slice (`STY-171` through `STY-169`)

- Run key: `2026-12-12-tenant-user-management`
- Captured at (UTC): `2026-12-13T03:35Z`
- Started / stopped (UTC): `2026-12-12T01:52:00Z` / `2026-12-13T03:25:51Z` (`1,533.9` min / `25h 33m` total wall time from run start through `STY-169` PR #607 merge; this report-only summary followed).
- Workflow revision: `main` at `cbf156f7` at run start, advancing across all `20` merged slice PRs (`#579`–`#590`, `#592`, `#594`, `#596`, `#597`, `#599`, `#600`, `#602`, `#607`) plus concurrent owner-requested/external merges (`CHO-102` and `CHO-103` record PR `#604` before `STY-169`) to `5df7960c`. No primary delivery PR made an incidental guide edit (`STY-180` made three documented guide corrections listed in its PR Decisions); three separate per-item retrospective PRs (`#591`, `#593`, `#595`) remain open for owner review.
- Scope and policy: all `20` stories of the [Tenant user management slice](../../backlog/_archive/slices/tenant-user-management.md) across [EPC-025](../../backlog/EPC-025-tenant-members-and-invitations/README.md), [EPC-026](../../backlog/EPC-026-roadmaps-lists-and-versioned-api/README.md) and [EPC-027](../../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md), delivered sequentially with one fresh top-level orchestrator thread per item on `gemini-4-neon` (`thought_level: high`, "Neon High") per owner instruction. Delivery agents targeted Codex `gpt-6.3-astra` (`reasoningEffort: xhigh`), falling back to Claude Opus 5.5 (`effort: high`) whenever Codex hit usage limits. Reviews ran in `delegation.md`'s lanes with GitHub Copilot `gpt-6.1-sol` (`reasoning_effort: high`) swapped in for Codex Sol: correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high, quality Sonnet 5.5 high, and security Fable 5.2 high across all `20` primary PRs (all security-relevant), plus Claude Haiku 5.5 (`effort: medium`) screenshot checks on all `9` UI stories. Merging was authorised for primary delivery PRs only (babysat to green and squash-merged before each dependant); per-item retrospective PRs and this run summary stay open for owner review. Per owner instruction, delivery agents ran targeted Playwright E2E specs locally and left full E2E suites and image verification to CI.
- Outcome: **completed (`20` of `20` stories merged)**. Every primary PR passed CI on its first push (`0` CI failures, `0` post-review escapes, `0` PR fix workers, `0` fix pushes, `0` unread diff parts remaining; `+38,584 / -3,854` lines across `672` file touches). All `20` story records and the slice document are archived as `Done`. Three per-item retrospective PRs ([#591](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/591), [#593](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/593), [#595](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/595)) are open for owner review; two pre-existing defects ([DEF-069](../../backlog/defects/DEF-069-the-development-mock-returns-500-for-invalid-form-encoding.md), [DEF-070](../../backlog/_archive/defects/DEF-070-pinned-notices-clip-the-bottom-of-the-focus-outline.md)) were recorded as `Needs triage`. An owner-requested sidecar chore ([CHO-103](../../backlog/_archive/chores/CHO-103-screenshot-capture-specs-run-through-one-helper.md), record PR [#604](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/604) merged as `512e78fc`, implementation PR [#606](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/606) opened in a separate thread) was requested mid-run from observed screenshot friction and is excluded from the slice's 20-story totals. All orchestration retrospectives were skipped or no-op (the orchestration-side screenshot brief fix landed in PR `#595`), so this record is published in a report-only PR left open for the owner.
- Coverage: the run's progress log, task handoffs, delivery and per-item orchestrator reports, worktree Claude Code JSONLs and GitHub PR metadata at capture. Claude session logs exposed provider token totals and compaction counts across `133` Claude sessions (`1,357,152,767` tokens total, `12` compactions: `124` delivery/review/visual sessions plus `9` per-item retro sessions), without USD cost. Not covered: USD cost, `8` Codex `gpt-6.3-astra` delivery sessions (`3` full deliveries and `5` partial runs before usage-limit fallback), `45` GitHub Copilot `gpt-6.1-sol` reviewer passes (`41` primary + `4` retro), and `20` Neon High orchestrator sessions, so usage coverage is partial.

## Items

Times are elapsed minutes from the progress log and GitHub PR timestamps; parallel stages inside a delivery may overlap.

### STY-171 Enabled sign-in providers and invited test accounts

- Type / risk: story, `API + Infrastructure` (`EPC-025`); security-relevant (public `/auth/providers` route, enabled-only provider filtering, email-domain contract, mock OIDC invited test-account minting, HTML escaping, local-only GET shortcut guard, `TM-05`).
- PR / assessed head / outcome: [#579](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/579) (`+681 / -264`, `35` files, `2` commits), head `b2d7a9e5`, merged `1124ec7f` at `2026-12-12T02:39:21Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh` through round-2 dispatch, swapped on usage limit to Claude Opus 5.5 `high` for finalisation; reviews Opus 5.5, GitHub Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `38.1`; CI wait `5.7` PR-to-green (`4.7` watched); merge `0.5`; total active item `44.6`.
- Reviews: `8` distinct reviewer tasks across `2` rounds (`4` r1 + `4` r2 re-check/final fresh passes; `0` unread); `6` findings accepted/fixed, `4` 💭 declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `1` Codex usage-limit fallback (`02:28Z`, resetting `04:29Z`), recovered via saved reviewer task IDs with `0` re-reviews; minor pre-flight MCP schema retries cached in run handoff.
- Human interventions: `0` (one non-blocking private security note relayed in chat, unpublished per `EPC-024` hygiene).
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item `no-op` (external provider usage limit); orchestration `no-op`.
- Evidence limits: Claude `15,878,863` tokens across `7` sessions (`0` compactions); USD cost, Codex delivery, `2` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-110 Tenant invitation administration API

- Type / risk: story, `API + Infrastructure` (`EPC-025`); security-relevant (256-bit tokens, SHA-256 hash-only storage, email-free request hashes/summaries, allowed email-domain checks, 100-pending cap, post-lock caller re-check D15, `platform_job` RLS, `TM-32`/`TM-38`).
- PR / assessed head / outcome: [#580](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/580) (`+3,267 / -132`, `41` files, `3` commits), head `93b36999`, merged `93c1735b` at `2026-12-12T03:39:26Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `47.5`; CI wait `8.0` PR-to-green (`6.6` watched); merge `0.4`; total active item `55.5`.
- Reviews: `5` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check; `0` unread); `12` accepted/fixed, `0` declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `3` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item skipped (clean first-push delivery, no triggers); orchestration skipped.
- Evidence limits: Claude `50,263,797` tokens across `5` sessions (`1` compaction); USD cost, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-172 Preview an invitation without redeeming it

- Type / risk: story, `API + Infrastructure` (`EPC-025`); security-relevant (unauthenticated `POST /api/v1/invitations/lookup`, `SECURITY DEFINER` `public.lookup_invitation(bytea)` with column-scoped grants omitting `invitations.email`, uniform `404 invitation.unavailable`, non-ASCII refusal, `TM-31`/`TM-33`/`TM-36`).
- PR / assessed head / outcome: [#581](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/581) (`+1,245 / -103`, `30` files, `3` commits), head `e298c778`, merged `71bc039e` at `2026-12-12T04:29:45Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `38.7`; CI wait `8.8` PR-to-green (`7.3` watched); merge `0.6`; total active item `47.2`.
- Reviews: `5` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check; `0` unread); `6` accepted/fixed, `2` security hand-offs declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `2` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `72,655,623` tokens across `5` sessions (`0` compactions); USD cost, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-173 Redeem an invitation through OIDC

- Type / risk: story, `API + Infrastructure` (`EPC-025`); security-relevant (OIDC redemption start/callback, `purpose='redeem'` binding, atomic redemption `SECURITY DEFINER`, `(issuer, subject)` advisory lock + `'access'` lock, verified-email match, `platform_audit_log`, `0019` grants/RLS, callback error codes).
- PR / assessed head / outcome: [#582](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/582) (`+1,381 / -223`, `26` files, `2` commits), head `3db408e9`, merged `706e74aa` at `2026-12-12T05:37:48Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh`; reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `56.7`; CI wait `8.3` PR-to-green (`6.1` watched); merge `0.5`; total active item `64.2`.
- Reviews: `7` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check + `2` final fresh passes [Copilot Sol, Fable]; `0` unread); `8` accepted/fixed, `2` round-2 findings declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `3` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `46,309,844` tokens across `5` reviewer sessions (`0` compactions); USD cost, Codex delivery, `2` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-174 Purge spent and expired invitations after 90 days

- Type / risk: story, `API` (`EPC-025`); security-relevant (`SECURITY DEFINER` `public.purge_invitations()`, `DELETE` grant & RLS on PII-bearing `invitations`, `roadmaps_purge` execute grant, `ck_invitations_revoked_after_created` hardening constraint, `sign_in_transactions` FK guard).
- PR / assessed head / outcome: [#583](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/583) (`+344 / -95`, `16` files, `3` commits), head `af21a8e2`, merged `0d90acc7` at `2026-12-12T06:21:54Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh` swapped at `05:45Z` on usage limit to Opus 5.5 `high`; reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `35.5`; CI wait `5.0` PR-to-green (`3.2` watched); merge `0.5`; total active item `39.7`.
- Reviews: `7` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check + `2` final fresh passes [Copilot Sol, Fable]; `0` unread); `10` accepted/fixed, `1` declined.
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `1` Codex usage-limit fallback (`05:45Z`, resetting `09:33Z`), swapped to Opus 5.5 `high` in `~1.2` min preserving partial work (`0` stalls across `2` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item `no-op` (external usage limit; ADR-015 hardening `CHECK` rule already in `implement-story` and caught in review); orchestration `no-op`.
- Evidence limits: Claude `21,551,430` tokens across `6` sessions (`0` compactions); USD cost, partial Codex delivery, `2` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-166 Delete scratches only where edit access has ended

- Type / risk: story, `API` (`EPC-026`); security-relevant (`roadmaps_scratch_definer`, tenant-scoped `SELECT`/`DELETE` RLS on `roadmap_scratches`, column-scoped `SELECT` excluding `payload`, state-checked `SECURITY DEFINER` routines `delete_person_uneditable_scratches` and `delete_person_roadmap_scratch`, `TM-54`–`TM-56`).
- PR / assessed head / outcome: [#584](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/584) (`+1,289 / -268`, `19` files, `3` commits), head `d2be3711`, merged `2cf97b1b` at `2026-12-12T07:11:57Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `42.6`; CI wait `3.8` PR-to-green (`2.5` watched); merge `0.4`; total active item `46.2`.
- Reviews: `5` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check; `0` unread); `7` accepted/fixed, `2` declined.
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `2` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `78,052,430` tokens across `5` sessions (`1` compaction); USD cost, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-175 Guard roadmap writes against concurrent access changes

- Type / risk: story, `API` (`EPC-026`); security-relevant (`FOR SHARE` row locks and `role_id` guards across all five roadmap write paths + `POST /roadmaps` replay, strict `404`/`403` refusal order, lock-ordering invariant, `20` real-PostgreSQL concurrency race proofs).
- PR / assessed head / outcome: [#585](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/585) (`+1,034 / -140`, `18` files, `3` commits), head `09dda013`, merged `5f5b0269` at `2026-12-12T08:02:16Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `42.9`; CI wait `3.8` PR-to-green (`2.6` watched); merge `0.8`; total active item `46.8`.
- Reviews: `6` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check + `1` Fable final fresh security pass; `0` unread); `6` findings + `3` hand-offs accepted/fixed, `0` declined.
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `2` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `65,809,603` tokens across `6` sessions (`0` compactions); USD cost, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-176 Read tenant members and available roles

- Type / risk: story, `API + Infrastructure` (`EPC-025`); security-relevant (`GET …/members` permission-scoped `management` projection skipping `identities` for non-managers, `GET …/roles` under `members:manage` with fail-closed `parse_role_permissions`, cross-tenant isolation sweep, `TM-45`/`TM-47`).
- PR / assessed head / outcome: [#586](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/586) (`+1,387 / -178`, `19` files, `2` commits), head `760365e4`, merged `96be9658` at `2026-12-12T08:54:02Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `39.1`; CI wait `7.4` PR-to-green (`6.1` watched); merge `2.4`; total active item `48.1`.
- Reviews: `4` distinct reviewer tasks in `1` round (`0` unread; only `1` P3 + `4` 💭 fixed in `760365e4`, exempt from re-check); `2` optional security hand-offs declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `2` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item `no-op` (`en_US.utf8` collation tie-break testing tip carried forward in shared brief); orchestration skipped.
- Evidence limits: Claude `40,735,936` tokens across `4` sessions (`0` compactions); USD cost, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-111 Change roles and end tenant memberships

- Type / risk: story, `API + Infrastructure` (`EPC-025`); security-relevant (`PATCH`/`DELETE …/members/{personId}` under `members:manage` + `Idempotency-Key`, post-lock caller check, last-enabled-Admin guard, assignment soft-ending, invitation revocation, cross-person scratch deletion, `44` write/race integration tests, `TM-22`/`TM-46`).
- PR / assessed head / outcome: [#587](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/587) (`+2,089 / -369`, `39` files, `3` commits), head `4e45748f`, merged `ff9d2f43` at `2026-12-12T10:05:02Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `56.2`; CI wait `6.7` PR-to-green (`5.5` watched); merge `3.2`; total active item `65.4`.
- Reviews: `5` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check; `0` unread); `4` P3 + `3` 🟡 + `4` 💭 + `1` note accepted/fixed, `0` declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `3` fallback wakes).
- Human interventions: `0` (non-blocking `STY-113` D20 mutual-Admin-race note flagged for owner awareness).
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `91,453,935` tokens across `5` sessions (`1` compaction); USD cost, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-177 Read roadmap assignments and eligible leads

- Type / risk: story, `API + Infrastructure` (`EPC-026`); security-relevant (`GET …/roadmap-assignments` in one `REPEATABLE READ READ ONLY` snapshot, shared eligibility predicate, required-nullable `assignableMembers` skipping the second query for Viewers, cross-tenant isolation sweep, `TM-45`).
- PR / assessed head / outcome: [#588](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/588) (`+733 / -130`, `24` files, `2` commits), head `13031324`, merged `fe76cdea` at `2026-12-12T10:48:39Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh` (resumed after reset); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `30.5`; CI wait `8.4` PR-to-green (`6.3` watched); merge `0.8`; total active item `38.3`.
- Reviews: `5` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check; `0` unread); `2` 🟡 + `1` 💭 accepted/fixed, `0` P0–P3, `0` declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `2` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item `no-op` (parallel `format:check` vs `api:test` `.coverage` ENOENT tip carried in shared brief); orchestration skipped.
- Evidence limits: Claude `8,038,877` tokens across `4` reviewer sessions (`0` compactions); USD cost, Codex delivery, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-167 Assign and unassign roadmap leads

- Type / risk: story, `API + Infrastructure` (`EPC-026`); security-relevant (`PUT`/`DELETE …/roadmaps/{roadmapId}/assignments/{personId}` with `Idempotency-Key`, D10 lock order, post-lock caller check, cross-person scratch deletion unless `roadmaps:edit-any`, `409 assignment.not_eligible` mapping, convergent self-unassign, `TM-22`/`TM-45`).
- PR / assessed head / outcome: [#589](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/589) (`+1,156 / -107`, `26` files, `3` commits), head `828c4c07`, merged `b87b98cc` at `2026-12-12T11:48:28Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh` swapped at `11:05Z` on usage limit to Opus 5.5 `high`; reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`).
- Timing: delivery `47.9`; CI wait `6.3` PR-to-green (`5.9` watched); merge `0.4`; total active item `55.5`.
- Reviews: `7` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check + `2` final fresh passes [Copilot Sol, Fable]; `0` unread); `1` P3 + `2` 🟡 + `5` 💭 + `2` post-cap nits accepted/fixed, `1` 💭 declined.
- Escapes: `0`; CI green on first push (`16` passed, `2` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `1` Codex usage-limit fallback (`11:05Z`, resetting ~`15:10Z`), stopped orphaned gate script PID cleanly before swapping to Opus 5.5 `high` (`0` lost work; `0` stalls across `2` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`16` passed, `2` skipped, `0` failed).
- Retro: per-item `no-op` (external usage limit); orchestration `no-op` (orphaned verification PID check noted below).
- Evidence limits: Claude `54,550,142` tokens across `6` sessions (`0` compactions); USD cost, partial Codex delivery, `2` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-112 Editor invitation acceptance and redemption flow

- Type / risk: story, `Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E` (`EPC-025`); security-relevant (pre-router fragment token stripping, in-memory token store cleared on leave, `gcTime: 0` nonce-keyed lookup query, zero token persistence, `safeAuthorizationUrl`, `purpose="redeem"` OIDC flow, `en`/`cy` parity).
- PR / assessed head / outcome: [#590](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/590) (`+2,855 / -120`, `39` files, `3` commits, `52` hosted screenshots), head `9de5fdd8`, merged `bad02b80` at `2026-12-12T13:24:40Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`; retro Sonnet 5.5 `high`.
- Timing: delivery `85.4`; CI wait `6.5` PR-to-green (`4.0` watched); merge `0.1`; retro ~`30` (separate PR `#591`); total active primary `90.7`.
- Reviews: `8` distinct primary reviewer tasks + `1` Haiku visual check (`0` unread; `1` P2, `2` 🔴, `5` 🟡, `6` P3, `6` 💭, `5` hand-offs fixed; `1` 🟡 + `3` hand-offs declined) plus `4` passes on retro PR `#591`.
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `4` delivery + `1` retro fallback wakes).
- Human interventions: `0` (one non-blocking private security note relayed in chat, unpublished per `EPC-024` hygiene).
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: **PR [#591](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/591)** (`chore/retro-sty-112`, head `b91e4107`, **open for owner review**, unwatched/unmerged) — updated `FakeApi` read-only lookup rule in `apps/editor/tests/e2e/AGENTS.md`, `ADR-006` and `docs/operations/replacing-google-sheets.md`, and eliminated `449` fake-clock `TimeoutOverflowWarning`s in `roadmap-detail-page-last-updated.test.tsx`. Orchestration retro skipped.
- Evidence limits: Claude `176,749,581` tokens across `11` sessions (`154,220,640` delivery across `7` sessions w/ `1` compaction + `22,528,941` retro across `4` sessions w/ `0` compactions); USD cost, `4` Copilot Sol passes (`3` delivery + `1` retro) and Neon High orchestrator unmeasured.

### STY-178 Open the tenant Members directory

- Type / risk: story, `Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E` (`EPC-025`); security-relevant (member privacy boundary `TM-45`, single-place `management` strip when `!manages`, tenant-scoped `useMembersKeys()`, bidirectional permission-drift and `403`/`404` `refreshSession()`, Zod wire parsing).
- PR / assessed head / outcome: [#592](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/592) (`+2,285 / -162`, `48` files, `3` commits, `26` hosted screenshots), head `6c4b394f`, merged `ff8dc24e` at `2026-12-12T15:08:48Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`; retro Sonnet 5.5 `high`.
- Timing: delivery `62.2`; CI wait `8.4` PR-to-green (`6.6` watched); merge `0.1`; retro ~`11` (separate PR `#593`); total active primary `69.8`.
- Reviews: `8` distinct primary reviewer tasks + `1` Haiku visual check (`0` unread; `2` P2, `6` 🟡, `1` P3, `6` 💭, `1` doc nit fixed; `1` 💭 declined for retro) plus `2` docs-only passes on retro PR `#593`.
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `4` delivery fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: **PR [#593](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/593)** (`chore/retro-sty-178`, head `29c6389a`, **open for owner review**, unwatched/unmerged) — replaced stale `roadmapKeys`-only wording in `.agents/skills/quality-review/SKILL.md` and `.agents/skills/code-review/references/data.md`. Orchestration retro skipped.
- Evidence limits: Claude `63,499,215` tokens across `9` sessions (`60,353,566` delivery across `7` sessions w/ `1` compaction + `3,145,649` retro across `2` sessions w/ `0` compactions); USD cost, `4` Copilot Sol passes (`3` delivery + `1` retro) and Neon High orchestrator unmeasured.

### STY-179 Invite a member and share or reissue their link

- Type / risk: story, `Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E` (`EPC-025`); security-relevant (one-time 256-bit invitation token cleared on close/tenant/person change via `MutationCache` `gcTime: 0` & `reset()`, Admin-only invitation list + off-page cache purge, `sendReplayingOnce`, ASCII email/domain checks, platform-issued restrictions).
- PR / assessed head / outcome: [#594](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/594) (`+3,031 / -241`, `46` files, `4` commits, `160` hosted screenshots), head `e81190a7`, merged `def0acf0` at `2026-12-12T17:02:51Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh` swapped at `16:17Z` on usage limit to Opus 5.5 `high`; reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`; retro Sonnet 5.5 `high`.
- Timing: delivery `95.0`; CI wait `7.3` PR-to-green (`3.3` watched); merge `0.1`; retro ~`13` (separate PR `#595`); total active primary `99.1`.
- Reviews: `9` distinct primary reviewer tasks across `3` rounds + `1` Haiku visual check (`0` unread; `2` 🔴, `10` 🟡, `3` P3, `15` 💭, `4` hand-offs fixed; `7` declined) plus `4` docs-only passes on retro PR `#595`.
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `1` Codex usage-limit fallback (`16:17Z`, resetting ~`20:23Z`), swapped cleanly to Opus 5.5 `high` with `0` re-reviews (`0` stalls across `5` fallback wakes).
- Human interventions: `2` owner chat questions on screenshot over-capture (`160` Cartesian combinations), directly driving retro PR `#595`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: **PR [#595](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/595)** (`chore/retro-sty-179`, head `15db0923`, **open for owner review**, unwatched/unmerged) — adds the one-axis screenshot rule to `screenshots.md`, removes the duplicate viewport/theme list from `validation.md`, and trims `orchestrate/references/brief.md`. Orchestration retro `no-op` (`brief.md` fix already in PR `#595` and rule applied immediately in shared brief).
- Evidence limits: Claude `50,354,510` tokens across `12` sessions (`43,755,901` delivery across `9` sessions + `6,598,609` retro across `3` sessions; `0` compactions); USD cost, partial Codex delivery, `4` Copilot Sol passes (`2` delivery + `2` retro) and Neon High orchestrator unmeasured.

### STY-113 Manage members and revoke invitations

- Type / risk: story, `Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E` (`EPC-025`); security-relevant (Admin role changes, membership removal, invitation revoke/dismiss, sole-Admin guard + `409 member.last_admin` / D20 race handling, self-demotion/self-removal cache purge even on failed `/me`, bodyless `ApiHttpClient.delete`, `401` propagation, email hiding on expiry).
- PR / assessed head / outcome: [#596](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/596) (`+3,678 / -133`, `45` files, `4` commits, `16` one-axis hosted screenshots), head `b37c0c78`, merged `3347f04c` at `2026-12-12T19:07:00Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`.
- Timing: delivery `99.1`; CI wait `8.6` PR-to-green (`7.3` watched); merge `0.1`; total active item `107.3`.
- Reviews: `13` distinct reviewer tasks across `3` rounds + `1` final Opus pass + `1` Haiku visual check (`0` unread; `9` P2, `3` 🔴, `10` 🟡, `12` P3, `6` 💭, `4` hand-offs fixed; `4` declined). Haiku visual check caught a real visual defect (dimmed sole-Admin radios).
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `6` fallback wakes).
- Human interventions: `0` (one non-blocking private security note on merged `STY-179` relayed in chat, unpublished per `EPC-024` hygiene).
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `86,752,622` tokens across `12` sessions (`2` compactions); USD cost, `3` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-180 See assigned leads and read-only status on Roadmap detail

- Type / risk: story, `Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs` (`EPC-027`); security-relevant (authorisation-driven read-only gating, `assignableMembers` null/non-null visibility, fail-closed permission-drift `refreshSession()`, cross-query `currentPersonId` staleness guard, tenant-scoped `assignmentKeysFor`).
- PR / assessed head / outcome: [#597](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/597) (`+2,105 / -230`, `58` files, `3` commits, `13` one-axis hosted screenshots), head `80b7b557`, merged `0e660f86` at `2026-12-12T20:37:15Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`.
- Timing: delivery `76.4`; CI wait `8.8` PR-to-green (`7.1` watched); merge `0.4`; total active item `84.8`.
- Reviews: `7` distinct reviewer tasks across `2` rounds (incl. `2` final fresh passes) + `1` Haiku visual check (`0` unread; `0` P0–P2, `4` P3, `2` 🔴, `5` 🟡, `3` 💭, `2` hand-offs fixed; `2` + `1` Haiku contrast suspect declined with proof).
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `5` fallback wakes).
- Human interventions: `0` (informational timing update requested at `20:28Z`).
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `61,905,127` tokens across `7` sessions (`1` compaction); USD cost, `2` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-181 Recover when roadmap access changes mid-edit

- Type / risk: story, `Features/UI + i18n (en + cy) + E2E` (`EPC-027`); security-relevant (mid-edit `403 authz.forbidden` recovery across `usePublishRoadmapChanges` and `useSetRoadmapPublished`, start-bound `RoadmapWriteScope` + `letGo()` guards, `assignmentKeysFor` invalidation + `refreshSession()`, strict `401`/`403` separation, hiding forbidden write controls).
- PR / assessed head / outcome: [#599](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/599) (`+837 / -237`, `29` files, `4` commits, `16` one-axis hosted screenshots), head `ff90de9e`, merged `008dd529` at `2026-12-12T21:33:18Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh` (resumed cleanly after reset); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`.
- Timing: delivery `44.9`; CI wait `7.3` PR-to-green (`5.3` watched); merge `1.8`; total active item `52.5`.
- Reviews: `5` distinct reviewer tasks across `2` rounds (`4` r1 + `1` Quality re-check) + `1` Haiku visual check (`0` unread; `0` P0–P3 across Correctness A/B & Security; `3` 🟡 + `6` 💭 fixed). Haiku visual check surfaced a pre-existing baseline pinned-notice focus clip, filed as `DEF-070`.
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `3` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item skipped; orchestration skipped.
- Evidence limits: Claude `9,003,595` tokens across `5` reviewer/visual sessions (`0` compactions); USD cost, Codex delivery, `1` Copilot Sol pass and Neon High orchestrator unmeasured.

### STY-168 Manage assigned leads on Roadmap detail

- Type / risk: story, `Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E` (`EPC-027`); security-relevant (`assignLead`/`unassignLead` API writes via shared `settleWrite`, `assignments:manage` vs `isAssignedLead` controls, `403`/`404`/`409`/`401` handling & `refreshSession()`, fail-closed drift guard via shared `useSessionCheck`, self-unassign pending-edit discard, `cwm_aur_co_lead` dev seed).
- PR / assessed head / outcome: [#600](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/600) (`+3,426 / -306`, `44` files, `4` commits, `14` one-axis hosted screenshots), head `a797c031`, merged `666ec8a9` at `2026-12-12T23:25:30Z`.
- Models: delivery Codex `gpt-6.3-astra` `xhigh` swapped at `21:38Z` on usage limit to Opus 5.5 `high`; reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`.
- Timing: delivery `100.1`; CI wait `8.3` PR-to-green (`6.9` watched); merge `0.5`; total active item `107.9`.
- Reviews: `8` distinct reviewer tasks across `3` rounds (`4` r1 + `2` r2 re-checks + `1` FFP-B + `1` FFP re-check B) + `1` Haiku visual check (`0` unread; `9` P2 incl. `1` post-cap fix, `2` P3, `3` 🟡, `3` 💭, `2` security hand-offs fixed).
- Escapes: `0`; CI green on first push (`13` passed, `5` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `1` Codex usage-limit fallback (`21:38Z`, resetting `2026-12-13T01:40Z`), swapped cleanly to Opus 5.5 `high` reusing `4` before screenshots (`0` stalls across `5` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`13` passed, `5` skipped, `0` failed).
- Retro: per-item `no-op` (external usage limit; self-caught shared-checkout stash slip already covered by `delegation.md`); orchestration `no-op`.
- Evidence limits: Claude `147,741,532` tokens across `6` sessions (`1` compaction); USD cost, partial Codex delivery, `4` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-182 See assigned roadmaps in the Members directory

- Type / risk: story, `Features/UI + i18n (en + cy) + E2E` (`EPC-027`); security-relevant (`assignableMembers`-first role/eligibility display with `role.systemKey` fallback for Viewers, non-misleading empty/error states, `401` expiry vs non-401 read errors, bounded stale-list self-heal, `useMemberWrite` cancelling & invalidating `assignmentKeysFor` under `!letGo()`).
- PR / assessed head / outcome: [#602](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/602) (`+1,799 / -125`, `29` files, `3` commits, `12` one-axis hosted screenshots), head `713d51d7`, merged `a1c1d3a1` at `2026-12-13T00:55:38Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`.
- Timing: delivery `78.1`; CI wait `8.3` PR-to-green (`6.5` watched); merge `0.1`; total active item `85.7`.
- Reviews: `8` distinct reviewer tasks across `3` rounds (`4` r1 + `2` r2 re-checks + `1` FFP-B + `1` FFP re-check B) + `1` Haiku visual check (`0` unread; `2` P2, `1` P3, `1` 🔴, `1` 🟡, `5` 💭, `2` hand-offs fixed; `2` 💭 + `3` hand-offs declined).
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: `1` minor interim-yield recovery (`23:57Z`, child yielded while waiting on a shell-background verification job; caught immediately and resumed via thread message with `0` lost work; `0` stalls across `4` fallback wakes).
- Human interventions: `0`.
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item `no-op` (single shell-background yield across `20` items; synchronous-verification reminder added to shared brief); orchestration `no-op`.
- Evidence limits: Claude `57,023,463` tokens across `6` sessions (`1` compaction); USD cost, `4` Copilot Sol passes and Neon High orchestrator unmeasured.

### STY-169 Assign roadmaps from Manage member

- Type / risk: story, `Features/UI + i18n (en + cy) + E2E` (`EPC-027`); security-relevant (`assignments:manage && assignableMembers !== null` fail-closed gating + `useSessionCheck`, `roleDraft` + intent-toggle map preventing stale concurrent role promotion or silent unassignment, sequential fail-fast role `PATCH` + `PUT`/`DELETE` saves bound to `tenantSlug` + `useWriteStart()` `letGo()`, self-row demotion guard sending zero `PUT`s, `401`/`403`/`404`/`409` handling, `en`/`cy` parity).
- PR / assessed head / outcome: [#607](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/607) (`+3,962 / -291`, `41` files, `4` commits, `10` one-axis hosted screenshots), head `8297cd94`, merged `5df7960c` at `2026-12-13T03:25:51Z`.
- Models: delivery Opus 5.5 `high` (Codex reset window); reviews Opus 5.5, Copilot `gpt-6.1-sol`, Sonnet 5.5, Fable 5.2 (all `high`); visual check Haiku 5.5 `medium`.
- Timing: delivery `137.6`; CI wait `8.0` PR-to-green (`6.7` watched); merge `0.4`; total active item `145.2`.
- Reviews: `9` distinct reviewer tasks across `3` rounds (`4` r1 + `2` r2 re-checks + `1` FFP-B + `1` fresh Opus unread-part closure pass + `1` FFP re-check B) + `1` Haiku visual check (`0` unread parts remaining; `8` distinct P2 incl. `1` post-cap timing must-fix in `8297cd94`, `5` P3, `0` 🔴, `5` 🟡, `5` 💭, `3` hand-offs fixed; `1` 💭 declined).
- Escapes: `0`; CI green on first push (`11` passed, `7` skipped, `0` failed).
- Rework: `0` fix workers, `0` fix pushes.
- Recovery: none (`0` stalls across `8` fallback wakes; clean rebase onto `d2cc2dae` before pinning round 1).
- Human interventions: `0` unplanned interventions on `STY-169` (owner asked an informational question about the scratch screenshot capture scaffold and requested sidecar chore `CHO-103`, executed in an isolated worktree without disturbing `STY-169`).
- Bot status at readiness: `completed-current` (`11` passed, `7` skipped, `0` failed).
- Retro: per-item `no-op` (three handoff notes: self-caught pre-push squash slip, single-feature exact-count warning rule, and review-caught confirmed-write cache hold already documented in `STY-169` Delivery); orchestration skipped.
- Evidence limits: Claude `158,822,642` tokens across `7` sessions (`2` compactions); USD cost, `4` Copilot Sol passes and Neon High orchestrator unmeasured.

## Learnings and next evaluation

- What helped:
  - **20/20 clean first-push merges across a security-heavy full-stack vertical slice**: all `11` API/DB stories and `9` editor UI/E2E stories merged on their first CI run (`+38,584 / -3,854` lines across `672` file touches), with `0` CI failures, `0` post-review escapes, `0` PR fix workers, `0` fix pushes, and `0` unread diff parts remaining across `139` primary reviewer passes (+ `10` retro passes) and `9` Haiku screenshot checks.
  - **Fresh top-level Neon High orchestrator session per item + evolving `brief-common.md`**: carrying each story's contract hand-offs, shared helpers, read-only `FakeApi` fixtures, and verified runtime schemas forward kept `20` consecutive handoffs free of repeated discovery or cross-item drift.
  - **GitHub Copilot `gpt-6.1-sol` (`high`) in Correctness B**: completed all `45` passes (`41` primary + `4` retro) with `0` provider errors or usage limits, repeatedly catching high-impact P2 correctness bugs (including post-write refetch races on `STY-182` and failed-re-read retry/cache timing regressions on `STY-169`) and validating every final fresh pass.
  - **Mid-run retro loop on screenshot volume (PR `#595`)**: catching `STY-179`'s `160`-image Cartesian capture explosion and applying the one-axis rule immediately via `brief-common.md` cut screenshot counts 10× (`10–16` per story across `STY-113`–`STY-169`) while preserving visual defect detection (Haiku caught real/baseline issues on `STY-113` and `STY-181`).
  - **Handoff discipline during Codex usage-limit fallbacks**: saving reviewer task IDs and before-screenshot paths in each item's handoff enabled all `5` Codex-to-Opus fallbacks (`STY-171`, `STY-174`, `STY-167`, `STY-179`, `STY-168`) to resume cleanly with `0` lost review passes and `0` repeated before-captures.
  - **Targeted local E2E + full CI E2E split**: running only targeted Playwright specs locally kept delivery wall time bounded (`38–65` min on API stories, `53–145` min on UI stories) while CI's full E2E and `Image: verify` suites caught `0` regressions across all `20` PRs.
- What caused avoidable cost:
  - **Repeated bespoke scratch Playwright capture harnesses**: all `9` UI delivery agents recreated essentially identical scratch screenshot runners (`package.json`, `node_modules` symlink, `playwright.config.ts`, preview build/teardown wrapper). Turned into [CHO-103](../../backlog/_archive/chores/CHO-103-screenshot-capture-specs-run-through-one-helper.md) (PR [#604](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/604) merged, implementation in PR [#606](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/606)).
  - **Codex `gpt-6.3-astra` `xhigh` usage-limit cycling**: Codex exhausted its window `5` times (~every 1–2 stories, with ~4 h resets), accounting for `5` mid-item handoffs to Claude Opus 5.5 and `12` stories started directly on Opus 5.5 during reset windows (only `3` stories — `STY-173`, `STY-177`, `STY-181` — completed end-to-end on Codex). Checking `ps` for orphaned child verification PIDs before starting a replacement avoided collisions on `STY-167`.
  - **Partial usage visibility**: Claude JSONLs exposed token totals (`1,357,152,767` across `133` sessions) without USD cost, while Codex (`8` sessions), GitHub Copilot (`45` passes) and Neon High (`20` orchestrators) exposed no token or cost totals.
- Follow-up work:
  - Open per-item retrospective PRs awaiting owner review: [#591](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/591) (`STY-112`), [#593](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/593) (`STY-178`), [#595](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/595) (`STY-179`).
  - New defects (`Needs triage`): [DEF-069](../../backlog/defects/DEF-069-the-development-mock-returns-500-for-invalid-form-encoding.md) (`EPC-024`, mock OIDC `500` on invalid form encoding), [DEF-070](../../backlog/_archive/defects/DEF-070-pinned-notices-clip-the-bottom-of-the-focus-outline.md) (`EPC-012`, pinned notice bottom focus-outline clip).
  - Sidecar tooling chore: [CHO-103](../../backlog/_archive/chores/CHO-103-screenshot-capture-specs-run-through-one-helper.md) (implementation PR [#606](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/606) open for owner review).
  - Owner steps noted by `STY-169`: promote [STY-170](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md) to `Needs grilling` once ready, and have a fluent Welsh speaker review `"Chafodd ddim pob newid ei gadw"` and `"a"`/`"ac"` in `"a {{count}} arall"` before vowel-sound numbers.
- Next comparison: once PR `#595` (one-axis screenshots) and PR `#606` (`CHO-103` screenshot capture helper) merge to `main`, measure whether UI story setup/capture time drops and whether scratch-directory variance disappears on the next `EPC-027` drafting/publishing slice; also compare Codex `gpt-6.3-astra` vs Claude Opus 5.5 end-to-end delivery duration and round-1 finding counts across comparable UI stories.
