# Delivery run: Top three chores (CHO-049, CHO-054, CHO-026)

- Run key: `2026-12-01-top-three-chores`
- Captured at (UTC): `2026-12-01T14:53:00Z`
- Started / stopped (UTC): `2026-12-01T12:16:11Z` / `2026-12-01T14:53:00Z` (~157m total wall time across three per-item top-level orchestrator sessions)
- Workflow revision: `80deb5bb4f94106dbf3799ef0682e53c09107497` at start; `a029127197a9eb7faed47af2c3ee1915354b2873` at stop (no mid-run changes to orchestration skills or guides; PR #385 updated `apps/api/AGENTS.md` for `CHO-054`)
- Scope and policy: Queued items `CHO-049`, `CHO-054`, `CHO-026` (all independent). Merge policy: merging authorized for **main delivery PRs only** (updated by owner at `12:30Z` — babysit each primary PR to green and squash-merge before starting the next item; leave per-item retrospective PRs and the final run-summary PR open for owner review without babysitting or auto-merge). Stop policy: stop after all three chores complete. Orchestrator model: Neon (`antigravity` / `gemini-4-neon`, medium effort) across all three per-item top-level sessions; delivery agents: `claudeAgent` / `claude-opus-5-5` (high effort).
- Outcome: **completed** — all three primary PRs merged on first push with 0 fix pushes and 0 post-review escapes (`CHO-049` PR #383, `CHO-054` PR #385, `CHO-026` PR #386); one per-item retrospective PR left open for owner (`CHO-049` PR #384), two per-item retrospectives no-op (`CHO-054`, `CHO-026`); all three orchestration retrospectives no-op.
- Coverage: Sources used: run progress log, delivery and retrospective reports, outgoing orchestrator reports, and GitHub PR/check metadata. Token and cost totals are `unknown` (or partial where native Claude subagent token totals were noted by the delivery agent) because runtime completion notifications and task status did not expose full provider token/cost usage for Antigravity, Claude, or Codex sessions.

## Items

### CHO-049: Every route's wait on the database has a deadline

- Type / risk: Chore | API + Infrastructure + Docs (`EPC-024`); security-relevant (database connection/query timeouts and error handling)
- PR / assessed head / outcome: [PR #383](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/383), assessed head `035a37c8d82517b06f95d7094a157ca314565930`, **merged** (`1c4857052cefbee2509ea38694f7f438844e71f3`)
- Models: delivery `claudeAgent` / `claude-opus-5-5` (high); correctness `claudeAgent` / `claude-opus-5-5` (high) and `codex` / `gpt-6.1-sol` (high); quality `claudeAgent` / `claude-sonnet-5-5` (high); security `claudeAgent` / `claude-fable-5-2` (high); retro `claudeAgent` / `claude-sonnet-5-5` (high)
- Timing: delivery ~39.7m (`12:18Z`–`12:58Z`, including reading 6.6m, implementation 6.8m, verification 12.5m, review R1 4.3m, fixes 3.3m, review R2 + PR open 5.5m); CI wait 8.3m (`12:58Z`–`13:07Z`); retro 25.7m (`13:07Z`–`13:33Z`); total ~78m wall time. Source: progress log and PR timestamps.
- Reviews: 5 distinct reviewer tasks — Round 1 (`c42cd208`): Sol (0), Opus (2 P3), Sonnet (1 🔴, 4 🟡, 4 💭), Fable (0); Round 2 (`5167d83a`): Sonnet re-check (confirmed all 9; 1 new 🟡, 1 💭 fixed post-cap in `b0c65192`). Accepted: 1 🔴, 5 🟡, 2 P3, 4 💭; declined: 1 💭. No final fresh pass (fixes changed no runtime behaviour).
- Escapes: 0 (all 12 CI + CodeQL checks green on first push; no post-review bot or human findings)
- Rework: 0 fix-worker tasks, 0 fix pushes
- Recovery: 0 failures, 0 cancellations, 0 usage limits, 0 head drift, 0 stalls
- Human interventions: 0 recovery interventions (1 policy refinement from owner at `12:30Z` to leave retro PRs open rather than auto-merging them)
- Bot status at readiness: absent (no automated review bots commented)
- Retro: [PR #384](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/384) (`b44e0ff897bd15fa246a0c429bb36f153028cc3c`), **open** (left for owner per policy; adds pytest timeout hardening and raises `CHO-065` as `Needs grilling` for teardown hangs after failed setup/body)
- Evidence limits: Token/cost totals `unknown`; no compaction incidents observed.

### CHO-054: Align the API guide's refusal rule with ADR-020's 422 `loc` rule

- Type / risk: Chore / Docs | API + Docs (standalone); security-relevant (documents untrusted-input refusal rule)
- PR / assessed head / outcome: [PR #385](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/385), assessed head `527e2b74cfac62ca0ed7ddd56413abf620a73006` (reviewed head `a4d47a6e` + P3/pointer fixes `cf776352` + record-only `Delivered` commit), **merged** (`e7405e021b9c5e860e513dbb220abccbd7b33dfa`)
- Models: delivery `claudeAgent` / `claude-opus-5-5` (high); correctness `claudeAgent` / `claude-opus-5-5` (high) and `codex` / `gpt-6.1-sol` (high); security `claudeAgent` / `claude-fable-5-2` (high); quality lane skipped (docs-only PR); retro `claudeAgent` / `claude-sonnet-5-5` (high)
- Timing: delivery ~8.3m (`13:37Z`–`13:45Z`, including reading + implementation 1.3m, verification 0.9m, review R1 2.3m, fixes 0.8m, PR open 1.5m); CI wait 3.4m (`13:46Z`–`13:49Z`); retro 2.2m (`13:50Z`–`13:52Z`); total ~17.5m wall time. Source: progress log and PR timestamps.
- Reviews: 3 distinct reviewer tasks — Round 1 (`a4d47a6e`): Sol (0), Opus (3 P3), Fable (0 + 1 pointer note). Accepted: 3 P3 + 1 pointer note (fixed in `cf776352`); declined: 0. No Round 2 re-check or final fresh pass (P3/note only, docs-only PR).
- Escapes: 0 (all 8 CI + CodeQL checks green on first push; 8 skipped by change classifier)
- Rework: 0 fix-worker tasks, 0 fix pushes
- Recovery: 0 failures, 0 cancellations, 0 usage limits, 0 head drift, 0 stalls
- Human interventions: 0
- Bot status at readiness: absent (no automated review bots commented)
- Retro: **no-op** (no diff, no PR; clean 17.5m delivery with no repeatable friction)
- Evidence limits: Token/cost totals `unknown`; no compaction incidents observed.

### CHO-026: A dialog's scrolling header can be scrolled from the keyboard

- Type / risk: Chore | Features/UI + E2E (standalone; `ADR-010`; UI change requiring before/after screenshots; not security-relevant — UI focus behaviour only)
- PR / assessed head / outcome: [PR #386](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/386), assessed head `dab43a9a150f6cf22d4bef44eae849660e78a46b` (reviewed head `218112fb` + 2 Round-2 💭 nit fixes `3b7aca49` + record-only `Delivered` commit), **merged** (`a029127197a9eb7faed47af2c3ee1915354b2873`)
- Models: delivery `claudeAgent` / `claude-opus-5-5` (high); correctness `claudeAgent` / `claude-opus-5-5` (high) and `codex` / `gpt-6.1-sol` (high); quality `claudeAgent` / `claude-sonnet-5-5` (high); security lane skipped (not security-relevant); retro `claudeAgent` / `claude-opus-5-5` (high)
- Timing: delivery ~44.1m (`13:54Z`–`14:38Z`, including reading 3.7m, implementation + before captures 12.2m, verification #1 + R1 reviews overlapping ~6m, review fixes 1.8m, R2 re-checks + Sol final fresh pass 1.5m, stall + recovery 2.7m, nit fixes 0.4m, foreground full gate 10.5m, after captures + PR 2.5m); CI wait 9.6m (`14:40Z`–`14:49Z`); retro 1.2m (`14:50Z`–`14:51Z`); total ~57m wall time. Source: progress log and PR timestamps.
- Reviews: 7 distinct reviewer tasks — Round 1 (`b5c5a37d`): Sol (1 P2 inset-toggle loop), Opus (same 1 P2 + hairline handoff), Sonnet (2 🟡 including same toggle loop, 4 💭); Round 2 (`218112fb`): Sol re-check (0), Opus re-check (0), Sonnet re-check (confirmed all 7, 2 new 💭 fixed in `3b7aca49`), Sol final fresh pass (0). Accepted: 1 P2 (flagged by all three lanes), 1 additional 🟡, 6 💭; declined: 0 (hairline inset accepted and recorded in Decisions).
- Escapes: 0 (all 11 CI + CodeQL checks green on first push; 5 skipped by change classifier)
- Rework: 0 fix-worker tasks, 0 fix pushes
- Recovery: 1 observed stall (~2.7m, `14:22:22Z`–`14:25:05Z`) — the delivery child ended its turn while `CHO-026-gate.sh` was running in the background, which sent `SIGTERM` to `pnpm editor:test` and left the child terminal without hand-back. Caught automatically by the orchestrator's 15-minute fallback wake at `14:24Z` and recovered by messaging the child to run the gate in the foreground and complete hand-back. 0 failed/cancelled workers, 0 usage limits, 0 head drift.
- Human interventions: 0
- Bot status at readiness: absent (no automated review bots commented)
- Retro: **no-op** (no diff, no PR; stall was a runtime background-wait slip already noted in the `EPC-016` run summary and handled cleanly by the fallback wake)
- Evidence limits: Partial token totals reported only for native Claude reviewer subagents (Opus R1 67.9k, Sonnet R1 62.7k, Opus R2 53.7k, Sonnet R2 34.5k); parent delivery, Codex Sol, retro, and Antigravity orchestrator token/cost totals `unknown`. No compaction incidents observed.

## Learnings and next evaluation

- What helped or caused avoidable cost:
  - **15-minute fallback wake paid for itself**: on `CHO-026`, when the delivery child ended its turn during a background verification gate (causing `SIGTERM` on `editor:test`), the fallback wake detected the terminal-without-handoff state within ~2.3m and resumed the child automatically with zero human intervention.
  - **Concurrent multi-lane reviews caught a real UI oscillation bug**: all three Round-1 lanes on `CHO-026` (Sol, Opus, Sonnet) independently caught the 3px inset causing a 1–6px overflow toggle loop near the `40dvh` threshold, leading to a cleaner `calc(40dvh - 3px)` fix and a regression test that failed on the broken build.
  - **Zero CI fix pushes across all three items**: running the full local validation gate on the reviewed head produced 3/3 first-push green CI runs (#383, #385, #386) with 0 post-review escapes.
  - **Per-item top-level session handoffs on Neon (`gemini-4-neon`, medium)** kept every orchestrator session compact with zero compaction incidents.
- Follow-up work:
  - [PR #384](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/384) (open for owner review) proposes `CHO-065` (`Needs grilling`) for pytest teardown hangs after failed test setup/body.
- Next comparison:
  - Track how often delivery children on Claude Code end a turn while a background shell gate is still running (seen on `CHO-026` and previously on `EPC-016`); if it recurs across future runs, compare foreground-only gate instructions vs. runtime background-wait compliance.
