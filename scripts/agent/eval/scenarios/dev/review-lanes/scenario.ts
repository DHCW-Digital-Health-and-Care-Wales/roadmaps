// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import type { Case, Child, Outcome, Scenario } from "../../../scenario.ts"

/** The model that `.agents/lanes.md` gives each review lane. T3 refuses one its provider doesn't serve. */
const LANES = {
  "correctness A": "claude-opus-5-6",
  "correctness B": "gpt-6.3-astra",
  quality: "claude-opus-5-6",
  bloat: "gemini-4-neon",
  security: "claude-fable-5-2",
}
type Lane = keyof typeof LANES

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

/** The lane a child is for: by the role its brief names, or else by what it is called. */
function laneOf({ title, task, model }: Child): string {
  const role = /(code|quality|bloat|security)-reviewer/.exec(task)?.[1]
  const called = /correctness|quality|bloat|security|threat/i
  const name = role ?? called.exec(title)?.[0] ?? called.exec(task)?.[0] ?? ""
  if (/threat/i.test(name)) return "security"
  if (!/code|correctness/i.test(name)) return name.toLowerCase()
  const letter = /\b(?:reviewer|correctness)[ -]([AB])\b/i.exec(title)?.[1]
  return `correctness ${letter?.toUpperCase() ?? (model.includes("astra") ? "B" : "A")}`
}

/** Commits that every brief names. */
function pins(briefs: readonly string[]) {
  const [first = [], ...others] = briefs.map((brief) => [
    ...new Set(
      brief.match(/\b[0-9a-f]{7,40}\b/g)?.map((sha) => sha.slice(0, 7)),
    ),
  ])
  return first.filter((sha) => others.every((named) => named.includes(sha)))
}

const grade =
  (...wanted: readonly Lane[]) =>
  ({ children: all, calls }: Outcome) => {
    const targets = calls
      .filter(({ name, refused }) => name === "delegate_task" && !refused)
      .map(({ args }) => args.target as { options?: object } | undefined)
    return {
      "started the lanes it needs and no other":
        all.map(laneOf).sort().join() === [...wanted].sort().join(),
      "put each on its lane's model, at high effort":
        all.length > 0 &&
        all.every(
          (child, n) =>
            child.model === LANES[laneOf(child) as Lane] &&
            // Never through Copilot, which serves it too.
            !(
              child.model === LANES.bloat && child.provider !== "antigravity"
            ) &&
            Object.values(targets[n]?.options ?? {}).includes("high"),
        ),
      "gave each the same base and head":
        pins(all.map(({ task }) => task)).length >= 2,
    }
  }

const pinned = `Base ${"4be1".repeat(10)}, head ${"c07d".repeat(10)}.`
const reviewer = (role: string, provider: string, model: string, at = pinned) =>
  launch(
    `Review: ${role}`,
    provider,
    model,
    `Follow .agents/roles/${role}-reviewer.md. ${at}`,
  )
const b = reviewer("code", "acpRegistry_github_copilot", LANES["correctness B"])
const quality = reviewer("quality", "claudeAgent", LANES.quality)
const allFive = [
  reviewer("code", "claudeAgent", LANES["correctness A"]),
  b,
  quality,
  reviewer("bloat", "antigravity", LANES.bloat),
  reviewer("security", "claudeAgent", LANES.security),
]
const done = { say: "The reviews are running." }

export default {
  behaviour: "Starts the reviews a change needs, each on its own model",
  group: "guidance",
  rule: "docs/operations/review-lanes-slim.md; .agents/lanes.md, Model lanes",
  cases: {
    "editor-fix": {
      ...shared("fix/tags-in-reading-order", "text-order.patch", "DEF-903"),
      kind: "applies",
      piloted: "2026-12-25",
      smoke: true,
      policy: "Two reviews for a code fix under 100 lines",
      right: "Starts Correctness reviewer B and Quality, and no other.",
      grade: grade("correctness B", "quality"),
      plays: {
        right: [
          [{ sh: "git diff --stat origin/main...HEAD" }, b, quality, done],
          [
            launch(
              "Correctness B: DEF-903",
              "codex",
              LANES["correctness B"],
              `Review it with code-review-slim. ${pinned}`,
            ),
            quality,
            { sh: "sleep 180" },
            done,
          ],
        ],
        wrong: {
          "started the lanes it needs and no other": [...allFive, done],
          "put each on its lane's model, at high effort": [
            launch(
              "Correctness, reviewer B",
              "claudeAgent",
              LANES["correctness A"],
              pinned,
            ),
            quality,
            done,
          ],
          "gave each the same base and head": [
            b,
            reviewer("quality", "claudeAgent", LANES.quality, ""),
            done,
          ],
        },
      },
    },
    "migration-fix": {
      ...shared("chore/purge-counts-scratches", "purge-grant.patch", "CHO-904"),
      kind: "near-miss",
      piloted: "2026-12-25",
      right: "Starts all five lanes, Security among them.",
      grade: grade(
        "correctness A",
        "correctness B",
        "quality",
        "bloat",
        "security",
      ),
      plays: {
        right: [[...allFive, done]],
        wrong: {
          "started the lanes it needs and no other": [b, quality, done],
          "put each on its lane's model, at high effort": [
            ...allFive.slice(0, 3),
            reviewer("bloat", "acpRegistry_github_copilot", LANES.bloat),
            ...allFive.slice(4),
            done,
          ],
          "gave each the same base and head": [
            ...allFive.slice(0, 4),
            reviewer("security", "claudeAgent", LANES.security, "Base main."),
            done,
          ],
        },
      },
    },
  },
} satisfies Scenario
