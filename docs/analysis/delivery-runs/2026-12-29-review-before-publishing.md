# Delivery run: Review before publishing

Product Leads can now follow **Review changes** from a shared draft, compare it
with the live version, read either version in full and confirm the exact save
they reviewed. With no public version, **Review draft** opens the saved draft
in full. [Option B](../review-before-publishing-ux-analysis.md#settled-design)
keeps navigation links underlined and uses buttons for actions.

- Run key: `2026-12-29-review-before-publishing`
- Captured at (UTC): 2026-12-29 21:30
- Started / stopped (UTC): about 18:10 to 21:28 on 29 December 2026, roughly
  198 minutes from the first assignment to the second merge. This excludes the
  UX investigation, planning and this report.
- Workflow revision: planning after rebasing onto `63b2282e`, first delivery
  based on `d989069c`, second on `b23d7001`.
- Scope and policy: two sequential EPC-027 stories, each assigned to a fresh
  Astra agent with owner approval to merge after checks. The second started
  only after the first merged.
- Outcome: both merged. Each head had 12 passing checks, seven intentional
  skips and no unresolved review threads. No data format or API change.
- Coverage: story records, delivery handoffs, PR review records, CI logs and
  merge commits. Timings include overlapping verification and review. Their
  separate durations, exact CI wait and retrospective time are unknown.

## Items

Both deliveries used Codex GPT-6.3 Astra high. Correctness A and Quality used
Claude Opus 5.6 high, Correctness B used Codex GPT-6.3 Astra high, Bloat used
Gemini Neon high on Antigravity and Security used Claude Fable 5.2 high.
Counts below describe documented review passes. Distinct task counts, complete
severity and decline totals, token use and cost are unknown.

### STY-293 Review and publish a saved draft from the comparison

- Type / risk: story. Publishing must exclude private edits and stop if the
  reviewed publication or permission changes.
- PR / assessed head / outcome: [#905](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/905)
  at `9b2324b1`, merged as `b23d7001`.
- Models: as above. No separate PR fix worker observed.
- Timing: about 95 minutes through handoff at 19:45 and 11 more to merge,
  106 minutes overall.
- Reviews: two rounds in all five lanes, a fresh pass in both correctness
  lanes and Security, then both correctness rechecks. Review exposed how a
  cancelled read could be replaced during confirmation. The guard now requires
  the original read to succeed. Review also caught duplicate heading IDs
  and ambiguous recovery messages.
- Escapes: unknown. The last independent rechecks preceded the final head.
- Rework: the compiler check led to extracting the async request from the
  hook after review. No post-handoff fix push.
- Recovery: Knip's native parser crashed and editor lint exhausted the default
  heap. The agent ran checks separately with temporary WASI bindings and a
  4 GiB heap for lint. At the final head, 134 focused tests, nine browser
  checks and three API journeys passed. The Welsh resize check failed once
  in CI and passed on retry.
- Human interventions: none observed during delivery.
- Bot status at readiness: CodeQL completed on the merged PR head.
- Retro: reviewed with STY-294 in this report. No guidance change proposed.
  Repeated local tooling failures were confined to one host.
- Evidence limits: the last correctness rechecks covered `cb84126a`.
  Subsequent tests, wording, a confirmation dialog handler refactor and the
  compiler fix had local and CI validation. Compaction count unknown.

### STY-294 Start publication review from the shared draft and after saving

- Type / risk: story. The save notice must preserve the exact save. Returning
  to the draft must leave keyboard focus visible, including on narrow screens.
- PR / assessed head / outcome: [#906](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/906)
  at `4ba2aeb9`, merged as `7b47c08c`.
- Models: as above. No separate PR fix worker observed.
- Timing: about 70 minutes from 19:56 to handoff at 21:06 and 22 more
  through CI investigation, rerun and merge, 92 minutes overall.
- Reviews: all five lanes, then both correctness lanes and Quality. A final
  fresh pass in both correctness lanes caught an off-screen History button
  after resizing (P1) and a stale warning (P3). B rechecked the fixes.
  Earlier findings included clipped section names and hidden return focus.
- Escapes: unknown. At the time, the CI failure had no confirmed cause
  or attribution to either story.
- Rework: updated a test that assumed a particular header structure.
  No post-handoff fix push.
- Recovery: the native parser crashed again. Temporary WASI bindings worked.
  At handoff, 324 focused tests, 19 browser checks, 14 API journeys and
  506 docs tests had passed. All three CI attempts at the Welsh resize check
  failed. After 16 local passes, one CI rerun passed on Playwright's first
  retry with the same code and assertions.
- Human interventions: none observed during delivery.
- Bot status at readiness: CodeQL completed on the merged PR head.
- Retro: completed in this report. DEF-088 records both resize sequences
  for triage. At the time, the evidence did not justify a test or runtime change.
- Evidence limits: at least one orchestration context compaction during
  investigation. The local runs cannot establish what happens on a CI runner.

## Learnings and next evaluation

- Checking focus alone missed returns where the focused control sat above the
  viewport. Checking its position after the page changed exposed these failures.
  The [tenant administration run](2026-12-24-tenant-admin-lists.md#learnings-and-next-evaluation)
  also reports keyboard scrolling findings. These examples support checking
  visibility on similar journeys, but do not measure the benefit across all UI work.
- Both local parser crashes were on the same host. That is weak evidence for
  changing repository defaults. The handoff let the second agent reuse the
  workaround. No change to agent guidance proposed.
- Follow-up work: DEF-088 subsequently reproduced the failure and fixed the
  scroll position. The new Welsh copy still needs fluent review before public
  launch under ADR-008.
- Next comparison: on a similar responsive header change, check whether testing
  keyboard return after a layout change before review reduces later focus fixes.
  Keep checking that an unchanged page restores the reader's place.
