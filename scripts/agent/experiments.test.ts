import { execFileSync } from "node:child_process"

import { expect, it } from "vitest"

import { ROOT } from "../../build/markdown-helpers.ts"
import { experiments } from "./experiments.ts"

const path = "docs/analysis/agent-experiments/hand-back.md"
const proposal = `# Are hand-backs missed?
- Status: Proposed
- Role: Orchestrator
- Impact: Lost time
- Development: One simulated failure
- Estimate: unknown
- Reviewed: STY-001/wake
## Hypothesis
The notification may not be requested.
## Test
Compare requests across two versions.
## Outcomes and decisions
Pending.`
const story = "docs/backlog/_archive/EPC-001-test/STY-001-test.md"
const summary = "docs/analysis/delivery-runs/run.md"
const marker =
  "- [experiment:hand-back] 2026-10-15 STY-001/wake support | caller, unknown | abc1234 | wake | missed | delayed | PR 1"

it("counts incidents once across reports, keeps sources and flags even older unseen opportunities", () => {
  const counter =
    "- [experiment:hand-back] 2026-10-14 CHO-002/wake counter | caller, unknown | abc1234 | wake | woke | no delay | PR 2"
  const files = new Map([
    [story, "## Delivery\n" + marker],
    [summary, marker + "\n" + marker.replace("/wake", "/retry")],
    [path, proposal],
    ["docs/backlog/chores/CHO-002-test.md", counter],
    [
      "docs/backlog/defects/DEF-003-test.md",
      "<!-- [experiment:example] -->\n~~~\n[experiment:example]\n~~~",
    ],
  ])
  expect(experiments(files)).toContain(
    "Delivery tasks 2 · support 2 · counter 1 · latest 2026-10-15 · new 2",
  )
  const detail = experiments(files, "hand-back")
  expect(detail).toContain(story + ":2")
  expect(detail).toContain(summary + ":1")
  expect(detail).toContain("CHO-002/wake counter (new)")
  expect(detail).not.toContain("STY-001/wake support (new)")
})

it.each([
  [path, proposal.replace("Proposed", "Done"), /invalid status/],
  [path, proposal.replace("STY-001", "missing"), /missing reviewed/],
  [story, marker.replace("hand-back", "missing"), /unknown or misplaced/],
  [story, marker.replace("10-15", "02-31"), /malformed/],
  [story, marker.replace(" | PR 1", ""), /malformed/],
  [summary, marker.replace("support", "counter"), /conflicting/],
] as const)("rejects invalid evidence in %s", (file, text, reason) => {
  const files = new Map([
    [path, proposal],
    [story, marker],
  ])
  files.set(file, text)
  expect(() => experiments(files)).toThrow(reason)
})

it("reads and validates the actual checkout through the CLI", () => {
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ["scripts/agent/experiments.ts", ...args], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: "pipe",
    })
  expect(run()).toContain("grilling-owner-decisions")
  expect(run("orchestrator-completion-notifications")).toContain(
    "STY-054/hand-back support",
  )
  expect(() => run("../README")).toThrow(/Unknown experiment/)
})
