import { describe, expect, it } from "vitest"

import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"

import { historyEntries, type LoadedSaves } from "./history-entries"

const version = (
  revision: number,
  overrides: Parameters<typeof makeSnapshotDetail>[1] = {},
) => makeSnapshotDetail(`v${String(revision)}`, { revision, ...overrides })

const saves = (...revisions: number[]): LoadedSaves["saves"] =>
  revisions.map((revision) => ({
    snapshot: version(revision),
    change: { kind: "removed", placement: "now" },
  }))

const UNREAD_ROADMAP = { data: null, dataUpdatedAt: 0 }

/** Each entry's revision, with `*` for a version on the page and `-` for no change. */
function shown(loaded: Omit<LoadedSaves, "readAt">, ...onPage: number[]) {
  return historyEntries(
    { ...loaded, readAt: 1 },
    onPage.map((revision) => ({ snapshot: version(revision), readAt: 1 })),
    UNREAD_ROADMAP,
  ).map(
    (entry) =>
      `${String(entry.snapshot.revision)}${entry.onPage ? "*" : ""}${entry.change ? "" : "-"}`,
  )
}

describe("historyEntries (STY-282 S3)", () => {
  it("marks a version on the page in its own save, once", () => {
    expect(shown({ saves: saves(9, 5, 2), complete: true }, 5)).toEqual([
      "9",
      "5*",
      "2",
    ])
  })

  it("puts one that left the item alone among the saves by revision", () => {
    expect(shown({ saves: saves(9, 5), complete: false }, 7)).toEqual([
      "9",
      "7*-",
      "5",
    ])
    expect(shown({ saves: saves(9, 5), complete: false }, 12)).toEqual([
      "12*-",
      "9",
      "5",
    ])
  })

  it("holds one back until the saves around it have loaded", () => {
    expect(shown({ saves: saves(9, 5), complete: false }, 3)).toEqual([
      "9",
      "5",
    ])
    expect(shown({ saves: saves(9, 5, 1), complete: false }, 3)).toEqual([
      "9",
      "5",
      "3*-",
      "1",
    ])
    expect(shown({ saves: saves(9, 5), complete: true }, 3)).toEqual([
      "9",
      "5",
      "3*-",
    ])
  })

  it("calls only one version the latest draft, though they were read apart", () => {
    const entries = historyEntries(
      {
        saves: [
          {
            snapshot: version(9, { isLatestDraft: true }),
            change: { kind: "removed", placement: "now" },
          },
        ],
        complete: true,
        readAt: 2,
      },
      [{ snapshot: version(7, { isLatestDraft: true }), readAt: 1 }],
      UNREAD_ROADMAP,
    )
    expect(entries.map(({ kind }) => kind)).toEqual(["latestDraft", "earlier"])
  })
})
