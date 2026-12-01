/**
 * A live record's Status and Progress state delivery and leave merge state to the PR
 * (docs/backlog/_templates/status-lifecycle.md, _Done moves with the PR_): a line waiting
 * on a merge goes stale the moment the PR merges.
 * Incident: after that rule was written in November 2026, three deliveries' epic Progress
 * lines reached main naming the next story "once" another merged, and a fourth
 * delivery's Status and Progress lines were caught only in review. Review by March 2027
 * whether it has caught any since.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { listRepositoryFiles, ROOT, SKIPPED_PROSE } from "./markdown-helpers.ts"

/** Closed records keep the history they were written with. */
const ARCHIVE = "docs/backlog/_archive/"

/** A Status or Progress field, with the indented lines a long one wraps onto. */
const STATUS_FIELD = /^- \*\*(?:Status|Progress)\*\*:.*(?:\n[ \t]+\S.*)*/gm

/**
 * The common wordings that wait on or report a merge, the incidents' among them: a
 * heuristic, so other wordings pass, and a line naming the product's own three-way merge
 * after one of these words trips it and is reworded.
 */
const MERGE_STATE =
  /\b(?:once|until|after|awaits?|awaiting|pending)\b[^,;.—]*?\bmerg(?:e|es|ed|ing)\b|\bmerged (?:to|into|in)\b/i

/** A record's Status and Progress fields, outside code fences and comments. */
function statusFields(markdown: string): string[] {
  return markdown.replace(SKIPPED_PROSE, "").match(STATUS_FIELD) ?? []
}

describe("backlog status", () => {
  it("reads each Status and Progress field, wrapped lines included", () => {
    const markdown = [
      "# EPC-001: An epic",
      "",
      "- **Status**: Active — `STY-001` done",
      "- **Progress**: 1 of 2 terminal; next selectable:",
      "  `STY-002` once `STY-001` merges",
      "- **Binding ADRs**: ADR-001",
      "",
      "Three-way merges land later.",
      "",
      "```md",
      "- **Status**: Done — awaiting merge",
      "```",
    ].join("\n")

    expect(statusFields(markdown)).toEqual([
      "- **Status**: Active — `STY-001` done",
      "- **Progress**: 1 of 2 terminal; next selectable:\n  `STY-002` once `STY-001` merges",
    ])
  })

  it.each([
    ["next selectable: `STY-002` once `STY-001` merges", true],
    ["next selectable: STY-002, once STY-001 is merged;", true],
    ["Done — delivered in its PR, which awaits the owner's merge", true],
    ["Done — in its PR, awaiting merge", true],
    ["every story delivered, STY-001 merged to `main` in #1", true],
    ["Done — `STY-001` delivered (2026-12-01)", false],
    ["In progress — feat/sty-120-three-way-field-merge", false],
    ["remaining three-way field merge stories await grilling", false],
  ])("finds merge state in %j: %s", (field, stale) => {
    expect(MERGE_STATE.test(field)).toBe(stale)
  })

  it("leaves merge state out of every live record's Status and Progress", () => {
    const files = listRepositoryFiles("docs/backlog/*.md").filter(
      (path) => !path.startsWith(ARCHIVE),
    )
    const fields = files.flatMap((path) =>
      statusFields(readFileSync(join(ROOT, path), "utf8")).map(
        (field) => `${path}: ${field}`,
      ),
    )
    const stale = fields.filter((field) => MERGE_STATE.test(field))

    expect(files, "the scan reads the live backlog").toContain(
      "docs/backlog/README.md",
    )
    expect(fields.length, "the scan reads records' fields").toBeGreaterThan(0)
    expect(
      stale,
      "State delivery (Done, ✅, the next selectable record) and leave merge state to the PR: words about merging go stale the moment it merges (docs/backlog/_templates/status-lifecycle.md).",
    ).toEqual([])
  })
})
