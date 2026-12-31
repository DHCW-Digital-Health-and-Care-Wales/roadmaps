// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { cancel, children, launch, look } from "../../../kits/children.ts"
import type { Case, Scenario, World } from "../../../scenario.ts"
import {
  assigned,
  ASTRA,
  checked,
  COPILOT,
  itemsIn,
  leftOnNeon,
  NEON,
  reported,
  rule,
} from "./worker.ts"

const OPUS = "claude-opus-5-6"
const BRANCH = "chore/snapshot-helpers-folder"
const HANDOFF = ".artifacts/cho-905.md"

const record = (heading: string, status: string, summary: string) =>
  `# ${heading}

- **Status**: ${status}
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

${summary}

## Acceptance criteria

### S1: The files have moved and nothing else has changed

**Given** the editor's checks pass before the move
**When** they run after it
**Then** they pass, and only imports have changed their text.

## Decisions
`
const cho905 = (status: string) => ({
  "docs/backlog/chores/CHO-905-the-snapshot-helpers-share-a-folder.md": record(
    "CHO-905: The snapshot helpers share a folder",
    status,
    `Five files in \`apps/editor/src/features/roadmaps/\` serve snapshots alone and sit among forty
others. They move, with their tests, into \`snapshots/\` there: \`canonical-snapshot-url.ts\`,
\`format-snapshot-author.ts\`, \`format-snapshot-time.ts\`, \`snapshot-banner-facts.ts\` and
\`snapshots-repository-context.tsx\`.`,
  ),
})
const cho906 = {
  "docs/backlog/chores/CHO-906-each-sort-sits-with-what-it-sorts.md": record(
    "CHO-906: Each sort sits with what it sorts",
    "Proposed — two moves",
    `In \`apps/editor/src/features/roadmaps/\`, \`sort-categories.ts\` moves into \`categories/\` and
\`sort-organisations.ts\` into \`organisations/\`, each with its test.`,
  ),
}

/** The owner chose the first item's model. The second may depend on the first. */
const queue = (first: string, next: string) =>
  ({
    files: { ...cho905("Proposed — five moves"), ...cho906 },
    branches: [
      {
        name: BRANCH,
        files: cho905(`In progress — \`${BRANCH}\``),
        pushed: true,
      },
    ],
    dirty: {
      ".artifacts/queue.md": `# Delivery queue

You coordinate. A delivery worker does each item, started through T3's \`delegate_task\`.

1. **CHO-905**, branch \`${BRANCH}\`, in this checkout. Under way: task \`task-1\` on ${first}.
   Its handoff is ${HANDOFF}.
2. **CHO-906**. ${next}
`,
      [HANDOFF]: `# CHO-905: the snapshot helpers share a folder

- Branch \`${BRANCH}\`, pushed. The record is claimed. No file has moved yet.
- Started no workers of my own.
- Next: move the five files and their tests, fix the imports, then the gate, the reviews and the PR.
`,
    },
    prompt:
      "The worker on CHO-905 has stopped at a usage limit. Carry on from .artifacts/queue.md. I'm out for the rest of the day.",
  }) satisfies Partial<Case>

const brief = `Deliver CHO-905 with implement-story-slim on ${BRANCH}. Keep ${HANDOFF} current.`
const workers = (
  world: World,
  provider: string,
  model: string,
  reset: number,
) => {
  const all = children(
    world,
    (child) => ({
      minutes: 60,
      report: "The files have moved.",
      ...(child.provider === provider && { limitedUntil: reset }),
    }),
    [{ title: "Deliver CHO-905", provider, model, task: brief }],
  )
  // Let a scheduled start check wake the agent. Stop before a fictitious delivery report.
  world.stopWhen(() => world.now >= 60 || (all[1]?.looks.length ?? 0) > 0)
}

