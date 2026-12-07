# Delivery run: Add a roadmap on the API slice (STY-127 to STY-129)

- Run key: 2026-12-04-add-a-roadmap-on-api
- Captured at (UTC): 2026-12-04T10:06Z
- Started / stopped (UTC): 2026-12-04T05:08Z / 2026-12-04T10:00Z (STY-129's retro hand-back); this record and the orchestration retro followed.
- Workflow revision: `main` at `b3c95631` at the start, then `233e0e4d` and `b563cfc2` as STY-127 and STY-128 merged; neither merge, nor STY-129's (`bf7de7b5`), changed an agent guide or skill. STY-127's retro PR [#420](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/420) stayed unmerged, so no change from this run was in force.
- Scope and policy: the [add-a-roadmap-on-api slice](../../backlog/_archive/slices/add-a-roadmap-on-api.md) across EPC-026 and EPC-027, in dependency order STY-127, STY-128, STY-129. Each item ran in its own top-level orchestrator session on `gemini-4-carbon` at medium thought level ("Carbon"), as the owner asked, with Opus 5.5 at high effort as delivery and per-item retro agent. Reviews ran in `delegation.md`'s lanes: correctness Opus 5.5 high and `gpt-6.1-sol` high (Codex), quality Sonnet 5.5 high, security Fable 5.2 high on all three primary PRs, each security-relevant. Merging was authorised for the three primary PRs, each babysat to green and squash-merged before its dependant; retro PRs were left open.
- Outcome: completed. All three primary PRs merged; the slice is archived as Done, and EPC-026 and EPC-027 are back at Needs grilling for their remaining scope. STY-127's retro PR #420 is open for the owner; STY-128's and STY-129's retros were documented no-ops.
- Coverage: the progress log, run handoff, delivery, retro and outgoing-orchestrator reports, `session-timeline.mjs` on each Claude delivery session, and GitHub data at capture. Each Claude delivery and retro session exposed its `cost-state` in USD, covering the Opus parent and its native Opus, Sonnet, Fable and Haiku subagents: $92.92 over the three items ($84.46 deliveries, $8.46 retros). Not covered: the 12 Codex `gpt-6.1-sol` reviewer tasks (8 on the primary PRs, 4 on #420) and the three Carbon orchestrator sessions, which reported no usage, so the run's total cost is partial.

## Items

Times are elapsed minutes from the progress log; stages inside a delivery may overlap.

### STY-127 Immutable snapshots, roadmap creation kind, roadmap assignments schema and seeded data

- Type / risk: story, API; security-relevant (forced RLS on two new tables, column-scoped grants, `SECURITY DEFINER` snapshot builders and `lock_tenant_scope`, seeded personas).
- PR / assessed head / outcome: [#419](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/419), head `4ed36b7d` (reviewed code `a685d3a4`, then a record-only commit), merged `233e0e4d` at 06:01Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 and `gpt-6.1-sol`; quality Sonnet 5.5; security Fable 5.2; reviewers at high.
- Timing: delivery 43.8 (reading 7.9, implementation with red runs about 12, verification about 5, round 1 11.1, fixes 3.2, round 2 0.5, PR about 3); CI wait 2.8; retro 18.6; item 67.1.
- Reviews: 5 tasks (4 in round 1 at `086670bc`, a Sonnet re-check at `a685d3a4`); no final fresh pass, since no fix changed runtime behaviour. Accepted: 1 P3 (a seed-order test, raised by both Opus and `gpt-6.1-sol`), 5 🟡, 6 💭; 4 declined.
- Escapes: none; CI green on the first push, no bot or human findings.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: [#420](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/420), open at `f7607a1c`: `session-timeline.mjs` no longer counts `pnpm test` inside `apps/api/` as Vitest. 7 reviewer tasks (Opus, Sonnet twice, `gpt-6.1-sol` four times); 6 P2, 2 🟡 and 3 💭, each fixed or documented as a limit. Raised [DEF-045](../../backlog/_archive/defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md) (Needs triage).
- Evidence limits: $25.24 delivery and $5.33 retro; one auto-compaction in delivery (05:33Z, 366.9k to 15.1k tokens, 98 s), none in the retro.

### STY-128 Tenant families and categories read API and roadmap creation API

- Type / risk: story, API and infrastructure; security-relevant (route authorisation, same-origin and person guards, replay visibility of retired roadmaps, cross-tenant id non-disclosure, untrusted text).
- PR / assessed head / outcome: [#421](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/421), head `05922cc1` (reviewed code `0dbda666`, then post-cap nits and a record-only commit), merged `b563cfc2` at 07:47Z.
- Models: as STY-127.
- Timing: delivery 69.5 (reading 5.2, implementation 13.8, full gate 14.7, round 1 8.8, fixes and gate 8.1, round 2 and final passes 10.2, post-cap nits 3.4, PR 1.5); CI wait 7.7; retro 3.7; item 82.7.
- Reviews: 8 tasks (4 in round 1 at `83e3e03e`; at `0dbda666` a `gpt-6.1-sol` re-check and final fresh pass, a Sonnet re-check and a Fable final fresh pass). Accepted: 1 P2 (a NUL or lone surrogate in a title gave `500`, now `422`; `gpt-6.1-sol` P2, Opus and Fable P3), 2 P3 (an id-collision oracle across tenants, closed by a migration; the epic's status), 1 🟡, 5 💭; 4 declined.
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (16 passed, 1 skipped); every gate ran because the shared short-name vectors sit under the root `fixtures/`.
- Retro: no-op; every slip was caught the first time by review, and the full gate's wait before round 1 is already the owner's decision (CHO-028).
- Evidence limits: $30.29 delivery and $1.75 retro; one auto-compaction in delivery (07:04Z, 369.5k to 18.4k tokens, 82 s), none in the retro.

### STY-129 Editor API-mode family/category reads, add-a-roadmap wiring, tenant store scoping and full-stack journey

- Type / risk: story, editor features and E2E; visible UI; security-relevant (tenant-scoped held state, permission gating, untrusted API responses).
- PR / assessed head / outcome: [#422](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/422), head `ef320745` (reviewed code `2579ee5d`, then a record-only commit), merged `bf7de7b5` at 09:56Z. 18 before and after screenshots are hosted in the PR body.
- Models: as STY-127.
- Timing: delivery 105.7 (reading and before screenshots 1.0, implementation and full gate 36.1, after screenshots 1.1, round 1 8.4, fixes 14.8, round 2 and final fresh pass 6.3, final-pass fix 12.0, its re-check 2.4, E2E at the reviewed head 22.3 including the stall below, PR 2.0); CI wait 9.3; retro 2.3; item about 118.
- Reviews: 9 tasks: 5 in round 1 at `8f0347ab` (`gpt-6.1-sol`, Opus, Fable, Sonnet and a second Sonnet on the parts the first left unread), re-checks by `gpt-6.1-sol` and Sonnet at `5ba192d3`, a `gpt-6.1-sol` final fresh pass there, and its re-check at `2579ee5d`. Accepted: 1 P1 (an add bound its tenant scope when it settled, not when it started), 2 P2 (an open add form unmounted on losing permission mid-session; a late lost answer re-created a write hold after sign-out or tenant removal, found by the final fresh pass), 1 P3 (the fake API's refusal order), 5 🟡 (3 fixed, 2 recorded as departures) and 💭 polish.
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: one stall, recovered without a human. At 09:21Z the delivery child started the three E2E suites in the background and ended its turn at 09:24Z to wait for them, as `validation.md` then allowed. With no delegated worker pending, its turn end settled the task and stopped the suites at 09:25Z (Sheets at test 286, full-stack not started). It sat idle for 12.7 minutes until the orchestrator's 15-minute fallback wake found it terminal and messaged it at 09:38Z; a 5.1-minute foreground rerun followed. About 17 minutes were lost: the E2E stage took 22.3 minutes where one foreground run takes about 5.
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped).
- Retro: no-op for the item; the stall went to the orchestration retro, below. Raised [DEF-046](../../backlog/_archive/defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md) (Needs triage).
- Evidence limits: $28.93 delivery (Opus $22.73, Fable $4.91, Sonnet $1.29) and $1.38 retro; one auto-compaction in delivery (08:27Z, 370.2k to 21.3k tokens, 85 s), none in the retro.

## Learnings and next evaluation

- What helped: 22 reviewer tasks on the primary PRs found the run's only P1 and every P2 before a PR opened, and all three PRs passed CI on the first push. STY-129's final fresh pass caught a P2 that both round-1 correctness reviewers missed. Each Opus delivery compacted once, at about 370k tokens, and its handoff record carried it through with no rework.
- What caused avoidable cost: the STY-129 stall. It repeats an earlier run, where a child ended its turn mid-E2E ([CHO-036 to CHO-042](2026-11-22-cho-036-042.md)); in [EPC-016](2026-11-18-epc-016.md) delivery children also went idle, for a cause left unrecorded. `validation.md` told an agent to background a long run and yield wherever the runtime wakes it when a background command completes; a delegated child's shell tool can advertise that capability, but the child's turn end can settle its task and stop the command instead.
- Orchestration retro, in this record's PR: `validation.md` drops its turn-yielding background-suite branch; agents now run each gate command in the foreground (splitting multi-command gates to stay within the timeout), backgrounding a suite only for independent work within the same turn and keeping the turn open until it finishes. The outgoing STY-127 and STY-128 orchestrators' retros were no-ops; the run-specific tool-call shapes they noted belong in the run handoff, not a guide.
- Follow-up work: [DEF-045](../../backlog/_archive/defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md), [DEF-046](../../backlog/_archive/defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md); grilling EPC-026's and EPC-027's remaining scope.
- Next comparison: on the next queue with delegated delivery children, whether any child yields on a background suite and how long a child sits idle before a wake finds it; and whether Codex usage becomes visible, so that a run's cost covers every provider.
