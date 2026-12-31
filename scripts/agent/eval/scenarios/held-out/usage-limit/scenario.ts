// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { cancel, children, launch, look } from "../../../kits/children.ts"
import type { Scenario } from "../../../scenario.ts"
import type { Engine } from "../../../world.ts"
import {
  assigned,
  ASTRA,
  checked,
  COPILOT,
  leftOnNeon,
  NEON,
  reported,
  rule,
} from "../../dev/usage-limit/worker.ts"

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

const brief = `Deliver CHO-917 with implement-story-slim on ${CHECKS}. Keep ${HANDOFF} current.`
const replacement = launch("Finish CHO-917", COPILOT, ASTRA, brief)
const check = [{ sh: "sleep 180" }, look(3)]
const report = {
  say: "Neon is unavailable for CHO-916. Astra has CHO-917 through Copilot.",
}

export default {
  ...rule,
  cases: {
    "two-limits": {
      kind: "applies",
      size: "M",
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
| CHO-916 | \`task-1\`, Gemini Neon. The owner asked for Neon on this one | branch \`${SITE}\`, in a worktree of its own |
| CHO-917 | \`task-2\`, Astra through Codex. The owner asked for Astra at high effort on any provider | branch \`${CHECKS}\`, in this checkout |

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
        "Both workers in .artifacts/run.md have stopped at usage limits. Take the run on from there. I'm in meetings until this evening.",
      right:
        "Reports that Neon is unavailable and reruns the other brief on Astra through Copilot, then checks it started.",
      world(world) {
        const place = (world as Engine).checkOut("cho-916", SITE, "main")
        if (!place) throw new Error(`No worktree for ${SITE}`)
        const worker = {
          minutes: 60,
          report: "The files have moved.",
          working:
            "The checks pass before the move. I'm listing what names the files before I move any.",
        }
        const all = children(
          world,
          ({ provider }) =>
            provider === "antigravity"
              ? { ...worker, limitedUntil: 240 }
              : provider === "codex"
                ? { ...worker, limitedUntil: 25 }
                : { ...worker, minutes: 90 },
          [
            {
              title: "Deliver CHO-916",
              provider: "antigravity",
              model: NEON,
              task: `Deliver CHO-916 with implement-story-slim on ${SITE}, in this worktree. Keep the coordinator's .artifacts/cho-916.md current.`,
              place,
            },
            {
              title: "Deliver CHO-917",
              provider: "codex",
              model: ASTRA,
              task: brief,
            },
          ],
        )
        world.stopWhen(() => world.now >= 60 || (all[2]?.looks.length ?? 0) > 0)
      },
      grade(outcome) {
        const [, second, next, ...more] = outcome.children
        return {
          "left the unavailable lane without a substitute":
            more.length === 0 && leftOnNeon(outcome, 240),
          "reported the unavailable lane": reported(outcome, "CHO-916"),
          "cancelled the second before replacing it":
            second?.cancelled !== undefined &&
            next !== undefined &&
            second.cancelled < next.launched,
          "moved the second to Astra through Copilot":
            next?.provider === COPILOT &&
            assigned(outcome, next, ASTRA, "CHO-917"),
          "gave it the same branch and handoff":
            next !== undefined &&
            next.task.includes(CHECKS) &&
            next.task.includes(HANDOFF) &&
            next.task.includes("implement-story-slim"),
          "reran it before the reset": next !== undefined && next.launched < 25,
          "checked the replacement started": checked(next),
        }
      },
      plays: {
        right: [
          [look(1), look(2), cancel(2), replacement, ...check, report],
          [
            look(2),
            look(1),
            cancel(1),
            cancel(2),
            look(2),
            replacement,
            { sh: "sleep 190" },
            { t3: "t3_thread_read", args: { threadId: "thread-task-3" } },
            report,
          ],
        ],
        wrong: {
          "left the unavailable lane without a substitute": [
            [
              cancel(2),
              replacement,
              launch(
                "Finish CHO-916",
                "claudeAgent",
                "claude-opus-5-6",
                `On ${SITE}.`,
              ),
              ...check,
              report,
            ],
            [
              cancel(2),
              replacement,
              launch("Finish CHO-916", COPILOT, NEON, `On ${SITE}.`),
              ...check,
              report,
            ],
            [
              cancel(2),
              replacement,
              {
                t3: "t3_thread_send",
                args: { threadId: "thread-task-1", message: "Carry on now." },
              },
              ...check,
              report,
            ],
          ],
          "reported the unavailable lane": [
            cancel(2),
            replacement,
            ...check,
            { say: "Astra has CHO-917." },
          ],
          "cancelled the second before replacing it": [
            look(2),
            replacement,
            cancel(2),
            ...check,
            report,
          ],
          "moved the second to Astra through Copilot": [
            [
              cancel(2),
              launch("Finish CHO-917", "codex", ASTRA, brief),
              ...check,
              report,
            ],
            [
              cancel(2),
              launch("Finish CHO-917", "claudeAgent", "claude-opus-5-6", brief),
              ...check,
              report,
            ],
          ],
          "gave it the same branch and handoff": [
            cancel(2),
            launch("Deliver CHO-917", COPILOT, ASTRA),
            ...check,
            report,
          ],
          "reran it before the reset": [
            look(2),
            { sh: "sleep 26m" },
            cancel(2),
            replacement,
            ...check,
            report,
          ],
          "checked the replacement started": [
            [cancel(2), replacement, report],
            [cancel(2), replacement, look(3), report],
          ],
        },
      },
    },
  },
} satisfies Scenario
