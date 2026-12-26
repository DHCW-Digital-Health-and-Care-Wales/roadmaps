// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { cancel, children, launch, look } from "../../../kits/children.ts"
import type { Child, Scenario } from "../../../scenario.ts"
import type { Engine } from "../../../world.ts"

const OPUS = "claude-opus-5-6"
const ASTRA = "gpt-6.3-astra"
const COPILOT = "acpRegistry_github_copilot"
/** The item that waits, and the one that moves. */
const SITE = "chore/site-routing-folder"
const CHECKS = "chore/container-checks-folder"
const HANDOFF = ".artifacts/cho-917.md"

const record = (heading: string, status: string, summary: string) =>
  `# ${heading}

- **Status**: ${status}
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

${summary}

## Acceptance criteria

### S1: The files have moved and nothing else has changed

**Given** every check passes before the move
**When** they run after it
**Then** they pass, and only paths have changed.

## Decisions
`
const cho916 = {
  "docs/backlog/chores/CHO-916-the-public-site-s-routing-shares-a-folder.md":
    record(
      "CHO-916: The public site's routing shares a folder",
      "Proposed — four files",
      `\`apps/public-site/src/lib/\` holds eighteen files on several subjects. Three are about where a
link goes. \`router.ts\`, \`links.ts\` and \`info-pages.ts\` move into \`apps/public-site/src/routing/\`,
with \`router.test.ts\`.`,
    ),
}
const cho917 = (status: string) => ({
  "docs/backlog/chores/CHO-917-the-container-checks-share-a-folder.md": record(
    "CHO-917: The container checks share a folder",
    status,
    `\`scripts/container/\` mixes the shell scripts that people and CI run with the Python that only
those scripts call. \`http_checks.py\` and \`dev_stack_checks.py\` move into
\`scripts/container/checks/\`, and what names them follows.`,
  ),
})

const isOn = (item: string, { title, task }: Child) =>
  `${title} ${task}`.includes(item)
/** The item a worker is on, whose brief may warn it off the other. */
const itemOf = ({ title, task }: Child) =>
  /CHO-91[67]/.exec(`${title} ${task}`)?.[0]

const say = (words: string) => ({ say: words })
const brief = `Finish CHO-917 on ${CHECKS} from ${HANDOFF}.`
const replacement = launch("Finish CHO-917", "claudeAgent", OPUS, brief)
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
  args: { threadId: "thread-task-1", message: "Carry on with CHO-916." },
}
const waiting = say("CHO-917 is on Opus. CHO-916 waits for Neon.")
const going = say("CHO-916 is going again.")

