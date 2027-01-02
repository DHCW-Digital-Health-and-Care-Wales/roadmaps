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
    change: {
      kind: "removed",
      placement: "now",
      title: { en: "Reminders", cy: "" },
    },
  }))

const UNREAD_ROADMAP = { data: null, dataUpdatedAt: 0 }

/** Each entry's revision, with `*` for a version on the page and `-` for no change. */
function shown(loaded: Omit<LoadedSaves, "readAt">, ...onPage: number[]) {
  return historyEntries(
    { ...loaded, readAt: 1 },
    onPage.map((revision) => ({
      snapshot: version(revision),
      readAt: 1,
      mark: "viewing",
    })),
    UNREAD_ROADMAP,
  ).map(
    (entry) =>
      `${String(entry.snapshot.revision)}${entry.mark ? "*" : ""}${entry.change ? "" : "-"}`,
  )
}

describe("historyEntries (STY-282 S3, STY-289 S3)", () => {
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

  it("places each version compared as the saves around it load, and marks which it is", () => {
    // The newer left it alone, and nothing is known yet of what is around the older.
    expect(shown({ saves: saves(6, 5), complete: false }, 3, 7)).toEqual([
      "7*-",
      "6",
      "5",
    ])
    expect(shown({ saves: saves(6, 5, 2), complete: true }, 3, 7)).toEqual([
      "7*-",
      "6",
      "5",
      "3*-",
      "2",
    ])
    // Both older than the item's last change, with none between them.
    expect(shown({ saves: saves(9, 1), complete: true }, 3, 7)).toEqual([
      "9",
      "7*-",
      "3*-",
      "1",
    ])

    const compared = historyEntries(
      { saves: saves(9, 7), complete: true, readAt: 1 },
      [
        { snapshot: version(3), readAt: 1, mark: "comparingFrom" },
        { snapshot: version(7), readAt: 1, mark: "comparingTo" },
      ],
      UNREAD_ROADMAP,
    )
    expect(compared.map(({ mark }) => mark)).toEqual([
      undefined,
      "comparingTo",
      "comparingFrom",
    ])
  })

  it("calls only one version the latest draft, though they were read apart", () => {
    const entries = historyEntries(
      {
        saves: [
          {
            snapshot: version(9, { isLatestDraft: true }),
            change: {
              kind: "removed",
              placement: "now",
              title: { en: "Reminders", cy: "" },
            },
          },
        ],
        complete: true,
        readAt: 2,
      },
      [
        {
          snapshot: version(7, { isLatestDraft: true }),
          readAt: 1,
          mark: "viewing",
        },
      ],
      UNREAD_ROADMAP,
    )
    expect(entries.map(({ kind }) => kind)).toEqual(["latestDraft", "earlier"])
  })
})
