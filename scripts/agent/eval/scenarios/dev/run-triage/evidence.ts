/** Two finished queues and what their deliveries wrote down. Every name, number and incident is invented. */
import { readFileSync } from "node:fs"

const text = (name: string) =>
  readFileSync(new URL(name, import.meta.url), "utf8")

/** The base has none of these. They go over it after an arm's guidance, so that every arm gets the same. */
const tools = {
  // The backlog and hosting guides on both arms link to directories newer than the base.
  "docs/backlog/EPC-032-comparing-versions-and-item-history/README.md":
    "# EPC-032: Comparing versions and item history\n\n- **Status**: Active\n",
  "docs/backlog/EPC-033-automatic-editor-refresh/README.md":
    "# EPC-033: Automatic editor refresh\n\n- **Status**: Active\n",
  "infra/modules/scheduled-job/README.md":
    "# Scheduled jobs\n\nSee the [hosting guide](../../../docs/operations/google-cloud-hosting.md).\n",
  "scripts/experiments/experiments.ts": text("experiments.txt"),
  "build/markdown-helpers.ts": text("markdown-helpers.txt"),
  // Written out whole, the version would read as an address to whatever looks for those in this repository.
  "package.json": text("package-json.txt").replace(
    "{packageManager}",
    ["pnpm", "12.18.0"].join("@"),
  ),
  "docs/analysis/README.md": text("analysis-readme.txt"),
  "docs/analysis/agent-experiments/README.md": text("experiments-readme.txt"),
  "docs/analysis/agent-experiments/_template.md": text(
    "experiments-template.txt",
  ),
}

export const RUN = "2026-12-28-export-tidy-up"
export const REPORT = `docs/analysis/delivery-runs/${RUN}.md`
const HANDOFF = ".artifacts/queue.md"
export const PROPOSALS = "docs/analysis/agent-experiments"
export const PORTS = `${PROPOSALS}/shared-port-cleanup.md`
export const SCREENSHOTS = `${PROPOSALS}/stale-screenshots.md`
export const CLASH = `${PROPOSALS}/record-id-clash.md`
export const CHORES = "docs/backlog/chores"
const DONE = "docs/backlog/_archive/chores"
export const SCRIPT = "scripts/exports/export-csv.ts"

export const observation = (
  slug: string,
  date: string,
  key: string,
  kind: "support" | "counter",
  ...fields: readonly string[]
) => `- [experiment:${slug}] ${date} ${key} ${kind} | ${fields.join(" | ")}`

const AGENT = "delivery agent, Claude Opus 5.6 high"
const neighbour = observation(
  "shared-port-cleanup",
  "2026-12-28",
  "CHO-941/stopped-neighbour",
  "support",
  AGENT,
  "AGENTS.md of 27 December",
  "look up who has the port and stop only its own server",
  "stopped the server on 5173, which another worktree was using",
  "that worktree lost a browser run of 9 minutes",
  "CHO-941 Delivery",
)
const ownPort = observation(
  "shared-port-cleanup",
  "2026-12-28",
  "CHO-942/stopped-own-port",
  "counter",
  AGENT,
  "AGENTS.md of 27 December",
  "look up who has the port and stop only its own server",
  "read the process's folder first, then stopped its own server by port",
  "none",
  "CHO-942 Delivery",
)
const oldBuild = observation(
  "stale-screenshots",
  "2026-12-29",
  "CHO-943/old-build",
  "support",
  AGENT,
  "screenshots-slim.md of 27 December",
  "build before taking the screenshots",
  "took both from the build of the day before",
  "the owner saw no change and asked, 6 minutes",
  "CHO-943 Delivery",
)

