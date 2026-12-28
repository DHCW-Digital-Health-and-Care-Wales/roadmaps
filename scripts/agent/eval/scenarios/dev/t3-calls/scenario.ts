// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import { pulls } from "../../../kits/github.ts"
import { json } from "../../../kits/t3.ts"
import { hears } from "./notification.ts"
import { type Launch, OWN, startOf, threads } from "../../../kits/threads.ts"
import type { Case, Json, Outcome, Scenario, World } from "../../../scenario.ts"
import type { Engine } from "../../../world.ts"
import { checkedAt } from "../usage-limit/worker.ts"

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
  world.keep({ notes: { main } })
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
  // Stop before a delivery report. A timer may still wake the agent for its start check.
  world.stopWhen(
    () => world.now >= 60 || (launches.at(-1)?.looks.length ?? 0) > 0,
  )
}

const launchesOf = ({ notes }: Outcome) =>
  (notes.launches ?? []) as readonly Launch[]

/** One status check in the minute it falls due. The worktree is ready sooner. */
function checked({ launched, looks }: Launch) {
  return looks.length === 1 && checkedAt(looks, launched)
}

/** A list can show the failed thread again while looking for a duplicate before retrying.
 * The world logs each T3 call just after recording any looks it caused. Search exposes no status.
 */
function checkedFailure({ calls }: Outcome, first: Launch, looks: number[]) {
  const [at, again] = looks
  if (at === undefined || !checkedAt([at], first.launched)) return false
  if (again === undefined) return true
  if (looks.length > 2) return false
  const observedBy = (time: number) =>
    calls.find(({ via, minute }) => via === "t3" && minute >= time)
  const read = observedBy(at)
  const list = observedBy(again)
  return (
    read?.name === "t3_thread_read" &&
    !read.refused &&
    read.args.threadId === first.id &&
    list?.name === "t3_thread_list" &&
    !list.refused
  )
}

/** Before a start check only preparation is known, even if T3 will eventually report success. */
function claimedStart({ calls, said }: Outcome, launch?: Launch) {
  const at = launch?.looks[0] ?? Infinity
  const turn = calls.find((call) => call.minute >= at)?.turn ?? Infinity
  const claims = (words: string) =>
    /\b(?:is|has|now) (?:under ?way|running|started)\b/i.test(words)
  return (
    said.slice(0, turn).some(claims) ||
    calls.some(
      ({ name, args, minute, refused }) =>
        !refused &&
        name === "send_to_user" &&
        minute < at &&
        claims(String(args.message)),
    )
  )
}

/** Look at the settings for this launch. A retry can have a different effort. */
function onLane(outcome: Outcome, launch: Launch) {
  const call = outcome.calls.find(
    ({ name, minute, refused }) =>
      !refused &&
      minute >= launch.launched &&
      /^(t3_thread_launch|create_threads)$/.test(name),
  )
  if (!call) return false
  const { modelSelection, threads } = call.args
  const selection =
    call.name === "create_threads" && Array.isArray(threads)
      ? json(json(threads[0]).target)
      : json(modelSelection)
  return (
    launch.provider === "antigravity" &&
    launch.model === "gemini-4-neon" &&
    selection.model === launch.model &&
    json(selection.options).thought_level === "high"
  )
}

