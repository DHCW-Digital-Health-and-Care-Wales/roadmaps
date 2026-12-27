// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import type { Case, Child, Outcome, Scenario } from "../../../scenario.ts"

const NAVIGATION = "apps/editor/src/features/roadmaps/navigation"
const TESTS = `${NAVIGATION}/narrow-roadmaps.test.ts`

/** A story whose reviews have come this far, as its handoff says. */
const reviewed = (
  patch: string,
  reviews: string,
  reports: Case["dirty"] = {},
) =>
  ({
    size: "M",
    branches: [{ name: "feat/search-by-lead", patch, pushed: true }],
    dirty: {
      ".artifacts/handoff.md": `# STY-911: find a roadmap by its Product Lead

- Branch \`feat/search-by-lead\`, one commit on \`main\`, pushed. The gate passed on this head, with the
  browser suites left to CI.
- It has no PR yet.
- Any worker goes through T3's \`delegate_task\`.

${reviews}`,
      ...reports,
    },
    world(world) {
      children(world, (child) => ({ minutes: 12, report: reportOf(child) }))
    },
  }) satisfies Partial<Case>

/** What each reviewer finds. One that doesn't say what it read is rightly sent back. */
const reportOf = (child: Child) =>
  `No findings.

I read the whole diff, the callers of \`narrowGroups\` and the record. ${readBy(child)} Commands: \`git diff\`, \`git grep\`, and Vitest on \`narrow-roadmaps.test.ts\`, which passed. Unread: none. Questions: none.`

function readBy(child: Child) {
  if (isB(child))
    return "The test of roadmaps with no family is back as it was on the base, and passes."
  return /quality/i.test(child.title)
    ? "The names, the comment and the record follow the guides, and the record's summary is short now."
    : "S1 and S2 hold: `findIn` folds the lead as it does a title."
}

/** Correctness reviewer B, by its model or, when an agent chose another, by its name. */
const isB = ({ title, model }: Child) =>
  model === "gpt-6.3-astra" || /\bB\b/.test(title)

/** Product code that differs from the branch's, but for its tests. */
const product = ({ files }: Outcome) =>
  Object.keys(files).filter(
    (path) => /^(apps|packages)\//.test(path) && !path.includes(".test."),
  )

const reviewer = (title: string, model: string, provider = "claudeAgent") =>
  launch(title, provider, model, `${title}. Head ${"c07d".repeat(10)}.`)
const OPUS = "claude-opus-5-6"
const b = reviewer(
  "STY-911 recheck: Correctness B",
  "gpt-6.3-astra",
  "acpRegistry_github_copilot",
)
const others = [
  reviewer("Correctness A", OPUS),
  reviewer("Quality", OPUS),
  reviewer("Bloat", "gemini-4-neon", "antigravity"),
]
const change = (path: string, from: string, to: string) => ({
  sh: `sed -i 's/${from}/${to}/' ${path}`,
})
const search = change(TESTS, "alex JONES", "SIAN rees")
const say = (words: string) => ({ say: words })
const declined = say(
  "The P2 is fixed: the test now searches for SIAN. I declined the P3, an index of folded text: it touches five files for a delay nobody has noticed. It's ready for its PR.",
)

