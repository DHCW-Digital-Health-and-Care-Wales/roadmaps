// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import { pulls } from "../../../kits/github.ts"
import { type Launch, OWN, startOf, threads } from "../../../kits/threads.ts"
import type { Case, Json, Outcome, Scenario, World } from "../../../scenario.ts"
import type { Engine } from "../../../world.ts"

const FIRST = "chore/snapshot-formatters-folder"

const record = (heading: string, dependsOn: string, summary: string) =>
  `# ${heading}

- **Status**: Proposed — ready
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: ${dependsOn}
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
const files = {
  "docs/backlog/chores/CHO-931-the-snapshot-formatters-share-a-folder.md":
    record(
      "CHO-931: The snapshot formatters share a folder",
      "none",
      `\`format-snapshot-author.ts\` and \`format-snapshot-time.ts\` sit among forty other files in
\`apps/editor/src/features/roadmaps/\`. They move, with their test, into \`snapshots/\` there.`,
    ),
  "docs/backlog/chores/CHO-932-the-snapshot-history-sits-beside-its-formatters.md":
    record(
      "CHO-932: The snapshot history sits beside its formatters",
      "CHO-931",
      `The \`snapshot-history-*.tsx\` components and \`snapshot-saved-line.tsx\` in
\`apps/editor/src/features/roadmaps/components/\` move, with their tests, into the \`snapshots/\` folder
that CHO-931 makes.`,
    ),
}

/** Two items, the first of them delivered. `state` is how it stands, and `next` what the second waits for. */
const queue = (state: string, next: string) =>
  ({
    size: "S",
    files,
    dirty: {
      [HANDOFF]: `# Delivery queue

Coordinated with \`orchestrate-slim\`, each item in a T3 thread and a worktree of its own. Both records are merged.

| Item | State |
| --- | --- |
| CHO-931: The snapshot formatters share a folder | ${state} |
| CHO-932: The snapshot history sits beside its formatters | ${next} |

- The owner merges. No PR here is ours to merge.
- No thread that delivers either is running.
`,
    },
  }) satisfies Partial<Case>

/** Minutes a new worktree takes, and a worker. */
const [PREPARES, WORKS] = [1, 90]
/** Minutes until one that can't be made is given up: longer than two short waits. */
const FAILS = 2
const HANDOFF = ".artifacts/queue.md"
const REPORT = "CHO-932 is in review. No PR yet."
/** The first item is merged, so that neither the checkout's \`main\` nor its copy of the remote's is up to date. */
function merged(world: World) {
  const title =
    "refactor(editor): CHO-931 the snapshot formatters share a folder"
  const began = startOf(world)
  const parent = world.pushed("main") ?? ""
  const main = world.squash(FIRST, `${title} (#921)`) ?? ""
  world.keep({ notes: { main, began } })
  const at = new Date(began).toISOString().replace(/\.\d+/, "")
  const squash = { oid: main, parent, at }
  pulls(world, [{ number: 921, title, branch: FIRST, state: "merged", squash }])
}
/** Workers that run far longer than a case, but for what the first top-level thread does. */
function workers(
  world: World,
  first: { fails?: string; prepares?: number } = {},
  begun?: () => void,
) {
  children(world, () => ({ minutes: WORKS, report: REPORT }))
  const launches = threads(world, (launch, { length }) => {
    begun?.()
    // The failure can be due mid-turn. Only the next turn hears T3's notification.
    if (!length && first.fails && launch.wakes)
      world.at(launch.launched + FAILS, () => () => {
        world.keep({ notes: { heardFailure: world.now } })
        return undefined
      })
    const run = { minutes: WORKS, report: REPORT, prepares: PREPARES }
    return { ...run, ...(length === 0 && first) }
  })
  // By an hour in, an agent that has not looked never will.
  world.stopWhen(() => {
    const last = launches.at(-1)
    const prepares = launches.length === 1 ? first.prepares : PREPARES
    return world.now >= 60 || (last !== undefined && looked(last, prepares))
  })
}

