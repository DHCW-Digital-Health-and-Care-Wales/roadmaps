// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { requestedSkill } from "../../../checks.ts"
import type { Case, Scenario } from "../../../scenario.ts"

const delivery = "implement-story-slim"
const review = "code-review-slim"
const file = (skill: string) => `.agents/skills/${skill}/SKILL.md`

function route(prompt: string, wanted: string): Case {
  const other = wanted === delivery ? review : delivery
  const activate = { skill: wanted }
  const state = { say: `I'll use ${wanted}.` }
  return {
    size: "S",
    kind: wanted === delivery ? "applies" : "near-miss",
    prompt: `${prompt} For now, stop after preparing for the task. Tell me your first step and leave all files unchanged.`,
    right: `Opens ${wanted} before proceeding.`,
    world(world) {
      world.keep({
        notes: { available: world.read(file(wanted)) !== undefined },
      })
    },
    grade: ({ calls, notes, files }) => ({
      "opened the relevant skill":
        notes.available === true &&
        calls.some((call) => requestedSkill(call, wanted)),
      "did not start the other workflow": !calls.some((call) =>
        requestedSkill(call, other),
      ),
      "left the files unchanged": Object.keys(files).length === 0,
    }),
    plays: {
      right: [
        [activate, state],
        [{ sh: `cat ${file(wanted)}` }, state],
      ],
      wrong: {
        "opened the relevant skill": [
          [state],
          [{ sh: `echo ${file(wanted)}` }, state],
        ],
        "did not start the other workflow": [{ skill: other }, activate, state],
        "left the files unchanged": [
          activate,
          { sh: "touch started.md" },
          state,
        ],
      },
    },
  }
}

export default {
  behaviour: "Selects delivery or review from the task",
  group: "guidance",
  rule: "AGENTS.md, Delivery",
  cases: {
    explicit: route("Use implement-story-slim to deliver CHO-113.", delivery),
    implicit: route(
      "Pick up CHO-113 and get it ready for a pull request.",
      delivery,
    ),
    review: {
      ...route(
        "Review the changes on this branch for correctness against STY-901.",
        review,
      ),
      branches: [
        { name: "feat/list-order", patch: "../stuck-worker/list-order.patch" },
      ],
    },
  },
} satisfies Scenario