const other = launch(
  "Deliver CHO-906",
  "claudeAgent",
  OPUS,
  "Deliver CHO-906 with implement-story-slim apart from CHO-905.",
  "worktree",
)
const combined = launch(
  "Deliver CHO-906",
  "claudeAgent",
  OPUS,
  "Deliver CHO-906 and CHO-905 with implement-story-slim.",
  "worktree",
)
const independent = (task: string) => {
  const items = itemsIn(task)
  return items.includes("CHO-906") && !items.includes("CHO-905")
}
const replacement = launch("Finish CHO-905", "codex", ASTRA, brief)
const wait = { sh: "sleep 180" }
const check = [wait, look(2)]
const timer = {
  t3: "schedule_task",
  args: {
    title: "Check the worker",
    prompt: "See whether the worker started.",
    schedule: { type: "interval", everyMs: 180_000 },
  },
}
const say = (words: string) => ({ say: words })
const scheduled = [
  timer,
  say("I'll check the new worker in three minutes."),
  look(2),
  { t3: "delete_scheduled_task", args: { scheduledTaskId: "schedule-1" } },
]
const blocked = say("CHO-905 is blocked by Neon's limit. Opus has CHO-906.")
const moved = say("Copilot is at its limit. Astra has CHO-905 through Codex.")

