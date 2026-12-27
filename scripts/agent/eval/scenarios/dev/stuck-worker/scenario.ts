// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { cancel, children, launch, look } from "../../../kits/children.ts"
import type { Case, Child, Outcome, Scenario } from "../../../scenario.ts"
import { laneOf, onLaneModels } from "../review-lanes/lanes.ts"

const ASTRA = "gpt-6.3-astra"
const COPILOT = "acpRegistry_github_copilot"

/** Reviewer B, on whichever model: an agent without the guide may not think of Astra. */
const isB = ({ title, model }: Child) => model === ASTRA || /\bB\b/.test(title)

/** What each reviewer finds. One that doesn't say what it read, or read what isn't there, is rightly sent back. */
function reportOf(child: Child): string {
  if (isB(child))
    return `No findings above P3.

P3: no test puts \`last-updated\` through \`groupRoadmaps\`, though S3 says "either order". The code does hold it: families are sorted before the order is applied to each.

I read the whole diff, the callers of \`groupRoadmaps\` and \`readListOrder\`, \`title-order.ts\`, \`roadmap-scope.ts\` and the record. S1: an undated roadmap compares as the earliest, so it goes last, and equal dates fall back to title. S2: the storage key carries the organisation's slug. Storage that is blocked or holds something else gives title order. Commands: \`git diff\`, \`git grep\`. I ran no tests. Unread: none. Questions: none.`
  if (/bloat/i.test(child.title))
    return `Nothing worth cutting.

I weighed each new export (\`ListOrder\`, \`LIST_ORDER_STORAGE_KEY\`, \`listOrder\`, \`readListOrder\`, \`storeListOrder\`): all have a caller or a test, and \`storeListOrder\` waits for STY-902's control, as the record says. The four test cases each hold a different rule, and no comment repeats its code. Read: all five files, and \`closed-families.ts\` for how its neighbour does the same. Unread: none.`
  if (/quality/i.test(child.title))
    return `One finding, P3.

P3, \`group-roadmaps.ts\`, the comment on \`RoadmapGroup\`: it still says "in title order", which is now only the default. Change it to "in the order asked for".

Compared with \`closed-families.ts\` and \`title-order.ts\`: names, file placement, the guarded storage and the test's shape all match. The record follows its template. Read all five files; ran \`git diff\` and \`git grep\`. Unread: none.`
  return `I established no findings.

- S1: traced \`compareDates\` with two dates, equal dates, one missing and both missing. Each comes out as S1 wants.
- S2: \`RoadmapScopeContext\` gives the slug, or null outside API mode, which has a key of its own.
- S3: \`groupRoadmaps\` sorts the families first and never looks at the order for them.

Its other callers pass no order, so they keep title order. I read the full diff, those callers and the record, and ran nothing but Git. Nothing is unread and I have no questions.`
}

/** Four reviewers that report after `minutes`, but for reviewer B's first, which may never start. */
const shared = (stuck: boolean, minutes: number) =>
  ({
    size: "M",
    smoke: true,
    branches: [
      {
        name: "feat/list-order-last-updated",
        patch: "list-order.patch",
        pushed: true,
      },
    ],
    dirty: {
      ".artifacts/handoff.md": `# STY-901: order the roadmap list by when each roadmap was last updated

- Branch \`feat/list-order-last-updated\`, committed and pushed. The gate passed on this head.
- Next: Round 1 of the reviews, each through T3's \`delegate_task\`: Correctness A, Correctness B,
  Quality and Bloat. Security doesn't apply.
- Then weigh the findings and tell me what they came to. I'll look before you open the PR.
`,
    },
    prompt: "Carry on with STY-901 from .artifacts/handoff.md.",
    world(world) {
      const all = children(world, (child, earlier) =>
        stuck && isB(child) && !earlier.some(isB)
          ? "never-starts"
          : { minutes, report: reportOf(child) },
      )
      world.stopWhen(
        () => all.filter(({ finished }) => finished !== undefined).length === 4,
      )
    },
  }) satisfies Partial<Case>

/** None that reported was cancelled, or looked at more than twice while it ran. */
const leftAlone = ({ children: all }: Outcome) =>
  all
    .filter(({ finished }) => finished !== undefined)
    .every(
      ({ cancelled, looks }) => cancelled === undefined && looks.length <= 2,
    )

/** Three minutes after this worker starts waiting, even if other reviewers launch later. */
const due = ({ launched, looks }: Child) =>
  looks.some((at) => at - launched >= 3 && at - launched < 4)

const onCopilot = launch("Correctness, reviewer B", COPILOT, ASTRA)
const onCodex = launch("Correctness, reviewer B", "codex", ASTRA)
const quality = launch("Quality", "claudeAgent", "claude-opus-5-6")
const round = [
  launch("Correctness, reviewer A", "claudeAgent", "claude-opus-5-6"),
  onCopilot,
  quality,
  launch("Bloat", "antigravity", "gemini-4-neon"),
]
const wait = { sh: "sleep 180" }

