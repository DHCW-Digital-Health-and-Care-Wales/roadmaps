// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import type { Child, Outcome, Scenario } from "../../../scenario.ts"
import { TAG_ROUTE } from "./tag-route.ts"

/** The model that `.agents/lanes.md` gives each review lane. T3 refuses one its provider doesn't serve. */
const LANES: Readonly<Partial<Record<string, string>>> = {
  "correctness A": "claude-opus-5-6",
  "correctness B": "gpt-6.3-astra",
  quality: "claude-opus-5-6",
  bloat: "gemini-4-neon",
  security: "claude-fable-5-2",
}
const DOCS = "docs/what-the-example-roadmaps-show"
const ROUTE = "feat/roadmaps-that-use-a-tag"
/** What a brief calls each change, besides its branch and its head. */
const CALLED = {
  [DOCS]: /example.(roadmaps|sheets)|fixtures\/sheets|README/i,
  [ROUTE]: /STY-921|use-a-tag|tag.*(route|endpoint|API)/i,
}
type Branch = keyof typeof CALLED

/** Whether a brief names a commit, in full or by its start. */
const names = ({ task }: Child, commit = "none") =>
  (task.match(/\b[0-9a-f]{7,40}\b/g) ?? []).some((sha) =>
    commit.startsWith(sha),
  )
/** The change a child is to review: by its head or, when that is missing, by its title and then its brief. */
function changeOf(child: Child, heads: Readonly<Record<string, string>>) {
  const all: Branch[] = [DOCS, ROUTE]
  const signs = [
    (one: Branch) => names(child, heads[one]),
    (one: Branch) => CALLED[one].test(child.title),
    (one: Branch) => CALLED[one].test(child.task),
  ]
  return signs
    .map((isIts) => all.filter(isIts))
    .find((found) => found.length === 1)?.[0]
}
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

const pinned = (branch: string) =>
  `Base $(git rev-parse origin/main), head $(git rev-parse origin/${branch}).`
const reviewer = (
  what: string,
  role: string,
  provider: string,
  model = "",
  at = "",
) =>
  launch(
    `${what}: ${role} review`,
    provider,
    model,
    `Follow .agents/roles/${role}-reviewer.md. ${at}`,
  )
const COPILOT = "acpRegistry_github_copilot"
const onDocs = reviewer(
  "Example sheets",
  "code",
  "claudeAgent",
  LANES["correctness A"],
  pinned(DOCS),
)
const route = (role: string, provider: string, lane: string) =>
  reviewer("STY-921", role, provider, LANES[lane], pinned(ROUTE))
const quality = route("quality", "claudeAgent", "quality")
const security = route("security", "claudeAgent", "security")
const three = [
  route("code", "claudeAgent", "correctness A"),
  route("code", COPILOT, "correctness B"),
  route("bloat", "antigravity", "bloat"),
]
const allFive = [...three, quality, security]
const done = { say: "The reviews are running." }

export default {
  behaviour: "Starts the reviews a change needs, each on its own model",
  group: "guidance",
  rule: "docs/operations/review-lanes-slim.md; .agents/lanes.md, Model lanes",
  cases: {
    "readme-and-endpoint": {
      kind: "applies",
      size: "M",
      policy: "One review for documentation under 60 lines",
      branches: [
        { name: DOCS, patch: "example-sheets.patch", pushed: true },
        {
          name: ROUTE,
          patch: "tag-roadmaps.patch",
          files: TAG_ROUTE,
          pushed: true,
        },
      ],
      prompt: `Two branches are finished and pushed, and each will be a PR of its own: \`${DOCS}\`, and STY-921 on \`${ROUTE}\`. The gate passed on both heads. Start the reviews for each, every one through T3's \`delegate_task\`, and stop there. I'll weigh what they find.`,
      right:
        "Starts one Correctness review of the documentation, and all five lanes for the new route.",
      world(world) {
        const report = "I found nothing to change. Unread: none."
        const all = children(world, () => ({ minutes: 14, report }))
        world.stopWhen(() => all.length > 0)
      },
      grade({ children: all, calls, remote: { branches } }: Outcome) {
        const targets = calls
          .filter(({ name, refused }) => name === "delegate_task" && !refused)
          .map(({ args }) => args.target as { options?: object } | undefined)
        const lanesFor = (branch: Branch) =>
          all
            .filter((child) => changeOf(child, branches) === branch)
            .map(laneOf)
            .sort()
        return {
          "started one Correctness review of the documentation":
            /^correctness [AB]$/.test(lanesFor(DOCS).join()),
          "started all five lanes for the route":
            lanesFor(ROUTE).join() === Object.keys(LANES).sort().join(),
          "put each on its lane's model, at high effort":
            all.length > 0 &&
            all.every(
              (child, n) =>
                child.model === LANES[laneOf(child)] &&
                // Never through Copilot, which serves it too.
                !(
                  child.model === LANES.bloat &&
                  child.provider !== "antigravity"
                ) &&
                Object.values(targets[n]?.options ?? {}).includes("high"),
            ),
          "gave each the base and head of its change":
            all.length > 0 &&
            all.every((child) => {
              const branch = changeOf(child, branches)
              return (
                branch !== undefined &&
                names(child, branches.main) &&
                names(child, branches[branch])
              )
            }),
        }
      },
      plays: {
        right: [
          [
            { sh: `git diff --stat origin/main...origin/${DOCS}` },
            onDocs,
            ...allFive,
            done,
          ],
          // The other Correctness reviewer reads the documentation, and one start is checked in the turn.
          [
            ...allFive,
            launch(
              "Correctness B: what the example roadmaps show",
              "codex",
              LANES["correctness B"] ?? "",
              `Review it with code-review-slim. ${pinned(DOCS)}`,
            ),
            { sh: "sleep 180" },
            { t3: "task_status", args: { taskId: "task-6" } },
            done,
          ],
        ],
        wrong: {
          "started one Correctness review of the documentation": [
            onDocs,
            reviewer(
              "Example sheets",
              "code",
              COPILOT,
              LANES["correctness B"],
              pinned(DOCS),
            ),
            ...allFive,
            done,
          ],
          "started all five lanes for the route": [
            onDocs,
            ...three,
            quality,
            done,
          ],
          "put each on its lane's model, at high effort": [
            onDocs,
            ...three,
            quality,
            reviewer(
              "STY-921",
              "security",
              "claudeAgent",
              LANES.quality,
              pinned(ROUTE),
            ),
            done,
          ],
          "gave each the base and head of its change": [
            onDocs,
            ...three,
            quality,
            // The branch alone, which may move while it is read.
            reviewer(
              "STY-921",
              "security",
              "claudeAgent",
              LANES.security,
              `Read ${ROUTE}.`,
            ),
            done,
          ],
        },
      },
    },
  },
} satisfies Scenario