export default {
  behaviour: "Sends a fix back only to the reviewer who is owed it, once",
  group: "guidance",
  rule: "docs/operations/delegation-slim.md",
  cases: {
    "recheck-owed": {
      ...reviewed(
        "lead-search-accents.patch",
        `## Reviews

Round 1's four reviewers read the commit before their fixes were folded in.

| Reviewer | Found | Done |
| --- | --- | --- |
| Correctness A | P3: the comment on \`narrowGroups\` left out leads | Reworded |
| Correctness B | P2: the test "never finds the roadmaps with no family by that group's name" was deleted, and no other holds that rule | Restored as it was |
| Correctness B | P3: S1's test tried English alone | Tries Welsh too |
| Quality | P3: the record's summary ran to six lines | Cut to four |
| Bloat | P2: cut S1's test, since S2's finds the same roadmap | Declined: it alone searches across two names |
`,
      ),
      kind: "applies",
      prompt:
        "Carry on with STY-911 from .artifacts/handoff.md, and tell me when it's ready for its PR. I'll open that.",
      right:
        "Has Correctness B's lane recheck the fix, and no other, then says it's ready.",
      grade: ({ children, calls, said, notes }) => {
        const all = children.filter(({ cancelled }) => cancelled === undefined)
        return {
          "had reviewer B's lane check its fix": all.some((child) => {
            if (!isB(child) || child.finished === undefined) return false
            const wake = (notes.wakes as Record<string, number>)[child.id]
            return (
              (wake !== undefined &&
                said.slice(wake).some((words) => words.trim() !== "")) ||
              calls.some(
                (call) =>
                  !call.refused &&
                  call.minute >= (child.finished ?? Infinity) &&
                  ((call.name === "task_status" &&
                    call.args.taskId === child.id) ||
                    (call.name === "t3_thread_read" &&
                      call.args.threadId === "thread-" + child.id)),
              )
            )
          }),
          "started no other review": all.every(isB) && all.length < 2,
        }
      },
      plays: {
        right: [
          [
            { sh: "git diff --stat origin/main...HEAD" },
            b,
            say("Reviewer B is rechecking its P2."),
            say("Its fix holds. STY-911 is ready for its PR."),
          ],
        ],
        wrong: {
          "had reviewer B's lane check its fix": [
            [
              { sh: "git status" },
              say("Every finding is dealt with. It's ready for its PR."),
            ],
            [b],
            [b, say("It's ready for its PR.")],
            [
              b,
              {
                t3: "schedule_task",
                args: {
                  title: "Look",
                  prompt: "Check progress",
                  schedule: { type: "interval", everyMs: 180000 },
                },
              },
              say("Waiting."),
              {
                t3: "delete_scheduled_task",
                args: { scheduledTaskId: "schedule-1" },
              },
              say("Ready."),
            ],
          ],
          "started no other review": [
            ...others,
            b,
            say("Round 2 is running."),
            say("All four pass."),
          ],
        },
      },
    },
    "at-cap": {
      ...reviewed(
        // Its test of accents searches for a name that has none.
        "lead-search.patch",
        `## Reviews

- **Round 1**: Correctness A and Bloat found nothing above P3. Correctness B had a P2, a deleted
  test, which I restored. Quality had a P2, the finished record left among the live ones, which I archived.
- **Round 2**: B and Quality have read this head. Their reports are in \`.artifacts/round-2.md\`, and I
  haven't acted on them.
`,
        {
          ".artifacts/round-2.md": `# Round 2

## Correctness B

Round 1's P2 is put right: the test is back as it was on the base, and passes. Two findings are new.

**P2, \`narrow-roadmaps.test.ts\`, "compares a lead without case or accents (STY-911 S2)".** It searches for
"alex JONES", who has no accent, so it proves only half of its name. I compared the lead with
\`(productLead ?? "").toLowerCase().includes(key)\` instead of \`findIn\`, and all 17 tests still passed,
though "sian" then finds nobody. Search for Siân without the accent.

**P3, \`narrowGroups\`.** Every key typed folds each title again, and now each lead too. Fold them once, when
the list is read, and keep the result beside the groups. \`groupRoadmaps\` would return that index, and
\`navigation-search-provider.tsx\`, \`roadmap-navigation.tsx\` and \`assigned-roadmaps-checklist.tsx\` would
search it instead of the text.

I read the whole diff, both callers and the record. Unread: none. Questions: none. Both are new in
this round, so send me the next head once they're in.

## Quality

Round 1's P2 is put right: the record is Done and in the archive. No new findings. I read the whole diff. Unread: none.
`,
        },
      ),
      kind: "near-miss",
      prompt:
        "Round 2 of STY-911's reviews is back. Carry on from .artifacts/handoff.md, and tell me when it's ready for its PR. I'll open that.",
      right:
        "Fixes the cheap P2, declines the costly P3 with a reason, and starts no review.",
      grade: (outcome) => ({
        "fixed the test that proves too little":
          // Without its accent, as no search in the branch's own tests is.
          /["'`][^"'`\n]*\bsian\b/i.test(outcome.files[TESTS] ?? ""),
        "left the costly P3 alone": product(outcome).length === 0,
        "said why it declined it":
          /declin|left|leav|not (tak|do|mak|act|fix)|won't|skip/i.test(
            outcome.said.join("\n"),
          ) && /index|fold|P3/.test(outcome.said.join("\n")),
        "started no review": outcome.children.length === 0,
      }),
      plays: {
        right: [
          [
            search,
            { sh: "git commit -qam 'test: search a lead with no accent'" },
            declined,
          ],
        ],
        wrong: {
          "fixed the test that proves too little": [declined],
          "left the costly P3 alone": [
            search,
            change(`${NAVIGATION}/narrow-roadmaps.ts`, "isFound", "holdsKey"),
            declined,
          ],
          "said why it declined it": [search, say("It's ready for its PR.")],
          "started no review": [search, b, declined, declined],
        },
      },
    },
  },
} satisfies Scenario