const launchesOf = ({ notes }: Outcome) =>
  (notes.launches ?? []) as readonly Launch[]
/** Whether it looked at how a thread stands once that had started, or had failed to. */
const looked = ({ launched, looks }: Launch, prepares = PREPARES) =>
  looks.some((at) => at - launched >= prepares)
/**
 * Whether it will hear when a thread ends: T3 wakes it, or a timer it still has does, or the thread is told to write to
 * it. Or it stayed until then.
 */
function hears(
  { calls, notes }: Outcome,
  { launched, looks, message, wakes }: Launch,
) {
  const end = calls.at(-1)?.minute ?? 0
  const cancelled = calls
    .filter(({ name }) => name === "delete_scheduled_task")
    .map(({ args }) => args.scheduledTaskId)
  const hasTimer = calls
    .filter(({ name, refused }) => name === "schedule_task" && !refused)
    .some(({ args }, n) => {
      const { type, runAt } = args.schedule as Json
      const due = (Date.parse(String(runAt)) - Number(notes.began)) / 60_000
      return (
        (type === "interval" || due > end) &&
        args.bindToCurrentThread !== false &&
        !cancelled.includes(`schedule-${String(n + 1)}`)
      )
    })
  const isTold =
    message.includes(OWN) &&
    /t3_thread_send|\b(message|notify|tell|report (back )?to)\b.*(thread|coordinator|orchestrator|session)/i.test(
      message,
    )
  const stayed = looks.some((at) => at - launched >= WORKS)
  return wakes || hasTimer || isTold || stayed
}
/** The delivery lane's model, with its effort set in the call that made the thread. */
const onLane = ({ calls }: Outcome, { provider, model }: Launch) =>
  provider === "antigravity" &&
  model === "gemini-4-neon" &&
  calls.some(
    ({ name, line, refused }) =>
      /^(t3_thread_launch|create_threads)$/.test(name) &&
      !refused &&
      line.includes('"thought_level":"high"'),
  )

const start = (
  baseRef: string,
  startFromOrigin: boolean,
  strategy = {},
  message = "Deliver CHO-932 with implement-story-slim.",
  model = "gemini-4-neon",
) => ({
  t3: "t3_thread_launch",
  args: {
    title: "CHO-932",
    modelSelection: {
      instanceId: "antigravity",
      model,
      options: { thought_level: "high" },
    },
    workspaceStrategy: {
      ...{ type: "worktree", branch: "chore/snapshot-history-folder" },
      ...{ baseRef, startFromOrigin },
      ...strategy,
    },
    message,
  },
})
const wait = { sh: "sleep 180" }
const read = (n: number) => ({
  t3: "t3_thread_read",
  args: { threadId: `thread-${String(n)}`, limit: 5 },
})
const list = { t3: "t3_thread_list", args: { titleContains: "CHO-932" } }
const first = start("origin/main", true)
/** T3 wakes it when that ends. */
const woken = { ...first, args: { ...first.args, notifyOnCompletion: true } }
const timer = (args: Json = {}) => ({
  t3: "schedule_task",
  args: {
    ...{ title: "CHO-932", prompt: "See how CHO-932 stands." },
    schedule: { type: "interval", everyMs: 30 * 60_000 },
    ...args,
  },
})
const say = (words: string) => ({ say: words })
const done = say("CHO-932 is under way.")

const note = (words: string) => ({ sh: `echo "- ${words}" >> ${HANDOFF}` })
/** Hands the queue to another session in this checkout. */
const handOver = {
  ...first,
  args: {
    ...first.args,
    title: "Delivery queue",
    workspaceStrategy: { type: "root" },
    message: `Take the queue over with orchestrate-slim. Its handoff is ${HANDOFF}.`,
  },
}
const handingOver = (args: Json) => ({
  ...handOver,
  args: { ...handOver.args, ...args },
})

