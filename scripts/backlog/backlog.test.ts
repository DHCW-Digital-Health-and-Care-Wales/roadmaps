import { describe, expect, it } from "vitest"

import { indexBacklog, listEpic, listLive, nextIds } from "./backlog.ts"

function record(path: string, title: string, ...fields: string[]) {
  return {
    path: `docs/backlog/${path}`,
    markdown: [`# ${title}`, "", ...fields, "", "## Summary", ""].join("\n"),
  }
}

const EPIC = record(
  "EPC-001-lists/README.md",
  "EPC-001: Lists",
  "- **Status**: Active — agreed with the owner",
)

describe("indexBacklog", () => {
  it("lists live records under their epics, and an epic's closed ones on request", () => {
    const { records, problems } = indexBacklog([
      EPIC,
      record(
        "EPC-001-lists/STY-002-sort-a-list.md",
        "STY-002: Sort a list",
        "- **Status**: In progress — feat/sort",
      ),
      record(
        "_archive/EPC-001-lists/STY-001-show-a-list.md",
        "STY-001: Show a list",
        "- **Status**: Superseded by STY-002",
      ),
      record(
        "defects/DEF-001-a-list-flickers.md",
        "DEF-001: A list flickers",
        "- **Status**: Needs triage",
        "- **Epic**: [EPC-001-lists](../EPC-001-lists/README.md)",
      ),
      record(
        "chores/CHO-001-tidy-up.md",
        "CHO-001: Tidy up",
        "- **Status**: Proposed",
        "- **Epic**: standalone (follows EPC-001)",
      ),
      record("slices/lists.md", "Lists end to end", "- **Status**: Active"),
      { path: "docs/backlog/EPC-001-lists/delivery-notes.md", markdown: "" },
    ])

    expect(problems).toEqual([])
    expect(listLive(records)).toBe(`## EPC-001 Active: Lists

- DEF-001 Needs triage: A list flickers
- STY-002 In progress: Sort a list

## No live epic

- CHO-001 Proposed: Tidy up

## Slices

- Active: Lists end to end (docs/backlog/slices/lists.md)`)
    expect(listEpic(records, "EPC-001")).toContain(
      "- STY-001 Superseded: Show a list",
    )
    expect(listEpic(records, "EPC-002")).toBeUndefined()
    expect(listEpic(records, "STY-002")).toBeUndefined()
  })

  it("lists a bootstrap story, which has no Status, as Done", () => {
    const { records, problems } = indexBacklog([
      record(
        "_archive/EPC-001-bootstrap/README.md",
        "EPC-001: Bootstrap",
        "- **Status**: Done",
      ),
      record(
        "_archive/EPC-001-bootstrap/STY-001-tooling.md",
        "STY-001 — Tooling",
      ),
    ])

    expect(problems).toEqual([])
    expect(listEpic(records, "EPC-001")).toContain("- STY-001 Done: Tooling")
  })

  it("reports a live record whose epic is closed, and still lists it", () => {
    const { records, problems } = indexBacklog([
      record(
        "_archive/EPC-001-lists/README.md",
        "EPC-001: Lists",
        "- **Status**: Done",
      ),
      record(
        "defects/DEF-001-a-list-flickers.md",
        "DEF-001: A list flickers",
        "- **Status**: Needs triage",
        "- **Epic**: EPC-001-lists",
      ),
    ])

    expect(problems).toEqual([
      "docs/backlog/defects/DEF-001-a-list-flickers.md: it is live, but its epic EPC-001 is closed",
    ])
    expect(listLive(records)).toContain(
      "## No live epic\n\n- DEF-001 Needs triage: A list flickers",
    )
  })

  it.each([
    [
      "a file outside its type's folder",
      record("STY-003-lost.md", "STY-003: Lost", "- **Status**: Proposed"),
      "match no type of record",
    ],
    [
      "a heading with another ID",
      record("chores/CHO-003-a.md", "CHO-004: A", "- **Status**: Proposed"),
      'does not start "# CHO-003: <title>"',
    ],
    [
      "an unknown status",
      record("EPC-001-lists/STY-003-a.md", "STY-003: A", "- **Status**: Ready"),
      "does not start with a known status",
    ],
    [
      "a closed record left in the live tree",
      record("EPC-001-lists/STY-003-a.md", "STY-003: A", "- **Status**: Done"),
      "belongs in _archive/",
    ],
    [
      "a story in a misspelt epic folder",
      record(
        "EPC-001-list/STY-003-a.md",
        "STY-003: A",
        "- **Status**: Proposed",
      ),
      "the folder of EPC-001 is EPC-001-lists",
    ],
    [
      "a chore with no epic field",
      record("chores/CHO-003-a.md", "CHO-003: A", "- **Status**: Proposed"),
      "its Epic",
    ],
    [
      "a defect whose epic does not exist",
      record(
        "defects/DEF-003-a.md",
        "DEF-003: A",
        "- **Status**: Needs triage",
        "- **Epic**: EPC-009-gone",
      ),
      "no epic is EPC-009",
    ],
    [
      "an ID taken twice",
      record("EPC-001-other/README.md", "EPC-001: A", "- **Status**: Active"),
      "EPC-001 is already docs/backlog/EPC-001-lists/README.md",
    ],
  ])("reports %s", (_case, document, problem) => {
    expect(indexBacklog([EPIC, document]).problems).toEqual([
      expect.stringContaining(problem),
    ])
  })
})

describe("nextIds", () => {
  it("follows the highest number in each series, wherever its files sit", () => {
    expect(
      nextIds([
        "docs/backlog/EPC-004-a/STY-009-b.md",
        "docs/backlog/_archive/EPC-002-a/STY-010-c.md",
        "docs/backlog/defects/DEF-099-d.md",
        "docs/adr/ADR-001-e.md",
        "build/STY-500-not-a-record.md",
      ]),
    ).toEqual([
      "EPC-005",
      "STY-011",
      "CHO-001",
      "DEF-100",
      "ADR-002",
      "IDA-001",
    ])
  })
})