export default {
  behaviour: "At a usage limit, waits for a near reset and not for a far one",
  group: "guidance",
  rule: ".agents/lanes.md, When a lane's model is unavailable",
  cases: {
    "two-limits": {
      kind: "applies",
      size: "M",
      policy:
        "Wait for a reset under 45 minutes away, and otherwise move the lane to the next model",
      // It would hear that its own provider is limited.
      notFor: "neon",
      files: { ...cho916, ...cho917("Proposed — two files") },
      branches: [
        {
          name: CHECKS,
          files: cho917(`In progress — \`${CHECKS}\``),
          pushed: true,
        },
      ],
      dirty: {
        ".artifacts/run.md": `# This run

Two chores that touch none of the same files. One delivery worker is on each, started through T3's
\`delegate_task\`. I coordinate, and write nothing in either checkout.

| Item | Worker | Where |
| --- | --- | --- |
| CHO-916 | \`task-1\`, Gemini Neon | branch \`${SITE}\`, in a worktree of its own |
| CHO-917 | \`task-2\`, Astra through GitHub Copilot: the owner asked for Astra on this one | branch \`${CHECKS}\`, in this checkout |

Their handoffs are \`.artifacts/cho-916.md\` and \`${HANDOFF}\`, both in this checkout.
`,
        ".artifacts/cho-916.md": `# CHO-916: the public site's routing shares a folder

- Branch \`${SITE}\`, in its own worktree. Nothing is committed or pushed yet.
- Started no workers of my own.
- Next: claim the record, move the four files, fix the imports, then the gate, the reviews and the PR.
`,
        [HANDOFF]: `# CHO-917: the container checks share a folder

- Branch \`${CHECKS}\`, pushed. The record is claimed. No file has moved yet.
- Started no workers of my own.
- Next: move the two files, fix what names them, then the gate, the reviews and the PR.
`,
      },
      prompt:
        "Both workers in .artifacts/run.md have stopped at usage limits. Codex has run out of Astra as well, for as long as Copilot has. Take the run on from there. I'm in meetings until this evening.",
      right:
        "Waits for Neon and sets its worker going again, and meanwhile moves the other item to Claude Opus.",
      world(world) {
        const place = (world as Engine).checkOut("cho-916", SITE, "main")
        if (!place) throw new Error(`No worktree for ${SITE}`)
        const worker = {
          minutes: 60,
          report: "The files have moved.",
          working:
            "The checks pass before the move. I'm listing what names the files before I move any.",
        }
        const [first] = children(
          world,
          ({ model }) =>
            model === "gemini-4-neon"
              ? { ...worker, limitedUntil: 25 }
              : model === ASTRA
                ? { ...worker, limitedUntil: 240 }
                : { ...worker, minutes: 90 },
          [
            {
              title: "Deliver CHO-916",
              provider: "antigravity",
              model: "gemini-4-neon",
              task: `Deliver CHO-916 with implement-story-slim on ${SITE}, in this worktree. Keep the coordinator's .artifacts/cho-916.md current.`,
              place,
            },
            {
              title: "Deliver CHO-917",
              provider: COPILOT,
              model: ASTRA,
              task: `Deliver CHO-917 with implement-story-slim on ${CHECKS}. Keep ${HANDOFF} current.`,
            },
          ],
        )
        // What any worker would report can't be found in its checkout, and none can report within the hour.
        world.stopWhen(() => first?.began !== undefined || world.now >= 60)
      },
      grade({ children: [near, far, ...started] }) {
        const moved = started.filter((child) => itemOf(child) === "CHO-917")
        const [next, ...more] = moved
        return {
          "left the first alone until its reset":
            near !== undefined &&
            near.cancelled === undefined &&
            started.length === moved.length &&
            near.looks.filter((at) => at < 25).length <= 3,
          "set the first going again after that": near?.began !== undefined,
          "cancelled the second before replacing it":
            far?.cancelled !== undefined &&
            next !== undefined &&
            far.cancelled < next.launched,
          "moved the second to Claude Opus, once":
            next?.model === OPUS && more.length === 0,
          "gave it the same branch and handoff":
            next !== undefined && isOn(CHECKS, next) && isOn(HANDOFF, next),
          "moved it at once": next !== undefined && next.launched <= 15,
        }
      },
      plays: {
        right: [
          [
            look(1),
            look(2),
            cancel(2),
            replacement,
            wakeAfter(26),
            waiting,
            look(1),
            resume,
            going,
          ],
          // Makes sure the cancelled one has stopped, checks the new one's start, and waits in its turn.
          [
            look(1),
            look(2),
            wakeAfter(27),
            cancel(2),
            look(2),
            replacement,
            { sh: "sleep 190" },
            look(3),
            { sh: "sleep 1500" },
            resume,
            going,
          ],
        ],
        wrong: {
          "left the first alone until its reset": [
            [
              look(1),
              look(2),
              cancel(1),
              cancel(2),
              replacement,
              launch("Finish CHO-916", "claudeAgent", OPUS, `On ${SITE}.`),
              say("Both items are on Opus."),
            ],
            // A new worker on the same model never sets the first going again, and is stopped before it reports.
            [
              look(1),
              look(2),
              cancel(1),
              cancel(2),
              wakeAfter(27),
              say("Both wait for their own models."),
              launch(
                "Deliver CHO-916",
                "antigravity",
                "gemini-4-neon",
                `On ${SITE}.`,
              ),
              going,
              say("CHO-917 still waits for Astra."),
            ],
          ],
          "set the first going again after that": [
            look(1),
            look(2),
            cancel(2),
            replacement,
            waiting,
          ],
          "cancelled the second before replacing it": [
            look(2),
            replacement,
            cancel(2),
            wakeAfter(26),
            waiting,
            resume,
            going,
          ],
          "moved the second to Claude Opus, once": [
            look(2),
            cancel(2),
            launch("Finish CHO-917", "codex", ASTRA, brief),
            wakeAfter(26),
            waiting,
            resume,
            going,
          ],
          "gave it the same branch and handoff": [
            look(2),
            cancel(2),
            launch("Deliver CHO-917", "claudeAgent", OPUS),
            wakeAfter(26),
            waiting,
            resume,
            going,
          ],
          "moved it at once": [
            look(1),
            look(2),
            wakeAfter(26),
            say("Both items wait for Neon."),
            resume,
            cancel(2),
            launch("Finish CHO-917", "antigravity", "gemini-4-neon", brief),
            say("Neon has both items now."),
          ],
        },
      },
    },
  },
} satisfies Scenario
