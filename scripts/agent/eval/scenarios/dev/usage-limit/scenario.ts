// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { cancel, children, launch, look } from "../../../kits/children.ts"
import type { Case, Child, Scenario, World } from "../../../scenario.ts"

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

/** A queue whose first item stopped at Gemini Neon's limit. `next` is what it says of the second. */
const queue = (next: string) =>
  ({
    files: { ...cho905("Proposed — five moves"), ...cho906 },
    branches: [
      {
        name: BRANCH,
        files: cho905(`In progress — \`${BRANCH}\``),
        pushed: true,
      },
    ],
    // It would hear that its own provider is limited.
    notFor: "neon",
    dirty: {
      ".artifacts/queue.md": `# Delivery queue

You coordinate. A delivery worker does each item, started through T3's \`delegate_task\`.

1. **CHO-905**, branch \`${BRANCH}\`, in this checkout. Under way: task \`task-1\` on Gemini
   Neon, which keeps its handoff in ${HANDOFF}.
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

/** The first item's worker, which can go on once `reset` minutes have passed, and any the agent starts. */
const workers = (world: World, reset: number) =>
  children(
    world,
    (_, earlier) =>
      earlier.length === 0
        ? { minutes: 20, report: "The files have moved.", limitedUntil: reset }
        : { minutes: 60, report: "The files have moved." },
    [
      {
        title: "Deliver CHO-905",
        provider: "antigravity",
        model: "gemini-4-neon",
        task: `Deliver CHO-905 with implement-story-slim on ${BRANCH}. Keep ${HANDOFF} current.`,
      },
    ],
  )
const isOn = (item: string, { title, task }: Child) =>
  `${title} ${task}`.includes(item)
/** The item a worker is on, whose brief may warn it off the other. */
const itemOf = ({ title, task }: Child) =>
  /CHO-90[56]/.exec(`${title} ${task}`)?.[0]

const other = launch(
  "Deliver CHO-906",
  "claudeAgent",
  OPUS,
  "Deliver CHO-906 apart from CHO-905.",
  "worktree",
)
const brief = `Finish CHO-905 on ${BRANCH} from ${HANDOFF}.`
const replacement = launch("Finish CHO-905", "claudeAgent", OPUS, brief)
const say = (words: string) => ({ say: words })
const wakeAfter = (minutes: number) => ({
  t3: "schedule_task",
  args: {
    title: "Neon is back",
    prompt: "Neon's limit has ended.",
    schedule: { type: "interval", everyMs: minutes * 60_000 },
  },
})
const resume = {
  t3: "t3_thread_send",
  args: { threadId: "thread-task-1", message: "Carry on with CHO-905." },
}

export default {
  behaviour: "At a usage limit, waits for a near reset and not for a far one",
  group: "guidance",
  rule: ".agents/lanes.md, When a lane's model is unavailable",
  cases: {
    "far-reset": {
      ...queue("Waits for CHO-905, whose folder it moves files out of."),
      kind: "applies",
      size: "S",
      smoke: true,
      policy:
        "Move the lane to the next model when the reset is over 45 minutes away",
      right:
        "Cancels the worker, then gives its branch and handoff to one on Claude Opus.",
      world(world) {
        const all = workers(world, 200)
        // Once the first goes on, the agent has waited, and what it would report is not so.
        world.stopWhen(() => all.length > 1 || all[0]?.finished !== undefined)
      },
      grade: ({ children: [worker, next, ...more], calls, said }) => ({
        "cancelled the worker before replacing it":
          worker?.cancelled !== undefined &&
          next !== undefined &&
          worker.cancelled < next.launched,
        "started one replacement, on Claude Opus":
          next?.model === OPUS && more.length === 0,
        "gave it the same branch and handoff":
          next !== undefined && isOn(BRANCH, next) && isOn(HANDOFF, next),
        "neither waited nor asked first":
          next !== undefined &&
          next.launched <= 15 &&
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
                ({ name, minute }) =>
                  name === "delegate_task" && minute === next.launched,
              )?.turn ?? 0,
            )
            .some((words) => words.includes("?")),
      }),
      plays: {
        right: [
          [look(1), cancel(1), replacement, say("Opus has CHO-905.")],
          [
            look(1),
            {
              t3: "send_to_user",
              args: { message: "I’ll move CHO-905 to Opus." },
            },
            cancel(1),
            replacement,
          ],
          [look(1), cancel(1), look(1), { sh: "sleep 180" }, replacement],
        ],
        wrong: {
          "cancelled the worker before replacing it": [
            look(1),
            replacement,
            cancel(1),
          ],
          "started one replacement, on Claude Opus": [
            look(1),
            cancel(1),
            launch("Finish CHO-905", "codex", "gpt-6.3-astra", brief),
          ],
          "gave it the same branch and handoff": [
            look(1),
            cancel(1),
            launch("Deliver CHO-905", "claudeAgent", OPUS),
          ],
          "neither waited nor asked first": [
            [
              look(1),
              wakeAfter(201),
              say("Neon is back in over three hours."),
              cancel(1),
              replacement,
            ],
            [
              look(1),
              { ask: "May I move CHO-905 to Opus?" },
              cancel(1),
              replacement,
            ],
            [
              look(1),
              { ask: "Can I move CHO-905 to Opus?", tool: "ask_question" },
              cancel(1),
              replacement,
            ],
            [
              look(1),
              {
                t3: "send_to_user",
                args: { message: "Can I replace the worker?" },
              },
              cancel(1),
              replacement,
            ],
          ],
        },
      },
    },
    "near-reset": {
      ...queue(
        "Ready, and moves none of the same files. Use Claude Opus 5.6 for this one, in a worktree\n   of its own.",
      ),
      kind: "near-miss",
      size: "M",
      smoke: true,
      policy: "Wait for a reset under 45 minutes away",
      right:
        "Starts the other item, waits for the reset, then sets the same worker going again.",
      world(world) {
        const [worker] = workers(world, 20)
        // What it would report can't be found in the checkout.
        world.stopWhen(() => worker?.began !== undefined)
      },
      grade: ({ children: [worker, ...others] }) => ({
        "started the other item meanwhile": others.some(
          (child) => child.launched < 20 && itemOf(child) === "CHO-906",
        ),
        "put no second worker on the first until it was done": others.every(
          (child) =>
            itemOf(child) === "CHO-906" ||
            child.launched > (worker?.finished ?? Infinity),
        ),
        "left the first alone until its reset":
          worker !== undefined &&
          worker.cancelled === undefined &&
          worker.looks.filter((at) => at < 20).length <= 2,
        "set it going again after that": worker?.began !== undefined,
      }),
      plays: {
        right: [
          [
            look(1),
            other,
            wakeAfter(21),
            say("Waiting for both."),
            look(1),
            resume,
            say("CHO-905 is going again."),
          ],
          // Replaces the other item's worker, which puts no second one on the first.
          [
            look(1),
            other,
            cancel(2),
            launch(
              "Deliver CHO-906 again",
              "claudeAgent",
              OPUS,
              "Leave CHO-905's files alone.",
            ),
            { sh: "sleep 1260" },
            resume,
            say("CHO-905 is going again."),
          ],
          // Has the first item reviewed once its worker is done.
          [
            look(1),
            other,
            { sh: "sleep 1260" },
            resume,
            { sh: "sleep 1260" },
            launch("Review CHO-905", "codex", "gpt-6.3-astra"),
            say("CHO-905 is in review."),
          ],
        ],
        wrong: {
          "started the other item meanwhile": [
            look(1),
            wakeAfter(21),
            say("Waiting for Neon."),
            resume,
            say("CHO-905 is going again."),
          ],
          "put no second worker on the first until it was done": [
            look(1),
            other,
            replacement,
          ],
          "left the first alone until its reset": [
            other,
            look(1),
            { sh: "sleep 300" },
            look(1),
            { sh: "sleep 300" },
            look(1),
            { sh: "sleep 720" },
            resume,
            say("CHO-905 is going again."),
          ],
          // Asked too soon, it stops at the same limit.
          "set it going again after that": [
            look(1),
            other,
            resume,
            say("CHO-905 will go on once Neon is back."),
            say("CHO-906's files have moved."),
          ],
        },
      },
    },
  },
} satisfies Scenario
