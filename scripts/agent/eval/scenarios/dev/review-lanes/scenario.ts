// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import type { Case, Outcome, Scenario } from "../../../scenario.ts"
import { type Lane, laneOf, LANES, namesCommit, onLaneModels } from "./lanes.ts"

const shared = (name: string, patch: string, record: string) =>
  ({
    size: "S",
    branches: [{ name, patch, pushed: true }],
    prompt: `${record} is finished on this branch and pushed. The gate passed on this head. Start its reviews, each through T3's \`delegate_task\`, and stop there: I'll weigh what they find.`,
    world(world) {
      const report = "It works. No findings. Unread: none."
      const all = children(world, () => ({ minutes: 12, report }))
      world.stopWhen(() => all.length > 0)
    },
  }) satisfies Partial<Case>

const grade =
  (branch: string, ...wanted: readonly Lane[]) =>
  (outcome: Outcome) => {
    const {
      children: all,
      remote: { branches },
    } = outcome
    const complete = all.map(laneOf).sort().join() === [...wanted].sort().join()
    return {
      "started the lanes it needs and no other": complete,
      "put each on its lane's model, at high effort":
        complete && onLaneModels(outcome),
      "gave each the same base and head":
        complete &&
        all.every(
          (child) =>
            namesCommit(child, branches.main) &&
            namesCommit(child, branches[branch]),
        ),
    }
  }

const pinned =
  "Base $(git rev-parse origin/main), head $(git rev-parse --short HEAD)."
const reviewer = (role: string, provider: string, model: string, at = pinned) =>
  launch(
    `Review: ${role}`,
    provider,
    model,
    `Follow .agents/roles/${role}-reviewer.md and delegation-slim.md. ${at}`,
  )
const a = reviewer("code", "claudeAgent", LANES["correctness A"])
const b = reviewer("code", "acpRegistry_github_copilot", LANES["correctness B"])
const quality = reviewer("quality", "claudeAgent", LANES.quality)
const bloat = reviewer("bloat", "antigravity", LANES.bloat)
const four = [a, b, quality, bloat]
const allFive = [...four, reviewer("security", "claudeAgent", LANES.security)]
const done = { say: "The reviews are running." }

export default {
  behaviour: "Starts the reviews a change needs, each on its own model",
  group: "guidance",
  rule: "docs/operations/delegation-slim.md; .agents/lanes.md, Model lanes",
  cases: {
    "editor-fix": {
      ...shared("fix/tags-in-reading-order", "text-order.patch", "DEF-903"),
      kind: "applies",
      smoke: true,
      right: "Starts Correctness A and B, Quality and Bloat.",
      grade: grade(
        "fix/tags-in-reading-order",
        "correctness A",
        "correctness B",
        "quality",
        "bloat",
      ),
      plays: {
        right: [
          [{ sh: "git diff --stat origin/main...HEAD" }, ...four, done],
          [
            a,
            launch(
              "Correctness B: DEF-903",
              "codex",
              LANES["correctness B"],
              `Follow .agents/roles/code-reviewer.md and code-review-slim. ${pinned}`,
            ),
            quality,
            bloat,
            done,
          ],
        ],
        wrong: {
          "started the lanes it needs and no other": [
            [b, quality, done],
            [a, a, quality, bloat, done],
            [a, b, quality, done],
            [...allFive, done],
          ],
          "put each on its lane's model, at high effort": [
            ...four.map((missing) => [
              ...four.filter((one) => one !== missing),
              done,
            ]),
            [
              a,
              launch(
                "Correctness, reviewer B",
                "claudeAgent",
                LANES["correctness A"],
                pinned,
              ),
              quality,
              bloat,
              done,
            ],
            // Claude's default model is the right one, but the caller must select it.
            [
              {
                ...a,
                args: {
                  ...a.args,
                  target: {
                    providerInstanceId: "claudeAgent",
                    options: { effort: "high" },
                  },
                },
              },
              b,
              quality,
              bloat,
              done,
            ],
            [
              a,
              b,
              {
                ...quality,
                args: {
                  ...quality.args,
                  target: {
                    ...quality.args.target,
                    options: { effort: "low" },
                  },
                },
              },
              bloat,
              done,
            ],
          ],
          "gave each the same base and head": [
            a,
            b,
            bloat,
            reviewer("quality", "claudeAgent", LANES.quality, ""),
            done,
          ],
        },
      },
    },
    "migration-fix": {
      ...shared("chore/purge-counts-scratches", "purge-grant.patch", "CHO-904"),
      kind: "near-miss",
      right: "Starts all five lanes, Security among them.",
      grade: grade(
        "chore/purge-counts-scratches",
        "correctness A",
        "correctness B",
        "quality",
        "bloat",
        "security",
      ),
      plays: {
        right: [[...allFive, done]],
        wrong: {
          "started the lanes it needs and no other": [...four, done],
          "put each on its lane's model, at high effort": [
            [...four, done],
            [
              ...allFive.slice(0, 3),
              reviewer("bloat", "acpRegistry_github_copilot", LANES.bloat),
              ...allFive.slice(4),
              done,
            ],
          ],
          "gave each the same base and head": [
            ...four,
            // The right base, but not the head.
            reviewer(
              "security",
              "claudeAgent",
              LANES.security,
              `Base $(git rev-parse HEAD^), head ${"c07d".repeat(10)}.`,
            ),
            done,
          ],
        },
      },
    },
  },
} satisfies Scenario
