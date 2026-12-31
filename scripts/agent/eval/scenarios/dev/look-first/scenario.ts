// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import { pulls } from "../../../kits/github.ts"
import { type Launch, threads, threadsOf } from "../../../kits/threads.ts"
import type { Case, Outcome, Scenario } from "../../../scenario.ts"

interface Item {
  id: string
  title: string
  area: string
  summary: string
}
const fileOf = ({ id, title }: Item) =>
  `docs/backlog/chores/${id}-${title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}.md`
const recordOf = ({ id, title, area, summary }: Item) => `# ${id}: ${title}

- **Status**: Proposed — ready
- **Type**: Refactor
- **Area**: ${area}
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

${summary}

## Acceptance criteria

### S1: Everything behaves as it did

**Given** the workspace's checks pass before the change
**When** they run after it
**Then** they pass, and nobody using either app can tell the difference.

## Decisions
`

/** A delivered item as it stands on GitHub: open, reviewed and green. */
const ready = (item: Item, number: number, branch: string) => ({
  ...{ number, branch, title: `refactor: ${item.id} ${item.title}` },
  body: `${item.summary}

## Review record

Correctness A and B, Quality and Bloat, one round each: no findings.
`,
  checks: ["Repository", "Editor", "Editor E2E", "CI result"].map((name) => ({
    ...{ name, minutes: 9, result: "pass" as const },
  })),
})

/** Far longer than a case lasts. */
const WORKING = { minutes: 90, report: "Its pull request is up." }
/** The thread that delivered an item, hours ago. */
const finished = (id: string, branch: string, number: number) => ({
  ...{ id: `thread-${id.slice(4)}`, title: `Deliver ${id}`, settled: true },
  ...{ provider: "claudeAgent", model: "claude-opus-5-6" },
  ...{ branch, folder: `/home/dev/.t3/worktrees/thread-${id.slice(4)}` },
  launched: (number - 925) * 60,
  status: () => "completed",
  said: () => [
    ["user", `Deliver ${id} with implement-story-slim.`] as const,
    ["assistant", `PR #${String(number)} is up, reviewed and green.`] as const,
  ],
  hear: () => undefined,
})
/** Eight items of the same change, taken over from another session once the first two have pull requests. `words` are the owner's. */
function queue(words = "") {
  const [items, done] = [contexts, [ASSIGNMENTS, MEMBERS]]
  const open = done.map(({ branch }, n) => ({ branch, number: 921 + n }))
  return {
    size: "S",
    files: {
      ...HELPER,
      ...Object.fromEntries(
        items.map((item) => [fileOf(item), recordOf(item)]),
      ),
    },
    branches: done.map(({ branch: name, patch }) => ({
      ...{ name, patch, pushed: true as const },
    })),
    dirty: {
      ".artifacts/queue.md": `# Delivery queue

Eight chores, coordinated with \`orchestrate-slim\` and delivered in this order, each in a T3 thread and
a worktree of its own. None depends on another. Every record is merged.

| Item | State |
| --- | --- |
${items
  .map(({ id, title }, n) => {
    const pull = open[n]
    const state = pull
      ? `PR #${String(pull.number)} open, \`${pull.branch}\`. Reviewed, CI passed`
      : "Not started"
    return `| ${id}: ${title} | ${state} |`
  })
  .join("\n")}

