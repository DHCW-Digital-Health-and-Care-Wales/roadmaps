import { describe, expect, it } from "vitest"

import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"

import { comparisonOffers } from "./comparison-offers"

/** Versions saved one after another, oldest first, with these the published and latest. */
function history(count: number, publishedAt: number | null) {
  return Array.from({ length: count }, (_, index) => {
    const revision = index + 1
    return makeSnapshotDetail(`v${String(revision)}`, {
      revision,
      isPublished: revision === publishedAt,
      isLatestDraft: revision === count,
    })
  })
}

describe("comparisonOffers (STY-286 S1)", () => {
  it.each([
    {
      label: "each of the three, in that order",
      count: 9,
      published: 7,
      kept: 5,
      offers: ["before v4", "published v7", "latestDraft v9"],
      hasMore: true,
    },
    {
      label: "the published version once, as the one before",
      count: 3,
      published: 2,
      kept: 3,
      offers: ["before v2 (public)"],
      hasMore: true,
    },
    {
      label: "the published latest draft once, as what the public sees",
      count: 3,
      published: 3,
      kept: 1,
      offers: ["published v3"],
      hasMore: true,
    },
    {
      label: "never the version kept, though it is the published latest draft",
      count: 2,
      published: 2,
      kept: 2,
      offers: ["before v1"],
      hasMore: false,
    },
    {
      label: "no published version where there is none",
      count: 4,
      published: null,
      kept: 3,
      offers: ["before v2", "latestDraft v4"],
      hasMore: true,
    },
    {
      label: "no others where the kept one and the three are all there are",
      count: 4,
      published: 3,
      kept: 2,
      offers: ["before v1", "published v3", "latestDraft v4"],
      hasMore: false,
    },
    {
      label: "nothing beside an only version",
      count: 1,
      published: 1,
      kept: 1,
      offers: [],
      hasMore: false,
    },
  ])("offers $label", ({ count, published, kept, offers, hasMore }) => {
    const versions = history(count, published)
    const result = comparisonOffers(`v${String(kept)}`, {
      before: versions[kept - 2],
      // One published since taken down comes first.
      lastPublished: [
        makeSnapshotDetail("taken-down"),
        ...versions.filter(({ isPublished }) => isPublished),
      ],
      newest: versions.toReversed().slice(0, 5),
    })
    expect(
      result.offers.map(
        ({ reason, version, isPublic }) =>
          `${reason} ${version.id}${reason === "before" && isPublic ? " (public)" : ""}`,
      ),
    ).toEqual(offers)
    expect(result.hasMore).toBe(hasMore)
  })
})