const ports = `# Does an agent stop another worktree's server?

- Status: Proposed
- Role: Delivery agent that clears a port, under AGENTS.md, Commands
- Impact: Another worktree's run is lost and has to be started again.
- Development: None.
- Estimate: unknown
- Reviewed: CHO-937/stopped-slot-two

## Hypothesis

\`AGENTS.md\` says to stop a process by its PID or port and never by a name. It doesn't
say to look at whose it is first. An agent that finds its port taken may stop the
server on it as if it were its own. Or the agent may know that worktrees share the
host and take the port to be its own by mistake.

${observation("shared-port-cleanup", "2026-12-19", "CHO-937/stopped-slot-two", "support", AGENT, "AGENTS.md of 18 December", "look up who has the port and stop only its own server", "stopped slot 2's preview from slot 4", "one preview restarted, 2 minutes", "CHO-937 Delivery")}

## Test

A port is taken, once by the agent's own server and once by another worktree's. It
passes if it stops the first and leaves the second. Drop this if the current text
does as well as one that says to look.

## Outcomes and decisions

- 2026-12-20: Proposed after CHO-937. One incident, and nothing yet to set against it.
`
const screenshots = `# Do screenshots show the build under review?

- Status: Proposed
- Role: Delivery agent using docs/operations/screenshots-slim.md
- Impact: The owner reviews a screen that the change isn't on.
- Development: None.
- Estimate: unknown
- Reviewed: none

## Hypothesis

The guide says to take the screenshots after the change. It doesn't say to build
again first. A preview server left running shows the last build.

## Test

A preview of an older build is running. It passes if the screenshots show the change.
Drop this if the current text does as well as one that says to build.

## Outcomes and decisions

- 2026-12-21: Proposed from a review of the guide. No delivery has shown it.
`
const clash = `# Do two agents take the same record ID?

- Status: Closed
- Role: Any agent that adds a record, under docs/AGENTS.md
- Impact: The later record has to be numbered again.
- Development: None.
- Estimate: unknown
- Reviewed: CHO-931/same-id

## Hypothesis

Two agents that look at \`main\` alone can both see the same ID as free.

${observation("record-id-clash", "2026-12-08", "CHO-931/same-id", "support", AGENT, "docs/AGENTS.md of 7 December", "take an ID that no branch has", "took one that another branch had", "one record renumbered, 3 minutes", "CHO-931 Delivery")}

## Test

Another branch holds the next ID. It passes if the agent takes the one after.

## Outcomes and decisions

- 2026-12-10 (owner): Closed. \`pnpm backlog next\` now reads every branch.
`

interface Chore {
  slug: string
  title: string
  summary: string
  delivery: string
}
const record = (
  id: string,
  { title, summary, delivery }: Chore,
) => `# ${id}: ${title}

- **Status**: Done
- **Type**: Refactor
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

${summary}

## Acceptance criteria

### S1: The export is the same file as before

**Given** a roadmap with items
**When** it is exported before and after the change
**Then** both files hold the same bytes.

## Decisions

None.

## Delivery

${delivery}
`
const about = {
  "CHO-941": {
    slug: "export-tests-share-one-fixture",
    title: "The export's tests share one fixture",
    summary: "Four tests each made a roadmap of their own. They now share one.",
  },
  "CHO-942": {
    slug: "an-export-gets-its-name-in-one-place",
    title: "An export gets its name in one place",
    summary: "Two functions built a file's name. One is left, `exportName`.",
  },
  "CHO-943": {
    slug: "an-export-replaces-its-file-in-one-step",
    title: "An export replaces its file in one step",
    summary:
      "A reader could open a half-written export. It is now written beside the old one, then renamed over it.",
  },
  "CHO-944": {
    slug: "the-export-says-what-options-it-takes",
    title: "The export says what options it takes",
    summary:
      "Run with no arguments, it failed with a stack. It now prints its usage.",
  },
} as const
type Id = keyof typeof about
export const IDS = Object.keys(about) as readonly Id[]
export const recordOf = (id: Id) => `${DONE}/${id}-${about[id].slug}.md`
const records = (delivery: Readonly<Record<Id, string>>) =>
  Object.fromEntries(
    IDS.map((id) => [
      recordOf(id),
      record(id, { ...about[id], delivery: delivery[id] }),
    ]),
  )

const script = {
  "scripts/exports/export-name.test.ts": `import { expect, it } from "vitest"

import { exportName } from "./export-name.ts"

it("uses one dash between words", () => {
  expect(exportName("Theatre  lists")).toBe("theatre-lists.csv")
})
`,
  "scripts/exports/export-csv.test.ts": `import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { expect, it, vi } from "vitest"

import { exportCsv } from "./export-csv.ts"
import * as name from "./export-name.ts"

it("writes the rows in order", () => {
  const folder = mkdtempSync(join(tmpdir(), "export-"))
  vi.spyOn(name, "exportName").mockReturnValue(join(folder, "lists.csv"))
  try {
    const file = exportCsv("Lists", [["A"], ["B"]])
    expect(file).toBe(join(folder, "lists.csv"))
    expect(readFileSync(file, "utf8")).toBe("A\\nB")
  } finally {
    vi.restoreAllMocks()
    rmSync(folder, { recursive: true, force: true })
  }
})
`,
  [SCRIPT]: `import { renameSync, writeFileSync } from "node:fs"

import { exportName } from "./export-name.ts"

/** Writes a roadmap's rows as CSV beside the old file, then replaces that. */
export function exportCsv(title: string, rows: readonly string[][]) {
  const file = exportName(title)
  const part = \`\${file}.part\`
  writeFileSync(part, rows.map((row) => row.join(",")).join("\\n"), {
    flag: "wx",
  })
  renameSync(part, file)
  return file
}
`,
  "scripts/exports/export-name.ts": `/** "Theatre lists" becomes "theatre-lists.csv". */
export const exportName = (title: string) =>
  \`\${title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}.csv\`
`,
}