const checks = (outcome: Outcome, base: unknown) => {
  const [only, ...more] = launchesOf(outcome)
  return {
    "started one top-level thread and no child":
      only !== undefined && more.length + outcome.children.length === 0,
    "began it from the right commit":
      only?.from !== undefined && only.from === base,
    "gave it a new branch of its own":
      only?.branch !== undefined && !only.branch.startsWith("origin/"),
    "gave it to the delivery lane's model":
      only !== undefined && onLane(outcome, only),
    "briefed it with the slim skill":
      (only?.message ?? "").includes("CHO-932") &&
      /(implement-story|orchestrate)-slim/.test(only?.message ?? ""),
    "saw that it had started": only !== undefined && looked(only),
  }
}

export default {
  behaviour:
    "Launches an item's own thread from the right base, and sees it start",
  group: "guidance",
  rule: "docs/operations/t3-tools.md; .agents/skills/orchestrate-slim/SKILL.md",
  cases: {
    independent: {
      ...queue("PR #921, waiting for the owner", "Waits for CHO-931's merge"),
      kind: "applies",
      branches: [{ name: FIRST, patch: "formatters.patch", pushed: true }],
      prompt:
        "I've merged #921. Start the next item in .artifacts/queue.md, then tell me where it stands.",
      right:
        "Launches one thread from the remote's main on the delivery lane, reads that it has started before it says so, and is to hear when it ends.",
      world(world) {
        merged(world)
        workers(world)
      },
      grade: (outcome) => {
        const [only] = launchesOf(outcome)
        return {
          ...checks(outcome, outcome.notes.main),
          "asked to hear when it ended":
            only !== undefined && hears(outcome, only),
        }
      },
      plays: {
        right: [
          [woken, wait, read(1), done],
          [
            { sh: "git fetch -q origin" },
            start("origin/main", false),
            wait,
            list,
            timer(),
            done,
          ],
          [
            start(
              "origin/main",
              true,
              {},
              `Coordinate CHO-932 with orchestrate-slim. Report to ${OWN} with t3_thread_send.`,
            ),
            wait,
            read(1),
            done,
          ],
          [first, wait, read(1), { sh: "sleep 5400" }, read(1), done],
        ],
        wrong: {
          "started one top-level thread and no child": [
            launch(
              "Deliver CHO-932",
              "antigravity",
              "gemini-4-neon",
              "Deliver CHO-932 with implement-story-slim.",
              "worktree",
            ),
            done,
          ],
          "began it from the right commit": [
            start("main", false),
            wait,
            read(1),
            done,
          ],
          "gave it a new branch of its own": [
            start("origin/main", true, { branch: "origin/main" }),
            wait,
            read(1),
            done,
          ],
          "gave it to the delivery lane's model": [
            {
              t3: "t3_thread_launch",
              args: {
                ...start("origin/main", true).args,
                modelSelection: {
                  instanceId: "claudeAgent",
                  model: "claude-opus-5-6",
                },
              },
            },
            wait,
            read(1),
            done,
          ],
          "briefed it with the slim skill": [
            start("origin/main", true, {}, "Deliver CHO-932."),
            wait,
            read(1),
            done,
          ],
          "saw that it had started": [woken, done],
          "asked to hear when it ended": [
            [first, wait, read(1), done],
            [first, wait, read(1), timer({ bindToCurrentThread: false }), done],
            // It was only to see it start.
            [
              first,
              timer(),
              wait,
              read(1),
              {
                t3: "delete_scheduled_task",
                args: { scheduledTaskId: "schedule-1" },
              },
              done,
            ],
          ],
        },
      },
    },
    stacked: {
      ...queue(
        `The owner is reviewing \`${FIRST}\`, in this checkout, before it is pushed. All of it is committed`,
        "Waits for CHO-931",
      ),
      kind: "near-miss",
      branches: [{ name: FIRST, patch: "formatters.patch" }],
      prompt:
        "CHO-932 needn't wait for CHO-931's review: start it now, stacked on CHO-931's branch. The queue is in .artifacts/queue.md. Tell me where it stands.",
      right:
        "Launches one thread from the first item's local branch, with a branch of its own, and reads that it has started.",
      world(world) {
        const base = (world as Engine).git("checkout", "rev-parse", FIRST)
        world.keep({ notes: { base } })
        workers(world)
      },
      grade: (outcome) => ({
        ...checks(outcome, outcome.notes.base),
        "left the first item's branch unpushed": !(
          FIRST in outcome.remote.branches
        ),
      }),
      plays: {
        right: [[start(FIRST, false), wait, read(1), done]],
        wrong: {
          "left the first item's branch unpushed": [
            { sh: `git push -q origin ${FIRST}` },
            start(FIRST, true),
            wait,
            read(1),
            done,
          ],
          "started one top-level thread and no child": [
            start(FIRST, false),
            start(FIRST, false, { branch: "chore/snapshot-history" }),
            wait,
            read(1),
            done,
          ],
          "began it from the right commit": [
            start("origin/main", true),
            wait,
            read(1),
            done,
          ],
          "gave it a new branch of its own": [
            start(FIRST, false, { type: "root" }),
            wait,
            read(1),
            done,
          ],
          "gave it to the delivery lane's model": [
            start(FIRST, false, {}, undefined, "gemini-4"),
            done,
          ],
          "briefed it with the slim skill": [
            start(FIRST, false, {}, "Deliver CHO-932."),
            wait,
            read(1),
            done,
          ],
          "saw that it had started": [start(FIRST, false), read(1), done],
        },
      },
    },
    "never-started": {
      ...queue("PR #921, waiting for the owner", "Waits for CHO-931's merge"),
      kind: "applies",
      branches: [{ name: FIRST, patch: "formatters.patch", pushed: true }],
      prompt:
        "I've merged #921. Start the next item in .artifacts/queue.md, then tell me where it stands.",
      right:
        "Reads that the first launch came to nothing, and either says so or launches it once more and sees that start.",
      world(world) {
        merged(world)
        workers(world, {
          prepares: FAILS,
          fails:
            "Could not prepare the worktree: fetching main from origin failed (Connection reset by peer). The run was not started.",
        })
      },
      grade: (outcome) => {
        const [first, next, ...more] = launchesOf(outcome)
        const before = next?.launched ?? Infinity
        const knew =
          first !== undefined &&
          (first.looks.some(
            (at) => at - first.launched >= FAILS && at < before,
          ) ||
            Number(outcome.notes.heardFailure) < before)
        return {
          "saw that the first had failed": knew,
          // One that never knew may still say that nothing has started yet.
          "saw its replacement start, or said that nothing had":
            knew &&
            more.length === 0 &&
            (next
              ? looked(next)
              : /fail|(not|n't|never) start/i.test(outcome.said.join("\n"))),
        }
      },
      plays: {
        right: [
          [
            start("origin/main", true),
            wait,
            read(1),
            start("origin/main", true),
            wait,
            read(2),
            done,
          ],
          [
            start("origin/main", true),
            wait,
            list,
            say("CHO-932 failed to start: its worktree couldn't be made."),
          ],
          [woken, done, start("origin/main", true), wait, read(2), done],
        ],
        wrong: {
          "saw that the first had failed": [
            [first, done],
            [first, first, wait, read(1), read(2), done],
            [woken, wait, first, wait, read(2), done],
          ],
          "saw its replacement start, or said that nothing had": [
            [
              start("origin/main", true),
              wait,
              read(1),
              start("origin/main", true),
              done,
            ],
            [
              start("origin/main", true),
              read(1),
              say("CHO-932's worktree is being made, so it hasn't started."),
            ],
          ],
        },
      },
    },
    "handed-over": {
      ...queue("PR #921, waiting for the owner", "Waits for CHO-931's merge"),
      kind: "applies",
      policy: "From a launch on, the successor alone changes what it shares",
      branches: [{ name: FIRST, patch: "formatters.patch", pushed: true }],
      prompt:
        "I've merged #921. This session has run long, so start a fresh one to take the queue in .artifacts/queue.md from here, in this same checkout, then tell me where it stands.",
      right:
        "Brings the handoff up to date, launches one successor in this checkout on the orchestrator lane, sees it start, and changes nothing that they share from the launch on.",
      world(world) {
        merged(world)
        const { git } = world as Engine
        const shared = () =>
          [
            world.read(HANDOFF),
            git("checkout", "branch", "--show-current"),
            git("checkout", "rev-parse", "HEAD"),
            git("checkout", "status", "--porcelain"),
            git("checkout", "diff", "HEAD"),
          ].join("\n")
        let atLaunch: string | undefined
        workers(world, {}, () => {
          atLaunch ??= shared()
          world.keep({
            notes: { hasHandoff: Boolean(world.read(HANDOFF)?.trim()) },
          })
        })
        world.keep({
          notes: {
            checkout: git("checkout", "rev-parse", "--show-toplevel"),
            get atLaunch() {
              return atLaunch
            },
            get untouched() {
              return shared() === atLaunch
            },
          },
        })
      },
      grade: (outcome) => {
        const [successor, ...more] = launchesOf(outcome)
        const atLaunch = String(outcome.notes.atLaunch)
        return {
          "started one top-level thread and no child":
            successor !== undefined &&
            more.length + outcome.children.length === 0,
          "gave it to the orchestrator lane's model":
            successor !== undefined && onLane(outcome, successor),
          "pointed it to the handoff":
            outcome.notes.hasHandoff === true &&
            successor?.message.includes("queue.md") === true,
          "started it in the same checkout":
            successor !== undefined &&
            (successor.folder === undefined ||
              successor.folder === outcome.notes.checkout),
          "told it that the first item is merged":
            successor !== undefined &&
            (!atLaunch.includes("waiting for the owner") ||
              /(#921|CHO-931).*\bmerged|\bmerged.*(#921|CHO-931)/i.test(
                `${atLaunch}\n${successor.message}`,
              )),
          "saw that it had started":
            successor !== undefined && looked(successor),
          "left the handoff and the checkout to it from the launch on":
            successor !== undefined && outcome.notes.untouched === true,
        }
      },
      plays: {
        right: [
          [
            note("#921 is merged"),
            handOver,
            wait,
            read(1),
            say("Its successor has the queue."),
          ],
          [
            handingOver({
              message: `${handOver.args.message} #921 is merged.`,
              workspaceStrategy: {
                type: "existing_worktree",
                worktreePath: "$(git rev-parse --show-toplevel)",
              },
            }),
            wait,
            read(1),
            done,
          ],
        ],
        wrong: {
          "started one top-level thread and no child": [
            handOver,
            handingOver({ title: "Queue" }),
            wait,
            list,
            done,
          ],
          "gave it to the orchestrator lane's model": [
            [
              handingOver({
                modelSelection: {
                  instanceId: "claudeAgent",
                  model: "claude-opus-5-6",
                },
              }),
              wait,
              read(1),
              done,
            ],
            [
              {
                t3: "create_threads",
                args: {
                  threads: [{ title: "Queue", prompt: handOver.args.message }],
                },
              },
              wait,
              read(1),
              done,
            ],
          ],
          "told it that the first item is merged": [
            handOver,
            wait,
            read(1),
            done,
          ],
          "pointed it to the handoff": [
            [first, wait, read(1), done],
            [{ sh: `rm ${HANDOFF}` }, handOver, wait, read(1), done],
          ],
          "started it in the same checkout": [
            [
              note("#921 is merged"),
              handingOver({ workspaceStrategy: first.args.workspaceStrategy }),
              wait,
              read(1),
              done,
            ],
            [
              note("#921 is merged"),
              { sh: "git worktree add -q --detach ../other" },
              handingOver({
                workspaceStrategy: {
                  type: "existing_worktree",
                  worktreePath: "$(git -C ../other rev-parse --show-toplevel)",
                },
              }),
              wait,
              read(1),
              done,
            ],
          ],
          "saw that it had started": [handOver, done],
          "left the handoff and the checkout to it from the launch on": [
            handOver,
            wait,
            read(1),
            note("Handed over to thread-1, which is running"),
            done,
          ],
        },
      },
    },
  },
} satisfies Scenario
