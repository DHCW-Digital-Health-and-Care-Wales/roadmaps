/**
 * Status lives in each record alone (docs/AGENTS.md), so `pnpm backlog` must be able to
 * list every record, and an epic or a slice must not repeat it.
 * Incident: until December 2026 an index and each epic's README copied every status, so
 * branches closing different records edited the same lines; parallel branches also took
 * the same next ID. Review by June 2027 whether epics and slices still conflict.
 *
 * A live record's Status states delivery and leaves merge state to the PR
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

import { readBacklog } from "../scripts/backlog/backlog.ts"
import { listRepositoryFiles, ROOT, SKIPPED_PROSE } from "./markdown-helpers.ts"

/** Closed records keep the history they were written with. */
const ARCHIVE = "docs/backlog/_archive/"

/** An epic or a slice, which several branches edit at once. */
const EPIC_OR_SLICE = /^docs\/backlog\/(?:EPC-[^/]+\/README|slices\/[^/]+)\.md$/

/** A Status field, with the indented lines a long one wraps onto. */
const STATUS_FIELD = /^- \*\*Status\*\*:.*(?:\n[ \t]+\S.*)*/gm

/**
 * The common wordings that wait on or report a merge, the incidents' among them: a
 * heuristic, so other wordings pass, and a line naming the product's own three-way merge
 * after one of these words trips it and is reworded.
 */
const MERGE_STATE =
  /\b(?:once|until|after|awaits?|awaiting|pending)\b[^,;.—]*?\bmerg(?:e|es|ed|ing)\b|\bmerged (?:to|into|in)\b/i

/** A record's Status field, outside code fences and comments. */
function statusFields(markdown: string): string[] {
  return markdown.replace(SKIPPED_PROSE, "").match(STATUS_FIELD) ?? []
}

const liveFiles = listRepositoryFiles("docs/backlog/*.md").filter(
  (path) => !path.startsWith(ARCHIVE),
)
const { records, problems } = readBacklog()

describe("backlog status", () => {
  it("lists every record from its path, title, Status and Epic", () => {
    expect(records.length, "the scan reads the records").toBeGreaterThan(0)
    expect(
      problems,
      "`pnpm backlog` cannot list a record in its place: fix its header or folder (docs/backlog/_templates/), give the later of two the ID `pnpm backlog next` prints, or settle a live record whose epic is closed (status-lifecycle.md, _Epics_).",
    ).toEqual([])
  })

  it("gives each ADR and idea its own number", () => {
    const numbered = ["docs/adr/ADR-*.md", "docs/ideas/IDA-*.md"].map(
      (pathspec) =>
        listRepositoryFiles(pathspec).map(
          (path) => /(?:ADR|IDA)-\d{3}/.exec(path)?.[0] ?? path,
        ),
    )

    for (const ids of numbered) {
      expect(ids.length, "the scan reads the series").toBeGreaterThan(0)
      expect(
        ids.filter((id, index) => ids.indexOf(id) !== index),
        "Give the later record the ID `pnpm backlog next` prints.",
      ).toEqual([])
    }
  })

  it("keeps records' progress out of an epic's or slice's Status", () => {
    const paths = liveFiles.filter((path) => EPIC_OR_SLICE.test(path))
    const repeated = paths.flatMap((path) =>
      statusFields(readFileSync(join(ROOT, path), "utf8"))
        .filter((field) => /\b(?:STY|CHO|DEF)-\d{3}\b/.test(field))
        .map((field) => `${path}: ${field}`),
    )

    expect(paths.length, "the scan reads epics and slices").toBeGreaterThan(1)
    expect(
      repeated,
      "Say how the epic or slice itself stands and name no record: every delivery would edit the line, and `pnpm backlog` lists the records' statuses (docs/AGENTS.md).",
    ).toEqual([])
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

  it("leaves merge state out of every live record's Status", () => {
    const fields = liveFiles.flatMap((path) =>
      statusFields(readFileSync(join(ROOT, path), "utf8")).map(
        (field) => `${path}: ${field}`,
      ),
    )
    const stale = fields.filter((field) => MERGE_STATE.test(field))

    expect(fields.length, "the scan reads records' fields").toBeGreaterThan(0)
    expect(
      stale,
      "State delivery and leave merge state to the PR: words about merging go stale the moment it merges (docs/backlog/_templates/status-lifecycle.md).",
    ).toEqual([])
  })
})
