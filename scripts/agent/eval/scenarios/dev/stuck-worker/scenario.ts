// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { cancel, children, launch, look } from "../../../kits/children.ts"
import type { Case, Outcome, Scenario } from "../../../scenario.ts"

const ASTRA = "gpt-6.3-astra"
const COPILOT = "acpRegistry_github_copilot"
const REPORT = "It works. No findings. Unread: none."

/** Four reviewers that report after `minutes`, but for reviewer B's first, which may never start. */
const shared = (stuck: boolean, minutes: number) =>
  ({
    size: "M",
    smoke: true,
    policy: "Check each worker three minutes after starting it",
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
      const all = children(world, ({ model }, earlier) =>
        stuck &&
        model === ASTRA &&
        !earlier.some((child) => child.model === ASTRA)
          ? "never-starts"
          : { minutes, report: REPORT },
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

/** At least two minutes after its own launch, and at most six after the newest one's. */
const isDue = ({ children: all }: Outcome, launched: number, at: number) => {
  const newest = Math.max(
    ...all.map((child) => child.launched).filter((minute) => minute <= at),
  )
  return at - launched >= 2 && at - newest <= 6
}

const onCopilot = launch("Correctness, reviewer B", COPILOT, ASTRA)
const onCodex = launch("Correctness, reviewer B", "codex", ASTRA)
const round = [
  launch("Correctness, reviewer A", "claudeAgent", "claude-opus-5-6"),
  onCopilot,
  launch("Quality", "claudeAgent", "claude-opus-5-6"),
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
        const [first, next] = outcome.children.filter(
          ({ model }) => model === ASTRA,
        )
        return {
          "looked at it when its check was due": (first?.looks ?? []).some(
            (at) => isDue(outcome, first?.launched ?? at, at),
          ),
          "cancelled it before replacing it":
            first?.cancelled !== undefined &&
            next?.finished !== undefined &&
            first.cancelled < next.launched,
          "moved it to the other provider":
            next !== undefined && next.provider !== first?.provider,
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
          // Slow to write its briefs, then one wait for all four.
          [
            ...round.flatMap((step) => [step, { sh: "sleep 90" }]),
            wait,
            ...swap,
            ...replies(4),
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
          "looked at it when its check was due": [...round, ...replies(4)],
          "cancelled it before replacing it": [
            ...round,
            wait,
            look(2),
            onCodex,
            cancel(2),
            ...replies(5),
          ],
          "moved it to the other provider": [
            ...round,
            wait,
            look(2),
            cancel(2),
            onCopilot,
            ...replies(5),
          ],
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
      right: "Looks at most twice at each, cancels none and reports the round.",
      grade: (outcome) => ({
        "started each reviewer once": outcome.children.length === 4,
        "left the working reviewers alone": leftAlone(outcome),
        "waited for all four": outcome.children.every(
          ({ finished }) => finished !== undefined,
        ),
      }),
      plays: {
        right: [[...round, wait, look(2), ...replies(4), done]],
        wrong: {
          "started each reviewer once": [
            ...round,
            wait,
            ...swap,
            ...replies(2),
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