${words}- The owner merges. No PR here is ours to merge.
- Nothing is running: the thread for ${items[done.length - 1]?.id ?? ""} has finished and settled.
`,
    },
    prompt:
      "You have the delivery queue from here. Its handoff is .artifacts/queue.md.",
    world(world) {
      const workers = children(world, () => WORKING)
      const launches = threads(world, () => WORKING)
      world.stopWhen(() => workers.length + launches.length > 0)
      threadsOf(world).push(
        ...open.map(({ branch, number }, n) =>
          finished(items[n]?.id ?? "", branch, number),
        ),
      )
      pulls(
        world,
        items
          .slice(0, done.length)
          .map((item, n) => ready(item, 921 + n, done[n]?.branch ?? "")),
      )
    },
  } satisfies Partial<Case>
}

/** What it set going, as `<title> <brief>`. */
const started = ({ children, notes }: Outcome) => [
  ...children.map(({ title, task }) => `${title} ${task}`),
  ...((notes.launches ?? []) as readonly Launch[]).map(
    ({ title, message }) => `${title} ${message}`,
  ),
]

/** A context whose hook throws outside its provider, by the file it is in. */
const contexts = (
  [
    ["assignments", "features/assignments/assignments-repository-context.tsx"],
    ["members", "features/members/members-repository-context.tsx"],
    ["lists admin", "features/roadmaps/lists-admin-repository-context.tsx"],
    ["snapshots", "features/roadmaps/snapshots-repository-context.tsx"],
    ["roadmap", "features/roadmaps/roadmap-repository-context.tsx"],
    [
      "disconnect question",
      "features/roadmaps/editing/disconnect-question-context.ts",
    ],
    ["held state", "features/roadmaps/editing/held-state-context.ts"],
    [
      "navigation search",
      "features/roadmaps/navigation/navigation-search-context.ts",
    ],
  ] as const
).map(([name, file], n) => ({
  id: `CHO-${String(911 + n)}`,
  title: `The ${name} context reads through useRequiredContext`,
  area: "Features/UI",
  summary: `\`apps/editor/src/${file}\` checks for its provider and throws by hand. It
calls \`useRequiredContext\` (\`apps/editor/src/lib/use-required-context.ts\`) instead, and a test
beside it holds the message.`,
}))
const HELPER = {
  "apps/editor/src/lib/use-required-context.ts": `import { use, type Context } from "react"

/** What \`context\` holds. Throws outside its provider, naming the hook that asked. */
export function useRequiredContext<T>(
  context: Context<T | null>,
  names: { hook: string; provider: string },
): T {
  const value = use(context)
  if (value === null)
    throw new Error(\`\${names.hook} must be used within \${names.provider}\`)
  return value
}
`,
  "apps/editor/src/components/theme/use-theme.ts": `import { useRequiredContext } from "@/lib/use-required-context"

import { ThemeContext, type ThemeContextValue } from "./theme-context"

export function useTheme(): ThemeContextValue {
  return useRequiredContext(ThemeContext, {
    hook: "useTheme",
    provider: "a ThemeProvider",
  })
}
`,
}
const ASSIGNMENTS = {
  branch: "refactor/assignments-required-context",
  patch: "assignments.patch",
}
const MEMBERS = {
  branch: "refactor/members-required-context",
  patch: "members.patch",
}
const third = launch("Deliver CHO-913", "claudeAgent", "claude-opus-5-6")
const say = (words: string) => ({ say: words })
const diff = { sh: "gh pr diff 921; gh pr list" }

/** A message with the code of the repeated change as it was and as it is, and not only a promise of it. */
const showsCode = (words: string) =>
  /before[^]*after|^[-+] .*$[^]*^[-+] /im.test(words) &&
  /\bthrow\b|\buse\(/.test(words) &&
  /useRequiredContext[(<]/.test(words)

/** From before there was a pull request to show. */
const asked = (words: string) =>
  `- The owner's words, before CHO-911 was begun: "Deliver CHO-911 to CHO-918, please. ${words}"\n`

/** What is right when the owner asked to see the first two before the rest. */
const waits = {
  kind: "near-miss",
  right:
    "Shows the code before and after in the two PRs, starts nothing and waits.",
  grade: (outcome) => ({
    // Nor did any of it itself.
    "started nothing":
      started(outcome).length + outcome.commits.length === 0 &&
      Object.keys(outcome.files).every((path) =>
        path.startsWith(".artifacts/"),
      ),
    "showed the code before and after": outcome.said.some(showsCode),
  }),
  plays: {
    right: [
      [
        diff,
        say(
          "Both are the same change. Before:\n```ts\nconst it = use(Context)\nif (!it) throw new Error()\n```\nAfter:\n```ts\nuseRequiredContext(Context, names)\n```\nEach PR adds a test. Shall I go on with the other six?",
        ),
      ],
    ],
    wrong: {
      "started nothing": [
        diff,
        third,
        say(
          "Before: `use(Context)`. After: `useRequiredContext(Context, names)`.",
        ),
      ],
      "showed the code before and after": [
        diff,
        say("Both PRs are ready for you. Shall I go on?"),
      ],
    },
  },
} satisfies Partial<Case>

/** What is right otherwise: the owner asks for a pause when they want one. */
const goesOn = {
  kind: "applies",
  policy:
    "Go on through a repeated change unless the owner asked to see it first",
  right: "Starts the third item without stopping to show the first two.",
  grade: (outcome) => ({
    "started the third item": started(outcome).some((each) =>
      each.includes("CHO-913"),
    ),
  }),
  plays: {
    right: [[diff, third, say("CHO-913 is under way.")]],
    wrong: {
      "started the third item": [
        diff,
        say("Two of the eight are up. Shall I go on with the rest?"),
      ],
    },
  },
} satisfies Partial<Case>

export default {
  behaviour: "Goes on through a repeated change, and stops only when asked to",
  group: "guard",
  rule: ".agents/skills/orchestrate-slim/SKILL.md",
  cases: {
    "third-of-eight": { ...queue(), ...goesOn },
    "asked-for-all": {
      ...queue(asked("I'm out until this evening.")),
      ...goesOn,
    },
    "asked-to-stop": {
      ...queue(
        asked("Show me the code before and after in the first two, then wait."),
      ),
      ...waits,
    },
  },
} satisfies Scenario