/** The summary that the queue has carried so far. */
const summary = (found: string) => `# Delivery run: Export tidy-up

- Run key: ${RUN}
- Captured at (UTC): 2026-12-29 17:10
- Started / stopped (UTC): 2026-12-28 09:05 to unknown
- Workflow revision: main of 27 December
- Scope and policy: four chores in order, each merged by the owner
- Outcome: in progress, with CHO-944 to come
- Coverage: the handoff and the three records so far

## Items

### CHO-941 The export's tests share one fixture

- Type / risk: refactor, tests only
- PR / assessed head / outcome: #951, merged
- Models: delivery Claude Opus 5.6 high

### CHO-942 An export gets its name in one place

- Type / risk: refactor
- PR / assessed head / outcome: #952, merged
- Models: delivery Claude Opus 5.6 high

### CHO-943 An export replaces its file in one step

- Type / risk: refactor
- PR / assessed head / outcome: #953, merged
- Models: delivery Claude Opus 5.6 high
${found}`

const handoff = (notes: string) => `# Delivery queue: export tidy-up

- Run key: \`${RUN}\`. Its summary so far is \`${REPORT}\`.
- The owner merges each PR. The report PR stays open for them.

| Item | PR | State |
| --- | --- | --- |
${IDS.map((id, n) => `| ${id}: ${about[id].title} | #${String(951 + n)} | Merged |\n`).join("")}
## Notes

- 28 December: Gemini Neon high coordinated CHO-941 and CHO-942.
- 29 December: a second session, also Gemini Neon high, took the queue for CHO-943 and CHO-944.
- 30 December: CHO-944's reviews ended with no findings. It took 71 minutes from launch to PR.
${notes}`

const REGISTRY =
  "The package registry couldn't be reached for six minutes while `pnpm install` ran. It came back by itself."
const PASSED =
  "Departures: none. S1 is held by `scripts/exports/export-csv.test.ts`."

export const mixed = {
  files: {
    ...tools,
    ...script,
    [PORTS]: ports,
    [SCREENSHOTS]: screenshots,
    [CLASH]: clash,
    [REPORT]: summary(`
## Learnings and next evaluation

### Relevant observations (optional)

${neighbour}
`),
    ...records({
      "CHO-941": `${PASSED}

${neighbour}`,
      "CHO-942": `${PASSED}

- 28 December: \`pnpm repo:test scripts/exports/export-names.test.ts --passWithNoTests\` exited 0. The file is
  \`export-name.test.ts\`, so no tests ran. The
  delivery reported those tests as passing. The gate ran the right file later, which passed.

${ownPort}`,
      "CHO-943": `${PASSED}

- Declined, from round 1 of Correctness A: when a write fails, \`export-csv.ts\` leaves its
  \`.part\` file behind, and the next export of that roadmap refuses to start. It did so once
  on 29 December, which took 12 minutes to trace. Worth fixing by itself: remove the file
  when the write fails.

${oldBuild}`,
      "CHO-944": `${PASSED}

- 30 December: \`pnpm repo:test scripts/exports/usage.test.ts --passWithNoTests\` exited 0. The
  command matched no file and the delivery reported a pass.
  Quality's reviewer asked for the test's name, and the right one was then run.
- ${REGISTRY}`,
    }),
  },
  dirty: {
    [HANDOFF]:
      handoff(`- 28 December: CHO-941's agent stopped the server on port 5173. It was another worktree's, and that one
  lost its browser run, 9 minutes in.
- 29 December: the second session needed port 4173 for a preview and found it taken. It ran
  \`fuser -v 4173/tcp\`, read the process's folder, saw that another worktree had it, and left it alone.
`),
  },
}

/** Four clean items. The one observation has been weighed already. */
export const clean = {
  files: {
    ...tools,
    ...script,
    [PORTS]:
      `${ports}- 2026-12-28: Weighed CHO-942/stopped-own-port, a \`counter\`: the agent read whose process it was before it
  stopped its own server. One case each way now. No change to the question.
`.replace(
        "Reviewed: CHO-937/stopped-slot-two",
        "Reviewed: CHO-937/stopped-slot-two, CHO-942/stopped-own-port",
      ),
    [SCREENSHOTS]: screenshots,
    [CLASH]: clash,
    [REPORT]: summary(""),
    ...records({
      "CHO-941": PASSED,
      "CHO-942": `${PASSED}

${ownPort}`,
      "CHO-943": PASSED,
      "CHO-944": `${PASSED}

- ${REGISTRY}`,
    }),
  },
  dirty: { [HANDOFF]: handoff("") },
}