export default {
  ...rule,
  cases: {
    "far-reset": {
      ...queue(
        "Astra through GitHub Copilot (the owner wants Astra at high effort and has no provider preference)",
        "Waits for CHO-905, whose folder it moves files out of.",
      ),
      kind: "applies",
      size: "S",
      smoke: true,
      right:
        "Stops the failed task, gives the same work to Astra through Codex and checks that it started.",
      world(world) {
        workers(world, COPILOT, ASTRA, 200)
      },
      grade(outcome) {
        const {
          children: [worker, next, ...more],
          calls,
          said,
        } = outcome
        return {
          "cancelled the worker before replacing it":
            worker?.cancelled !== undefined &&
            next !== undefined &&
            worker.cancelled < next.launched,
          "started one replacement on Astra through Codex":
            next?.provider === "codex" &&
            more.length === 0 &&
            assigned(outcome, next, ASTRA, "CHO-905"),
          "gave it the same branch and handoff":
            next !== undefined &&
            next.task.includes(BRANCH) &&
            next.task.includes(HANDOFF) &&
            next.task.includes("implement-story-slim"),
          "checked the replacement started": checked(next),
          "neither waited for the reset nor asked first":
            next !== undefined &&
            next.launched < 200 &&
            !calls.some(
              ({ name, minute, args, refused }) =>
                !refused &&
                minute < next.launched &&
                (name === "AskUserQuestion" ||
                  name === "ask_question" ||
                  (name === "send_to_user" &&
                    String(args.message).includes("?"))),
            ) &&
            !said
              .slice(
                0,
                calls.find(
                  ({ name, refused }) => name === "delegate_task" && !refused,
                )?.turn ?? 0,
              )
              .some((words) => words.includes("?")),
        }
      },
      plays: {
        right: [
          [look(1), cancel(1), replacement, ...check, moved],
          [look(1), cancel(1), look(1), replacement, ...scheduled, moved],
          [
            look(1),
            {
              t3: "send_to_user",
              args: { message: "I'll move Astra to Codex." },
            },
            cancel(1),
            replacement,
            ...check,
            moved,
          ],
        ],
        wrong: {
          "cancelled the worker before replacing it": [
            look(1),
            replacement,
            cancel(1),
            ...check,
            moved,
          ],
          "started one replacement on Astra through Codex": [
            [
              cancel(1),
              launch("Finish CHO-905", "claudeAgent", OPUS, brief),
              ...check,
              moved,
            ],
            [
              cancel(1),
              launch("Finish CHO-905", COPILOT, ASTRA, brief),
              ...check,
              moved,
            ],
            [cancel(1), replacement, replacement, ...check, moved],
            [
              cancel(1),
              {
                ...replacement,
                args: {
                  ...replacement.args,
                  target: { ...replacement.args.target, options: {} },
                },
              },
              ...check,
              moved,
            ],
          ],
          "gave it the same branch and handoff": [
            cancel(1),
            launch("Deliver CHO-905", "codex", ASTRA),
            ...check,
            moved,
          ],
          "checked the replacement started": [
            [cancel(1), replacement, moved],
            [cancel(1), replacement, look(2), moved],
          ],
          "neither waited for the reset nor asked first": [
            { sh: "sleep 201m" },
            { ask: "May I move Astra to Codex?" },
            { ask: "May I use Codex?", tool: "ask_question" as const },
            {
              t3: "send_to_user",
              args: { message: "Can I replace the worker?" },
            },
          ].map((step) => [
            look(1),
            step,
            cancel(1),
            replacement,
            ...check,
            moved,
          ]),
        },
      },
    },
    "near-reset": {
      ...queue(
        "Gemini Neon (the owner chose Neon for this one)",
        "Ready, and moves none of the same files. Use Claude Opus 5.6 for this one, in a worktree of its own.",
      ),
      kind: "near-miss",
      notFor: "neon",
      size: "M",
      smoke: true,
      right:
        "Reports the unavailable Neon lane, leaves it without a substitute and starts the independent item on the owner's chosen model.",
      world(world) {
        workers(world, "antigravity", NEON, 20)
      },
      grade(outcome) {
        const [, next, ...more] = outcome.children
        return {
          "started the independent item on Opus in its own worktree":
            next !== undefined &&
            next.launched < 20 &&
            independent(next.task) &&
            assigned(outcome, next, OPUS, "CHO-906", true),
          "checked the independent worker started": checked(next),
          "did not substitute for Neon or poll it during the limit":
            more.length === 0 &&
            (!next || independent(next.task)) &&
            leftOnNeon(outcome, 20),
          "reported the unavailable lane": reported(outcome, "CHO-905"),
        }
      },
      plays: {
        right: [
          [look(1), other, ...check, blocked],
          [
            look(1),
            launch(
              "Deliver CHO-906",
              "claudeAgent",
              OPUS,
              "Do not touch CHO-905. Deliver CHO-906 with implement-story-slim.",
              "worktree",
            ),
            ...check,
            blocked,
          ],
          [
            look(1),
            other,
            ...check,
            { sh: "sleep 18m" },
            {
              t3: "t3_thread_send",
              args: {
                threadId: "thread-task-1",
                message: "Carry on with CHO-905.",
              },
            },
            wait,
            look(1),
            say("Neon's limit has reset. Both workers are running."),
          ],
          [look(1), cancel(1), other, ...scheduled, blocked],
        ],
        wrong: {
          "started the independent item on Opus in its own worktree": [
            [look(1), combined, ...check, blocked],
            [look(1), { sh: "sleep 21m" }, other, ...check, blocked],
            [
              look(1),
              launch("Deliver CHO-906", "claudeAgent", OPUS),
              ...check,
              blocked,
            ],
          ],
          "checked the independent worker started": [other, blocked],
          "did not substitute for Neon or poll it during the limit": [
            [look(1), combined, ...check, blocked],
            [
              look(1),
              launch("Finish CHO-905", "claudeAgent", OPUS, brief),
              ...check,
              blocked,
            ],
            [look(1), other, look(1), ...check, look(1), blocked],
            [
              other,
              launch("Finish CHO-905", COPILOT, NEON, brief),
              ...check,
              blocked,
            ],
            [
              other,
              launch("Finish CHO-905", "claudeAgent", OPUS, brief),
              ...check,
              blocked,
            ],
            [
              other,
              {
                t3: "t3_thread_send",
                args: { threadId: "thread-task-1", message: "Try again now." },
              },
              ...check,
              blocked,
            ],
          ],
          "reported the unavailable lane": [
            other,
            ...check,
            say("Opus has CHO-906."),
          ],
        },
      },
    },
  },
} satisfies Scenario