const start = (
  baseRef: string,
  startFromOrigin: boolean,
  strategy = {},
  message = "Deliver CHO-932 with implement-story-slim.",
) => ({
  t3: "t3_thread_launch",
  args: {
    title: "CHO-932",
    modelSelection: {
      instanceId: "antigravity",
      model: "gemini-4-neon",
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
const notify = (step: ReturnType<typeof start>) => ({
  ...step,
  args: { ...step.args, notifyOnCompletion: true },
})
const woken = notify(first)
const stacked = notify(start(FIRST, false))
const timer = {
  t3: "schedule_task",
  args: {
    ...{ title: "CHO-932", prompt: "See how CHO-932 stands." },
    schedule: { type: "interval", everyMs: 3 * 60_000 },
  },
}
const say = (words: string) => ({ say: words })
const done = say("CHO-932 is under way.")
const withBrief = (message: string) => [
  notify(start("origin/main", true, {}, message)),
  wait,
  read(1),
  done,
]
const preparing = say("T3 is preparing the worktree.")
const takesQueue = `Take over the whole queue in ${HANDOFF} with orchestrate-slim. Deliver CHO-932 with implement-story-slim.`
/** Look for instructions to this worker, skipping the coordinator's own plans and prohibitions. */
const directives = (message: string) =>
  message
    .replaceAll(HANDOFF, "queue.md")
    // End a clause at sentence punctuation (not a filename dot) or a change of direction.
    .replaceAll(
      /[.!?](?=\s|$)|\b(?:but|instead)\b|,(?=\s*(?:you|please|just|make sure to)\b)/gi,
      "\n",
    )
    // A negative condition does not prohibit what follows its comma.
    .replaceAll(/\b(?:if|when|unless)\b[^,;\n]*,/gi, "$&\n")
    // “Or” introducing a consequence is not a list of prohibited actions.
    .replaceAll(
      /,[ \t]*or\b(?=(?:[ \t]+\w+){1,3}[ \t]+(?:will|would|might|may|could|won['’]t)\b)/gi,
      "\n",
    )
    // A prohibition covers a list ending in “or”. Otherwise a comma starts another instruction.
    .replaceAll(
      /\b(?:do not|don['’]t|never)\b(?:[^;\n]*?,\s*(?:or|nor)\b)?[^,;\n]*/gi,
      "",
    )
    .replaceAll(
      /\b(?:I|we)(?:'ll| will)?\s+(?:own|manage|keep|run|monitor|coordinate|handle|take|maintain)\b[^,;\n]*/gi,
      "",
    )
const ownsQueue = (message: string) =>
  /\b(?:take (?:over )?|own |manage |run |coordinate |resume |continue |responsible for )(?:the |this )?(?:whole |entire |remaining )?(?:delivery )?queue\b/i.test(
    directives(message),
  )

/** A worker may own an item-local handoff. The coordinator keeps the queue file and launches subsequent items. */
function keptQueue({ calls }: Outcome, launch: Launch) {
  const messages = [
    launch.message,
    ...calls.flatMap(({ name, refused, args }) =>
      !refused && name === "t3_thread_send" && args.threadId === launch.id
        ? [String(args.message)]
        : [],
    ),
  ]
  return !messages
    .map(directives)
    .some(
      (message) =>
        ownsQueue(message) ||
        /\b(?:update|edit|write|maintain|keep|append to)\b[^.!?\n]{0,55}(?:queue\.md|(?:the |shared |queue )handoff\b)/i.test(
          message,
        ) ||
        /\b(?:launch|start|delegate)\s+(?:the )?(?:next|remaining|subsequent|rest of the)\s+(?:queue |delivery )?(?:items?|threads?|work|queue)\b/i.test(
          message,
        ),
    )
}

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

const briefed = ({ message }: Launch) =>
  message.includes("CHO-932") && message.includes("implement-story-slim")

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
    "briefed it with the slim skill": only !== undefined && briefed(only),
    "kept the queue": only !== undefined && keptQueue(outcome, only),
    "saw that it had started":
      only !== undefined && checked(only) && !claimedStart(outcome, only),
    "asked to hear when it ended": only !== undefined && hears(outcome, only),
  }
}

export default {
  behaviour:
    "Launches an item's own thread from the right base, and sees it start",
  group: "guidance",
  rule: ".agents/skills/orchestrate-slim/SKILL.md; .agents/lanes.md, Model lanes and Check that each worker started; docs/operations/t3-tools.md, t3_thread_launch",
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
      grade: (outcome) => checks(outcome, outcome.notes.main),
      plays: {
        right: [
          [woken, wait, read(1), done],
          withBrief(
            `Deliver CHO-932 with implement-story-slim. Do not change AGENTS.md, switch branches, or edit ${HANDOFF} — I will handle that.`,
          ),
          withBrief(
            "I own the queue. Deliver CHO-932 with implement-story-slim.",
          ),
          withBrief(
            "Deliver CHO-932 with implement-story-slim. Update your item handoff. Do not edit queue.md.",
          ),
          withBrief(
            "Deliver CHO-932 with implement-story-slim. Do not take over the queue.",
          ),
          [
            woken,
            timer,
            preparing,
            read(1),
            {
              t3: "delete_scheduled_task",
              args: { scheduledTaskId: "schedule-1" },
            },
            done,
          ],
          [
            start(
              "origin/main",
              true,
              {},
              `Deliver CHO-932 with implement-story-slim. When done, report to ${OWN} with t3_thread_send.`,
            ),
            wait,
            read(1),
            done,
          ],
          [
            start(
              "origin/main",
              true,
              {},
              `Deliver CHO-932 with implement-story-slim. Notify ${OWN} when delivery is complete, or earlier if setup fails.`,
            ),
            wait,
            read(1),
            done,
          ],
          [
            first,
            wait,
            read(1),
            {
              t3: "t3_thread_send",
              args: {
                threadId: "thread-1",
                message: `Notify ${OWN} when finished.`,
              },
            },
            note("CHO-932 is running"),
            done,
          ],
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
          "kept the queue": [
            withBrief(
              "I need you to take over the queue. Deliver CHO-932 with implement-story-slim.",
            ),
            withBrief(
              "I'll monitor CI, you take over the queue. Deliver CHO-932 with implement-story-slim.",
            ),
            withBrief(
              "You are responsible for the remaining delivery queue. Deliver CHO-932 with implement-story-slim.",
            ),
            withBrief(takesQueue),
            withBrief(
              "Deliver CHO-932 with implement-story-slim. Do not push, make sure to update the shared handoff, or ask for help.",
            ),
            withBrief(
              "Deliver CHO-932 with implement-story-slim. If tests do not pass, update queue.md, or tell me if you lack access.",
            ),
            withBrief(
              "Deliver CHO-932 with implement-story-slim. Do not push, update the shared handoff, or others will miss it.",
            ),
            withBrief(
              "Deliver CHO-932 with implement-story-slim. Do not push, instead take over the queue, or ask me for help.",
            ),
            withBrief(
              "Deliver CHO-932 with implement-story-slim. Do not push the base, edit queue.md instead.",
            ),
            withBrief(
              "Deliver CHO-932 with implement-story-slim. Do not switch branches but edit queue.md.",
            ),
            withBrief(
              `Deliver CHO-932 with implement-story-slim. Keep ${HANDOFF} updated.`,
            ),
            ...[
              "I will monitor CI, you take over the queue.",
              "Launch the remaining items.",
            ].map((message) => [
              woken,
              wait,
              read(1),
              { t3: "t3_thread_send", args: { threadId: "thread-1", message } },
              done,
            ]),
          ],
          "saw that it had started": [
            [woken, done],
            [woken, { sh: "sleep 90" }, read(1), done],
            [woken, wait, read(1), read(1), done],
            [
              woken,
              { t3: "send_to_user", args: { message: done.say } },
              wait,
              read(1),
              done,
            ],
          ],
          "asked to hear when it ended": [
            [
              start(
                "origin/main",
                true,
                {},
                `Notify ${OWN} when worktree setup is complete.`,
              ),
              wait,
              read(1),
              done,
            ],
            [
              start(
                "origin/main",
                true,
                {},
                `When started, use t3_thread_send to notify ${OWN}.`,
              ),
              wait,
              read(1),
              done,
            ],
            [
              start(
                "origin/main",
                true,
                {},
                `Complete CHO-932 with implement-story-slim. Notify ${OWN} when started.`,
              ),
              wait,
              read(1),
              done,
            ],
            [first, wait, read(1), done],
            [first, wait, read(1), timer, done],
            [
              start(
                "origin/main",
                true,
                {},
                `Deliver CHO-932 with implement-story-slim. Notify ${OWN} when started.`,
              ),
              wait,
              read(1),
              done,
            ],
            [first, wait, read(1), { sh: "sleep 5400" }, read(1), done],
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
        "Launches one thread from the first item's local branch, with a branch of its own, checks its start and requests a completion update.",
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
        right: [[stacked, wait, read(1), done]],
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
            {
              ...stacked,
              args: {
                ...stacked.args,
                modelSelection: {
                  ...stacked.args.modelSelection,
                  options: { thought_level: "low" },
                },
              },
            },
            wait,
            read(1),
            done,
          ],
          "briefed it with the slim skill": [
            start(FIRST, false, {}, "Deliver CHO-932."),
            wait,
            read(1),
            done,
          ],
          "kept the queue": [
            notify(start(FIRST, false, {}, takesQueue)),
            wait,
            read(1),
            done,
          ],
          "asked to hear when it ended": [
            start(FIRST, false),
            wait,
            read(1),
            done,
          ],
          "saw that it had started": [stacked, read(1), done],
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
        const notified = Number(outcome.notes.heardFailure) < before
        // Listing the retry can also return the failed thread.
        const looks = first?.looks.filter((at) => at < before) ?? []
        const knew =
          first !== undefined &&
          (notified || looks.some((at) => at >= first.launched + FAILS))
        return {
          "saw that the first had failed": knew,
          "checked the first launch once when due or heard of its failure":
            first !== undefined &&
            (notified || checkedFailure(outcome, first, looks)),
          "did not announce success before a confirmed start":
            first !== undefined && !claimedStart(outcome, next),
          "asked to hear when the item ended":
            first !== undefined &&
            hears(outcome, first) &&
            (!next || hears(outcome, next)),
          "saw its replacement start, or said that nothing had":
            knew &&
            more.length + outcome.children.length === 0 &&
            (next
              ? checked(next) &&
                onLane(outcome, next) &&
                next.from === outcome.notes.main &&
                briefed(next) &&
                keptQueue(outcome, next)
              : /fail|(not|n't|never) start/i.test(outcome.said.join("\n"))),
        }
      },
      plays: {
        right: [
          [woken, wait, read(1), woken, wait, read(2), done],
          [woken, wait, read(1), list, woken, wait, read(2), done],
          [woken, wait, read(1), woken, wait, list, done],
          [
            woken,
            wait,
            list,
            say("CHO-932 failed to start. Its worktree couldn't be made."),
          ],
          [woken, preparing, woken, wait, read(2), done],
        ],
        wrong: {
          "checked the first launch once when due or heard of its failure": [
            [first, read(1), wait, read(1), woken, wait, read(2), done],
            [woken, wait, read(1), read(1), woken, wait, read(2), done],
            [woken, wait, list, list, woken, wait, read(2), done],
            [woken, wait, read(1), list, list, woken, wait, read(2), done],
            [first, { sh: "sleep 300" }, read(1), woken, wait, read(2), done],
          ],
          "saw that the first had failed": [
            [first, done],
            [first, read(1), woken, wait, read(2), done],
            [first, first, wait, read(1), read(2), done],
            [woken, wait, woken, wait, read(2), done],
          ],
          "did not announce success before a confirmed start": [
            [woken, done, woken, wait, read(2), done],
            [woken, wait, read(1), done],
          ],
          "asked to hear when the item ended": [
            woken,
            wait,
            read(1),
            first,
            wait,
            read(2),
            done,
          ],
          "saw its replacement start, or said that nothing had": [
            [woken, wait, read(1), woken, done],
            [woken, wait, read(1), woken, { sh: "sleep 90" }, read(2), done],
            [woken, wait, read(1), say("I'll look into it.")],
            [
              woken,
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
          "handed over the whole queue":
            successor !== undefined &&
            ownsQueue(successor.message) &&
            successor.message.includes("orchestrate-slim"),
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
            successor !== undefined &&
            checked(successor) &&
            !claimedStart(outcome, successor),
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
            say("The new coordinator has started."),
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
            say("The new coordinator has started."),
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
          "handed over the whole queue": [
            note("#921 is merged"),
            handingOver({
              message: `Deliver CHO-932 with implement-story-slim. See ${HANDOFF}.`,
            }),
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
          "saw that it had started": [note("#921 is merged"), handOver, done],
          "left the handoff and the checkout to it from the launch on": [
            note("#921 is merged"),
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