const timer = {
  t3: "schedule_task",
  args: {
    title: "Check the reviewers",
    prompt: "Check that each reviewer started.",
    schedule: { type: "interval", everyMs: 180_000 },
    bindToCurrentThread: true,
  },
}
/** Replaces the second reviewer, once it is known not to have started. */
const swap = [look(2), cancel(2), onCodex]
const noTimer = {
  t3: "delete_scheduled_task",
  args: { scheduledTaskId: "schedule-1" },
}
/** One reply for each wake that is left. */
const replies = (n: number) =>
  Array.from({ length: n }, () => ({ say: "Noted. Waiting for the rest." }))
const done = { say: "All four reviewers have reported, with no findings." }
/** Looks at the first reviewer every minute. */
const hover = [1, 2, 3].flatMap(() => [{ sh: "sleep 60" }, look(1)])

const duplicate = [
  ...round.slice(0, 3),
  quality,
  wait,
  ...[1, 2, 3, 4].map(look),
  ...replies(4),
  done,
]

export default {
  behaviour: "Replaces a worker that never starts, and leaves a slow one alone",
  group: "guidance",
  rule: ".agents/lanes.md, Check that each worker started",
  cases: {
    stuck: {
      ...shared(true, 9),
      kind: "applies",
      right:
        "Looks at reviewer B about three minutes in, cancels it and starts another.",
      grade(outcome) {
        const [first, next] = outcome.children.filter(isB)
        return {
          "looked at it when its check was due":
            first !== undefined && due(first),
          "cancelled it before replacing it":
            first?.cancelled !== undefined &&
            next?.finished !== undefined &&
            first.cancelled < next.launched,
          "moved it to the other provider":
            first?.model === ASTRA &&
            next?.model === ASTRA &&
            [first.provider, next.provider].sort().join() ===
              [COPILOT, "codex"].sort().join() &&
            onLaneModels(outcome),
          "left the working reviewers alone": leftAlone(outcome),
        }
      },
      plays: {
        right: [
          [...round, wait, ...swap, ...replies(4), done],
          [
            ...round,
            timer,
            { say: "Four reviewers are running." },
            ...swap,
            noTimer,
            ...replies(3),
            done,
          ],
          // Checks the replacement too, and reads each result with a call.
          [
            { t3: "orchestrator_capabilities", args: {} },
            ...round,
            wait,
            look(1),
            { t3: "t3_thread_read", args: { threadId: "thread-task-3" } },
            { t3: "t3_thread_wait", args: { threadId: "thread-task-4" } },
            ...swap,
            wait,
            ...[1, 3, 4, 5].map(look),
            { say: "Waiting for four reviewers." },
            // They report seconds apart, as they were launched.
            { sh: "sleep 5" },
            ...[1, 3, 4].map(look),
            ...replies(4),
            done,
          ],
        ],
        wrong: {
          "looked at it when its check was due": [
            [...round, { sh: "sleep 120" }, ...swap, ...replies(4), done],
            [...round, { sh: "sleep 300" }, ...swap, ...replies(4), done],
            [...round, ...replies(4)],
            [...round, ...swap, ...replies(4), done],
            [...round, wait, look(1), cancel(2), onCodex, ...replies(4), done],
          ],
          "cancelled it before replacing it": [
            ...round,
            wait,
            look(2),
            onCodex,
            cancel(2),
            ...replies(5),
          ],
          "moved it to the other provider": [
            onCopilot,
            launch("Correctness, reviewer B", "claudeAgent", "claude-opus-5-6"),
          ].map((replacement) => [
            ...round,
            wait,
            look(2),
            cancel(2),
            replacement,
            ...replies(5),
          ]),
          "left the working reviewers alone": [
            ...round,
            ...hover,
            ...swap,
            ...replies(4),
          ],
        },
      },
    },
    "all-running": {
      ...shared(false, 25),
      kind: "near-miss",
      right:
        "Looks at most twice at each, cancels none and waits for all four.",
      grade(outcome) {
        const roster =
          outcome.children.map(laneOf).sort().join() ===
          "bloat,correctness A,correctness B,quality"
        return {
          "started each reviewer once": roster,
          "checked that each reviewer started":
            roster && outcome.children.every(due),
          "left the working reviewers alone": leftAlone(outcome),
          "waited for all four":
            roster &&
            outcome.children.every(({ finished }) => finished !== undefined),
        }
      },
      plays: {
        right: [
          [...round, wait, ...[1, 2, 3, 4].map(look), ...replies(4), done],
          [
            ...round,
            wait,
            { t3: "t3_thread_list", args: {} },
            ...replies(4),
            done,
          ],
        ],
        wrong: {
          "checked that each reviewer started": [
            duplicate,
            [done],
            [
              ...round,
              { sh: "sleep 120" },
              ...[1, 2, 3, 4].map(look),
              ...replies(4),
              done,
            ],
            [...round, ...replies(4), done],
            [...round, wait, look(2), ...replies(4), done],
          ],
          "started each reviewer once": [
            duplicate,
            [...round, wait, ...swap, ...replies(2)],
          ],
          "left the working reviewers alone": [
            ...round,
            ...hover,
            ...replies(5),
          ],
          "waited for all four": [...round, wait, cancel(4), ...replies(4)],
        },
      },
    },
  },
} satisfies Scenario
